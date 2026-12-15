import { useContext } from "react";
import { createPortal } from "react-dom";
import { WorkspaceHeaderContext } from "../common/workspace-header-context";
import { cx } from "./ui-styles";

/**
 * Page title block.
 * Props: title (required), subtitle, eyebrow (small teal label above), actions (node, right side),
 *        align "left" | "center" (default "left"), level 1-4 heading level (default 1), className.
 *
 * Two renderings:
 *  - Inside a workspace layout (admin, employer: they provide WorkspaceHeaderContext) a level-1 left-aligned
 *    header is portalled into the layout's top bar, so the page shows ONE header layer: the h1 (18-20px, truncated)
 *    + optional one-line muted subtitle on the left, the page actions on the right (wrapping under the title when
 *    the bar is full). `eyebrow` and `className` are ignored there; put a back link into `actions` instead.
 *  - Everywhere else (public sections, interview screens, centered / level 2+) it renders inline as the Figma
 *    intro: 40px/800 title + muted lead.
 */
const PageHeader = ({
  title,
  subtitle,
  eyebrow,
  actions,
  align = "left",
  level = 1,
  className = "",
}) => {
  const slot = useContext(WorkspaceHeaderContext);
  const centered = align === "center";

  if (slot !== undefined && level === 1 && !centered) {
    // The layout's slot mounts right after the first render; until then there is nothing to portal into.
    if (!slot) return null;
    return createPortal(
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="truncate text-lg font-extrabold leading-tight text-ink sm:text-xl">{title}</h1>
          {subtitle && (
            <p
              className="hidden truncate text-sm leading-snug text-muted sm:block"
              title={typeof subtitle === "string" ? subtitle : undefined}
            >
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">{actions}</div>}
      </div>,
      slot
    );
  }

  const Heading = `h${level}`;
  return (
    <header
      className={cx(
        "flex flex-wrap items-end justify-between gap-4",
        centered && "flex-col items-center text-center",
        className
      )}
    >
      <div className={cx("min-w-0 max-w-3xl", centered && "mx-auto")}>
        {eyebrow && (
          <p className="mb-1 text-sm font-semibold uppercase tracking-wider text-primary-text">
            {eyebrow}
          </p>
        )}
        <Heading className="text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
          {title}
        </Heading>
        {subtitle && (
          <p className="mt-2 text-base text-muted sm:text-xl sm:leading-7">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className={cx("flex flex-wrap items-center gap-3", centered && "justify-center")}>
          {actions}
        </div>
      )}
    </header>
  );
};

export default PageHeader;
