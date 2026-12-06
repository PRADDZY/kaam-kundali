"use client";

import { useState } from "react";
import type { Locale } from "@/lib/domain/catalog";
import type { PublicationManifest } from "@/lib/domain/publication";
import { requestJson } from "@/lib/browser/api";
import { textFor } from "@/lib/browser/strings";

type HistoryItem = Pick<PublicationManifest, "displayName" | "projects">;

export function OwnerHistory({ locale }: { locale: Locale }) {
  const [versions, setVersions] = useState<
    { version: number; manifest: HistoryItem; createdAt: string }[] | null
  >(null);
  const [failed, setFailed] = useState(false);

  async function refresh() {
    setFailed(false);
    setVersions(null);
    try {
      const result = await requestJson<{
        versions: {
          version: number;
          manifest: HistoryItem;
          createdAt: string;
        }[];
      }>("/api/owner/history");
      setVersions(result.versions);
    } catch {
      setFailed(true);
    }
  }

  return (
    <details
      className="recover-form"
      onToggle={(event) => {
        if (event.currentTarget.open) void refresh();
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
