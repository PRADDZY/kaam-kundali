import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { manifestSchema, projectSchema } from "@/lib/domain/publication";
import { z } from "zod";
import type { Database, PortfolioRow } from "./database-types";
import { HttpError } from "./errors";
import type { Owner, Store } from "./types";

const ownerColumns = "id,slug,current_version,status";
const { displayName, serviceArea, language, contact, demo } =
  manifestSchema.shape;
const profileSchema = z.strictObject({
  displayName,
  serviceArea,
  language,
  contact,
  demo,
});
const noFetchCache: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(8000);
  return fetch(input, {
    ...init,
    cache: "no-store",
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
};

let client: ReturnType<typeof createClient<Database>> | undefined;

export function database() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key)
    throw new HttpError(
      503,
      "Portfolio storage is unavailable.",
      "STORAGE_UNAVAILABLE",
    );
  return (client ??= createClient<Database>(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { fetch: noFetchCache },
  }));
}

export const bucketName = "kaam-kundali";
const bucket = () => database().storage.from(bucketName);

function storageError() {
  return new HttpError(
    503,
    "Portfolio storage is temporarily unavailable. Try again.",
    "STORAGE_UNAVAILABLE",
  );
}

function requireResult<T>(result: {
  data: T;
  error: { message: string } | null;
}): NonNullable<T>;
function requireResult<T>(
  result: { data: T; error: { message: string } | null },
  nullable: true,
): T;
function requireResult<T>(
  result: { data: T; error: { message: string } | null },
  nullable = false,
): T {
  if (result.error?.message === "KK_NOT_FOUND")
    throw new HttpError(404, "Portfolio not found.", "OWNER_NOT_FOUND");
  if (result.error?.message === "KK_CONFLICT")
    throw new HttpError(
      409,
      "The published version changed. Refresh before publishing again.",
      "VERSION_CONFLICT",
    );
  if (result.error?.message === "KK_UNKNOWN_ASSET")
    throw new HttpError(
      422,
      "Upload the selected photos again before publishing.",
      "UNKNOWN_ASSET",
    );
  if (result.error?.message === "KK_ASSET_PURGING")
    throw new HttpError(
      409,
      "This photo is being cleaned up. Try uploading it again.",
      "ASSET_PURGING",
    );
  if (result.error || (!nullable && result.data == null)) throw storageError();
  return result.data;
}

export function ownerFromRow(
  row: Pick<PortfolioRow, "id" | "slug" | "current_version" | "status">,
): Owner {
  return {
    id: row.id,
    slug: row.slug,
    version: row.current_version,
    status: row.status,
  };
}

async function pruneStaleAssets(ownerId: string) {
  const { data: stale, error } = await database().rpc("kk_mark_stale_assets", {
    p_portfolio: ownerId,
  });
  if (error || !stale?.length) return;
  const removed = await bucket().remove(
    stale.map((asset) => asset.storage_key),
  );
  if (!removed.error)
    await database()
      .from("kk_assets")
      .delete()
      .eq("portfolio_id", ownerId)
      .in(
        "id",
        stale.map((asset) => asset.id),
      )
      .eq("purging", true);
}

export const liveStore: Store = {
  async getOwner(sessionHash) {
    const row = requireResult(
      await database()
        .from("kk_sessions")
        .select(`portfolio:kk_portfolios!inner(${ownerColumns})`)
        .eq("session_hash", sessionHash)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle(),
      true,
    );
    const portfolio = row?.portfolio;
    return portfolio ? ownerFromRow(portfolio) : null;
  },

  async createOwner(slug, recoveryHash, sessionHash, expiresAt) {
    const row = requireResult(
      await database()
        .rpc("kk_create_owner", {
          p_slug: slug,
          p_recovery: recoveryHash,
          p_session: sessionHash,
          p_expires: expiresAt,
        })
        .single(),
    );
    return ownerFromRow(row);
  },

  async recoverOwner(recoveryHash, sessionHash, expiresAt) {
    const row = requireResult(
      await database()
        .from("kk_portfolios")
        .select(ownerColumns)
        .eq("recovery_hash", recoveryHash)
        .maybeSingle(),
      true,
    );
    if (!row) return null;
    await database()
      .from("kk_sessions")
      .delete()
      .eq("portfolio_id", row.id)
      .lte("expires_at", new Date().toISOString());
    const { error } = await database().from("kk_sessions").insert({
      portfolio_id: row.id,
      session_hash: sessionHash,
      expires_at: expiresAt,
    });
    if (error) throw storageError();
    return ownerFromRow(row);
  },

  async ownerHistory(owner) {
    const rows = requireResult(
      await database()
        .from("kk_publications")
        .select("version,manifest,created_at")
        .eq("portfolio_id", owner.id)
        .order("version", { ascending: false })
        .limit(25),
    );
    return rows.map((row) => ({
      version: row.version,
      manifest: manifestSchema.parse(row.manifest),
      createdAt: row.created_at,
    }));
  },

  async stageAsset(ownerId, image, assetId = randomUUID()) {
    const reserve = () =>
      database()
        .rpc("kk_reserve_asset", {
          p_portfolio: ownerId,
          p_digest: image.digest,
          p_width: image.width,
          p_height: image.height,
          p_id: assetId,
        })
        .single();
    let result = await reserve();
    if (result.error?.message === "KK_ASSET_PURGING") {
      await pruneStaleAssets(ownerId);
      result = await reserve();
    }
    const reservation = requireResult(result);
    if (!reservation.ready) {
      const uploaded = await bucket().upload(
        reservation.storage_key,
        image.bytes,
        {
          contentType: "image/webp",
          upsert: false,
          cacheControl: "0",
        },
      );
      if (uploaded.error) {
        const error = uploaded.error as {
          statusCode?: string | number;
          code?: string;
        };
        if (
          String(error.statusCode) !== "409" &&
          error.code !== "Duplicate" &&
          error.code !== "ResourceAlreadyExists"
        ) {
          throw storageError();
        }
      }
      requireResult(
        await database()
          .from("kk_assets")
          .update({ ready: true })
          .eq("id", reservation.id)
          .eq("portfolio_id", ownerId)
          .eq("purging", false)
          .select("id")
          .single(),
      );
    }
    return reservation.id;
  },

  async publish(owner, { expectedVersion, idempotencyKey, manifest }) {
    await pruneStaleAssets(owner.id);
    const version = requireResult(
      await database().rpc("kk_publish", {
        p_portfolio: owner.id,
        p_expected: expectedVersion,
        p_key: idempotencyKey,
        p_manifest: manifest,
      }),
    );
    return { ...owner, version, status: "published" };
  },

  async withdraw(owner) {
    const row = requireResult(
      await database()
        .from("kk_portfolios")
        .update({ status: "withdrawn" })
        .eq("id", owner.id)
        .neq("status", "deleting")
        .select(ownerColumns)
        .maybeSingle(),
      true,
    );
    if (!row)
      throw new HttpError(404, "Portfolio not found.", "OWNER_NOT_FOUND");
    return ownerFromRow(row);
  },

  async deletePortfolio(owner) {
    const hidden = await database()
      .from("kk_portfolios")
      .update({ status: "deleting" })
      .eq("id", owner.id);
    if (hidden.error) throw storageError();
    const batchSize = 100;
    const assets = await database()
      .from("kk_assets")
      .select("id,storage_key,ready,purging,reserved_at")
      .eq("portfolio_id", owner.id)
      .order("id")
      .limit(batchSize + 1);
    if (assets.error) return false;
    // In-flight uploads can finish after withdrawal; give their bounded requests time to settle before removal.
    const activeAfter = Date.now() - 90_000;
    const batch = assets.data.slice(0, batchSize);
    if (
      batch.some(
        (asset) =>
          !asset.ready &&
          !asset.purging &&
          Date.parse(asset.reserved_at) > activeAfter,
      )
    )
      return false;
    if (batch.length) {
      const removed = await bucket().remove(
        batch.map((asset) => asset.storage_key),
      );
      if (removed.error) return false;
      const cleared = await database()
        .from("kk_assets")
        .delete()
        .eq("portfolio_id", owner.id)
        .in(
          "id",
          batch.map((asset) => asset.id),
        );
      if (cleared.error || assets.data.length > batchSize) return false;
    }
    const deleted = await database()
      .from("kk_portfolios")
      .delete()
      .eq("id", owner.id)
      .eq("status", "deleting");
    return !deleted.error;
  },

  async readPublication(slug) {
    const row = requireResult(
      await database().rpc("kk_publication", { p_slug: slug }).maybeSingle(),
      true,
    );
    if (!row) return null;
    const manifest = manifestSchema.parse(row.manifest);
    const demo = row.demo || manifest.demo === true;
    return {
      ...manifest,
      slug: row.slug,
      version: row.version,
      demo,
      contact: demo ? null : manifest.contact,
    };
  },

  async readMedia(slug, assetId) {
    const key = requireResult(
      await database().rpc("kk_media", { p_slug: slug, p_asset: assetId }),
      true,
    );
    if (!key) return null;
    return requireResult(await bucket().download(key));
  },

  async relatedExamples(category, tags) {
    const rows = requireResult(
      await database().rpc("kk_examples", {
        p_category: category,
        p_tags: tags,
      }),
    );
    return rows.map((row) => {
      const profile = profileSchema.parse(row.profile);
      const demo = row.demo || profile.demo === true;
      return {
        ...profile,
        slug: row.slug,
        demo,
        contact: demo ? null : profile.contact,
        project: projectSchema.parse(row.project),
        matchedTags: row.matched_tags,
      };
    });
  },

  async checkSchema() {
    const { data, error } = await database()
      .from("kk_schema_version")
      .select("version")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    return !error && (data?.version ?? 0) >= 1;
  },

  async consumeRateWindow(
    operation,
    ip,
    session,
    ipLimit,
    sessionLimit,
    globalLimit,
  ) {
    return (
      requireResult(
        await database().rpc("kk_rate_limit", {
          p_operation: operation,
          p_ip: ip,
          p_session: session,
          p_ip_limit: ipLimit,
          p_session_limit: sessionLimit,
          p_global_limit: globalLimit,
        }),
      ) === true
    );
  },
};
