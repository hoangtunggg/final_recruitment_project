import { useTranslation } from "react-i18next";
import { FaChevronLeft, FaChevronRight } from "react-icons/fa";
import { cx } from "./ui-styles";

/**
 * Page numbers to show: always the first and last page, the current page and one neighbour
 * on each side; gaps become "…". Example for page 6 of 20: 1 … 5 6 7 … 20.
 */
const visiblePages = (current, total) => {
  const pages = [];
  for (let page = 1; page <= total; page += 1) {
    if (page === 1 || page === total || Math.abs(page - current) <= 1) pages.push(page);
    else if (pages[pages.length - 1] !== "…") pages.push("…");
  }
  return pages;
};

const BASE =
  "inline-flex h-10 min-w-10 items-center justify-center rounded-control border px-3 text-sm font-semibold transition-colors";

/**
 * Numbered pager for public lists. Renders nothing when there is a single page.
 * Props: page (1-based), totalPages, onChange(page).
 */
const Pagination = ({ page, totalPages, onChange, className }) => {
  const { t } = useTranslation("common");
  if (totalPages <= 1) return null;

  const button = (target, label, content, disabled = false) => (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(target)}
      className={cx(
        BASE,
        "cursor-pointer border-line bg-surface text-ink hover:border-primary hover:text-primary-text",
        "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink"
      )}
    >
      {content}
    </button>
  );

  return (
    <nav aria-label={t("pagination.label")} data-testid="pagination" className={cx("flex flex-wrap items-center justify-center gap-2", className)}>
      {button(page - 1, t("actions.previous"), <FaChevronLeft aria-hidden="true" />, page <= 1)}
      {visiblePages(page, totalPages).map((item, index) =>
        item === "…" ? (
          <span key={`gap-${index}`} className="px-1 text-muted" aria-hidden="true">
            …
          </span>
        ) : item === page ? (
          <span key={item} aria-current="page" className={cx(BASE, "border-primary-600 bg-primary-600 text-white")}>
            {item}
          </span>
        ) : (
          <span key={item}>{button(item, t("pagination.goTo", { page: item }), item)}</span>
        )
      )}
      {button(page + 1, t("actions.next"), <FaChevronRight aria-hidden="true" />, page >= totalPages)}
    </nav>
  );
};

export default Pagination;
