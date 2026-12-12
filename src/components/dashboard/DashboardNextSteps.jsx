import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiBriefcase, FiChevronRight, FiClock, FiMap, FiMic, FiUpload } from "react-icons/fi";
import { cx } from "../ui";
import useInterviewNumber from "../../hooks/useInterviewNumber";
import { fetchHistory } from "../../services/interviewService";
import DashboardPanel from "./DashboardPanel";
import { buildCandidateNextSteps } from "./candidate-next-steps";

// Where each step leads: a dashboard tab (button) or a page (link).
const TARGETS = {
  uploadCv: { icon: FiUpload, tab: "resumes" },
  firstInterview: { icon: FiMic, to: "/interview" },
  practiceAgain: { icon: FiClock, to: "/interview" },
  followRoadmap: { icon: FiMap, to: "/interview/roadmap" },
  firstApplication: { icon: FiBriefcase, tab: "recommended" },
};

const rowClass =
  "flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500";

/**
 * "What to do next" on the overview: up to three actions from the candidate's real data (CV, applications, AI
 * interview history; see candidate-next-steps.js). Waits for the data so nothing jumps, and renders nothing when there
 * is nothing to suggest. A failed history request only drops the interview items.
 */
const DashboardNextSteps = ({ resumesCount, applicationsCount, loading, onTabChange }) => {
  const { t } = useTranslation("candidate");
  const num = useInterviewNumber();
  const [history, setHistory] = useState(undefined); // undefined = loading, null = unknown

  useEffect(() => {
    const controller = new AbortController();
    fetchHistory(controller.signal)
      .then((items) => setHistory(Array.isArray(items) ? items : null))
      .catch((error) => {
        if (error?.name !== "AbortError") setHistory(null);
      });
    return () => controller.abort();
  }, []);

  if (loading || history === undefined) return null;
  const steps = buildCandidateNextSteps({ resumesCount, applicationsCount, history });
  if (!steps.length) return null;

  return (
    <DashboardPanel title={t("nextSteps.title")} subtitle={t("nextSteps.subtitle")}>
      <ul className="divide-y divide-line" data-testid="dashboard-next-steps">
        {steps.map((step) => {
          const target = TARGETS[step.id];
          const Icon = target.icon;
          const values = step.values?.score != null ? { ...step.values, score: num(step.values.score) } : step.values;
          const content = (
            <>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint text-primary-text">
                <Icon aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{t(`nextSteps.${step.id}.title`, values)}</span>
                <span className="block truncate text-[13px] text-muted">{t(`nextSteps.${step.id}.text`, values)}</span>
              </span>
              <FiChevronRight className="shrink-0 text-muted" aria-hidden="true" />
            </>
          );
          return (
            <li key={step.id} data-step={step.id}>
              {target.to ? (
                <Link to={target.to} className={cx(rowClass)}>
                  {content}
                </Link>
              ) : (
                <button type="button" onClick={() => onTabChange(target.tab)} className={rowClass}>
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </DashboardPanel>
  );
};

export default DashboardNextSteps;
