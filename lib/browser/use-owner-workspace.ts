"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getActiveOwner,
  getPublication,
  type OwnerState,
  type PublicationSummary,
} from "./api";
import type { DraftState } from "./draft";
import { onDraftUpgradeReady } from "./draft-database";
import { useLocalEditor } from "./use-local-editor";
import {
  associateDraft,
  listArchivedDrafts,
  type SavedDraft,
} from "./local-draft";

const sessionSignal = "kaam-kundali-owner-context";
const autosaveDelayMs = 240;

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
  const editor = useLocalEditor(invalidateWork);
  const {
    applySelection,
    readSelection,
    reportFailure,
    persist,
    drainPending,
    transition,
  } = editor;
  const [owner, setOwnerState] = useState<OwnerState | null>(null);
  const ownerRef = useRef<OwnerState | null>(null);
  const [ready, setReady] = useState(false);
  const [sessionVerified, setSessionVerified] = useState(false);
  const [summary, setSummary] = useState<
    PublicationSummary & { slug: string }
  >();
  const [archives, setArchives] = useState<SavedDraft[]>([]);
  const reconciling = useRef<AbortController | null>(null);

  const setOwner = useCallback((state: OwnerState | null) => {
    ownerRef.current = state;
    setOwnerState(state);
  }, []);

  const refreshArchives = useCallback(
    async (slug: string | null) => {
      try {
        const items = await listArchivedDrafts(slug);
        if ((ownerRef.current?.slug ?? null) === slug) setArchives(items);
      } catch (error) {
        reportFailure(error);
      }
    },
    [reportFailure],
  );

  const reconcile = useCallback(
    async (selected?: OwnerState | null, expectedSlug?: string) => {
      reconciling.current?.abort();
      const controller = new AbortController();
      reconciling.current = controller;
      const { signal } = controller;
      invalidateWork();
      setReady(false);
      try {
        await drainPending();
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
        if (!ownerRef.current) {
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
      drainPending,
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
    const unsubscribeUpgrade = onDraftUpgradeReady(() => void reconcile());
    const flush = () => void persist();
    const visibilityChanged = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("storage", sessionChanged);
    window.addEventListener("pagehide", flush);
    return () => {
      active = false;
      unsubscribeUpgrade();
      reconciling.current?.abort();
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("storage", sessionChanged);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [persist, reconcile]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => void persist(), autosaveDelayMs);
    return () => window.clearTimeout(timer);
  }, [persist, ready, editor.draft]);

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

  async function bindNewOwner(
    state: OwnerState,
    draft: DraftState,
    signal: AbortSignal,
  ) {
    const bound = await transition(
      draft,
      (checkpoint) => associateDraft(checkpoint, state.slug),
      signal,
    );
    signal.throwIfAborted();
    setOwner(state);
    setArchives([]);
    return bound;
  }

  return {
    ...editor,
    archives,
    owner,
    ownerRef,
    ready,
    sessionVerified,
    storageFailed: editor.status === "blocked" || editor.status === "unsaved",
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
    reconcile,
    bindNewOwner,
    refreshArchives,
  };
}
