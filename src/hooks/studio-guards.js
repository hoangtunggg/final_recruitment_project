// Pure helpers of the CV Studio hooks (no React): undo snapshots kept in tab memory and the stale-response guard.
// Nothing here touches localStorage / sessionStorage on purpose: CV content never leaves memory.

export const MAX_SNAPSHOTS = 20;

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Stack of "state before an apply" snapshots, newest last, at most `max` (the oldest is dropped). */
export function createSnapshotStack(max = MAX_SNAPSHOTS) {
  let items = [];
  return {
    /** @param {{title: string, content: object}} before  @param {{title: string, content: object}} after */
    push(before, after, label = null) {
      items.push({ before: structuredClone(before), after: structuredClone(after), label });
      if (items.length > max) items = items.slice(items.length - max);
    },
    get size() {
      return items.length;
    },
    peek: () => items[items.length - 1] ?? null,
    /**
     * Latest snapshot against the current draft: "empty" | "clean" (draft is exactly what the apply produced:
     * undo without asking) | "edited" (user changed things since: ask before going back).
     */
    status(current) {
      const top = items[items.length - 1];
      if (!top) return "empty";
      return sameJson(top.after, current) ? "clean" : "edited";
    },
    /** Removes and returns the latest snapshot's `before`, or null. */
    pop() {
      const top = items.pop();
      return top ? top.before : null;
    },
    /** Removes the latest snapshot and returns {before, label} (label = the applied suggestion's conflict_key), or null. */
    popEntry() {
      const top = items.pop();
      return top ? { before: top.before, label: top.label } : null;
    },
    clear() {
      items = [];
    },
  };
}

/**
 * Drops responses that belong to another document, revision or JD selection (`jdKey`) than the one on screen.
 * `setCurrent` is called whenever the screen's document/revision changes; a request takes a `ticket` when it starts
 * and checks `isCurrent(ticket)` when it finishes.
 */
export function createStaleGuard() {
  let current = { id: null, revision: null, jdKey: "none" };
  return {
    setCurrent(id, revision, jdKey = "none") {
      current = { id, revision, jdKey };
    },
    ticket: () => ({ ...current }),
    isCurrent: (ticket) => ticket.id === current.id && ticket.revision === current.revision && ticket.jdKey === current.jdKey,
    sameDocument: (ticket) => ticket.id === current.id,
  };
}

/**
 * Applied suggestions since the last review of one document revision. A suggestion's `conflict_key` stays disabled
 * while it is applied and is released again when that apply is undone. A different scope reads as "nothing applied".
 */
export const scopeOf = (documentId, revision) => `${documentId}:${revision}`;
export const emptyApplied = (scope) => ({ scope, keys: new Set(), count: 0 });

export function applyKey(state, scope, conflictKey) {
  const base = state.scope === scope ? state : emptyApplied(scope);
  const keys = new Set(base.keys);
  if (conflictKey) keys.add(conflictKey);
  return { scope, keys, count: base.count + 1 };
}

/** Undo of one apply: its key is enabled again and the apply no longer counts towards "needs re-check". */
export function releaseKey(state, conflictKey) {
  if (!conflictKey) return state;
  const keys = new Set(state.keys);
  keys.delete(conflictKey);
  return { ...state, keys, count: Math.max(0, state.count - 1) };
}

export const isKeyDisabled = (state, conflictKey) => Boolean(conflictKey) && state.keys.has(conflictKey);

/**
 * Remembers that the user kept typing while a save was in flight. When the saved document arrives the draft restarts
 * from the server copy, except that `resolve` returns the CURRENT draft once (read at reset time, so keystrokes typed
 * between the answer and the reset are kept too).
 */
export function createKeepSlot() {
  let kept = false;
  return {
    keep() {
      kept = true;
    },
    resolve(serverDraft, currentDraft) {
      const out = kept && currentDraft ? currentDraft : serverDraft;
      kept = false;
      return out;
    },
    clear() {
      kept = false;
    },
  };
}

/** Reason to keep the draft after a save: it differs from what was sent. */
export const editedDuringSave = (current, sent) => JSON.stringify(current) !== JSON.stringify(sent);

/**
 * Undo of the latest apply on `stack` against the current draft. Returns "empty" | "needs_confirm" | {before} (the
 * state to go back to). `onUndone(label)` receives the undone suggestion's conflict_key so the caller can release it.
 */
export function undoLatest(stack, current, { confirmed = false, onUndone } = {}) {
  const state = stack.status(current);
  if (state === "empty") return "empty";
  if (state === "edited" && !confirmed) return "needs_confirm";
  const entry = stack.popEntry();
  onUndone?.(entry.label);
  return { before: entry.before };
}
