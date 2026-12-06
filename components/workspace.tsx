"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { AI_MAX_BATCH, type Suggestion } from "@/lib/ai/contracts";
import { DEMO_IMAGE_URL, loadDemoPhotos, replayDemo } from "@/lib/ai/replay";
import type { Locale } from "@/lib/domain/catalog";
import {
  manifestSchema,
  type PublicationManifest,
  type PublicProject,
} from "@/lib/domain/publication";
import {
  applySuggestions,
  combineProjects,
  editProject,
  emptyDraft,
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
import { loadDraft, saveDraft } from "@/lib/browser/local-draft";
import {
  aiImage,
  importPhotos,
  publicationImage,
  type PhotoError,
} from "@/lib/browser/photos";
import {
  ApiError,
  postJson,
  preferredLocale,
  rememberLocale,
  requestJson,
  type OwnerState,
} from "@/lib/browser/api";
import { textFor, type TextKey } from "@/lib/browser/strings";
import { Header } from "./site-header";
import { PortfolioView } from "./portfolio-view";
import { PhotoTile, ProjectEditor } from "./project-editor";
import { OwnerHistory } from "./owner-history";

function makeManifest(
  draft: DraftState,
  language: Locale,
): PublicationManifest | null {
  const displayName = draft.profile.displayName.trim();
  const serviceArea = draft.profile.serviceArea.trim();
  const enteredContact = draft.profile.contact.replace(/[ ()-]/g, "");
  const contact =
    !draft.demo && enteredContact
      ? "+" + enteredContact.replace(/^\+/, "")
      : null;
  const canonical = new Map<string, string>();
  const byPhoto = new Map(draft.photos.map((photo) => [photo.id, photo]));
  const projects = draft.projects
    .filter((project) => project.approved && project.role)
    .map((project) => {
      for (const id of project.publicIds) {
        const photo = byPhoto.get(id);
        if (photo && !canonical.has(photo.sha256))
          canonical.set(photo.sha256, id);
      }
      const photoId = (id: string) => {
        const photo = byPhoto.get(id);
        return photo ? (canonical.get(photo.sha256) ?? id) : id;
      };
      const before = project.before ? photoId(project.before) : "";
      const after = project.after ? photoId(project.after) : "";
      return {
        id: project.id,
        title: project.title.trim(),
        description: project.description.trim(),
        role: project.role as PublicProject["role"],
        category: project.category,
        tags: project.tags,
        assetIds: [...new Set(project.publicIds.map(photoId))],
        ...(project.date ? { date: project.date } : {}),
        ...(before && after && before !== after
          ? { beforeAfter: { before, after } }
          : {}),
      };
    });
  const result = manifestSchema.safeParse({
    displayName,
    serviceArea,
    language,
    contact,
    projects,
    ...(draft.demo ? { demo: true as const } : {}),
  });
  return result.success ? result.data : null;
}

function sampleDraft(revision: number): DraftState {
  return {
    ...emptyDraft,
    profile: { displayName: "Ramesh Patil", serviceArea: "Pune", contact: "" },
    demo: true,
    revision,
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

type PublishAttempt = {
  revision: number;
  locale: Locale;
  expectedVersion: number;
  key: string;
  staged: Map<string, string>;
};

export function Workspace() {
  const [locale, setLocale] = useLocale();
  const [draft, setDraft] = useState(emptyDraft);
  const currentDraft = useRef(emptyDraft);
  const draftReady = useRef(false);
  const [ready, setReady] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [owner, setOwner] = useState<OwnerState | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState("");
  const [notice, setNotice] = useState<TextKey | null>(null);
  const [problems, setProblems] = useState<
    { name: string; error: PhotoError }[]
  >([]);
  const [failedAnalysis, setFailedAnalysis] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [consented, setConsented] = useState(false);
  const [preview, setPreview] = useState<PublicationManifest | null>(null);
  const [qr, setQr] = useState("");
  const run = useRef<AbortController | null>(null);
  const attempt = useRef<PublishAttempt | null>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const ownerHeading = useRef<HTMLHeadingElement>(null);
  const t = (key: TextKey) => textFor(locale, key);

  function change(
    mutator: (source: DraftState) => DraftState,
    hidePreview = true,
  ) {
    const updated = mutator(currentDraft.current);
    currentDraft.current = updated;
    setDraft(updated);
    if (hidePreview) setPreview(null);
  }

  useEffect(() => {
    let active = true;
    void loadDraft()
      .then((loaded) => {
        if (!active || !loaded) return;
        currentDraft.current = loaded;
        setDraft(loaded);
      })
      .catch(() => {
        if (active) setStorageFailed(true);
      })
      .finally(() => {
        if (active) {
          draftReady.current = true;
          setReady(true);
        }
      });
    void requestJson<OwnerState>("/api/owner")
      .then((result) => {
        if (active) setOwner(result);
      })
      .catch(() => {});
    const flushDraft = () => {
      if (draftReady.current)
        void saveDraft(currentDraft.current).catch(() => {});
    };
    window.addEventListener("pagehide", flushDraft);
    return () => {
      active = false;
      run.current?.abort();
      window.removeEventListener("pagehide", flushDraft);
      flushDraft();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      void saveDraft(draft).catch(() => setStorageFailed(true));
    }, 240);
    return () => window.clearTimeout(timer);
  }, [draft, ready]);

  useEffect(() => {
    if (preview) previewHeading.current?.focus();
  }, [preview]);

  async function pickPhotos(files: File[], demo: boolean) {
    const previous = currentDraft.current;
    if (
      previous.photos.length &&
      (demo || previous.demo) &&
      !window.confirm(t("clearNote"))
    )
      return;
    const controller = new AbortController();
    run.current = controller;
    setWorking(true);
    setNotice(null);
    setProblems([]);
    setFailedAnalysis([]);
    try {
      const base = demo
        ? sampleDraft(previous.revision + 1)
        : previous.demo
          ? { ...emptyDraft, revision: previous.revision + 1 }
          : previous;
      const selected = demo ? await loadDemoPhotos(controller.signal) : files;
      const imported = await importPhotos(
        selected,
        base.photos.length,
        controller.signal,
      );
      if (!controller.signal.aborted || !demo) setProblems(imported.problems);
      if (demo) {
        if (controller.signal.aborted) return;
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
        change(() => next);
        window.requestAnimationFrame(() => workspaceHeading.current?.focus());
      } else if (imported.photos.length) {
        change((latest) => ({
          ...(previous.demo ? base : latest),
          photos: [...(previous.demo ? [] : latest.photos), ...imported.photos],
          revision: latest.revision + 1,
        }));
        window.requestAnimationFrame(() => workspaceHeading.current?.focus());
      }
    } catch {
      if (!controller.signal.aborted)
        setNotice(demo ? "sampleError" : "fileRead");
    } finally {
      setWorking(false);
      run.current = null;
    }
  }

  async function suggestProjects() {
    if (!consented) return;
    const source = currentDraft.current;
    const assigned = new Set(
      source.projects.flatMap((project) => project.photoIds),
    );
    const candidates = source.photos.filter(
      (photo) => !photo.private && !assigned.has(photo.id),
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
          { consent: true, locale, images, revision: source.revision },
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
      setWorking(false);
      run.current = null;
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

  async function publishPortfolio() {
    if (!preview) return;
    setNotice(null);
    setSaving(true);
    try {
      const identity =
        owner ??
        (await postJson<OwnerState>("/api/owner", { action: "create" }));
      const { code: recoveryCode, ...state } = identity;
      if (recoveryCode) setCode(recoveryCode);
      setOwner(state);
      const current = attempt.current;
      const publishing =
        current &&
        current.revision === draft.revision &&
        current.locale === locale &&
        current.expectedVersion === identity.version
          ? current
          : {
              revision: draft.revision,
              locale,
              expectedVersion: identity.version,
              key: crypto.randomUUID(),
              staged: new Map(),
            };
      attempt.current = publishing;
      const byId = new Map(draft.photos.map((photo) => [photo.id, photo]));
      for (const id of new Set(
        preview.projects.flatMap((project) => project.assetIds),
      )) {
        if (publishing.staged.has(id)) continue;
        const photo = byId.get(id);
        if (!photo) throw new Error("Review references a missing photo");
        const blob = await publicationImage(photo.preview);
        const result = await requestJson<{ assetId: string }>("/api/assets", {
          method: "POST",
          headers: { "content-type": blob.type },
          body: blob,
        });
        publishing.staged.set(id, result.assetId);
      }
      const assetId = (id: string) => {
        const mapped = publishing.staged.get(id);
        if (!mapped) throw new Error("Photo staging incomplete");
        return mapped;
      };
      const result = await postJson<OwnerState>("/api/publish", {
        expectedVersion: publishing.expectedVersion,
        idempotencyKey: publishing.key,
        manifest: {
          ...preview,
          projects: preview.projects.map(({ beforeAfter, ...project }) => {
            const before = beforeAfter && assetId(beforeAfter.before);
            const after = beforeAfter && assetId(beforeAfter.after);
            return {
              ...project,
              assetIds: [...new Set(project.assetIds.map(assetId))],
              ...(before && after && before !== after
                ? { beforeAfter: { before, after } }
                : {}),
            };
          }),
        },
      });
      setOwner(result);
      setQr("");
      setPreview(null);
      setNotice("published");
      attempt.current = null;
      window.requestAnimationFrame(() => ownerHeading.current?.focus());
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setNotice("retryOwner");
        void requestJson<OwnerState>("/api/owner")
          .then(setOwner)
          .catch(() => {});
      } else {
        setNotice("requestError");
      }
    } finally {
      setSaving(false);
    }
  }

  async function recoverPortfolio() {
    setNotice(null);
    setSaving(true);
    try {
      setOwner(
        await postJson<OwnerState>("/api/owner", {
          action: "recover",
          code: recovery,
        }),
      );
      setRecovery("");
      setQr("");
      setCode("");
      attempt.current = null;
    } catch {
      setNotice("requestError");
    } finally {
      setSaving(false);
    }
  }

  async function removeFromView(remove: boolean) {
    if (!owner || !window.confirm(t(remove ? "deleteNote" : "withdrawNote")))
      return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await postJson<
        OwnerState & { deleted?: boolean; deletionPending?: boolean }
      >(remove ? "/api/delete" : "/api/withdraw", {});
      if (result.deleted) {
        setOwner(null);
        setCode("");
      } else if (result.deletionPending) {
        setOwner({ ...owner, status: "deleting" });
      } else {
        setOwner(result);
      }
      setQr("");
      attempt.current = null;
    } catch {
      setNotice("requestError");
      void requestJson<OwnerState>("/api/owner")
        .then(setOwner)
        .catch(() => {});
    } finally {
      setSaving(false);
    }
  }

  const assigned = new Set(
    draft.projects.flatMap((project) => project.photoIds),
  );
  const unassigned = draft.photos.filter((photo) => !assigned.has(photo.id));
  const repeated = repeatedIds(draft.photos);
  const photoActions = { onMove, onPhotoAction };
  const publicHref = owner ? "/p/" + owner.slug : "";
  const canSuggest = unassigned.some((photo) => !photo.private) && !draft.demo;

  async function shareLink(action: "copy" | "share" | "qr") {
    const url = new URL(publicHref, window.location.origin).href;
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(url);
        setNotice("copied");
      } else if (action === "share" && navigator.share) {
        await navigator.share({ url });
      } else if (action === "qr") {
        if (qr) setQr("");
        else
          setQr(
            await (
              await import("qrcode")
            ).toDataURL(url, { width: 176, margin: 3 }),
          );
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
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
      <Header
        locale={locale}
        location="workspace"
        onLocale={(next) => {
          setLocale(next);
          change((source) => ({ ...source, revision: source.revision + 1 }));
        }}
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
                {t(draft.analysis === "sample" ? "sampleReplay" : "localDraft")}
              </p>
            </div>
            {draft.photos.length > 0 && (
              <button
                type="button"
                className="button secondary small"
                disabled={working || saving}
                onClick={() => {
                  if (!window.confirm(t("clearNote"))) return;
                  setNotice(null);
                  setProblems([]);
                  setFailedAnalysis([]);
                  change((source) => ({
                    ...emptyDraft,
                    revision: source.revision + 1,
                  }));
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
              <p>{t("emptyPhotos")}</p>
              <p className="muted">{t("guide")}</p>
            </div>
          )}
          {ready && (draft.photos.length > 0 || draft.projects.length > 0) && (
            <fieldset disabled={saving} className="workspace-fields">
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
                </div>
                {!preview && (
                  <button
                    ref={reviewButton}
                    type="button"
                    className="button primary"
                    onClick={() => {
                      const manifest = makeManifest(draft, locale);
                      if (manifest) {
                        setNotice(null);
                        setPreview(manifest);
                      } else {
                        setNotice("previewError");
                      }
                    }}
                  >
                    {t("preview")}
                  </button>
                )}
                {preview && (
                  <section
                    className="publish-preview"
                    aria-labelledby="preview-title"
                  >
                    <div className="section-heading">
                      <h3 id="preview-title" ref={previewHeading} tabIndex={-1}>
                        {t("previewLabel")}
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
                    <PortfolioView
                      {...preview}
                      demo={Boolean(preview.demo)}
                      preview
                      imageUrl={(id) =>
                        draft.photos.find((photo) => photo.id === id)
                          ?.preview ?? ""
                      }
                    />
                    <p>{t("publishNote")}</p>
                    {(notice === "requestError" || notice === "retryOwner") && (
                      <p className="error-text">{t(notice)}</p>
                    )}
                    <div className="row">
                      <button
                        type="button"
                        className="button primary"
                        onClick={() => void publishPortfolio()}
                      >
                        {t("publish")}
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
            {code && (
              <div className="recovery-code">
                <p>{t("codeNote")}</p>
                <code>{code}</code>
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => setCode("")}
                >
                  {t("codeDone")}
                </button>
              </div>
            )}
            {owner && (
              <div>
                <p className="status-pill complete">{t(owner.status)}</p>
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
                      onClick={() => void removeFromView(false)}
                    >
                      {t("withdraw")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="link-button"
                    disabled={saving}
                    onClick={() => void removeFromView(true)}
                  >
                    {t("delete")}
                  </button>
                </div>
                <OwnerHistory key={owner.slug} locale={locale} />
              </div>
            )}
            <details className="recover-form">
              <summary>{t("recover")}</summary>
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
                <button className="button secondary" disabled={saving}>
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
