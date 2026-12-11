import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiPlus, FiX } from "react-icons/fi";
import { Button, Input } from "../ui";
import FieldConfidenceLabel from "./FieldConfidenceLabel";

/** tech_stack / skill items: removable chips plus one input to add the next. */
const StringListEditor = ({ label, items, max, onAdd, onRemove, confidence, fieldKey, testId }) => {
  const { t } = useTranslation("cvStudio");
  const [text, setText] = useState("");
  const add = () => {
    const value = text.trim();
    if (!value) return;
    onAdd(value);
    setText("");
  };
  return (
    <div className="space-y-2" data-testid={testId}>
      <p className="text-sm font-medium text-ink">{label}</p>
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {items.map((item, index) => (
            <li key={`${item}-${index}`} className="inline-flex items-center gap-1 rounded-pill border border-tint-line bg-tint py-0.5 pl-3 pr-1 text-sm text-ink">
              {item}
              <button
                type="button"
                onClick={() => onRemove(index)}
                aria-label={t("editor.removeChip", { name: item })}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted hover:text-danger"
              >
                <FiX aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <Input
          className="flex-1"
          label={t("editor.addChipLabel", { name: label })}
          value={text}
          maxLength={max}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button variant="outline" size="sm" onClick={add} leftIcon={<FiPlus aria-hidden="true" />} disabled={!text.trim()}>
          {t("editor.add")}
        </Button>
      </div>
      <FieldConfidenceLabel value={confidence} fieldKey={fieldKey} />
    </div>
  );
};

export default StringListEditor;
