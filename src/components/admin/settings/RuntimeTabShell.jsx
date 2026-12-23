import { useTranslation } from "react-i18next";
import { FiSave } from "react-icons/fi";
import { Button } from "../../ui";
import AdminNoticeBanner from "../shared/AdminNoticeBanner";
import { AdminErrorState, AdminLoadingState } from "../shared/AdminListStates";

/**
 * What the runtime tabs of SystemSettings share (spec 021): loading / load-failed states, the result banner, and their OWN
 * "reset to default" + "save" footer (the page's footer belongs to the legacy tabs and is hidden on these).
 * Props: state (the object useRuntimeSettings returns), tabLabel (name of the tab for the confirm and the banner), resetNote (optional extra
 * warning in the reset confirm), children (the form).
 */
const RuntimeTabShell = ({ state, tabLabel, resetNote, children }) => {
  const { t } = useTranslation("adminOps");
  const { status, notice, dismissNotice, busy, canSave, save, reset, reload } = state;

  if (status === "loading") return <AdminLoadingState text={t("settings.runtime.loading")} />;
  if (status === "error") {
    return <AdminErrorState title={t("settings.runtime.errors.load")} message={notice?.message || ""} onRetry={reload} />;
  }

  return (
    <div className="space-y-6">
      <AdminNoticeBanner notification={notice} onDismiss={dismissNotice} />
      {children}
      {/* Spans the card: the page puts the tab inside a p-6 box */}
      <div className="-mx-6 -mb-6 px-6 py-4 bg-tint border-t border-line flex flex-col sm:flex-row items-center justify-between gap-3">
        <Button variant="outline" disabled={Boolean(busy)} onClick={() => reset(tabLabel, resetNote)} className="w-full sm:w-auto" data-testid="runtime-reset">
          {busy === "reset" ? t("settings.runtime.actions.resetting") : t("settings.runtime.actions.reset", { tab: tabLabel })}
        </Button>
        <Button
          disabled={!canSave}
          loading={busy === "save"}
          onClick={save}
          leftIcon={<FiSave className="w-4 h-4" />}
          className="w-full sm:w-auto"
          data-testid="runtime-save"
        >
          {busy === "save" ? t("settings.runtime.actions.saving") : t("settings.runtime.actions.save")}
        </Button>
      </div>
    </div>
  );
};

export default RuntimeTabShell;
