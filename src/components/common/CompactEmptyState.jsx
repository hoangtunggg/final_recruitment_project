/**
 * Compact empty state for panels inside the admin / employer workspaces (about 150px tall, no dashed box):
 * 32px icon, one title, one optional sentence, one optional action.
 * Props: icon (node), title (required), description, action (node, e.g. a small <Button>), className.
 * Use `ui/EmptyState` for full-page empty states instead.
 */
const CompactEmptyState = ({ icon, title, description, action, className = "" }) => (
  <div className={`flex flex-col items-center justify-center gap-1 px-4 py-6 text-center ${className}`}>
    {icon && (
      <span
        aria-hidden="true"
        className="mb-1 flex h-8 w-8 items-center justify-center rounded-full bg-tint text-base text-primary-text"
      >
        {icon}
      </span>
    )}
    <h3 className="text-sm font-semibold text-ink">{title}</h3>
    {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export default CompactEmptyState;
