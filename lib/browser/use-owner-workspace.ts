"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getActiveOwner,
  getPublication,
  preferredLocale,
  type OwnerState,
  type PublicationSummary,
} from "./api";
import { createDraft, type DraftState } from "./draft";
import {
  associateDraft,
  hasDraftContent,
  listArchivedDrafts,
  reconcileDraft,
  saveDraft,
} from "./local-draft";

const sessionSignal = "kaam-kundali-owner-context";

type DraftSelection = {
  draft: DraftState;
  hasSavedDraft: boolean;
  unbound?: DraftState;
  legacy?: DraftState;
};

export function sameOwnerState(
  left: OwnerState | null,
  right: OwnerState | null,
) {
  return (
    left?.slug === right?.slug &&
    left?.version === right?.version &&
    left?.stateRevision === right?.stateRevision
  );
}

export function announceOwnerChange() {
  try {
    localStorage.setItem(sessionSignal, crypto.randomUUID());
  } catch {
    // The server still checks the owner on each scoped request.
  }
}

export function useOwnerWorkspace(invalidateWork: () => void) {
  const [selection, setSelection] = useState<DraftSelection>(() => ({
    draft: createDraft(),
    hasSavedDraft: false,
  }));
  const draftRef = useRef(selection.draft);
  const [owner, setOwnerState] = useState<OwnerState | null>(null);
  const ownerRef = useRef<OwnerState | null>(null);
  const [ready, setReady] = useState(false);
  const [sessionVerified, setSessionVerified] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [summary, setSummary] = useState<
    PublicationSummary & { slug: string }
  >();
  const [archives, setArchives] = useState<DraftState[]>([]);
  const reconciling = useRef<AbortController | null>(null);
  const dirty = useRef(false);
  const unsaved = useRef(new Map<string | null, DraftState>());

  const setOwner = useCallback((state: OwnerState | null) => {
    ownerRef.current = state;
    setOwnerState(state);
  }, []);

  const persist = useCallback(async () => {
    if (!dirty.current) return;
    const draft = draftRef.current;
    try {
      await saveDraft(draft);
      unsaved.current.delete(draft.portfolioSlug);
      if (draftRef.current === draft) dirty.current = false;
    } catch {
      unsaved.current.set(draft.portfolioSlug, draft);
      setStorageFailed(true);
    }
  }, []);

  const applySelection = useCallback((next: DraftSelection) => {
    const cached = unsaved.current.get(next.draft.portfolioSlug);
    dirty.current = Boolean(cached);
    draftRef.current = cached ?? next.draft;
    setSelection({
      ...next,
      draft: draftRef.current,
      hasSavedDraft: next.hasSavedDraft || Boolean(cached),
    });
  }, []);

  const readSelection = useCallback(async (slug: string | null) => {
    try {
      return await reconcileDraft(slug, preferredLocale());
    } catch {
      setStorageFailed(true);
      return {
        draft: createDraft(slug, preferredLocale()),
        hasSavedDraft: false,
      };
    }
  }, []);

  const refreshArchives = useCallback(async (slug: string | null) => {
    try {
      const items = await listArchivedDrafts(slug);
      if ((ownerRef.current?.slug ?? null) === slug) setArchives(items);
    } catch {
      setStorageFailed(true);
    }
  }, []);

  const reconcile = useCallback(
    async (selected?: OwnerState | null, expectedSlug?: string) => {
      reconciling.current?.abort();
      const controller = new AbortController();
      reconciling.current = controller;
      const { signal } = controller;
      invalidateWork();
      setReady(false);
      try {
        await persist();
        const state =
          selected === undefined
            ? await getActiveOwner(signal, expectedSlug)
            : selected;
        const choice = await readSelection(state?.slug ?? null);
        if (signal.aborted) return false;
        setArchives([]);
        setOwner(state);
        applySelection(choice);
        setSessionVerified(true);
        void refreshArchives(state?.slug ?? null);
        return true;
      } catch {
        if (signal.aborted) return false;
        setSessionVerified(false);
        if (!ownerRef.current && !dirty.current) {
          const choice = await readSelection(null);
          if (!signal.aborted) applySelection(choice);
        }
        return false;
      } finally {
        if (!signal.aborted) setReady(true);
      }
    },
    [
      applySelection,
      invalidateWork,
      persist,
      readSelection,
      refreshArchives,
      setOwner,
    ],
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void reconcile();
    });
    const sessionChanged = (event: StorageEvent) => {
      if (event.key === sessionSignal) void reconcile();
    };
    const flush = () => void persist();
    window.addEventListener("storage", sessionChanged);
    window.addEventListener("pagehide", flush);
    return () => {
      active = false;
      reconciling.current?.abort();
      window.removeEventListener("storage", sessionChanged);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [persist, reconcile]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => void persist(), 240);
    return () => window.clearTimeout(timer);
  }, [persist, ready, selection.draft]);

  useEffect(() => {
    if (!owner || owner.status === "deleting") return;
    const controller = new AbortController();
    void getPublication(owner.slug, controller.signal)
      .then((result) => {
        if (
          !controller.signal.aborted &&
          sameOwnerState(owner, ownerRef.current)
        )
          setSummary({ ...result, slug: owner.slug });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [owner]);

  function updateDraft(draft: DraftState, persisted = false) {
    draftRef.current = draft;
    dirty.current = !persisted;
    if (persisted) unsaved.current.delete(draft.portfolioSlug);
    setSelection((current) => ({
      ...current,
      draft,
      hasSavedDraft: hasDraftContent(draft),
    }));
  }

  async function bindNewOwner(
    state: OwnerState,
    draft: DraftState,
    signal: AbortSignal,
  ) {
    const bound = await associateDraft(draft, state.slug);
    signal.throwIfAborted();
    setOwner(state);
    applySelection({
      draft: bound,
      hasSavedDraft: true,
      legacy: selection.legacy,
    });
    setArchives([]);
    return bound;
  }

  return {
    ...selection,
    archives,
    draftRef,
    owner,
    ownerRef,
    ready,
    sessionVerified,
    storageFailed,
    publication:
      owner &&
      owner.status !== "deleting" &&
      summary?.slug === owner.slug &&
      summary.version === owner.version &&
      summary.stateRevision === owner.stateRevision &&
      summary.status === owner.status
        ? summary
        : undefined,
    setOwner,
    updateDraft,
    reconcile,
    readSelection,
    applySelection,
    bindNewOwner,
    refreshArchives,
    persist,
  };
}
