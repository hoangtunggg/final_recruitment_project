import { useTranslation } from "react-i18next";
import { SettingMeta } from "./RuntimeSettingParts";
import RuntimeTabShell from "./RuntimeTabShell";
import StatusOptionRow from "./StatusOptionRow";
import { STATUS_OPTIONS_KEY, STATUS_TAB_GROUPS } from "./runtime-settings-model";
import { moveStatus, withStatusField } from "./status-options-model";
import useRuntimeSettings from "./useRuntimeSettings";

/**
 * Tab "Trạng thái hồ sơ" (spec 021 US7, FR-021): rename, reorder and hide the 9 fixed application statuses in the list employers (and
 * admins) pick from when they change an application's status. New status codes cannot be added here. One setting, "applications.status_options".
 */
const StatusOptionsTab = () => {
  const { t } = useTranslation("adminOps");
  const state = useRuntimeSettings(STATUS_TAB_GROUPS);
  const item = state.items.find((candidate) => candidate.key === STATUS_OPTIONS_KEY);
  const raw = item ? state.rawOf(STATUS_OPTIONS_KEY) : null;
  const errors = item ? state.errorsOf(STATUS_OPTIONS_KEY) : {};
  const update = (next) => state.setRaw(STATUS_OPTIONS_KEY, next);

  return (
    <RuntimeTabShell state={state} tabLabel={t("settings.tabs.statusOptions")}>
      {item && (
        <section data-testid="runtime-status-options" className="space-y-2">
          <p className="text-sm text-muted">{t("settings.runtime.statusOptions.intro")}</p>
          <SettingMeta item={item} />
          <ol className="divide-y divide-line">
            {raw.map((row, index) => (
              <StatusOptionRow
                key={row.code}
                row={row}
                index={index}
                last={raw.length - 1}
                errors={errors}
                onChange={(field, value) => update(withStatusField(raw, row.code, field, value))}
                onMove={(delta) => update(moveStatus(raw, row.code, delta))}
              />
            ))}
          </ol>
        </section>
      )}
    </RuntimeTabShell>
  );
};

export default StatusOptionsTab;
