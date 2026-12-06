import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { HttpError, ownerNotFound, publicationConflict } from "./errors";
import type { Owner, PrivateVersion, Store } from "./types";

type FixtureState = {
  owners: Record<string, Owner & { recovery: string }>;
  sessions: Record<string, { ownerId: string; expiresAt: string }>;
  assets: Record<string, { ownerId: string; digest: string; bytes: string }>;
  versions: Record<
    string,
    (PrivateVersion & {
      key: string;
      expected: number;
      expectedStateRevision?: number;
    })[]
  >;
};

const globalFixture = globalThis as typeof globalThis & {
  kaamFixture?: FixtureState;
};
const initialState = (): FixtureState => ({
  owners: {},
  sessions: {},
  assets: {},
  versions: {},
});

function access<T>(operation: (state: FixtureState) => T, persist = false): T {
  const file = process.env.APP_TEST_STORE;
  const state = file
    ? existsSync(file)
      ? (JSON.parse(readFileSync(file, "utf8")) as FixtureState)
      : initialState()
    : (globalFixture.kaamFixture ??= initialState());
  for (const owner of Object.values(state.owners)) owner.stateRevision ??= 0;
  const result = operation(state);
  if (file && persist) {
    const pending = `${file}.${process.pid}.tmp`;
    writeFileSync(pending, JSON.stringify(state));
    renameSync(pending, file);
  }
  return result;
}

function ownerSummary(owner: Owner): Owner {
  return {
    id: owner.id,
    slug: owner.slug,
    status: owner.status,
    version: owner.version,
    stateRevision: owner.stateRevision,
  };
}

function assetBlob(bytes: string) {
  return new Blob([Uint8Array.from(Buffer.from(bytes, "base64"))], {
    type: "image/webp",
  });
}

export const fixtureStore: Store = {
  async getOwner(sessionHash) {
    return access((state) => {
      const session = state.sessions[sessionHash];
      const owner = session && state.owners[session.ownerId];
      return owner && Date.parse(session.expiresAt) > Date.now()
        ? ownerSummary(owner)
        : null;
    });
  },

  async createOwner(slug, recoveryHash, sessionHash, expiresAt) {
    return access((state) => {
      const owner = {
        id: randomUUID(),
        slug,
        recovery: recoveryHash,
        status: "draft" as const,
        version: 0,
        stateRevision: 0,
      };
      state.owners[owner.id] = owner;
      state.sessions[sessionHash] = { ownerId: owner.id, expiresAt };
      return ownerSummary(owner);
    }, true);
  },

  async recoverOwner(recoveryHash, sessionHash, expiresAt) {
    return access((state) => {
      const owner = Object.values(state.owners).find(
        (item) => item.recovery === recoveryHash,
      );
      if (!owner) return null;
      state.sessions[sessionHash] = { ownerId: owner.id, expiresAt };
      return ownerSummary(owner);
    }, true);
  },

  async ownerHistory(owner) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (!current || current.status === "deleting") return [];
      return (state.versions[owner.id] ?? [])
        .slice(-25)
        .reverse()
        .map(({ version, manifest, createdAt }) => ({
          version,
          manifest,
          createdAt,
        }));
    });
  },

  async ownerPublication(owner) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (!current) throw ownerNotFound();
      const { version, stateRevision, status } = current;
      return {
        version,
        stateRevision,
        status,
        manifest:
          status === "deleting"
            ? null
            : (state.versions[owner.id]?.at(-1)?.manifest ?? null),
      };
    });
  },

  async readOwnerMedia(owner, assetId, expected) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (!current || current.status === "deleting") return null;
      if (
        current.version !== expected.version ||
        current.stateRevision !== expected.stateRevision
      )
        throw publicationConflict();
      const asset = state.assets[assetId];
      const publication = state.versions[owner.id]?.at(-1);
      return asset?.ownerId === owner.id &&
        publication?.manifest.projects.some((project) =>
          project.assetIds.includes(assetId),
        )
        ? assetBlob(asset.bytes)
        : null;
    });
  },

  async stageAsset(ownerId, image, assetId = randomUUID()) {
    return access((state) => {
      const current = state.owners[ownerId];
      if (!current || current.status === "deleting") throw ownerNotFound();
      const existing = Object.entries(state.assets).find(
        ([, asset]) =>
          asset.ownerId === ownerId && asset.digest === image.digest,
      );
      if (existing) return existing[0];
      state.assets[assetId] = {
        ownerId,
        digest: image.digest,
        bytes: image.bytes.toString("base64"),
      };
      return assetId;
    }, true);
  },

  async publish(
    owner,
    { expectedVersion, expectedStateRevision, idempotencyKey, manifest },
  ) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (!current || current.status === "deleting") throw ownerNotFound();
      const versions = (state.versions[owner.id] ??= []);
      const retry = versions.find((item) => item.key === idempotencyKey);
      if (
        retry &&
        retry.expected === expectedVersion &&
        retry.expectedStateRevision === expectedStateRevision &&
        isDeepStrictEqual(retry.manifest, manifest) &&
        current.status === "published" &&
        current.version === retry.version &&
        current.stateRevision === expectedStateRevision + 1
      )
        return ownerSummary(current);
      if (
        retry ||
        current.version !== expectedVersion ||
        current.stateRevision !== expectedStateRevision
      )
        throw publicationConflict();
      if (
        manifest.projects.some((project) =>
          project.assetIds.some(
            (assetId) => state.assets[assetId]?.ownerId !== owner.id,
          ),
        )
      ) {
        throw new HttpError(
          422,
          "Upload the selected photos again before publishing.",
          "UNKNOWN_ASSET",
        );
      }
      current.version++;
      current.stateRevision++;
      current.status = "published";
      versions.push({
        version: current.version,
        manifest,
        createdAt: new Date().toISOString(),
        key: idempotencyKey,
        expected: expectedVersion,
        expectedStateRevision,
      });
      return ownerSummary(current);
    }, true);
  },

  async withdraw(owner, expectedStateRevision) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (!current || current.status === "deleting") throw ownerNotFound();
      if (
        current.status !== "published" ||
        current.stateRevision !== expectedStateRevision
      )
        throw publicationConflict();
      current.status = "withdrawn";
      current.stateRevision++;
      return ownerSummary(current);
    }, true);
  },

  async deletePortfolio(owner, expectedStateRevision) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (!current) throw ownerNotFound();
      if (current.status !== "deleting") {
        if (current.stateRevision !== expectedStateRevision)
          throw publicationConflict();
        current.status = "deleting";
        current.stateRevision++;
      }
      for (const [key, session] of Object.entries(state.sessions))
        if (session.ownerId === owner.id) delete state.sessions[key];
      for (const [key, asset] of Object.entries(state.assets))
        if (asset.ownerId === owner.id) delete state.assets[key];
      delete state.versions[owner.id];
      delete state.owners[owner.id];
      return { deleted: true };
    }, true);
  },

  async readPublication(slug) {
    return access((state) => {
      const owner = Object.values(state.owners).find(
        (item) => item.slug === slug && item.status === "published",
      );
      const current = owner && state.versions[owner.id]?.at(-1);
      if (!current) return null;
      return {
        ...current.manifest,
        slug,
        version: current.version,
        demo: current.manifest.demo === true,
      };
    });
  },

  async readMedia(slug, assetId) {
    return access((state) => {
      const owner = Object.values(state.owners).find(
        (item) => item.slug === slug && item.status === "published",
      );
      const asset = state.assets[assetId];
      const publication = owner && state.versions[owner.id]?.at(-1);
      return asset &&
        asset.ownerId === owner?.id &&
        publication?.manifest.projects.some((project) =>
          project.assetIds.includes(assetId),
        )
        ? assetBlob(asset.bytes)
        : null;
    });
  },

  async relatedExamples(category, tags) {
    return access((state) =>
      Object.values(state.owners)
        .flatMap((owner) => {
          const version =
            owner.status === "published" && state.versions[owner.id]?.at(-1);
          if (!version) return [];
          const { projects, ...profile } = version.manifest;
          return projects
            .filter((project) => project.category === category)
            .slice(0, 3)
            .map((project) => ({
              ...profile,
              slug: owner.slug,
              demo: profile.demo === true,
              project,
              matchedTags: project.tags.filter((tag) => tags.includes(tag)),
            }));
        })
        .sort(
          (left, right) =>
            right.matchedTags.length - left.matchedTags.length ||
            left.slug.localeCompare(right.slug),
        )
        .slice(0, 24),
    );
  },

  async checkSchema() {
    return true;
  },
  async consumeRateWindow() {
    return true;
  },
};
