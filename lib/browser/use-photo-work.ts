import { useCallback, useEffect, useRef, useState } from "react";
import { loadDemoPhotos, replayDemo } from "@/lib/ai/replay";
import { analyzePhotos } from "./analyze-photos";
import type { OwnerState } from "./api";
import { applySuggestions, createDraft, type DraftState } from "./draft";
import { hasDraftContent } from "./local-draft";
import { importPhotos, type PhotoError } from "./photos";
import type { TextKey } from "./strings";

export function freshDraft(source: DraftState, sample = false): DraftState {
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

type PhotoEditor = {
  read: () => DraftState;
  change: (edit: (source: DraftState) => DraftState) => void;
};

export function usePhotoWork(notify: (key: TextKey | null) => void) {
  const run = useRef<AbortController | null>(null);
  type Consent = Pick<DraftState, "draftId" | "portfolioSlug">;
  const consent = useRef<Consent | null>(null);
  const [consented, setConsented] = useState<Consent | null>(null);
  const [activity, setActivity] = useState<
    "import" | "replace" | "analyze" | null
  >(null);
  const [problems, setProblems] = useState<
    { name: string; error: PhotoError }[]
  >([]);
  const [failedAnalysis, setFailedAnalysis] = useState<string[]>([]);
  const setConsent = useCallback((scope: Consent | null) => {
    consent.current = scope;
    setConsented(scope);
  }, []);
  const reset = useCallback(() => {
    run.current?.abort();
    run.current = null;
    setActivity(null);
    setProblems([]);
    setFailedAnalysis([]);
    setConsent(null);
  }, [setConsent]);
  useEffect(() => () => run.current?.abort(), []);

  function finish(controller: AbortController) {
    if (run.current === controller) {
      run.current = null;
      setActivity(null);
    }
  }

  async function pickPhotos(
    files: File[],
    demo: boolean,
    editor: PhotoEditor & {
      confirmReplacement: () => boolean;
      replace: (
        current: DraftState,
        next: DraftState,
        signal: AbortSignal,
        temporary?: boolean,
      ) => Promise<void>;
      focus: () => void;
    },
  ) {
    const previous = editor.read();
    const replacing = demo || previous.demo;
    if (
      run.current ||
      (hasDraftContent(previous) && replacing && !editor.confirmReplacement())
    )
      return;
    const controller = new AbortController();
    run.current = controller;
    setActivity(replacing ? "replace" : "import");
    notify(null);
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
        editor.read().draftId !== previous.draftId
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
        await editor.replace(previous, next, controller.signal, true);
      } else if (!imported.photos.length) {
        return;
      } else if (replacing) {
        await editor.replace(
          previous,
          { ...base, photos: imported.photos },
          controller.signal,
        );
      } else {
        editor.change((latest) => ({
          ...latest,
          photos: [...latest.photos, ...imported.photos],
          revision: latest.revision + 1,
        }));
      }
      if (!controller.signal.aborted) editor.focus();
    } catch {
      if (!controller.signal.aborted) notify(demo ? "sampleError" : "fileRead");
    } finally {
      finish(controller);
    }
  }

  async function suggestProjects(
    editor: PhotoEditor & {
      readOwner: () => OwnerState | null;
      verifyCheckpoint: () => Promise<boolean>;
    },
  ) {
    const source = editor.read();
    const permission = consent.current;
    if (
      !permission ||
      permission.draftId !== source.draftId ||
      permission.portfolioSlug !== source.portfolioSlug ||
      run.current
    )
      return;
    const controller = new AbortController();
    run.current = controller;
    setActivity("analyze");
    notify(null);
    setFailedAnalysis([]);
    try {
      const outcome = await analyzePhotos(
        () => ({
          draft: editor.read(),
          owner: editor.readOwner(),
          consent: consent.current === permission && run.current === controller,
        }),
        controller.signal,
        editor.verifyCheckpoint,
        (suggestions, failures) => {
          if (suggestions.length)
            editor.change((latest) =>
              applySuggestions(latest, source.revision, suggestions),
            );
          setFailedAnalysis(failures);
          if (failures.length) notify("aiError");
        },
      );
      if (controller.signal.aborted) return;
      switch (outcome) {
        case "applied":
        case "no-eligible-work":
          return;
        case "stale":
          notify("stale");
          break;
        case "unverified":
          notify("aiError");
          break;
      }
    } finally {
      finish(controller);
    }
  }
  return {
    working: activity !== null,
    replacingPhotos: activity === "replace",
    hasConsent: (draft: DraftState) =>
      consented?.draftId === draft.draftId &&
      consented.portfolioSlug === draft.portfolioSlug,
    problems,
    failedAnalysis,
    reset,
    setConsent: (allowed: boolean, draft: DraftState) => {
      setConsent(
        allowed
          ? { draftId: draft.draftId, portfolioSlug: draft.portfolioSlug }
          : null,
      );
      if (!allowed && activity === "analyze") run.current?.abort();
    },
    cancel: () => run.current?.abort(),
    pickPhotos,
    suggestProjects,
  };
}
