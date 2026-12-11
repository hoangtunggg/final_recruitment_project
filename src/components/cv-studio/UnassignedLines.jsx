import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiPlus, FiX } from "react-icons/fi";
import { Button, Card } from "../ui";
import { LowOcrBadge } from "./FieldConfidenceLabel";
import { addLineToCustomSection } from "../../utils/resume-studio/editor-model";
import { validateResume } from "../../utils/resume-studio/validate-resume";

/**
 * Lines the parser could not place, shown beside the form. Each can be added to the CV (as a text item of an "Other"
 * section) or dismissed; the form stays the place to edit. Nothing here is saved by itself.
 */
const UnassignedLines = ({ lines, lowOcrLines, resume, onAdd }) => {
  const { t } = useTranslation("cvStudio");
  const [hidden, setHidden] = useState(() => new Set());
  const visible = lines.map((l, index) => ({ ...l, index })).filter((l) => !hidden.has(l.index));
  if (visible.length === 0) return null;
  const title = t("confirm.unassignedSectionTitle");
  const hide = (index) => setHidden((prev) => new Set(prev).add(index));

  return (
    <Card padding="sm" tone="tint" data-testid="unassigned-lines" as="aside" aria-label={t("confirm.unassigned")}>
      <h2 className="text-lg font-bold text-ink">{t("confirm.unassigned")}</h2>
      <p className="mt-1 text-sm text-muted">{t("confirm.unassignedHint")}</p>
      <ul className="mt-3 space-y-3">
        {visible.map((line) => {
          const next = addLineToCustomSection(resume, line.text, title);
          const fits = line.text.length <= 1000 && validateResume(next) === null;
          return (
            <li key={line.index} className="rounded-control border border-line bg-surface p-2.5 text-sm">
              <p className="break-words text-ink">{line.text}</p>
              {lowOcrLines?.has(line.line) && (
                <p className="mt-1">
                  <LowOcrBadge testId="unassigned-low" fieldKey={`line/${line.line}`} />
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<FiPlus aria-hidden="true" />}
                  disabled={!fits}
                  onClick={() => {
                    onAdd(next, `custom_sections/${line.index}`);
                    hide(line.index);
                  }}
                >
                  {t("confirm.unassignedAdd")}
                </Button>
                {!fits && <span className="self-center text-xs text-muted">{t("confirm.unassignedCantAdd")}</span>}
                <Button size="sm" variant="ghost" leftIcon={<FiX aria-hidden="true" />} onClick={() => hide(line.index)}>
                  {t("confirm.unassignedDismiss")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

export default UnassignedLines;
