"use client";

import { useCallback, useRef, useState } from "react";
import { preferredLocale } from "./api";
import { UpgradeBlocked } from "./draft-database";
import { createDraft, type DraftState } from "./draft";
import {
  DraftSourceChanged,
  hasDraftContent,
  reconcileDraft,
  restoreArchivedDraft,
  saveDraft,
  type DraftWrite,
  type SavedDraft,
} from "./local-draft";

type Selection = {
  draft: DraftState;
  hasSavedDraft: boolean;
  unbound?: SavedDraft;
  legacy?: SavedDraft;
};
type Entry = {
  draft: DraftState;
  checkpoint?: SavedDraft;
  dirty: boolean;
  preserved?: SavedDraft;
  failure?: "blocked" | "unsaved";
};
type Status = "saved" | "unsaved" | "blocked" | "copyChanged" | null;

function identity(draft: DraftState) {
  return JSON.stringify([draft.portfolioSlug, draft.draftId]);
}

export function useLocalEditor(invalidateWork: () => void) {
  const [selection, setSelection] = useState<Selection>(() => ({
    draft: createDraft(),
    hasSavedDraft: false,
  }));
  const draftRef = useRef(selection.draft);
  const current = useRef<Entry>({ draft: selection.draft, dirty: false });
  const pending = useRef(new Map<string, Entry>());
  const tail = useRef(Promise.resolve());
  const [status, setStatus] = useState<Status>(null);
  const [pendingFailure, setPendingFailure] = useState<Entry["failure"]>();
  const [conflict, setConflict] = useState<SavedDraft>();
  const serial = useCallback(<T>(work: () => Promise<T>) => {
    const result = tail.current.then(work);
    tail.current = result.then(
      () => {},
      () => {},
    );
    return result;
  }, []);

  const reportFailure = useCallback((error: unknown) => {
    setStatus(error instanceof UpgradeBlocked ? "blocked" : "unsaved");
  }, []);

  const refreshPendingFailure = useCallback(() => {
    const failed = [...pending.current.values()].find(
      (entry) => entry.dirty && entry.failure,
    );
    setPendingFailure(failed?.failure);
  }, []);

  const applySelection = useCallback((next: Selection) => {
    const stored =
      "localGeneration" in next.draft ? (next.draft as SavedDraft) : undefined;
    const entry = pending.current.get(identity(next.draft)) ??
      [...pending.current.values()].find(
        (value) => value.draft.portfolioSlug === next.draft.portfolioSlug,
      ) ?? {
        draft: next.draft,
        checkpoint: stored,
        dirty: false,
      };
    current.current = entry;
    draftRef.current = entry.draft;
    setConflict(entry.preserved);
    if (stored) setStatus(entry.dirty ? "unsaved" : null);
    setSelection({
      ...next,
      draft: entry.draft,
      hasSavedDraft: hasDraftContent(entry.draft),
    });
  }, []);

  const readSelection = useCallback(
    async (slug: string | null): Promise<Selection> => {
      try {
        return await reconcileDraft(slug, preferredLocale());
      } catch (error) {
        reportFailure(error);
        const remembered = [...pending.current.values()].find(
          (value) => value.draft.portfolioSlug === slug,
        );
        return {
          draft: remembered?.draft ?? createDraft(slug, preferredLocale()),
          hasSavedDraft: Boolean(remembered),
        };
      }
    },
    [reportFailure],
  );

  const recordConflict = useCallback(
    (entry: Entry, preserved: SavedDraft) => {
      entry.preserved = preserved;
      pending.current.set(identity(entry.draft), entry);
      if (current.current === entry) {
        invalidateWork();
        setConflict(preserved);
        setStatus(null);
      }
    },
    [invalidateWork],
  );

  const flush = useCallback(
    async (entry: Entry, verify = false) => {
      if (!entry.dirty && (!verify || entry.preserved)) return !entry.preserved;
      do {
        const snapshot = entry.draft;
        try {
          const result = await saveDraft(
            snapshot,
            entry.checkpoint,
            entry.dirty,
            entry.preserved,
          );
          entry.dirty = entry.draft !== snapshot;
          entry.failure = undefined;
          refreshPendingFailure();
          if (result.status === "conflict")
            recordConflict(entry, result.preserved);
          else {
            entry.checkpoint = result.draft;
            if (!entry.dirty) pending.current.delete(identity(snapshot));
            if (current.current === entry && !entry.dirty) setStatus("saved");
          }
        } catch (error) {
          entry.failure =
            error instanceof UpgradeBlocked ? "blocked" : "unsaved";
          refreshPendingFailure();
          if (current.current === entry) reportFailure(error);
          return false;
        }
      } while (entry.dirty);
      return !entry.preserved;
    },
    [recordConflict, refreshPendingFailure, reportFailure],
  );

  const persist = useCallback(
    (verify = false) => {
      const entry = current.current;
      return serial(() => flush(entry, verify));
    },
    [serial, flush],
  );

  const drain = useCallback(async () => {
    for (const entry of [...pending.current.values()]) await flush(entry);
    return ![...pending.current.values()].some((entry) => entry.dirty);
  }, [flush]);

  const drainPending = useCallback(() => serial(drain), [serial, drain]);
  const prepareToLeave = useCallback(
    () =>
      serial(async () => {
        if (!(await drain())) return false;
        const entry = current.current;
        if (entry.preserved) return false;
        return !hasDraftContent(entry.draft) || flush(entry, true);
      }),
    [serial, drain, flush],
  );

  const updateDraft = useCallback((draft: DraftState) => {
    const entry = current.current;
    if (entry.preserved) return;
    pending.current.delete(identity(entry.draft));
    entry.draft = draft;
    entry.dirty = true;
    pending.current.set(identity(draft), entry);
    draftRef.current = draft;
    setStatus((previous) => (previous === "saved" ? null : previous));
    setSelection((previous) => ({
      ...previous,
      draft,
      hasSavedDraft: hasDraftContent(draft),
    }));
  }, []);

  const transition = useCallback(
    (
      source: DraftState,
      change: (checkpoint: SavedDraft) => Promise<DraftWrite>,
      signal: AbortSignal,
    ) =>
      serial(async () => {
        const entry = current.current;
        if (
          entry.draft !== source ||
          !(await flush(entry, true)) ||
          !entry.checkpoint
        )
          throw new DraftSourceChanged();
        signal.throwIfAborted();
        if (entry.draft !== source) throw new DraftSourceChanged();
        let result: DraftWrite;
        try {
          result = await change(entry.checkpoint);
        } catch (error) {
          if (!(error instanceof DraftSourceChanged)) reportFailure(error);
          throw error;
        }
        if (result.status === "conflict") {
          recordConflict(entry, result.preserved);
          throw new DraftSourceChanged();
        }
        signal.throwIfAborted();
        if (current.current !== entry || entry.draft !== source)
          throw new DraftSourceChanged();
        applySelection({
          draft: result.draft,
          hasSavedDraft: hasDraftContent(result.draft),
        });
        setStatus("saved");
        return result.draft;
      }),
    [applySelection, flush, recordConflict, reportFailure, serial],
  );

  const resolveConflict = useCallback(
    (restore: boolean) => {
      const entry = current.current;
      return serial(async () => {
        if (entry !== current.current) return false;
        if (!entry.preserved) return false;
        await flush(entry);
        if (entry.dirty || entry !== current.current) return false;
        try {
          const latest = await reconcileDraft(
            entry.draft.portfolioSlug,
            preferredLocale(),
          );
          if (entry !== current.current) return false;
          if (restore) {
            const result = await restoreArchivedDraft(
              latest.draft,
              entry.preserved,
            );
            if (result.status === "conflict") return false;
            latest.draft = result.draft;
          }
          if (entry !== current.current) return false;
          pending.current.delete(identity(entry.draft));
          applySelection(latest);
          setStatus("saved");
          return true;
        } catch (error) {
          if (entry !== current.current) return false;
          if (error instanceof DraftSourceChanged) {
            setStatus("copyChanged");
            return false;
          }
          reportFailure(error);
          return false;
        }
      });
    },
    [applySelection, flush, reportFailure, serial],
  );

  return {
    ...selection,
    draftRef,
    status: pendingFailure ?? status,
    conflict,
    persist,
    drainPending,
    prepareToLeave,
    updateDraft,
    applySelection,
    readSelection,
    transition,
    resolveConflict,
    reportFailure,
  };
}
