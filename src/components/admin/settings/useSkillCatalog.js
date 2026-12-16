import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import skillCatalogService from "../../../services/skillCatalogService";
import { describeCatalogError } from "./skill-catalog-model";

const REFRESH_AFTER = ["createDraft", "discardDraft", "publish"];

/**
 * State of the "Danh mục kỹ năng" tab (spec 021 US6): loads the published version and the draft, and runs the draft edits.
 * Returns { status "loading" | "ready" | "error", published, draft, versions, notice { type, message } | null, dismissNotice, busy (an action
 *   name) | null, reload(), run(action, ...args) -> Promise<boolean> }.
 * run(action) calls skillCatalogService[action]; true = it worked. A failure is shown as a notice (the server's rule code, translated) and
 * leaves the screen as it was; a success replaces the draft (or the published version after "publish") with the server's answer.
 */
export default function useSkillCatalog() {
  const { t } = useTranslation("adminOps");
  const [state, setState] = useState({ status: "loading", published: null, draft: null, versions: [] });
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await skillCatalogService.getOverview();
      setState({ status: "ready", published: data.published, draft: data.draft, versions: data.versions });
      return true;
    } catch (error) {
      setState((previous) => ({ ...previous, status: "error" }));
      setNotice({ type: "error", message: error.response?.data?.error || t("settings.skillCatalog.errors.load") });
      return false;
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const failureMessage = (error) => {
    const { code, details } = describeCatalogError(error);
    return t(`settings.skillCatalog.errors.${code}`, { defaultValue: t("settings.skillCatalog.errors.request_failed"), ...details });
  };

  const run = async (action, ...args) => {
    setBusy(action);
    setNotice(null);
    try {
      const { data } = await skillCatalogService[action](...args);
      if (REFRESH_AFTER.includes(action)) await load(); // these change what the published version / the draft / the version list hold
      else setState((previous) => ({ ...previous, draft: data.draft }));
      if (action === "publish") setNotice({ type: "success", message: t("settings.skillCatalog.feedback.published") });
      return true;
    } catch (error) {
      setNotice({ type: "error", message: failureMessage(error) });
      if (describeCatalogError(error).code === "no_draft") await load(); // someone else published or discarded it
      return false;
    } finally {
      setBusy(null);
    }
  };

  return { ...state, notice, dismissNotice: () => setNotice(null), busy, reload: load, run };
}
