// One CV Studio document on screen: server copy (React Query), the local draft being edited, saving with
// `revision`, 409 conflict handling and the in-memory undo snapshots (max 20, never stored in the browser).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { currentRevisionOf, isRevisionConflict } from "../services/studio-errors";
import { createKeepSlot, createSnapshotStack, createStaleGuard, editedDuringSave, undoLatest } from "./studio-guards";
import useStudioKeys from "./useStudioKeys";

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const toDraft = (doc) => (doc ? { title: doc.title, content: doc.content } : null);

/**
 * @param {string|undefined} documentId
 * @returns {{
 *  document, draft, setDraft(next|fn), dirty, isLoading, error, saving, saveError, conflict,
 *  save(): Promise<object|null>, reload(): Promise<void>, dismissConflict(),
 *  applyToDraft(fn, label?): boolean, undo({confirmed?, onUndone?(label)}): "undone"|"needs_confirm"|"empty",
 *  undoStatus: "empty"|"clean"|"edited", snapshotCount, revision
 * }}
 */
export default function useStudioDocument(documentId) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const query = useQuery({
    queryKey: studioKeys.document(documentId),
    queryFn: ({ signal }) => studioService.getDocument(documentId, signal),
    enabled: Boolean(documentId),
    // The draft lives on top of this copy: no background refetch may replace it, only save / reload do.
    staleTime: 5 * 60 * 1000,
    gcTime: 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, error) => (error?.status ?? 500) >= 500 && count < 1,
  });
  const document = query.data ?? null;
  const revision = document?.revision ?? null;

  const [draft, setDraftState] = useState(null);
  const [conflict, setConflict] = useState(null); // {currentRevision: number|null}
  const [undoTick, setUndoTick] = useState(0); // the snapshot stack lives in a ref: tick re-renders
  const draftRef = useRef(null);
  const snapshots = useRef(createSnapshotStack());
  const guard = useRef(createStaleGuard());
  const baseline = useRef(null);
  const keep = useRef(createKeepSlot());

  const setDraft = useCallback((next) => {
    const value = typeof next === "function" ? next(draftRef.current) : next;
    draftRef.current = value;
    setDraftState(value);
  }, []);

  // New document or new revision from the server (load, save, reload): the draft restarts from it.
  useEffect(() => {
    guard.current.setCurrent(documentId ?? null, revision);
    if (!document) return;
    baseline.current = toDraft(document);
    // Edits typed while a save was in flight are kept on top of the saved copy (see onSuccess).
    setDraft(keep.current.resolve(toDraft(document), draftRef.current));
  }, [document, documentId, revision, setDraft]);

  // Another document: forget the old one's undo history.
  useEffect(() => {
    const stack = snapshots.current;
    return () => stack.clear();
  }, [documentId]);

  const dirty = Boolean(draft && baseline.current && !sameJson(draft, baseline.current));

  const saveMutation = useMutation({
    retry: false,
    // `sent` is the draft captured when save() was called, before the request starts.
    mutationFn: async (sent) => {
      const ticket = guard.current.ticket();
      const saved = await studioService.updateDocument(ticket.id, {
        revision: ticket.revision,
        title: sent.title,
        content: sent.content,
      });
      return { ticket, sent, saved };
    },
    onSuccess: ({ ticket, sent, saved }) => {
      // The screen moved to another document/revision while saving: this answer no longer applies.
      if (!guard.current.isCurrent(ticket)) return;
      const next = { ...document, ...saved, title: saved?.title ?? sent.title, content: saved?.content ?? sent.content };
      setConflict(null);
      const editedMeanwhile = editedDuringSave(draftRef.current, sent);
      queryClient.setQueryData(studioKeys.document(ticket.id), next);
      queryClient.invalidateQueries({ queryKey: studioKeys.documents() });
      // Edits typed while the request was in flight stay in the draft: the effect above resets the draft when the
      // new server copy arrives, and takes the kept draft instead.
      if (editedMeanwhile) keep.current.keep();
    },
    onError: (error) => {
      if (isRevisionConflict(error)) setConflict({ currentRevision: currentRevisionOf(error) });
    },
  });

  const save = useCallback(async () => {
    if (!draftRef.current || saveMutation.isPending) return null;
    try {
      return (await saveMutation.mutateAsync(draftRef.current)).saved;
    } catch {
      return null; // saveError / conflict carry the reason
    }
  }, [saveMutation]);

  /** Discards the draft and loads the server's latest version (the 409 "load latest" choice). */
  const reload = useCallback(async () => {
    snapshots.current.clear();
    keep.current.clear();
    setConflict(null);
    saveMutation.reset();
    await queryClient.invalidateQueries({ queryKey: studioKeys.document(documentId) });
    await query.refetch();
    setUndoTick((n) => n + 1);
  }, [documentId, query, queryClient, saveMutation, studioKeys]);

  /** fn(content) -> new content (may throw, e.g. a stale suggestion: then nothing changes). Snapshots first. */
  const applyToDraft = useCallback(
    (fn, label = null) => {
      const current = draftRef.current;
      if (!current) return false;
      const content = fn(structuredClone(current.content));
      const after = { ...current, content };
      snapshots.current.push(current, after, label);
      setDraft(after);
      setUndoTick((n) => n + 1);
      return true;
    },
    [setDraft]
  );

  const undo = useCallback(
    ({ confirmed = false, onUndone } = {}) => {
      const out = undoLatest(snapshots.current, draftRef.current, { confirmed, onUndone }); // onUndone gets the conflict_key
      if (typeof out === "string") return out;
      setDraft(out.before);
      setUndoTick((n) => n + 1);
      return "undone";
    },
    [setDraft]
  );

  const undoStatus = useMemo(
    () => snapshots.current.status(draft), // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, undoTick]
  );

  return {
    document,
    draft,
    setDraft,
    dirty,
    revision,
    isLoading: query.isLoading,
    error: query.error,
    saving: saveMutation.isPending,
    saveError: saveMutation.error && !isRevisionConflict(saveMutation.error) ? saveMutation.error : null,
    conflict,
    dismissConflict: () => setConflict(null),
    save,
    reload,
    applyToDraft,
    undo,
    undoStatus,
    snapshotCount: snapshots.current.size,
  };
}
