import { cx } from "../../ui";

/** Bordered panel holding report blocks. */
export const ReportPanel = ({ children, testId }) => (
  <div data-testid={testId} className="mt-10 rounded-[10px] border border-tint-line bg-surface px-5 py-6 sm:px-[30px]">
    {children}
  </div>
);

// Solid / soft colours per tone; "primary" is the brand teal, the others follow the score bands (interview-score-bands).
const SOLID = {
  primary: "bg-primary-600 text-white",
  success: "bg-success text-white dark:text-canvas",
  warning: "bg-warning text-white dark:text-canvas",
  danger: "bg-danger text-white dark:text-canvas",
};
const SOFT = {
  primary: "bg-primary-500/15 text-primary-text",
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  danger: "bg-danger/15 text-danger",
};

/** Small pill (verdict, priority, score ...). soft = tinted, otherwise solid; tone colours it (default brand teal). */
export const ReportChip = ({ children, soft = false, tone = "primary" }) => (
  <span
    className={cx(
      "inline-block rounded-full px-3 leading-[22px]",
      soft ? `${SOFT[tone] || SOFT.primary} text-[13px]` : `${SOLID[tone] || SOLID.primary} text-sm`
    )}
  >
    {children}
  </span>
);

/** Bulleted list with comfortable spacing; `render` returns the item content. */
export const ReportList = ({ items, render }) => (
  <ul className="m-0 list-disc space-y-1.5 pl-5 font-normal">
    {items.map((item, index) => (
      <li key={index}>{render(item)}</li>
    ))}
  </ul>
);
