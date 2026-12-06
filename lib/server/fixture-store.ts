import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { HttpError } from "./errors";
import type { Owner, PrivateVersion, Store } from "./types";

type FixtureState = {
  owners: Record<string, Owner & { recovery: string }>;
  sessions: Record<string, { ownerId: string; expiresAt: string }>;
  assets: Record<string, { ownerId: string; digest: string; bytes: string }>;
  versions: Record<
    string,
    (PrivateVersion & { key: string; expected: number })[]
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
  };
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
    return access((state) =>
      (state.versions[owner.id] ?? [])
        .slice(-25)
        .reverse()
        .map(({ version, manifest, createdAt }) => ({
          version,
          manifest,
          createdAt,
        })),
    );
  },

  async stageAsset(ownerId, image, assetId = randomUUID()) {
    return access((state) => {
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

  async publish(owner, { expectedVersion, idempotencyKey, manifest }) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (!current || current.status === "deleting")
        throw new HttpError(404, "Portfolio not found.", "OWNER_NOT_FOUND");
      const versions = (state.versions[owner.id] ??= []);
      const retry = versions.find((item) => item.key === idempotencyKey);
      if (
        retry &&
        retry.expected === expectedVersion &&
        JSON.stringify(retry.manifest) === JSON.stringify(manifest) &&
        current.status === "published" &&
        current.version === retry.version
      )
        return ownerSummary(current);
      if (retry || current.version !== expectedVersion) {
        throw new HttpError(
          409,
          "The published version changed. Refresh before publishing again.",
          "VERSION_CONFLICT",
        );
      }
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
      current.status = "published";
      versions.push({
        version: current.version,
        manifest,
        createdAt: new Date().toISOString(),
        key: idempotencyKey,
        expected: expectedVersion,
      });
      return ownerSummary(current);
    }, true);
  },

  async withdraw(owner) {
    return access((state) => {
      const current = state.owners[owner.id];
      if (current.status === "deleting") {
        throw new HttpError(404, "Portfolio not found.", "OWNER_NOT_FOUND");
      }
      current.status = "withdrawn";
      return ownerSummary(current);
    }, true);
  },

  async deletePortfolio(owner) {
    return access((state) => {
      for (const [key, session] of Object.entries(state.sessions))
        if (session.ownerId === owner.id) delete state.sessions[key];
      for (const [key, asset] of Object.entries(state.assets))
        if (asset.ownerId === owner.id) delete state.assets[key];
      delete state.versions[owner.id];
      delete state.owners[owner.id];
      return true;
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
    const publication = await fixtureStore.readPublication(slug);
    if (
      !publication?.projects.some((project) =>
        project.assetIds.includes(assetId),
      )
    )
      return null;
    const asset = access((state) => state.assets[assetId]);
    return asset
      ? new Blob([Uint8Array.from(Buffer.from(asset.bytes, "base64"))], {
          type: "image/webp",
        })
      : null;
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
