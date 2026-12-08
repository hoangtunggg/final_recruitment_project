// Presentation items of the roadmap (kind "presentation": how to present your projects and experience), shown under
// the checkpoint path instead of inside a technical stage. Clicking one opens it in the same detail card.
import { FiMic } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { cx } from "../../ui";

const RoadmapPresentationItems = ({ extras, selectedIndex, onSelect }) => {
  const { t } = useTranslation("interview");
  if (!extras?.length) return null;
  return (
    <section className="mt-6 border-t border-tint-line pt-6" data-testid="interview-roadmap-presentation">
      <h3 className="flex items-center gap-2 text-xl font-bold">
        <FiMic aria-hidden="true" className="text-primary-text" />
        {t("roadmap.presentation.title")}
      </h3>
      <p className="mt-1 text-base text-muted">{t("roadmap.presentation.hint")}</p>
      <ul className="mt-3 space-y-2">
        {extras.map((cp) => (
          <li key={cp.key}>
            <button
              type="button"
              onClick={() => onSelect(cp.index)}
              aria-pressed={cp.index === selectedIndex}
              className={cx(
                "w-full rounded-xl border px-4 py-3 text-left text-lg font-semibold transition-colors hover:border-primary",
                cp.index === selectedIndex ? "border-primary bg-tint text-primary-text" : "border-tint-line"
              )}
            >
              {cp.item.topic}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default RoadmapPresentationItems;
