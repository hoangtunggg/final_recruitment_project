import React from "react";
import { useTranslation } from "react-i18next";
import { FiBookmark, FiBriefcase, FiCalendar, FiCheckCircle } from "react-icons/fi";
import { Card } from "../ui";

const KPIS = [
  { id: "applications", stat: "applied", icon: FiBriefcase, tone: "primary", tab: "applications", filter: "all" },
  { id: "interviews", stat: "interviews", icon: FiCalendar, tone: "warning", tab: "applications", filter: "interview" },
  { id: "offers", stat: "offers", icon: FiCheckCircle, tone: "success", tab: "applications", filter: "offered" },
  { id: "saved", stat: "saved", icon: FiBookmark, tone: "primary", tab: "saved" },
];

const ICON_TONES = {
  primary: "bg-tint border-tint-line text-primary-text",
  success: "bg-success/10 border-success/30 text-success",
  warning: "bg-warning/10 border-warning/30 text-warning",
};

/**
 * The four headline numbers as compact cards (about 100px tall, 2 per row on tablet, 4 on desktop):
 * 28px tinted icon + 13px muted label, 26px value, one 12px caption. Each card is a button that opens the matching
 * tab (the applications tab can be pre-filtered by status).
 */
const DashboardKpiRow = ({ stats, onTabChange }) => {
  const { t } = useTranslation("candidate");

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
      {KPIS.map((kpi) => {
        const { id, stat, tone, tab, filter } = kpi;
        const Icon = kpi.icon;
        return (
          <Card
            key={id}
            as="button"
            type="button"
            interactive
            padding="sm"
            onClick={() => (filter ? onTabChange(tab, filter) : onTabChange(tab))}
            className="min-w-0 py-3 text-left"
            data-testid={`kpi-${id}`}
          >
            <span className="flex items-center gap-2">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-control border ${ICON_TONES[tone]}`} aria-hidden="true">
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-muted">{t(`kpi.${id}.label`)}</span>
            </span>
            <span className="mt-1 block text-[26px] font-extrabold leading-8 tabular-nums text-ink">{stats?.[stat] ?? 0}</span>
            <span className="block truncate text-xs text-muted">{t(`kpi.${id}.hint`)}</span>
          </Card>
        );
      })}
    </div>
  );
};

export default DashboardKpiRow;
