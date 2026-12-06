"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import Image from "next/image";
import { AI_MAX_BATCH, type Suggestion } from "@/lib/ai/contracts";
import { DEMO_IMAGE_URL, loadDemoPhotos, replayDemo } from "@/lib/ai/replay";
import { LOCALES, type Locale } from "@/lib/domain/catalog";
import type { PublicationManifest } from "@/lib/domain/publication";
import {
  applySuggestions,
  combineProjects,
  editProject,
  createDraft,
  groupPhoto,
  makeProject,
  markApproved,
  removeProject,
  repeatedIds,
  splitProject,
  updatePhoto,
  type DraftPhoto,
  type DraftState,
} from "@/lib/browser/draft";
import {
  adoptLegacyDraft,
  associateDraft,
  hasDraftContent,
  replaceDraft,
  restoreArchivedDraft,
} from "@/lib/browser/local-draft";
import {
  comparePublication,
  makeManifest,
  rememberPublishedAssets,
} from "@/lib/browser/publication-draft";
import { aiImage, importPhotos, type PhotoError } from "@/lib/browser/photos";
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
import { localeName, textFor, type TextKey } from "@/lib/browser/strings";
import { Header } from "./site-header";
import { PortfolioView } from "./portfolio-view";
import { PhotoTile, ProjectEditor } from "./project-editor";
import { OwnerHistory } from "./owner-history";

function freshDraft(source: DraftState, sample = false): DraftState {
  return {
    ...createDraft(source.portfolioSlug, sample ? "en" : source.language),
    revision: source.revision + 1,
    ...(sample
      ? {
          profile: {
            displayName: "Ramesh Patil",
            serviceArea: "Pune",
            contact: "",
          },
          demo: true,
        }
      : {}),
  };
}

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

type Preview = {
  proposal: PublicationManifest;
  final?: Awaited<ReturnType<typeof preparePublication>>;
  stagedAssetIds?: ReadonlyMap<string, string>;
  previousPublicManifest?: PublicationManifest;
};

export function Workspace() {
  const [locale, setLocale] = useLocale();
  const [code, setCode] = useState<{ value: string; slug: string } | null>(
    null,
  );
  const [recovery, setRecovery] = useState("");
  const [notice, setNotice] = useState<TextKey | null>(null);
  const [problems, setProblems] = useState<
    { name: string; error: PhotoError }[]
  >([]);
  const [failedAnalysis, setFailedAnalysis] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const [replacingPhotos, setReplacingPhotos] = useState(false);
  const [saving, setSaving] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [consented, setConsented] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [qr, setQr] = useState("");
  const run = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);
  const attempt = useRef<PublicationAttempt | null>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const ownerHeading = useRef<HTMLHeadingElement>(null);
  const t = (key: TextKey) => textFor(locale, key);
  const invalidateWork = useCallback(() => {
    run.current?.abort();
    run.current = null;
    operation.current?.abort();
    operation.current = null;
    attempt.current = null;
    setWorking(false);
    setReplacingPhotos(false);
    setSaving(false);
    setCanCancel(false);
    setPreview(null);
    setQr("");
    setProblems([]);
    setFailedAnalysis([]);
    setConsented(false);
  }, []);
  const workspace = useOwnerWorkspace(invalidateWork);
  const {
    draft,
    draftRef: currentDraft,
    owner,
    ownerRef,
    ready,
    storageFailed,
  } = workspace;

  function change(mutator: (source: DraftState) => DraftState) {
    const updated = mutator(currentDraft.current);
    if (updated === currentDraft.current) return;
    workspace.updateDraft(updated);
    setPreview(null);
  }

  useEffect(
    () => () => {
      run.current?.abort();
      operation.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (preview) previewHeading.current?.focus();
  }, [preview]);

  async function pickPhotos(files: File[], demo: boolean) {
    const previous = currentDraft.current;
    const replacing = demo || previous.demo;
    if (
      hasDraftContent(previous) &&
      replacing &&
      !window.confirm(t("replaceLocalDraft"))
    )
      return;
    const controller = new AbortController();
    run.current = controller;
    setWorking(true);
    setReplacingPhotos(replacing);
    setNotice(null);
    setProblems([]);
    setFailedAnalysis([]);
    try {
      const base = replacing ? freshDraft(previous, demo) : previous;
      const selected = demo ? await loadDemoPhotos(controller.signal) : files;
      const imported = await importPhotos(
        selected,
        base.photos.length,
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        currentDraft.current.draftId !== previous.draftId
      )
        return;
      setProblems(imported.problems);
      if (demo) {
        const replay = replayDemo(
          imported.photos.map((photo) => photo.sha256),
          imported.photos.map((photo) => photo.id),
        );
        if (!replay) throw new Error("Sample integrity check failed");
        const next = applySuggestions(
          { ...base, photos: imported.photos },
          base.revision,
          replay,
          "sample",
        );
        await replaceCurrentDraft(previous, next, controller.signal, true);
        window.requestAnimationFrame(() => workspaceHeading.current?.focus());
      } else if (imported.photos.length) {
        if (replacing) {
          await replaceCurrentDraft(
            previous,
            { ...base, photos: imported.photos },
            controller.signal,
          );
        } else {
          change((latest) => ({
            ...latest,
            photos: [...latest.photos, ...imported.photos],
            revision: latest.revision + 1,
          }));
        }
        window.requestAnimationFrame(() => workspaceHeading.current?.focus());
      }
    } catch {
      if (!controller.signal.aborted)
        setNotice(demo ? "sampleError" : "fileRead");
    } finally {
      if (run.current === controller) {
        setWorking(false);
        setReplacingPhotos(false);
        run.current = null;
      }
    }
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
      await replaceDraft(current, replacement);
      signal.throwIfAborted();
      workspace.updateDraft(replacement, true);
      void workspace.refreshArchives(replacement.portfolioSlug);
    }
    attempt.current = null;
    setPreview(null);
  }

  async function suggestProjects() {
    if (!consented) return;
    const source = currentDraft.current;
    const assigned = new Set(
      source.projects.flatMap((project) => project.photoIds),
    );
    const candidates = source.photos.filter(
      (photo) =>
        !photo.private && !photo.placementEdited && !assigned.has(photo.id),
    );
    if (!candidates.length) return;
    const controller = new AbortController();
    run.current = controller;
    setWorking(true);
    setNotice(null);
    setFailedAnalysis([]);
    const suggestions: Suggestion[] = [];
    const failedIds = new Set<string>();
    let incomplete = false;
    try {
      for (let start = 0; start < candidates.length; start += AI_MAX_BATCH) {
        if (
          controller.signal.aborted ||
          source.revision !== currentDraft.current.revision
        )
          break;
        const images = [];
        for (const photo of candidates.slice(start, start + AI_MAX_BATCH)) {
          try {
            images.push(await aiImage(photo));
          } catch {
            incomplete = true;
            failedIds.add(photo.id);
          }
        }
        if (!images.length || controller.signal.aborted) continue;
        const response = await postJson<{
          revision: number;
          photos: Suggestion[];
          failedIds?: string[];
        }>(
          "/api/ai/draft",
          {
            consent: true,
            locale: source.language,
            images,
            revision: source.revision,
          },
          controller.signal,
        );
        if (response.revision !== source.revision)
          throw new Error("Mismatched suggestions");
        incomplete ||= Boolean(response.failedIds?.length);
        response.failedIds?.forEach((id) => failedIds.add(id));
        suggestions.push(
          ...response.photos.map((photo) => ({
            ...photo,
            groupId: photo.groupId ? start + "-" + photo.groupId : null,
          })),
        );
      }
    } catch {
      incomplete = true;
      const completed = new Set(suggestions.map(({ id }) => id));
      candidates
        .filter(({ id }) => !completed.has(id))
        .forEach(({ id }) => failedIds.add(id));
    } finally {
      if (!controller.signal.aborted) {
        if (source.revision !== currentDraft.current.revision) {
          setNotice("stale");
        } else {
          if (suggestions.length)
            change((latest) =>
              applySuggestions(latest, source.revision, suggestions),
            );
          if (incomplete) setNotice("aiError");
          setFailedAnalysis(
            candidates
              .filter(({ id }) => failedIds.has(id))
              .map(({ name }) => name),
          );
        }
      }
      if (run.current === controller) {
        setWorking(false);
        run.current = null;
      }
    }
  }

  function onMove(photo: string, target: string) {
    change((source) => {
      if (target !== "new") return groupPhoto(source, photo, target || null);
      const project = makeProject();
      return groupPhoto(
        { ...source, projects: [...source.projects, project] },
        photo,
        project.id,
      );
    });
  }

  function onPhotoAction(
    photo: string,
    action: "private" | "restore" | "remove",
  ) {
    change((source) => updatePhoto(source, photo, action));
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
      if (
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
      setQr("");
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

  function recoverPortfolio() {
    void perform(async (signal) => {
      const recovered = await postJson<OwnerState>(
        "/api/owner",
        { action: "recover", code: recovery },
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
      setQr("");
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

  function chooseSavedDraft(candidate: DraftState) {
    if (hasDraftContent(draft) && !window.confirm(t("replaceLocalDraft")))
      return;
    void perform(async (signal) => {
      await workspace.persist();
      signal.throwIfAborted();
      if (owner) await associateDraft(candidate, owner.slug);
      else await adoptLegacyDraft(candidate);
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

  function openSavedDraft(id: string) {
    if (hasDraftContent(draft) && !window.confirm(t("replaceLocalDraft")))
      return;
    const current = currentDraft.current;
    void perform(async (signal) => {
      const archived = await restoreArchivedDraft(current, id);
      signal.throwIfAborted();
      workspace.updateDraft(archived, true);
      void workspace.refreshArchives(draft.portfolioSlug);
      setPreview(null);
      attempt.current = null;
      setNotice("draftOpened");
      window.requestAnimationFrame(() => workspaceHeading.current?.focus());
    });
  }

  const assigned = new Set(
    draft.projects.flatMap((project) => project.photoIds),
  );
  const unassigned = draft.photos.filter((photo) => !assigned.has(photo.id));
  const repeated = repeatedIds(draft.photos);
  const photoActions = { onMove, onPhotoAction };
  const publicHref = owner ? "/p/" + owner.slug : "";
  const canSuggest =
    unassigned.some((photo) => !photo.private && !photo.placementEdited) &&
    !draft.demo;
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
  const previewManifest = preview?.final?.manifest ?? preview?.proposal;

  async function shareLink(action: "copy" | "share" | "qr") {
    if (!owner || owner.status !== "published") return;
    const url = new URL(publicHref, window.location.origin).href;
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(url);
        if (sameOwnerState(owner, ownerRef.current)) setNotice("copied");
      } else if (action === "share" && navigator.share) {
        await navigator.share({ url });
      } else if (action === "qr") {
        if (qr) setQr("");
        else {
          const value = await (
            await import("qrcode")
          ).toDataURL(url, { width: 176, margin: 3 });
          if (sameOwnerState(owner, ownerRef.current)) setQr(value);
        }
      }
    } catch (error) {
      if (
        sameOwnerState(owner, ownerRef.current) &&
        !(error instanceof Error && error.name === "AbortError")
      )
        setNotice("requestError");
    }
  }

  const getFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length) void pickPhotos(files, false);
  };

  return (
    <>
      <Header locale={locale} location="workspace" onLocale={setLocale} />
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
                disabled={working || saving}
                onClick={() => {
                  if (!window.confirm(t("clearNote"))) return;
                  const source = currentDraft.current;
                  void perform(async (signal) => {
                    await replaceCurrentDraft(
                      source,
                      freshDraft(source),
                      signal,
                    );
                    setProblems([]);
                    setFailedAnalysis([]);
                  });
                }}
              >
                {t("clear")}
              </button>
            )}
          </div>
          {storageFailed && (
            <p className="error-text" role="alert">
              {t("storageError")}
            </p>
          )}
          <div className="announcements" role="status" aria-live="polite">
            {working
              ? t("working")
              : saving
                ? t("ownerWorking")
                : notice
                  ? t(notice)
                  : !ready
                    ? t("draftLoad")
                    : null}
          </div>
          {working && (
            <button
              type="button"
              className="button secondary small"
              onClick={() => run.current?.abort()}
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
              disabled={saving || replacingPhotos}
              className="workspace-fields"
            >
              {canSuggest && (
                <div className="suggestion-bar">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={consented}
                      disabled={working}
                      onChange={(event) => setConsented(event.target.checked)}
                    />
                    {t("aiConsent")}
                  </label>
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={!consented || working}
                    onClick={() => void suggestProjects()}
                  >
                    {t("aiAction")}
                  </button>
                </div>
              )}
              {draft.analysis === "live" && (
                <p className="muted">{t("liveSuggestions")}</p>
              )}
              {!draft.analysis && !draft.demo && (
                <p className="muted">{t("manualDraft")}</p>
              )}
              {unassigned.length > 0 && (
                <section className="work-section">
                  <h3>{t("other")}</h3>
                  <div className="photo-grid">
                    {unassigned.map((photo) => (
                      <PhotoTile
                        key={photo.id}
                        locale={locale}
                        photo={photo}
                        isDuplicate={repeated.has(photo.id)}
                        projects={draft.projects}
                        {...photoActions}
                      />
                    ))}
                  </div>
                </section>
              )}
              <section className="work-section">
                <div className="section-heading">
                  <div>
                    <h2>{t("projects")}</h2>
                    <p className="muted">{t("groupingTip")}</p>
                  </div>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() =>
                      change((source) => ({
                        ...source,
                        revision: source.revision + 1,
                        projects: [...source.projects, makeProject()],
                      }))
                    }
                  >
                    {t("addProject")}
                  </button>
                </div>
                {draft.projects.length === 0 && (
                  <p className="empty">{t("emptyProjects")}</p>
                )}
                {draft.projects.map((project) => (
                  <ProjectEditor
                    key={project.id}
                    locale={locale}
                    contentLanguage={draft.language}
                    demo={draft.analysis === "sample"}
                    project={project}
                    projects={draft.projects}
                    photos={project.photoIds
                      .map((id) =>
                        draft.photos.find((photo) => photo.id === id),
                      )
                      .filter((photo): photo is DraftPhoto => Boolean(photo))}
                    repeated={repeated}
                    {...photoActions}
                    onEdit={(id, value) =>
                      change((source) => editProject(source, id, value))
                    }
                    onApprove={(id) =>
                      change((source) => markApproved(source, id))
                    }
                    onRemove={(id) =>
                      change((source) => removeProject(source, id))
                    }
                    onCombine={(source, target) =>
                      change((value) => combineProjects(value, source, target))
                    }
                    onSplit={(ids) =>
                      change((source) => splitProject(source, ids))
                    }
                  />
                ))}
              </section>
              <section className="work-section">
                <h2>{t("preview")}</h2>
                <div className="form-grid">
                  {(["displayName", "serviceArea", "contact"] as const)
                    .filter((field) => !draft.demo || field !== "contact")
                    .map((field) => (
                      <label
                        key={field}
                        className={field === "contact" ? "wide" : undefined}
                      >
                        {t(field)}
                        <input
                          value={draft.profile[field]}
                          lang={draft.language}
                          maxLength={
                            { contact: 24, displayName: 80, serviceArea: 100 }[
                              field
                            ]
                          }
                          type={field === "contact" ? "tel" : "text"}
                          onChange={(event) => {
                            const value = event.currentTarget.value;
                            change((source) => ({
                              ...source,
                              profile: { ...source.profile, [field]: value },
                              revision: source.revision + 1,
                            }));
                          }}
                        />
                      </label>
                    ))}
                  <label>
                    {t("contentLanguage")}
                    <select
                      value={draft.language}
                      onChange={(event) => {
                        const language = event.target.value as Locale;
                        change((source) => ({
                          ...source,
                          language,
                          revision: source.revision + 1,
                        }));
                      }}
                    >
                      {LOCALES.map((option) => (
                        <option key={option} lang={option} value={option}>
                          {localeName[option]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!preview && (
                  <button
                    ref={reviewButton}
                    type="button"
                    className="button primary"
                    disabled={working || owner?.status === "deleting"}
                    onClick={() => {
                      const manifest = makeManifest(draft);
                      if (manifest) {
                        setNotice(null);
                        setPreview({ proposal: manifest });
                      } else {
                        setNotice("previewError");
                      }
                    }}
                  >
                    {t("preview")}
                  </button>
                )}
                {preview && previewManifest && (
                  <section
                    className="publish-preview"
                    aria-labelledby="preview-title"
                  >
                    <div className="section-heading">
                      <h3 id="preview-title" ref={previewHeading} tabIndex={-1}>
                        {t(
                          preview.final ? "finalPreviewLabel" : "previewLabel",
                        )}
                      </h3>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => {
                          setPreview(null);
                          window.requestAnimationFrame(() =>
                            reviewButton.current?.focus(),
                          );
                        }}
                      >
                        {t("edit")}
                      </button>
                    </div>
                    {preview.final?.changed && (
                      <div className="warning-text" role="status">
                        {preview.final.photoCountChanged && (
                          <p>{t("combinedFinalPhotos")}</p>
                        )}
                        {preview.final.collapsedProjectIds.length > 0 && (
                          <p>
                            {t("collapsedComparison")}{" "}
                            {previewManifest.projects
                              .filter(({ id }) =>
                                preview.final?.collapsedProjectIds.includes(id),
                              )
                              .map(({ title }) => title)
                              .join(", ")}
                          </p>
                        )}
                      </div>
                    )}
                    {!changes.comparisonAvailable &&
                      owner?.status === "published" && (
                        <p className="warning-text">
                          {t("comparisonUnavailable")}
                        </p>
                      )}
                    {(changes.removedProjects.length > 0 ||
                      changes.removedPhotos.length > 0 ||
                      changes.contactChanged) && (
                      <div className="warning-text">
                        <h4>{t("publicationOmissions")}</h4>
                        <ul>
                          {changes.removedProjects.map(({ id, title }) => (
                            <li key={id}>
                              {t("omittedProject")}{" "}
                              <span lang={publicManifest?.language}>
                                {title}
                              </span>
                            </li>
                          ))}
                          {changes.removedPhotos.map(
                            ({ projectId, title, assetIds }) => (
                              <li key={projectId + "-photos"}>
                                {assetIds.length} {t("omittedPhotos")}{" "}
                                <span lang={publicManifest?.language}>
                                  {title}
                                </span>
                              </li>
                            ),
                          )}
                          {changes.contactChanged && (
                            <li>{t("changedContact")}</li>
                          )}
                        </ul>
                      </div>
                    )}
                    <PortfolioView
                      {...previewManifest}
                      demo={Boolean(previewManifest.demo)}
                      preview
                      imageUrl={(id) =>
                        draft.photos.find(
                          (photo) =>
                            photo.id ===
                            (preview.final?.previewAssetIds.get(id) ?? id),
                        )?.preview ?? ""
                      }
                    />
                    <p>{t(preview.final ? "publishNote" : "stagePrivately")}</p>
                    {(notice === "requestError" || notice === "retryOwner") && (
                      <p className="error-text">{t(notice)}</p>
                    )}
                    <div className="row">
                      <button
                        type="button"
                        className="button primary"
                        disabled={working}
                        onClick={
                          preview.final?.collapsedProjectIds.length
                            ? resumeProjectReview
                            : preview.final
                              ? publishPortfolio
                              : prepareFinalPreview
                        }
                      >
                        {t(
                          preview.final?.collapsedProjectIds.length
                            ? "reviewAffected"
                            : preview.final
                              ? "publish"
                              : "preparePreview",
                        )}
                      </button>
                    </div>
                  </section>
                )}
              </section>
            </fieldset>
          )}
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
                  onClick={() => setCode(null)}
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
                  <>
                    <div className="row">
                      <a href={publicHref} className="button primary">
                        {t("open")}
                      </a>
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
                      {ready && typeof navigator.share === "function" && (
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
                      <Image
                        src={qr}
                        alt={t("qr")}
                        width={176}
                        height={176}
                        unoptimized
                      />
                    )}
                  </>
                )}
                <div className="row owner-actions">
                  {draft.photos.length > 0 && (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => workspaceHeading.current?.focus()}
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
                        onClick={() => openSavedDraft(saved.draftId)}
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
                  void recoverPortfolio();
                }}
              >
                <label>
                  {t("codeLabel")}
                  <input
                    value={recovery}
                    type="password"
                    autoComplete="off"
                    maxLength={80}
                    required
                    onChange={(event) => setRecovery(event.target.value)}
                  />
                </label>
                <button
                  className="button secondary"
                  disabled={!ready || saving}
                >
                  {t("recover")}
                </button>
              </form>
            </details>
          </section>
        </div>
      </main>
    </>
  );
}
