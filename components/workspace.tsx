"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
} from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { DEMO_IMAGE_URL } from "@/lib/ai/replay";
import { type Locale } from "@/lib/domain/catalog";
import type { DraftState } from "@/lib/browser/draft";
import {
  DraftSourceChanged,
  adoptLegacyDraft,
  associateDraft,
  hasDraftContent,
  replaceDraft,
  restoreArchivedDraft,
  type SavedDraft,
} from "@/lib/browser/local-draft";
import {
  comparePublication,
  rememberPublishedAssets,
} from "@/lib/browser/publication-draft";
import { freshDraft, usePhotoWork } from "@/lib/browser/use-photo-work";
import {
  ApiError,
  getPublication,
  postJson,
  postOwnerJson,
  preferredLocale,
  rememberLocale,
  type OwnerState,
} from "@/lib/browser/api";
import {
  announceOwnerChange,
  sameOwnerState,
  useOwnerWorkspace,
} from "@/lib/browser/use-owner-workspace";
import {
  createPublicationAttempt,
  matchesPublicationAttempt,
  preparePublication,
  restorePublication,
  reviewCollapsedComparisons,
  submitPublication,
  type PublicationAttempt,
} from "@/lib/browser/workspace-publication";
import { textFor, type TextKey } from "@/lib/browser/strings";
import { LocalDraftStatus } from "./local-draft-status";
import { Header, type WorkspaceNavigation } from "./site-header";
import { PublicationReview, type Preview } from "./publication-review";
import { DraftEditor } from "./draft-editor";
import { OwnerManagement } from "./owner-management";

function useLocale() {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    const initial = preferredLocale();
    queueMicrotask(() => setLocale(initial));
    rememberLocale(initial);
  }, []);
  return [
    locale,
    (next: Locale) => {
      rememberLocale(next);
      setLocale(next);
    },
  ] as const;
}

export function Workspace() {
  const router = useRouter();
  const [leaving, startNavigation] = useTransition();
  const [locale, setLocale] = useLocale();
  const [code, setCode] = useState<{ value: string; slug: string } | null>(
    null,
  );
  const [recovery, setRecovery] = useState("");
  const [notice, setNotice] = useState<TextKey | null>(null);
  const photoWork = usePhotoWork(setNotice);
  const {
    working,
    replacingPhotos,
    problems,
    failedAnalysis,
    reset: resetPhotoWork,
  } = photoWork;
  const [saving, setSaving] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const operation = useRef<AbortController | null>(null);
  const attempt = useRef<PublicationAttempt | null>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const ownerHeading = useRef<HTMLHeadingElement>(null);
  const t = (key: TextKey) => textFor(locale, key);
  const invalidateWork = useCallback(() => {
    resetPhotoWork();
    operation.current?.abort();
    operation.current = null;
    attempt.current = null;
    setSaving(false);
    setCanCancel(false);
    setPreview(null);
  }, [resetPhotoWork]);
  const workspace = useOwnerWorkspace(invalidateWork);
  const {
    draft,
    draftRef: currentDraft,
    owner,
    ownerRef,
    ready: hydrated,
    storageFailed,
  } = workspace;
  const ready = hydrated && !workspace.conflict;

  const navigateAfterSave: WorkspaceNavigation = (href, event) => {
    event.preventDefault();
    if (workspace.conflict || leaving) return;
    startNavigation(async () => {
      if (await workspace.prepareToLeave()) router.push(href);
    });
  };

  function change(mutator: (source: DraftState) => DraftState) {
    const updated = mutator(currentDraft.current);
    if (updated === currentDraft.current) return;
    workspace.updateDraft(updated);
    setPreview(null);
  }

  useEffect(
    () => () => {
      operation.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (preview) previewHeading.current?.focus();
  }, [preview]);

  const photoEditor = { read: () => currentDraft.current, change };
  function pickPhotos(files: File[], demo: boolean) {
    return photoWork.pickPhotos(files, demo, {
      ...photoEditor,
      replace: replaceCurrentDraft,
      confirmReplacement: () => window.confirm(t("replaceLocalDraft")),
      focus: () =>
        window.requestAnimationFrame(() => workspaceHeading.current?.focus()),
    });
  }

  async function replaceCurrentDraft(
    current: DraftState,
    replacement: DraftState,
    signal: AbortSignal,
    allowTemporary = false,
  ) {
    signal.throwIfAborted();
    if (currentDraft.current !== current)
      throw new Error("The active draft changed");
    if (allowTemporary && storageFailed && !hasDraftContent(current)) {
      workspace.updateDraft(replacement);
    } else {
      await workspace.transition(
        current,
        (checkpoint) => replaceDraft(checkpoint, replacement),
        signal,
      );
      signal.throwIfAborted();
      void workspace.refreshArchives(replacement.portfolioSlug);
    }
    attempt.current = null;
    setPreview(null);
  }

  function refreshAfterConflict(error: ApiError) {
    const contextChanged =
      error.code === "OWNER_CONTEXT_CONFLICT" ||
      error.code === "OWNER_NOT_FOUND";
    setNotice(contextChanged ? "ownerContextChanged" : "retryOwner");
    void workspace
      .reconcile(undefined, contextChanged ? undefined : ownerRef.current?.slug)
      .then(() =>
        window.requestAnimationFrame(() => ownerHeading.current?.focus()),
      );
  }

  async function perform(
    task: (signal: AbortSignal) => Promise<void>,
    failure: TextKey = "requestError",
  ) {
    if (!ready || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setSaving(true);
    setNotice(null);
    try {
      await task(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof DraftSourceChanged) {
        await workspace.reconcile();
        setNotice("stale");
      } else if (
        error instanceof ApiError &&
        (error.status === 409 || error.code === "OWNER_NOT_FOUND")
      ) {
        refreshAfterConflict(error);
      } else {
        setNotice(failure);
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setSaving(false);
        setCanCancel(false);
      }
    }
  }

  function cancelPrivateWork() {
    operation.current?.abort();
    operation.current = null;
    setSaving(false);
    setCanCancel(false);
    setPreview(null);
    setNotice("privateWorkCanceled");
    window.requestAnimationFrame(() =>
      (reviewButton.current ?? workspaceHeading.current)?.focus(),
    );
  }

  function prepareFinalPreview() {
    if (!preview || preview.final) return;
    const proposal = preview.proposal;
    void perform(async (signal) => {
      if (!workspace.sessionVerified) {
        if (await workspace.reconcile()) setNotice("retryOwner");
        return;
      }
      if (!(await workspace.persist(true))) return;
      signal.throwIfAborted();
      let source = currentDraft.current;
      let identity = ownerRef.current;
      if (!identity) {
        const unbound = source;
        const { code: recoveryCode, ...created } = await postJson<OwnerState>(
          "/api/owner",
          { action: "create" },
          signal,
        );
        signal.throwIfAborted();
        announceOwnerChange();
        identity = created;
        workspace.setOwner(created);
        if (recoveryCode) setCode({ value: recoveryCode, slug: created.slug });
        source = await workspace.bindNewOwner(created, unbound, signal);
        if (
          source.draftId !== unbound.draftId ||
          source.revision !== unbound.revision + 1
        ) {
          setPreview(null);
          setNotice("stale");
          return;
        }
      }
      if (identity.slug !== source.portfolioSlug) {
        refreshAfterConflict(new ApiError(409, "OWNER_CONTEXT_CONFLICT"));
        return;
      }
      const existing = attempt.current;
      const next =
        existing && matchesPublicationAttempt(existing, source, identity)
          ? existing
          : createPublicationAttempt(
              source,
              identity,
              proposal,
              existing ?? undefined,
            );
      attempt.current = next;
      setCanCancel(true);
      let latest = workspace.publication?.manifest;
      if (latest === undefined && identity.version > 0) {
        try {
          const snapshot = await getPublication(identity.slug, signal);
          if (
            snapshot.version !== identity.version ||
            snapshot.stateRevision !== identity.stateRevision
          )
            throw new ApiError(409, "VERSION_CONFLICT");
          latest = snapshot.manifest;
        } catch (error) {
          if (
            signal.aborted ||
            (error instanceof ApiError &&
              (error.status === 409 || error.code === "OWNER_NOT_FOUND"))
          )
            throw error;
        }
      }
      const final = await preparePublication(next, source, latest, signal);
      if (
        signal.aborted ||
        !matchesPublicationAttempt(next, currentDraft.current, ownerRef.current)
      )
        return;
      if (final.collapsedProjectIds.length) {
        workspace.updateDraft(
          reviewCollapsedComparisons(source, final.collapsedProjectIds),
        );
      }
      setPreview({
        proposal: next.proposal,
        final,
        stagedAssetIds: new Map(next.staged),
        previousPublicManifest:
          identity.status === "published" ? (latest ?? undefined) : undefined,
      });
    });
  }

  function publishPortfolio() {
    const staged = attempt.current;
    const final = preview?.final;
    if (
      !staged ||
      !final ||
      final.collapsedProjectIds.length ||
      !matchesPublicationAttempt(staged, currentDraft.current, ownerRef.current)
    )
      return;
    void perform(async (signal) => {
      if (!(await workspace.persist(true))) return;
      signal.throwIfAborted();
      const result = await submitPublication(staged, final.manifest, signal);
      if (
        signal.aborted ||
        !matchesPublicationAttempt(
          staged,
          currentDraft.current,
          ownerRef.current,
        )
      )
        return;
      if (result.slug !== staged.owner.slug)
        throw new ApiError(409, "OWNER_CONTEXT_CONFLICT");
      workspace.updateDraft(
        rememberPublishedAssets(currentDraft.current, staged.staged),
      );
      workspace.setOwner(result);
      announceOwnerChange();
      setPreview(null);
      setNotice("published");
      attempt.current = null;
      window.requestAnimationFrame(() => ownerHeading.current?.focus());
    });
  }

  function resumeProjectReview() {
    const first = preview?.final?.collapsedProjectIds[0];
    setPreview(null);
    window.requestAnimationFrame(() => {
      (first
        ? document.getElementById("draft-project-" + first)
        : reviewButton.current
      )?.focus();
    });
  }

  function recoverPortfolio(recoveryCode: string) {
    void perform(async (signal) => {
      if (!(await workspace.prepareToLeave())) return;
      signal.throwIfAborted();
      const recovered = await postJson<OwnerState>(
        "/api/owner",
        { action: "recover", code: recoveryCode },
        signal,
      );
      signal.throwIfAborted();
      announceOwnerChange();
      setRecovery("");
      setCode(null);
      if (await workspace.reconcile(recovered)) {
        setNotice("accessRecovered");
        window.requestAnimationFrame(() => ownerHeading.current?.focus());
      }
    }, "recoveryFailed");
  }

  function removeFromView(remove: boolean) {
    if (!owner || !window.confirm(t(remove ? "deleteNote" : "withdrawNote")))
      return;
    const source = currentDraft.current;
    void perform(async (signal) => {
      if (remove && !(await workspace.prepareToLeave())) return;
      signal.throwIfAborted();
      const result = await postOwnerJson<
        (OwnerState & { deletionPending?: true }) | { deleted: true }
      >(
        remove ? "/api/delete" : "/api/withdraw",
        owner.slug,
        { expectedStateRevision: owner.stateRevision },
        signal,
      );
      if (
        signal.aborted ||
        !sameOwnerState(owner, ownerRef.current) ||
        currentDraft.current.draftId !== source.draftId ||
        currentDraft.current.revision !== source.revision
      )
        return;
      if (!("deleted" in result) && result.slug !== owner.slug)
        throw new ApiError(409, "OWNER_CONTEXT_CONFLICT");
      setPreview(null);
      attempt.current = null;
      announceOwnerChange();
      if ("deleted" in result) {
        setCode(null);
        await workspace.reconcile(null);
      } else {
        workspace.setOwner(result);
      }
    });
  }

  function chooseSavedDraft(candidate: SavedDraft) {
    if (hasDraftContent(draft) && !window.confirm(t("replaceLocalDraft")))
      return;
    void perform(async (signal) => {
      await workspace.transition(
        currentDraft.current,
        (checkpoint) =>
          owner
            ? associateDraft(candidate, owner.slug, checkpoint)
            : adoptLegacyDraft(checkpoint, candidate),
        signal,
      );
      signal.throwIfAborted();
      const next = await workspace.readSelection(owner?.slug ?? null);
      signal.throwIfAborted();
      workspace.applySelection(next);
      void workspace.refreshArchives(owner?.slug ?? null);
      setPreview(null);
      attempt.current = null;
      setNotice("draftOpened");
      window.requestAnimationFrame(() => workspaceHeading.current?.focus());
    });
  }

  function restoreEditableDraft() {
    if (!owner || owner.status === "deleting" || owner.version === 0) return;
    if (hasDraftContent(draft) && !window.confirm(t("replaceLocalDraft")))
      return;
    const current = currentDraft.current;
    void perform(async (signal) => {
      setCanCancel(true);
      const restored = await restorePublication(owner, signal);
      signal.throwIfAborted();
      if (
        !sameOwnerState(owner, ownerRef.current) ||
        currentDraft.current !== current
      )
        return;
      setCanCancel(false);
      await replaceCurrentDraft(current, restored, signal);
      setNotice("restoredDraft");
      window.requestAnimationFrame(() => workspaceHeading.current?.focus());
    }, "restoreFailed");
  }

  function openSavedDraft(candidate: SavedDraft) {
    if (hasDraftContent(draft) && !window.confirm(t("replaceLocalDraft")))
      return;
    const current = currentDraft.current;
    void perform(async (signal) => {
      await workspace.transition(
        current,
        (checkpoint) => restoreArchivedDraft(checkpoint, candidate),
        signal,
      );
      signal.throwIfAborted();
      void workspace.refreshArchives(draft.portfolioSlug);
      setPreview(null);
      attempt.current = null;
      setNotice("draftOpened");
      window.requestAnimationFrame(() => workspaceHeading.current?.focus());
    });
  }

  const publicManifest =
    owner?.status === "published"
      ? (workspace.publication?.manifest ?? preview?.previousPublicManifest)
      : workspace.sessionVerified
        ? null
        : undefined;
  const changes = comparePublication(
    draft,
    publicManifest,
    preview?.proposal,
    preview?.stagedAssetIds,
  );
  const draftChanges = preview
    ? comparePublication(draft, publicManifest)
    : changes;

  const getFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length) void pickPhotos(files, false);
  };

  return (
    <>
      <Header
        locale={locale}
        location="workspace"
        onLocale={setLocale}
        onNavigate={navigateAfterSave}
      />
      <main id="main-content" className="container">
        <section className="hero">
          <div className="hero-copy">
            <h1>{t("headline")}</h1>
            <p>{t("intro")}</p>
            <div className="row hero-actions">
              <label
                className={
                  "button primary file-button" +
                  (!ready || working || saving ? " disabled" : "")
                }
              >
                {t("choose")}
                <input
                  className="sr-only"
                  type="file"
                  multiple
                  lang={locale}
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  onChange={getFiles}
                  disabled={!ready || working || saving}
                />
              </label>
              <button
                type="button"
                className="button secondary"
                disabled={!ready || working || saving}
                onClick={() => void pickPhotos([], true)}
              >
                {t("sample")}
              </button>
            </div>
            <p className="muted limit-text">{t("limits")}</p>
          </div>
          <figure className="hero-photo">
            <Image
              src={DEMO_IMAGE_URL}
              alt=""
              width={640}
              height={472}
              priority
              unoptimized
            />
            <figcaption>{t("sampleNote")}</figcaption>
          </figure>
        </section>
        <div className="workspace-panel">
          <div className="workspace-top">
            <div>
              <h2 tabIndex={-1} ref={workspaceHeading}>
                {t("library")}
              </h2>
              <p className="muted">
                {t(
                  draft.analysis === "sample"
                    ? "sampleReplay"
                    : draft.demo
                      ? "demo"
                      : "localDraft",
                )}
              </p>
              {ready && workspace.hasSavedDraft && (
                <p className="muted">
                  {draftChanges.readyProjects} {t("projectsReady")} ·{" "}
                  {draftChanges.reviewProjects} {t("projectsNeedReview")}
                </p>
              )}
              {ready &&
                workspace.hasSavedDraft &&
                draftChanges.hasUnpublishedChanges && (
                  <p className="warning-text">
                    {t("unpublishedChanges")}{" "}
                    {owner?.status === "published" && t("publishedUnchanged")}
                  </p>
                )}
            </div>
            {hasDraftContent(draft) && (
              <button
                type="button"
                className="button secondary small"
                disabled={!ready || working || saving}
                onClick={() => {
                  if (!window.confirm(t("clearNote"))) return;
                  const source = currentDraft.current;
                  void perform(async (signal) => {
                    await replaceCurrentDraft(
                      source,
                      freshDraft(source),
                      signal,
                    );
                    resetPhotoWork();
                  });
                }}
              >
                {t("clear")}
              </button>
            )}
          </div>
          <LocalDraftStatus
            ready={hydrated}
            status={workspace.status}
            conflict={workspace.conflict}
            t={t}
            retry={() => void workspace.reconcile()}
            resolve={async (restore) => {
              if (!hydrated) return;
              if (await workspace.resolveConflict(restore)) {
                await workspace.reconcile();
                window.requestAnimationFrame(() =>
                  workspaceHeading.current?.focus(),
                );
              }
            }}
          />
          <div className="announcements" role="status" aria-live="polite">
            {working
              ? t("working")
              : saving
                ? t("ownerWorking")
                : notice
                  ? t(notice)
                  : !hydrated
                    ? t("draftLoad")
                    : null}
          </div>
          {working && (
            <button
              type="button"
              className="button secondary small"
              onClick={photoWork.cancel}
            >
              {t("cancel")}
            </button>
          )}
          {saving && canCancel && (
            <button
              type="button"
              className="button secondary small"
              onClick={cancelPrivateWork}
            >
              {t("cancel")}
            </button>
          )}
          {problems.length > 0 && (
            <ul className="error-text" aria-label={t("fileRead")}>
              {problems.map((problem, index) => (
                <li key={problem.name + index}>
                  {problem.name} · {t(problem.error)}
                </li>
              ))}
            </ul>
          )}
          {failedAnalysis.length > 0 && (
            <ul className="muted">
              {failedAnalysis.map((name, index) => (
                <li key={name + index}>
                  {name} · {t("aiPhotoError")}
                </li>
              ))}
            </ul>
          )}
          {ready && draft.photos.length === 0 && (
            <div className="empty">
              {owner && !workspace.hasSavedDraft && (
                <p>{t("noEditableDraft")}</p>
              )}
              <p>{t("emptyPhotos")}</p>
              <p className="muted">{t("guide")}</p>
            </div>
          )}
          {ready && (draft.photos.length > 0 || draft.projects.length > 0) && (
            <fieldset
              disabled={saving || replacingPhotos || leaving}
              aria-busy={saving || replacingPhotos || leaving}
              className="workspace-fields"
            >
              <DraftEditor
                key={draft.draftId}
                draft={draft}
                locale={locale}
                change={change}
                working={working}
                consented={photoWork.hasConsent(draft)}
                setConsent={(allowed) =>
                  photoWork.setConsent(allowed, currentDraft.current)
                }
                suggestProjects={() =>
                  void photoWork.suggestProjects({
                    ...photoEditor,
                    readOwner: () => ownerRef.current,
                    verifyCheckpoint: () => workspace.persist(true),
                  })
                }
              />
              <PublicationReview
                key={draft.draftId + "-review"}
                draft={draft}
                locale={locale}
                owner={owner}
                preview={preview}
                changes={changes}
                publicManifest={publicManifest}
                working={working}
                notice={notice}
                change={change}
                openPreview={(proposal) => {
                  setNotice(null);
                  setPreview({ proposal });
                }}
                closePreview={() => setPreview(null)}
                resumeProjectReview={resumeProjectReview}
                publishPortfolio={publishPortfolio}
                prepareFinalPreview={prepareFinalPreview}
                reviewButton={reviewButton}
                previewHeading={previewHeading}
              />
            </fieldset>
          )}
          <OwnerManagement
            workspace={workspace}
            ownerHeading={ownerHeading}
            locale={locale}
            code={code}
            hideCode={() => setCode(null)}
            focusEditor={() => workspaceHeading.current?.focus()}
            working={working}
            saving={saving}
            removeFromView={removeFromView}
            restoreEditableDraft={restoreEditableDraft}
            refreshAfterConflict={refreshAfterConflict}
            chooseSavedDraft={chooseSavedDraft}
            openSavedDraft={openSavedDraft}
            recovery={recovery}
            setRecovery={setRecovery}
            recoverPortfolio={recoverPortfolio}
            isCurrent={(candidate) =>
              sameOwnerState(candidate, ownerRef.current)
            }
            notify={setNotice}
            onNavigate={navigateAfterSave}
          />
        </div>
      </main>
    </>
  );
}
