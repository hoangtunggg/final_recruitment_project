import React from "react";
import { Link } from "react-router-dom";
import { Card } from "../ui";

const TONES = {
  primary: { icon: "bg-tint border-tint-line text-primary-text", chip: "bg-tint text-primary-text" },
  success: { icon: "bg-success/10 border-success/30 text-success [--icon-accent:currentColor]", chip: "bg-success/10 text-success" },
  warning: { icon: "bg-warning/10 border-warning/30 text-warning [--icon-accent:currentColor]", chip: "bg-warning/10 text-warning" },
  neutral: { icon: "bg-tint border-line text-muted", chip: "bg-tint text-muted" },
};

/**
 * Compact headline metric card (about 96-112px tall) shared by the employer dashboard / analytics / interviews
 * pages and the admin dashboard.
 *   row 1: 36px tinted icon + 13px muted label (sentence case)      row 2: 26px bold value      row 3: 12px caption
 * Props: icon (from ui/workspace-icons), tone, label, value, footnote (one-line caption, truncated),
 *        chip {text, tone?} (optional pill on the label row: only pass one that carries a number),
 *        to (optional route; renders the whole card as a link).
 */
const EmployerStatCard = ({ to, icon, tone = "primary", chip, label, value, footnote }) => {
  const Icon = icon;
  const card = (
    <Card interactive={Boolean(to)} className="h-full min-w-0 py-3" padding="sm">
      <div className="flex items-center gap-2">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-control border ${TONES[tone].icon}`}
        >
          <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
        </span>
        <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-muted" title={label}>
          {label}
        </p>
        {chip && (
          <span
            className={`shrink-0 rounded-pill px-2 py-0.5 text-xs font-semibold ${TONES[chip.tone || tone].chip}`}
          >
            {chip.text}
          </span>
        )}
      </div>
      <p className="mt-1 text-[26px] font-extrabold leading-8 tabular-nums text-ink">{value}</p>
      {footnote && (
        <p className="truncate text-xs text-muted" title={typeof footnote === "string" ? footnote : undefined}>
          {footnote}
        </p>
      )}
    </Card>
  );
  return to ? (
    <Link to={to} className="block rounded-card">
      {card}
    </Link>
  ) : (
    card
  );
};

export default EmployerStatCard;
