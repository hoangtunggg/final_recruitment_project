import React from "react";
import { Link } from "react-router-dom";
import { FiActivity } from "react-icons/fi";
import { CalendarIcon, ChartIcon, JobsIcon, PeopleIcon } from "../../../components/ui/workspace-icons";
import { useTranslation } from "react-i18next";
import { Button, Card } from "../../../components/ui";

// `key` maps to employer:dashboard.quick.<key>.title / .text (the text becomes the link tooltip)
const ACTIONS = [
  { key: "manageJobs", icon: JobsIcon, href: "/employer/jobs" },
  { key: "tracking", icon: PeopleIcon, href: "/employer/applicants" },
  { key: "interviews", icon: CalendarIcon, href: "/employer/interviews" },
  { key: "analytics", icon: ChartIcon, href: "/employer/analytics" },
];

/** One compact strip of shortcuts to the main employer workflows plus the workflow-demo trigger (post-job lives in the top bar). */
const QuickActionsPanel = ({ onOpenWorkflowDemo }) => {
  const { t } = useTranslation("employer");
  return (
    <Card padding="sm" className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <h2 className="mr-2 text-sm font-extrabold text-ink">{t("dashboard.quick.title")}</h2>
      {ACTIONS.map(({ key, icon, href }) => {
        const Icon = icon;
        return (
          <Link
            key={key}
            to={href}
            title={t(`dashboard.quick.${key}.text`)}
            className="inline-flex h-10 items-center gap-2 rounded-pill border border-line bg-tint/50 px-3.5 text-sm font-semibold text-ink transition-colors hover:border-tint-line hover:bg-tint hover:text-primary-text"
          >
            <Icon className="h-4 w-4 text-primary-text" aria-hidden="true" />
            {t(`dashboard.quick.${key}.title`)}
          </Link>
        );
      })}
      <Button variant="ghost" size="sm" onClick={onOpenWorkflowDemo} leftIcon={<FiActivity />} className="ml-auto">
        {t("dashboard.quick.workflowDemo")}
      </Button>
    </Card>
  );
};

export default QuickActionsPanel;
