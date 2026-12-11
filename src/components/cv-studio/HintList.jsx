import { useTranslation } from "react-i18next";
import { textFor } from "../../utils/resume-studio/hints-model";

/**
 * Hints of one place (a bullet, an item or the summary) as plain text, or the "edited since the save" note instead of them.
 * `view` = {hints, stale} | null. `id` is what the editor field points at with aria-describedby. `footer` (optional) goes under the list.
 * A hint is only text: no button, no apply, no diff, no copy.
 */
const HintList = ({ id, view, footer = null, testId = "hints-list" }) => {
  const { t, i18n } = useTranslation("cvStudio");
  if (!view || view.hints.length === 0) return null;
  if (view.stale) {
    return <p id={id} className="text-sm text-warning" data-testid="hint-stale">{t("hints.stale")}</p>;
  }
  const list = (
    <ul id={footer ? undefined : id} className="list-disc space-y-1 pl-5 text-sm text-muted" data-testid={testId}>
      {view.hints.map((hint) => (
        <li key={hint.code} data-code={hint.code} data-testid="hint">{textFor(hint.message, i18n.language)}</li>
      ))}
    </ul>
  );
  return footer ? <div id={id} className="space-y-2">{list}{footer}</div> : list;
};

export default HintList;
