import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { manifestSchema, projectSchema } from "@/lib/domain/publication";
import { sanitizeImage } from "./images";
import {
  bucketName,
  database,
  liveStore,
  ownerColumns,
  ownerFromRow,
} from "./supabase";

const demoSchema = z.strictObject({
  slug: z.enum(["sample-workshop", "sample-tilework"]),
  displayName: z.string(),
  serviceArea: z.string(),
  language: z.literal("en").default("en"),
  projects: z
    .array(
      z.strictObject({
        id: projectSchema.shape.id,
        title: projectSchema.shape.title,
        description: projectSchema.shape.description,
        category: projectSchema.shape.category,
        tags: projectSchema.shape.tags,
        role: projectSchema.shape.role,
        date: projectSchema.shape.date,
        photos: z
          .array(
            z.strictObject({
              file: z.string().regex(/^public\/demo\/[a-z0-9-]+\.webp$/),
              id: z.uuid(),
              alt: z.string(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

async function verifyStorage() {
  const id = randomUUID();
  const slug = `fixture-${id}`;
  const backend = database();
  const files = backend.storage.from(bucketName);
  const key = `fixtures/${id}.webp`;
  try {
    const row = await backend
      .from("kk_portfolios")
      .insert({ slug, recovery_hash: hash(randomBytes(32)), demo: true });
    if (row.error) throw new Error("Fixture row write failed.");
    const read = await backend
      .from("kk_portfolios")
      .select("slug")
      .eq("slug", slug)
      .single();
    if (read.error || read.data.slug !== slug)
      throw new Error("Fixture row read failed.");
    const fixture = await sharp({
      create: { width: 16, height: 16, channels: 3, background: "#225547" },
    })
      .webp()
      .toBuffer();
    const uploaded = await files.upload(key, fixture, {
      contentType: "image/webp",
      upsert: false,
    });
    if (uploaded.error) throw new Error("Private fixture upload failed.");
    const downloaded = await files.download(key);
    if (
      downloaded.error ||
      hash(Buffer.from(await downloaded.data.arrayBuffer())) !== hash(fixture)
    ) {
      throw new Error("Private fixture read did not match the upload.");
    }
    const publicUrl = files.getPublicUrl(key).data.publicUrl;
    const anonymous = await fetch(publicUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (anonymous.ok)
      throw new Error("The private fixture was publicly readable.");
  } finally {
    const removed = await files.remove([key]);
    const deleted = await backend
      .from("kk_portfolios")
      .delete()
      .eq("slug", slug);
    if (removed.error || deleted.error)
      throw new Error("Fixture cleanup failed.");
  }
  console.log(
    "Storage checkpoint passed. The database row and private image were written, read and removed.",
  );
}

async function seedDemo(filename: string) {
  const raw = await readFile(join(process.cwd(), "fixtures", filename), "utf8");
  const fixture = demoSchema.parse(JSON.parse(raw));
  const backend = database();
  const seedColumns = `${ownerColumns},demo` as const;
  const existing = await backend
    .from("kk_portfolios")
    .select(seedColumns)
    .eq("slug", fixture.slug)
    .maybeSingle();
  if (existing.error || existing.data?.demo === false)
    throw new Error("Could not load the reserved sample portfolio.");
  let row = existing.data;
  if (!row) {
    const inserted = await backend
      .from("kk_portfolios")
      .insert({
        slug: fixture.slug,
        recovery_hash: hash(randomBytes(32)),
        demo: true,
      })
      .select(seedColumns)
      .single();
    if (inserted.error)
      throw new Error("Could not initialize the sample portfolio.");
    row = inserted.data;
  }
  const owner = ownerFromRow(row);
  const projects = [];
  for (const { photos, ...project } of fixture.projects) {
    const assetIds = [];
    for (const photo of photos) {
      const image = await sanitizeImage(
        await readFile(join(process.cwd(), photo.file)),
      );
      assetIds.push(await liveStore.stageAsset(owner.id, image, photo.id));
    }
    projects.push({ ...project, assetIds });
  }
  const manifest = manifestSchema.parse({
    displayName: fixture.displayName,
    serviceArea: fixture.serviceArea,
    language: fixture.language,
    contact: null,
    demo: true,
    projects,
  });
  const current = await liveStore.readPublication(owner.slug);
  const currentManifest =
    current &&
    manifestSchema.parse({
      displayName: current.displayName,
      serviceArea: current.serviceArea,
      language: current.language,
      contact: current.contact,
      demo: true,
      projects: current.projects,
    });
  if (JSON.stringify(currentManifest) !== JSON.stringify(manifest)) {
    await liveStore.publish(owner, {
      expectedVersion: owner.version,
      expectedStateRevision: owner.stateRevision,
      idempotencyKey: randomUUID(),
      manifest,
    });
  }
  console.log(`Sample portfolio ready at /p/${fixture.slug}.`);
}

async function run() {
  if (process.argv.includes("--verify-storage")) {
    await verifyStorage();
    return;
  }
  await seedDemo("demo-seed.json");
  if (process.argv.includes("--extras")) await seedDemo("extra-example.json");
}

run().catch((error: unknown) => {
  console.error(
    error instanceof Error && error.constructor === Error
      ? error.message
      : "Could not complete the Supabase setup check.",
  );
  process.exitCode = 1;
});
