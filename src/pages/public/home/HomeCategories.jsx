import { useTranslation } from "react-i18next";
import { FaArrowRight } from "react-icons/fa";
import { PageHeader, cx } from "../../../components/ui";
import { CATEGORIES } from "./home-job-filtering";

/** Category tiles with live counts. Clicking one toggles the ?category= filter and scrolls to the jobs. */
const HomeCategories = ({ counts, selected, onToggle }) => {
  const { t } = useTranslation("public");
  return (
    <section id="categories" className="scroll-mt-24 bg-surface py-8 sm:py-10">
      <div className="mx-auto max-w-page px-4">
        <PageHeader
          level={2}
          eyebrow={t("home.categoriesSection.eyebrow")}
          title={t("home.categoriesSection.title")}
          subtitle={t("home.categoriesSection.subtitle")}
          className="mb-5"
        />
        <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {CATEGORIES.map((category) => {
            const Icon = category.icon;
            const count = counts[category.id] || 0;
            const isSelected = selected.toLowerCase() === category.slug.toLowerCase();
            return (
              <li key={category.id}>
                <button
                  type="button"
                  onClick={() => onToggle(category.slug)}
                  aria-pressed={isSelected}
                  className={cx(
                    "group flex h-full w-full cursor-pointer items-center gap-3 rounded-card border p-4 text-left transition-[border-color,box-shadow] duration-200 hover:border-primary-500 hover:shadow-md motion-reduce:transition-none",
                    isSelected ? "border-primary-500 bg-tint shadow-md" : "border-line bg-surface shadow-sm"
                  )}
                >
                  <span className={cx("flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl", category.tone)}>
                    <Icon aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-snug text-ink">{t(`home.categories.${category.id}`)}</span>
                    <span className="block text-sm leading-snug text-muted">
                      {isSelected
                        ? t("home.categoriesSection.applied")
                        : count > 0
                          ? t("home.categoriesSection.openRoles", { n: count })
                          : t("home.categoriesSection.explore")}
                    </span>
                  </span>
                  <FaArrowRight className="shrink-0 text-xs text-primary-text transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};

export default HomeCategories;
