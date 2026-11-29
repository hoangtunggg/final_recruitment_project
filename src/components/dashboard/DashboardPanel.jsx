import React from "react";
import { Card } from "../ui";

/** Overview section: title + one muted line + "view all" action in a 56px header, then a body (rows / skeleton / empty state). */
const DashboardPanel = ({ title, subtitle, actionLabel, onAction, children }) => (
  <Card as="section" padding="none" className="min-w-0 overflow-hidden">
    <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
      <div className="min-w-0">
        <h2 className="truncate text-base font-bold leading-snug text-ink">{title}</h2>
        {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
      </div>
      {onAction && (
        <button type="button" onClick={onAction} className="min-h-10 shrink-0 cursor-pointer whitespace-nowrap text-sm font-semibold text-primary-text hover:underline">
          {actionLabel}
        </button>
      )}
    </div>
    {children}
  </Card>
);

/** Placeholder rows while a panel loads (same row height as the real rows, so nothing jumps). */
export const PanelSkeleton = () => (
  <div className="divide-y divide-line" aria-hidden="true">
    {[1, 2, 3].map((i) => (
      <div key={i} className="flex animate-pulse items-center justify-between gap-4 px-4 py-3">
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-1/3 rounded bg-tint" />
          <div className="h-3 w-1/2 rounded bg-tint" />
        </div>
        <div className="h-6 w-20 rounded-pill bg-tint" />
      </div>
    ))}
  </div>
);

export default DashboardPanel;
