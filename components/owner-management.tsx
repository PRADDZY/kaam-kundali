import Image from "next/image";
import Link from "next/link";
import { useState, type RefObject } from "react";
import type { ApiError, OwnerState } from "@/lib/browser/api";
import type { SavedDraft } from "@/lib/browser/local-draft";
import { textFor, type TextKey } from "@/lib/browser/strings";
import type { useOwnerWorkspace } from "@/lib/browser/use-owner-workspace";
import type { Locale } from "@/lib/domain/catalog";
import { OwnerHistory } from "./owner-history";
import type { WorkspaceNavigation } from "./site-header";

type Session = Pick<
  ReturnType<typeof useOwnerWorkspace>,
  | "draft"
  | "ready"
  | "owner"
  | "sessionVerified"
  | "archives"
  | "unbound"
  | "legacy"
  | "reconcile"
>;
type ShareActions = {
  onNavigate: WorkspaceNavigation;
  isCurrent: (owner: OwnerState) => boolean;
  notify: (message: TextKey) => void;
};
function SharePortfolio({
  owner,
  locale,
  isCurrent,
  notify,
  onNavigate,
}: ShareActions & { owner: OwnerState; locale: Locale }) {
  const [qr, setQr] = useState("");
  const t = (key: TextKey) => textFor(locale, key);
  const publicHref = "/p/" + owner.slug;
  async function shareLink(action: "copy" | "share" | "qr") {
    const url = new URL(publicHref, window.location.origin).href;
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(url);
        if (isCurrent(owner)) notify("copied");
      } else if (action === "share" && navigator.share) {
        await navigator.share({ url });
      } else if (action === "qr") {
        if (qr) setQr("");
        else {
          const value = await (
            await import("qrcode")
          ).toDataURL(url, { width: 176, margin: 3 });
          if (isCurrent(owner)) setQr(value);
        }
      }
    } catch (error) {
      if (
        isCurrent(owner) &&
        !(error instanceof Error && error.name === "AbortError")
      )
        notify("requestError");
    }
  }

  return (
    <>
      <div className="row">
        <Link
          href={publicHref}
          prefetch={false}
          className="button primary"
          onNavigate={(event) => onNavigate(publicHref, event)}
        >
          {t("open")}
        </Link>
        <button
          type="button"
          className="button secondary"
          onClick={() => void shareLink("copy")}
        >
          {t("copy")}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => void shareLink("qr")}
        >
          {t(qr ? "hideQr" : "qr")}
        </button>
        {typeof navigator.share === "function" && (
          <button
            type="button"
            className="button secondary"
            onClick={() => void shareLink("share")}
          >
            {t("share")}
          </button>
        )}
      </div>
      {qr && (
        <Image src={qr} alt={t("qr")} width={176} height={176} unoptimized />
      )}
    </>
  );
}
export function OwnerManagement({
  workspace,
  ownerHeading,
  locale,
  code,
  hideCode,
  focusEditor,
  saving,
  working,
  removeFromView,
  restoreEditableDraft,
  refreshAfterConflict,
  chooseSavedDraft,
  openSavedDraft,
  recovery,
  setRecovery,
  recoverPortfolio,
  isCurrent,
  notify,
  onNavigate,
}: ShareActions & {
  workspace: Session;
  locale: Locale;
  ownerHeading: RefObject<HTMLHeadingElement | null>;
  code: { value: string; slug: string } | null;
  hideCode: () => void;
  focusEditor: () => void;
  working: boolean;
  saving: boolean;
  removeFromView: (remove: boolean) => void;
  restoreEditableDraft: () => void;
  refreshAfterConflict: (error: ApiError) => void;
  chooseSavedDraft: (draft: SavedDraft) => void;
  openSavedDraft: (draft: SavedDraft) => void;
  recovery: string;
  setRecovery: (code: string) => void;
  recoverPortfolio: (code: string) => void;
}) {
  const t = (key: TextKey) => textFor(locale, key);
  const { ready, owner } = workspace;
  return (
    <section className="work-section owner-panel">
      <h2 tabIndex={-1} ref={ownerHeading}>
        {t("manage")}
      </h2>
      {ready && code && code.slug === owner?.slug && (
        <div className="recovery-code">
          <p>{t("codeNote")}</p>
          <code>{code.value}</code>
          <button
            type="button"
            className="button secondary small"
            onClick={hideCode}
          >
            {t("codeDone")}
          </button>
        </div>
      )}
      {ready && (
        <p className="muted">
          {t("publicStatus")} ·{" "}
          {t(
            workspace.sessionVerified
              ? (owner?.status ?? "notPublished")
              : "statusUnavailable",
          )}
        </p>
      )}
      {ready && !workspace.sessionVerified && (
        <button
          type="button"
          className="button secondary"
          onClick={() => void workspace.reconcile()}
        >
          {t("refreshOwner")}
        </button>
      )}
      {ready && workspace.sessionVerified && owner && (
        <div>
          {owner.status === "published" && (
            <SharePortfolio
              key={"share-" + owner.slug + owner.stateRevision}
              owner={owner}
              locale={locale}
              isCurrent={isCurrent}
              notify={notify}
              onNavigate={onNavigate}
            />
          )}
          <div className="row owner-actions">
            {workspace.draft.photos.length > 0 && (
              <button
                type="button"
                className="link-button"
                onClick={focusEditor}
              >
                {t("edit")}
              </button>
            )}
            {owner.status === "published" && (
              <button
                type="button"
                className="link-button"
                disabled={saving}
                onClick={() => removeFromView(false)}
              >
                {t("withdraw")}
              </button>
            )}
            <button
              type="button"
              className="link-button"
              disabled={saving}
              onClick={() => removeFromView(true)}
            >
              {t(owner.status === "deleting" ? "retryDelete" : "delete")}
            </button>
          </div>
          {owner.status !== "deleting" && owner.version > 0 && (
            <div className="recover-form">
              <p className="muted">{t("restoreAvailable")}</p>
              <button
                type="button"
                className="button secondary"
                disabled={saving || working}
                onClick={restoreEditableDraft}
              >
                {t("restoreLatest")}
              </button>
            </div>
          )}
          {owner.status !== "deleting" && (
            <OwnerHistory
              key={owner.slug + owner.stateRevision}
              locale={locale}
              owner={owner}
              onConflict={refreshAfterConflict}
            />
          )}
        </div>
      )}
      {ready && (workspace.unbound || workspace.legacy) && (
        <div className="recover-form">
          <p className="muted">{t("separateDraft")}</p>
          <div className="row">
            {workspace.unbound && owner && (
              <button
                type="button"
                className="button secondary"
                disabled={
                  saving ||
                  working ||
                  !workspace.sessionVerified ||
                  owner.status === "deleting"
                }
                onClick={() =>
                  workspace.unbound && chooseSavedDraft(workspace.unbound)
                }
              >
                {t("useUnbound")}
              </button>
            )}
            {workspace.legacy && (
              <button
                type="button"
                className="button secondary"
                disabled={
                  saving ||
                  working ||
                  !workspace.sessionVerified ||
                  owner?.status === "deleting"
                }
                onClick={() =>
                  workspace.legacy && chooseSavedDraft(workspace.legacy)
                }
              >
                {t("useLegacy")}
              </button>
            )}
          </div>
        </div>
      )}
      {ready && workspace.archives.length > 0 && (
        <details className="owner-draft-archive recover-panel">
          <summary>{t("archivedDrafts")}</summary>
          <ul>
            {workspace.archives.map((saved, index) => (
              <li key={saved.draftId}>
                <button
                  type="button"
                  className="link-button"
                  disabled={saving || working}
                  onClick={() => openSavedDraft(saved)}
                >
                  {t("openArchivedDraft")} {index + 1} ·{" "}
                  <span lang={saved.language}>
                    {saved.profile.displayName ||
                      saved.projects[0]?.title ||
                      t("draft")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="recover-form">
        <summary>{t("recover")}</summary>
        <p className="muted">{t("recoverAccessNote")}</p>
        <form
          className="row"
          onSubmit={(event) => {
            event.preventDefault();
            recoverPortfolio(recovery);
          }}
        >
          <label>
            {t("codeLabel")}
            <input
              value={recovery}
              type="password"
              autoComplete="off"
              disabled={!ready || saving}
              maxLength={80}
              required
              onChange={(event) => setRecovery(event.target.value)}
            />
          </label>
          <button className="button secondary" disabled={!ready || saving}>
            {t("recover")}
          </button>
        </form>
      </details>
    </section>
  );
}
