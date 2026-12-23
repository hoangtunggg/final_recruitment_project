import { useTranslation } from "react-i18next";
import { FiEdit3, FiPlus, FiTrash2 } from "react-icons/fi";
import { Button, Textarea } from "../ui";
import BulletHints from "./BulletHints";
import FieldConfidenceLabel from "./FieldConfidenceLabel";
import ItemHints from "./ItemHints";

/**
 * Bullets (experience, projects) or text items (custom sections). `rewrite` = {enabled, savedIds, onRewrite(entryId)}:
 * the "suggest additions" button exists only on entries that are in the saved copy, and is disabled while there are unsaved edits.
 * `hints` = {bullet(entryId) -> view | null, item: view | null} (writing hints, plain text only; see hints-model hintViews).
 */
const BulletListEditor = ({ entries, section, itemId, itemLabel, confidence, listConfidence, listKey, keyOf, onText, onAdd, onRemove, rewrite, hints }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-ink">{t(section === "custom_sections" ? "editor.fields.items" : "editor.fields.bullets")}</p>
        <FieldConfidenceLabel value={listConfidence} fieldKey={listKey} />
      </div>
      <ul className="space-y-3">
        {entries.map((entry, index) => {
          const canRewrite = rewrite && rewrite.savedIds.has(entry.id);
          const view = hints?.bullet(entry.id) ?? null;
          const hintId = `hints-${entry.id}`;
          return (
            <li key={entry.id} className="space-y-1.5" data-testid="bullet-row" data-section={section} data-item-id={itemId} data-bullet-id={entry.id}>
              <Textarea
                label={t("editor.bulletN", { n: index + 1 })}
                rows={2}
                maxLength={1000}
                value={entry.text}
                onChange={(event) => onText(entry.id, event.target.value)}
                {...(view ? { "aria-describedby": hintId } : {})}
              />
              <BulletHints id={hintId} view={view} />
              <div className="flex flex-wrap items-center gap-2">
                <FieldConfidenceLabel value={confidence?.[keyOf(entry.id)]} fieldKey={keyOf(entry.id)} />
                {canRewrite && (
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<FiEdit3 aria-hidden="true" />}
                    disabled={!rewrite.enabled}
                    title={rewrite.enabled ? undefined : t("rewrite.onlySaved")}
                    onClick={() => rewrite.onRewrite(entry.id)}
                    data-testid="rewrite-button"
                  >
                    {t("rewrite.button")}
                  </Button>
                )}
                <Button size="sm" variant="ghost" leftIcon={<FiTrash2 aria-hidden="true" />} onClick={() => onRemove(entry.id)} aria-label={t("editor.removeBulletInItem", { n: index + 1, item: itemLabel })}>
                  {t("editor.removeBullet")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <ItemHints id={`hints-item-${itemId}`} view={hints?.item ?? null} />
      <Button size="sm" variant="outline" leftIcon={<FiPlus aria-hidden="true" />} onClick={() => onAdd(itemId)} data-testid="add-bullet">
        {t("editor.addBullet")}
      </Button>
    </div>
  );
};

export default BulletListEditor;
