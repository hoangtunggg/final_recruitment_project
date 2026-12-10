import { useTranslation } from "react-i18next";
import { FiPlus } from "react-icons/fi";
import { Button, Card } from "../ui";
import { SECTION_ORDER, addItem } from "../../utils/resume-studio/editor-model";
import BasicsEditor from "./BasicsEditor";
import FieldConfidenceLabel from "./FieldConfidenceLabel";
import ResumeSectionEditor from "./ResumeSectionEditor";

/**
 * Every section of the Resume schema. Controlled: `onChange(nextResume, confidenceKey)`.
 * `confidence` (optional) is the parse confirmation's label map; `rewrite` ({enabled, savedIds, onRewrite(target)}) is
 * only passed on the saved-document screen.
 */
const ResumeEditor = ({ value, onChange, confidence, rewrite }) => {
  const { t } = useTranslation("cvStudio");
  const edit = (fn, key) => onChange(fn(value), key);

  return (
    <div className="space-y-5" data-testid="resume-editor">
      {SECTION_ORDER.map((section) => (
        <Card key={section} padding="sm" as="section" aria-labelledby={`sec-${section}`}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 id={`sec-${section}`} className="text-lg font-bold text-ink">
              {t(`editor.sections.${section}`)}
            </h2>
            {section !== "basics" && value[section].length === 0 && <FieldConfidenceLabel value={confidence?.[section]} />}
          </div>
          {section === "basics" ? (
            <BasicsEditor basics={value.basics} confidence={confidence} edit={edit} />
          ) : (
            <div className="space-y-4">
              {value[section].map((item, index) => (
                <ResumeSectionEditor key={item.id} section={section} item={item} index={index} confidence={confidence} edit={edit} rewrite={rewrite} />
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
