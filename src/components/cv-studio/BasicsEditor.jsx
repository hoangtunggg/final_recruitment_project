import { useTranslation } from "react-i18next";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import { Button, Input, Select } from "../ui";
import { FIELDS, LINK_TYPES, addLink, confidenceKey, removeLink, setLink, setScalar } from "../../utils/resume-studio/editor-model";
import EditorField from "./EditorField";
import FieldConfidenceLabel from "./FieldConfidenceLabel";
import GenerateButton from "./GenerateButton";

/** Contact block, headline, summary and links. `generate` = {entry, onGenerate} adds "Gợi ý phần tóm tắt" under the summary. */
const BasicsEditor = ({ basics, confidence, edit, generate }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.basics.map(([field, max, multiline]) => (
          <div key={field} className={multiline ? "sm:col-span-2" : undefined}>
            <EditorField
              section="basics"
              field={field}
              max={max}
              multiline={multiline}
              value={basics[field]}
              confidence={confidence?.[confidenceKey("basics", field)]}
              onChange={(value) => edit((r) => setScalar(r, "basics", null, field, value), confidenceKey("basics", field))}
            />
            {field === "summary" && generate && (
              <div className="mt-2">
                <GenerateButton testId="generate-summary-button" label={t("generate.summaryButton")} id="gen-summary" entry={generate.entry} onClick={generate.onGenerate} />
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-ink">{t("editor.fields.links")}</p>
          <FieldConfidenceLabel value={confidence?.["basics/links"]} />
        </div>
        {basics.links.map((link, index) => {
          const key = confidenceKey("basics", "links", link.id, "url");
          return (
            <div key={link.id} className="grid items-end gap-3 sm:grid-cols-[160px_1fr_auto]" data-testid="link-row">
              <Select
                label={t("editor.fields.linkType")}
                value={link.type}
                onChange={(e) => edit((r) => setLink(r, link.id, { type: e.target.value }), key)}
              >
                {LINK_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`editor.linkTypes.${type}`)}
                  </option>
                ))}
              </Select>
              <div className="space-y-1">
                <Input
                  label={t("editor.linkN", { n: index + 1 })}
                  value={link.url}
                  maxLength={500}
                  onChange={(e) => edit((r) => setLink(r, link.id, { url: e.target.value }), key)}
                />
                <FieldConfidenceLabel value={confidence?.[key]} />
              </div>
              <Button size="sm" variant="ghost" aria-label={t("editor.removeLinkN", { n: index + 1 })} onClick={() => edit((r) => removeLink(r, link.id), key)}>
                <FiTrash2 aria-hidden="true" />
              </Button>
            </div>
          );
        })}
        <Button size="sm" variant="outline" leftIcon={<FiPlus aria-hidden="true" />} onClick={() => edit((r) => addLink(r).resume, confidenceKey("basics", "links", "new"))}>
          {t("editor.addLink")}
        </Button>
      </div>
    </div>
  );
};

export default BasicsEditor;
