"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/domain/catalog";
import type { PublicationManifest } from "@/lib/domain/publication";
import { ApiError, requestOwnerJson, type OwnerState } from "@/lib/browser/api";
import { textFor } from "@/lib/browser/strings";

type HistoryItem = Pick<PublicationManifest, "displayName" | "projects">;

export function OwnerHistory({
  locale,
  owner,
  onConflict,
}: {
  locale: Locale;
  owner: OwnerState;
  onConflict: (error: ApiError) => void;
}) {
  const [versions, setVersions] = useState<
    { version: number; manifest: HistoryItem; createdAt: string }[] | null
  >(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  async function refresh() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setFailed(false);
    setVersions(null);
    try {
      const result = await requestOwnerJson<{
        versions: {
          version: number;
          manifest: HistoryItem;
          createdAt: string;
        }[];
      }>("/api/owner/history", owner.slug, { signal: controller.signal });
      if (!controller.signal.aborted) setVersions(result.versions);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (
        error instanceof ApiError &&
        (error.status === 409 || error.code === "OWNER_NOT_FOUND")
      ) {
        onConflict(error);
      } else {
        setFailed(true);
      }
    }
  }

  return (
    <details
      className="owner-history recover-panel"
      onToggle={(event) => {
        if (event.currentTarget.open) void refresh();
        else pending.current?.abort();
      }}
    >
      <summary>{textFor(locale, "history")}</summary>
      {failed && <p role="status">{textFor(locale, "requestError")}</p>}
      {versions?.length === 0 && <p>{textFor(locale, "emptyHistory")}</p>}
      {versions && versions.length > 0 && (
        <ul>
          {versions.map(({ version, manifest, createdAt }) => (
            <li key={version}>
              <time dateTime={createdAt}>
                {new Date(createdAt).toLocaleDateString(locale)}
              </time>{" "}
              · {manifest.displayName} ·{" "}
              {manifest.projects.map((project) => project.title).join(", ")}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
