import { cx } from "../../ui";

/**
 * Report section folded by default (<details>): the detail a candidate opens on demand (per-question review, what to
 * check next time, job-requirement coverage), so the summary, the score bars and what to improve fit on one screen.
 * Renders nothing when there is no content (children === null/false), like ReportBlock.
 */
const ReportFoldout = ({ title, children, testId, defaultOpen = false, className = "" }) => {
  if (!children) return null;
  return (
    <details open={defaultOpen} data-testid={testId} className={cx("group mt-4 rounded-card border border-line bg-surface px-5 py-3", className)}>
      <summary className="cursor-pointer text-lg font-semibold leading-7 marker:text-primary-text">{title}</summary>
      <div className="mt-3 font-normal">{children}</div>
    </details>
  );
};

export default ReportFoldout;
