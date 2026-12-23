import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import settingService from "../../../services/settingService";
import { buildChanges, clientErrors, describeSaveError, hasBlockingErrors, toRaw } from "./runtime-settings-model";

/**
 * State of one runtime settings tab (spec 021): loads GET /api/settings/runtime, keeps the admin's edits as drafts next to the saved
 * items, saves only the changed keys (with the versions that were loaded), resets the keys of the tab.
 *   groups   registry groups the tab shows; a stable array (module constant), it is a dependency of the load
 * Returns { status "loading" | "ready" | "error", items, readonly, notice { type, message } | null, dismissNotice, busy "save" | "reset" | null,
 *           rawOf(key), setRaw(key, raw), errorsOf(key) { path: reason }, canSave, save(), reset(tabLabel), reload() }.
 * 400 -> the reasons stay on their fields until that field is edited; 409 -> the latest values are loaded and the drafts dropped.
 */
export default function useRuntimeSettings(groups) {
  const { t } = useTranslation("adminOps");
  const [loaded, setLoaded] = useState({ status: "loading", items: [], readonly: [] });
  const [edits, setEdits] = useState({}); // key -> draft, only for keys the admin touched
  const [serverErrors, setServerErrors] = useState({}); // key -> { path: reason } from the last 400
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await settingService.getRuntime();
      setLoaded({
        status: "ready",
        items: data.items.filter((item) => groups.includes(item.group)),
        readonly: groups.includes("flags") ? data.readonly || [] : [],
      });
      setEdits({});
      setServerErrors({});
      return true;
    } catch (error) {
      setLoaded((previous) => ({ ...previous, status: "error" }));
      setNotice({ type: "error", message: error.response?.data?.error || t("settings.runtime.errors.load") });
      return false;
    }
  }, [groups, t]);

  useEffect(() => {
    load();
  }, [load]);

  const { items } = loaded;
  const rawOf = useCallback(
    (key) => {
      if (Object.hasOwn(edits, key)) return edits[key];
      const item = items.find((candidate) => candidate.key === key);
      return item ? toRaw(item) : undefined;
    },
    [edits, items]
  );
  const setRaw = (key, raw) => {
    setEdits((previous) => ({ ...previous, [key]: raw }));
    setServerErrors((previous) => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
    setNotice(null);
  };
  // What is wrong with a key: the client's own check of the draft first, else what the server said about the last save.
  const errorsOf = (key) => {
    const item = items.find((candidate) => candidate.key === key);
    const own = item && Object.hasOwn(edits, key) ? clientErrors(item, edits[key]) : {};
    return Object.keys(own).length > 0 ? own : serverErrors[key] || {};
  };

  const changes = useMemo(() => buildChanges(items, rawOf), [items, rawOf]);
  const canSave = changes.length > 0 && !busy && !hasBlockingErrors(items, rawOf);

  // The server answers with the rows it wrote: swap them into the loaded items.
  const applyItems = (saved) => {
    const byKey = new Map(saved.map((item) => [item.key, item]));
    setLoaded((previous) => ({ ...previous, items: previous.items.map((item) => byKey.get(item.key) ?? item) }));
    setEdits({});
    setServerErrors({});
  };

  const save = async () => {
    setBusy("save");
    setNotice(null);
    try {
      const { data } = await settingService.updateRuntime(changes);
      applyItems(data.items);
      setNotice({ type: "success", message: t("settings.runtime.feedback.saved") });
    } catch (error) {
      const failure = describeSaveError(error);
      if (failure.kind === "conflict") {
        const reloaded = await load();
        if (reloaded) setNotice({ type: "error", message: t("settings.runtime.errors.conflict") });
      } else if (failure.kind === "invalid") {
        setServerErrors(failure.byKey);
        setNotice({ type: "error", message: t("settings.runtime.errors.invalid") });
      } else {
        setNotice({ type: "error", message: failure.message || t("settings.runtime.errors.save") });
      }
    } finally {
      setBusy(null);
    }
  };

  // Back to env / default for every key of the tab (a key without a saved value is skipped by the server).
  // resetNote: extra warning a tab adds to the confirm (Consent: users may have to agree again).
  const reset = async (tabLabel, resetNote) => {
    const question = t("settings.runtime.confirmReset", { tab: tabLabel });
    if (!window.confirm(resetNote ? `${question}\n\n${resetNote}` : question)) return;
    setBusy("reset");
    setNotice(null);
    try {
      const { data } = await settingService.resetRuntime(items.map((item) => item.key));
      applyItems(data.items);
      setNotice({ type: "success", message: t("settings.runtime.feedback.resetDone", { tab: tabLabel }) });
    } catch (error) {
      setNotice({ type: "error", message: error.response?.data?.error || t("settings.runtime.errors.reset") });
    } finally {
      setBusy(null);
    }
  };

  return {
    status: loaded.status, items, readonly: loaded.readonly, notice, dismissNotice: () => setNotice(null), busy,
    rawOf, setRaw, errorsOf, canSave, save, reset, reload: load,
  };
}
