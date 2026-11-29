/**
 * The single header layer of a workspace page (admin, employer, ...), rendered as the first child of <main>.
 *   [leading (mobile menu button)] [title slot: page title + subtitle + page actions] [chrome: language, theme, bell, CTA]
 * Props:
 *  - slotRef    callback ref (a useState setter) that receives the title-slot node; the layout provides that node via
 *               WorkspaceHeaderContext and ui/PageHeader portals the page title and actions into it
 *  - leading    node before the slot (the < lg menu button), already shrink-0
 *  - children   always-on controls on the right
 *  - stickyTop  Tailwind `top-*` class that keeps the bar below the fixed 5-colour TopBar
 * 64px minimum height (lines up with the sidebar brand row). Below `sm` the slot drops to its own full-width row under
 * the menu button + controls; from `sm` up it wraps onto a second row only when title, actions and controls do not fit.
 * No overflow-hidden here (the bell dropdown hangs below the bar); only the h1 inside the slot truncates.
 */
const WorkspaceTopBar = ({ slotRef, leading, children, stickyTop = "top-1.5" }) => (
  <header
    className={`sticky ${stickyTop} z-30 flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface px-4 py-2 transition-colors sm:px-6 lg:px-8`}
  >
    {leading}
    <div ref={slotRef} className="order-last flex min-w-0 basis-full items-center sm:order-none sm:flex-1 sm:basis-40" />
    <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">{children}</div>
  </header>
);

export default WorkspaceTopBar;
