import { useTranslation } from "react-i18next";
import { FiPlus } from "react-icons/fi";
import { Button, Card } from "../ui";
import { SECTION_ORDER, addItem } from "../../utils/resume-studio/editor-model";
import BasicsEditor from "./BasicsEditor";
import FieldConfidenceLabel from "./FieldConfidenceLabel";
import ResumeSectionEditor from "./ResumeSectionEditor";
import SectionReview from "./SectionReview";

/**
 * Every section of the Resume schema. Controlled: `onChange(nextResume, confidenceKey)`.
 * `confidence` (optional) is the parse confirmation's label map; `rewrite` ({enabled, savedIds, onRewrite(target)}) is
 * only passed on the saved-document screen. `tools` (optional, saved-document screen) = {sectionReview(section) -> props of
 * <SectionReview> | null, generateBullet(section, itemId), generateSummary} for the AI helpers.
 */
const ResumeEditor = ({ value, onChange, confidence, rewrite, tools }) => {
  const { t } = useTranslation("cvStudio");
  const edit = (fn, key) => onChange(fn(value), key);

  return (
    <div className="space-y-5" data-testid="resume-editor">
      {SECTION_ORDER.map((section) => (
        <Card key={section} padding="sm" as="section" aria-labelledby={`sec-${section}`}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 id={`sec-${section}`} tabIndex={-1} className="text-lg font-bold text-ink focus:outline-none focus-visible:shadow-focus">
              {t(`editor.sections.${section}`)}
            </h2>
            {section !== "basics" && value[section].length === 0 && <FieldConfidenceLabel value={confidence?.[section]} />}
          </div>
          {tools?.sectionReview(section) && <SectionReview {...tools.sectionReview(section)} />}
          {section === "basics" ? (
            <BasicsEditor basics={value.basics} confidence={confidence} edit={edit} generate={tools?.generateSummary} />
          ) : (
            <div className="space-y-4">
              {value[section].map((item, index) => (
                <ResumeSectionEditor key={item.id} section={section} item={item} index={index} confidence={confidence} edit={edit} rewrite={rewrite} tools={tools} />
              ))}
              <Button size="sm" variant="outline" leftIcon={<FiPlus aria-hidden="true" />} onClick={() => edit((r) => addItem(r, section).resume, `${section}/new`)} data-testid={`add-${section}`}>
                {t("editor.addItem")}
              </Button>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
};

export default ResumeEditor;
