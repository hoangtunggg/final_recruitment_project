import { useTranslation } from "react-i18next";
import { textFor } from "../../utils/resume-studio/hints-model";
import HintList from "./HintList";

/** Hints under the summary, plus the bracket template (shown once) that says what a good summary holds. */
const SummaryHints = ({ id, view }) => {
  const { t, i18n } = useTranslation("cvStudio");
  const example = view?.hints.find((h) => h.example)?.example;
  const footer = example && (
    <p className="rounded-control border border-line bg-tint p-2 text-sm text-ink" data-testid="hint-template">
      <span className="block text-xs font-medium text-muted">{t("hints.template")}</span>
      {textFor(example, i18n.language)}
    </p>
  );
  return <HintList id={id} view={view} footer={footer || null} testId="summary-hints" />;
};

export default SummaryHints;
