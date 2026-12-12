import { useTranslation } from "react-i18next";
import { FiTrash2 } from "react-icons/fi";
import { Button } from "../ui";
import {
  ENTRY_LIST, FIELDS, STRING_LIST, addEntry, addString, confidenceKey, removeEntry, removeItem, removeString, setEntryText, setScalar,
} from "../../utils/resume-studio/editor-model";
import BulletListEditor from "./BulletListEditor";
import EditorField from "./EditorField";
import StringListEditor from "./StringListEditor";
import { editorItemDomId } from "../../utils/resume-studio/live-preview-model";

/**
 * One item of a list section (a job, a school, a skill group ...). `edit(fn, confidenceKey)` applies fn to the resume;
 * the key names the value that changed so the confirmation screen can drop its label.
 */
const ResumeSectionEditor = ({ section, item, index, confidence, edit, rewrite, tools }) => {
  const { t } = useTranslation("cvStudio");
  const key = (...rest) => confidenceKey(section, item.id, ...rest);
  const entryField = ENTRY_LIST[section];
  const stringField = STRING_LIST[section];

  return (
    <fieldset id={editorItemDomId(section, item.id)} className="scroll-mt-24 space-y-4 rounded-card border border-line p-4" data-testid={`item-${section}`}>
      <legend className="px-2 text-sm font-bold text-ink">{t(`editor.itemN.${section}`, { n: index + 1 })}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS[section].map(([field, max]) => (
          <EditorField
            key={field}
            section={section}
            field={field}
            max={max}
            value={item[field]}
            confidence={confidence?.[key(field)]}
            fieldKey={key(field)}
            onChange={(value) => edit((r) => setScalar(r, section, item.id, field, value), key(field))}
          />
        ))}
      </div>
      {stringField && (
        <StringListEditor
          label={t(`editor.fields.${stringField}`)}
          items={item[stringField]}
          max={80}
          confidence={confidence?.[key(stringField)]}
          fieldKey={key(stringField)}
          onAdd={(text) => edit((r) => addString(r, section, item.id, text), key(stringField))}
          onRemove={(i) => edit((r) => removeString(r, section, item.id, i), key(stringField))}
        />
      )}
      {entryField && (
        <BulletListEditor
          entries={item[entryField]}
          section={section}
          itemId={item.id}
          itemLabel={t(`editor.itemN.${section}`, { n: index + 1 })}
          confidence={confidence}
          listConfidence={confidence?.[key(entryField)]}
          listKey={key(entryField)}
          keyOf={(entryId) => key(entryField, entryId, "text")}
          onText={(entryId, text) => edit((r) => setEntryText(r, section, item.id, entryId, text), key(entryField, entryId, "text"))}
          onAdd={() => edit((r) => addEntry(r, section, item.id).resume, key(entryField, "new"))}
          onRemove={(entryId) => edit((r) => removeEntry(r, section, item.id, entryId), key(entryField, entryId))}
          hints={tools?.hints && section !== "custom_sections" ? { bullet: tools.hints.bullet, item: tools.hints.item(section, item.id) } : null}
          rewrite={rewrite && section !== "custom_sections" ? { ...rewrite, onRewrite: (entryId) => rewrite.onRewrite({ section, item_id: item.id, bullet_id: entryId, field: "text" }) } : null}
        />
      )}
      <Button size="sm" variant="ghost" leftIcon={<FiTrash2 aria-hidden="true" />} aria-label={t("editor.removeItemN", { name: t(`editor.itemN.${section}`, { n: index + 1 }) })} onClick={() => edit((r) => removeItem(r, section, item.id), key())}>
        {t("editor.removeItem")}
      </Button>
    </fieldset>
  );
};

export default ResumeSectionEditor;
