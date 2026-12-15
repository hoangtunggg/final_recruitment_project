import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiClock } from "react-icons/fi";
import settingService from "../../../services/settingService";
import { Badge, Select } from "../../ui";
import { ADMIN_TBODY, ADMIN_TD_MUTED, ADMIN_TH, ADMIN_TABLE, ADMIN_THEAD, ADMIN_TR } from "../shared/admin-table-classes";
import AdminPagination from "../shared/AdminPagination";
import { AdminEmptyListState, AdminErrorState, AdminLoadingState, AdminTableCard } from "../shared/AdminListStates";
import { labelKey } from "./runtime-settings-model";
import { useValueText } from "./runtime-settings-ui";

const PAGE_SIZE = 20;

// One row = one key of one save or reset. Rows of the same save share a request_id and sit next to each other.
const HistoryRow = ({ entry, lng }) => {
  const { t } = useTranslation("adminOps");
  const text = useValueText();
  const shown = (value) => (value === null ? <em className="text-muted">{t("settings.runtime.history.fallback")}</em> : text(value));
  const who = entry.changed_by.name || entry.changed_by.id;
  return (
    <tr className={ADMIN_TR} data-testid="history-row" data-key={entry.key} data-action={entry.action}>
      <td className={ADMIN_TD_MUTED}>{new Date(entry.changed_at).toLocaleString(lng === "vi" ? "vi-VN" : "en-US")}</td>
      <td className="px-6 py-4 text-sm text-ink">{who}</td>
      <td className="px-6 py-4 text-sm text-ink">
        {t(`settings.runtime.labels.${labelKey(entry.key)}`, { defaultValue: entry.key })}
        <div className="text-xs text-muted"><code>{entry.key}</code></div>
      </td>
      <td className="px-6 py-4"><Badge size="sm" tone={entry.action === "reset" ? "warning" : "primary"}>{t(`settings.runtime.history.actions.${entry.action}`)}</Badge></td>
      <td className="px-6 py-4 text-sm text-ink max-w-md [overflow-wrap:anywhere]">
        {shown(entry.old_value)} <span aria-hidden="true">→</span><span className="sr-only">{t("settings.runtime.history.to")}</span> {shown(entry.new_value)}
      </td>
    </tr>
  );
};

/** Tab "Lịch sử thay đổi" (spec 021 US3): who changed which key, old -> new, when; newest first, filter by key, paged. */
const SettingsHistoryTab = () => {
  const { t, i18n } = useTranslation("adminOps");
  const [keys, setKeys] = useState([]); // for the filter
  const [filterKey, setFilterKey] = useState("");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0); // bumped by "retry"
  // `for` names the request the result belongs to: no result for the current one yet = loading (no setState needed to start loading).
  const [result, setResult] = useState({ for: "", status: "loading", items: [], pagination: null, message: "" });
  const current = `${filterKey}|${page}|${attempt}`;

  useEffect(() => {
    settingService.getRuntime().then(({ data }) => setKeys(data.items.map((item) => item.key))).catch(() => {}); // no filter list: "all" still works
  }, []);

  useEffect(() => {
    let stale = false;
    settingService
      .getRuntimeHistory({ key: filterKey || undefined, page, limit: PAGE_SIZE })
      .then(({ data }) => !stale && setResult({ for: current, status: "ready", items: data.items, pagination: data.pagination, message: "" }))
      .catch((error) => !stale && setResult({ for: current, status: "error", items: [], pagination: null, message: error.response?.data?.error || "" }));
    return () => { stale = true; };
  }, [filterKey, page, current]);

  const loading = result.for !== current;
  const { pagination, items } = result;

  return (
    <div className="space-y-4">
      <Select
        label={t("settings.runtime.history.filter")}
        value={filterKey}
        onChange={(event) => { setFilterKey(event.target.value); setPage(1); }}
        className="max-w-md"
        data-testid="history-filter"
      >
        <option value="">{t("settings.runtime.history.allKeys")}</option>
        {keys.map((key) => <option key={key} value={key}>{t(`settings.runtime.labels.${labelKey(key)}`, { defaultValue: key })}</option>)}
      </Select>

      <AdminTableCard>
        {loading && <AdminLoadingState text={t("settings.runtime.history.loading")} />}
        {!loading && result.status === "error" && (
          <AdminErrorState title={t("settings.runtime.history.loadFailed")} message={result.message} onRetry={() => setAttempt((value) => value + 1)} />
        )}
        {!loading && result.status === "ready" && items.length === 0 && (
          <AdminEmptyListState icon={<FiClock />} title={t("settings.runtime.history.emptyTitle")} description={t("settings.runtime.history.emptyBody")} />
        )}
        {!loading && result.status === "ready" && items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className={ADMIN_TABLE} data-testid="history-table">
                <thead className={ADMIN_THEAD}>
                  <tr>
                    {["when", "who", "setting", "action", "change"].map((column) => <th key={column} className={ADMIN_TH}>{t(`settings.runtime.history.columns.${column}`)}</th>)}
                  </tr>
                </thead>
                <tbody className={ADMIN_TBODY}>
                  {items.map((entry) => <HistoryRow key={entry.id} entry={entry} lng={i18n.language} />)}
                </tbody>
              </table>
            </div>
            <AdminPagination
              currentPage={pagination.currentPage}
              totalPages={pagination.totalPages}
              total={pagination.total}
              limit={pagination.limit}
              noun={t("settings.runtime.history.noun")}
              hasPrev={pagination.hasPrev}
              hasNext={pagination.hasNext}
              onPrev={() => setPage((value) => value - 1)}
              onNext={() => setPage((value) => value + 1)}
            />
          </>
        )}
      </AdminTableCard>
    </div>
  );
};

export default SettingsHistoryTab;
