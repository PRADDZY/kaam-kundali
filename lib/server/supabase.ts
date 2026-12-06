import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { manifestSchema, projectSchema } from "@/lib/domain/publication";
import { z } from "zod";
import type { Database, PortfolioRow } from "./database-types";
import { HttpError, ownerNotFound, publicationConflict } from "./errors";
import { storageConfiguration } from "./runtime";
import type { Owner, Store } from "./types";

export const ownerColumns = "id,slug,current_version,state_revision,status";
const SUPABASE_REQUEST_TIMEOUT_MS = 8000;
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
  const timeout = AbortSignal.timeout(SUPABASE_REQUEST_TIMEOUT_MS);
  return fetch(input, {
    ...init,
    cache: "no-store",
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
};

let client: ReturnType<typeof createClient<Database>> | undefined;

export function database() {
  const { url, key } = storageConfiguration();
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
  if (result.error?.message === "KK_NOT_FOUND") throw ownerNotFound();
  if (result.error?.message === "KK_CONFLICT") throw publicationConflict();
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
  row: Pick<
    PortfolioRow,
    "id" | "slug" | "current_version" | "state_revision" | "status"
  >,
): Owner {
  return {
    id: row.id,
    slug: row.slug,
    version: row.current_version,
    stateRevision: row.state_revision,
    status: row.status,
  };
}

async function pruneStaleAssets(ownerId: string) {
  const { data: stale, error } = await database().rpc(
    "kk_mark_stale_assets_v2",
    {
      p_portfolio: ownerId,
    },
  );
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
        .select("version,manifest,created_at,kk_portfolios!inner(status)")
        .eq("portfolio_id", owner.id)
        .neq("kk_portfolios.status", "deleting")
        .order("version", { ascending: false })
        .limit(25),
    );
    return rows.map((row) => ({
      version: row.version,
      manifest: manifestSchema.parse(row.manifest),
      createdAt: row.created_at,
    }));
  },

  async ownerPublication(owner) {
    const row = requireResult(
      await database()
        .rpc("kk_owner_publication_v2", { p_portfolio: owner.id })
        .maybeSingle(),
      true,
    );
    if (!row) throw ownerNotFound();
    return {
      version: row.version,
      stateRevision: row.state_revision,
      status: row.status,
      manifest:
        row.manifest === null ? null : manifestSchema.parse(row.manifest),
    };
  },

  async readOwnerMedia(owner, assetId, expected) {
    const row = requireResult(
      await database()
        .rpc("kk_owner_media_v2", {
          p_portfolio: owner.id,
          p_asset: assetId,
          p_version: expected.version,
          p_state_revision: expected.stateRevision,
        })
        .maybeSingle(),
      true,
    );
    if (!row || row.status === "deleting") return null;
    if (
      row.version !== expected.version ||
      row.state_revision !== expected.stateRevision
    )
      throw publicationConflict();
    return row.storage_key
      ? requireResult(await bucket().download(row.storage_key))
      : null;
  },

  async stageAsset(ownerId, image, assetId = randomUUID()) {
    const reserve = () =>
      database()
        .rpc("kk_reserve_asset_v2", {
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
        await database().rpc("kk_finish_asset_v2", {
          p_portfolio: ownerId,
          p_asset: reservation.id,
        }),
      );
    }
    return reservation.id;
  },

  async publish(
    owner,
    { expectedVersion, expectedStateRevision, idempotencyKey, manifest },
  ) {
    const row = requireResult(
      await database()
        .rpc("kk_publish_v2", {
          p_portfolio: owner.id,
          p_expected: expectedVersion,
          p_expected_state_revision: expectedStateRevision,
          p_key: idempotencyKey,
          p_manifest: manifest,
        })
        .single(),
    );
    await pruneStaleAssets(owner.id);
    return ownerFromRow(row);
  },

  async withdraw(owner, expectedStateRevision) {
    const row = requireResult(
      await database()
        .rpc("kk_withdraw_v2", {
          p_portfolio: owner.id,
          p_expected_state_revision: expectedStateRevision,
        })
        .single(),
    );
    return ownerFromRow(row);
  },

  async deletePortfolio(owner, expectedStateRevision) {
    const hidden = requireResult(
      await database()
        .rpc("kk_begin_delete_v2", {
          p_portfolio: owner.id,
          p_expected_state_revision: expectedStateRevision,
        })
        .single(),
    );
    const pending = { deleted: false as const, owner: ownerFromRow(hidden) };
    const batchSize = 100;
    const assets = await database()
      .from("kk_assets")
      .select("id,storage_key,ready,purging,reserved_at")
      .eq("portfolio_id", owner.id)
      .order("id")
      .limit(batchSize + 1);
    if (assets.error) return pending;
    // Let uploads reserved before the deletion transition settle before removal.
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
      return pending;
    if (batch.length) {
      const removed = await bucket().remove(
        batch.map((asset) => asset.storage_key),
      );
      if (removed.error) return pending;
      const cleared = await database()
        .from("kk_assets")
        .delete()
        .eq("portfolio_id", owner.id)
        .in(
          "id",
          batch.map((asset) => asset.id),
        );
      if (cleared.error || assets.data.length > batchSize) return pending;
    }
    const deleted = await database().rpc("kk_finish_delete_v2", {
      p_portfolio: owner.id,
    });
    return deleted.data === true ? { deleted: true } : pending;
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
    return !error && (data?.version ?? 0) >= 2;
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
