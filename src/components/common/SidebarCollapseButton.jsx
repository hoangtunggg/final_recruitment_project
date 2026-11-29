import { FiChevronsLeft, FiChevronsRight } from "react-icons/fi";

/**
 * Desktop-only (lg+) row at the bottom of a sidebar, just above the user card.
 * Expanded: "« <label>" full-width row. Collapsed rail: a centered "»" icon (label stays as aria-label + title).
 * The caller passes the already translated `label` ("Collapse sidebar" / "Expand sidebar").
 * Props: collapsed (rail state), onToggle, controls (id of the <aside>), label, testId.
 * The row is 44px tall (touch target); only the icon is small.
 */
const SidebarCollapseButton = ({ collapsed, onToggle, controls, label, testId }) => {
  const Icon = collapsed ? FiChevronsRight : FiChevronsLeft;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-controls={controls}
      aria-expanded={!collapsed}
      aria-label={label}
      title={label}
      data-testid={testId}
      className={`mb-2 hidden h-11 w-full items-center rounded-control text-sm font-medium text-muted transition-colors hover:bg-tint hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 lg:flex ${
        collapsed ? "justify-center px-0" : "gap-3 px-3"
      }`}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  );
};

export default SidebarCollapseButton;
