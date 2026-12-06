import { useEffect, useRef } from "react";
import type { SavedDraft } from "@/lib/browser/local-draft";
import type { TextKey } from "@/lib/browser/strings";
import type { useLocalEditor } from "@/lib/browser/use-local-editor";

export function LocalDraftStatus({
  status,
  conflict,
  ready,
  retry,
  resolve,
  t,
}: {
  status: ReturnType<typeof useLocalEditor>["status"];
  conflict?: SavedDraft;
  ready: boolean;
  retry: () => void;
  resolve: (openCopy: boolean) => void;
  t: (key: TextKey) => string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (conflict && ready) heading.current?.focus();
  }, [conflict, ready]);
  return (
    <>
      {(status === "blocked" || status === "unsaved") && (
        <div>
          <p className="error-text" role="alert">
            {t(status === "blocked" ? "storageBlocked" : "storageError")}
          </p>
          <button
            type="button"
            className="button secondary small"
            disabled={!ready}
            onClick={retry}
          >
            {t("retryStorage")}
          </button>
        </div>
      )}
      {conflict && (
        <section aria-labelledby="draft-conflict-heading">
          <h3 id="draft-conflict-heading" ref={heading} tabIndex={-1}>
            {t("draftConflict")}
          </h3>
          <p lang={conflict.language}>
            {conflict.profile.displayName ||
              conflict.projects[0]?.title ||
              t("localDraft")}
          </p>
          {status === "copyChanged" && (
            <p role="alert">{t("preservedChanged")}</p>
          )}
          <div className="row">
            <button
              type="button"
              className="button secondary small"
              disabled={!ready || status === "copyChanged"}
              onClick={() => resolve(true)}
            >
              {t("openPreserved")}
            </button>
            <button
              type="button"
              className="button secondary small"
              disabled={!ready}
              onClick={() => resolve(false)}
            >
              {t("loadCurrent")}
            </button>
          </div>
        </section>
      )}
      {status === "saved" && (
        <p className="muted" role="status">
          {t("draftSaved")}
        </p>
      )}
    </>
  );
}
