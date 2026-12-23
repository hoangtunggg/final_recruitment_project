import { useTranslation } from "react-i18next";
import { FiPrinter, FiSave } from "react-icons/fi";
import { Button, Card, Input } from "../ui";
import { invalidFieldText } from "./invalid-field-text";

/** Title, Save (with the revision it will be written on top of), save state and the way into the print view; `children` = a last full-width row. */
const DocumentToolbar = ({ title, onTitle, revision, dirty, saving, invalid, invalidRef, titleMissing, onSave, onPrint, children }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <Card padding="sm" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end" data-testid="document-toolbar">
      <Input className="min-w-0 sm:min-w-[16rem] sm:flex-1" label={t("confirm.docTitle")} value={title} maxLength={200} required error={titleMissing ? t("errors.titleRequired") : undefined} onChange={(e) => onTitle(e.target.value)} data-testid="doc-title" />
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onSave} disabled={!dirty || invalid} loading={saving} leftIcon={<FiSave aria-hidden="true" />} data-testid="save-button">
          {saving ? t("editor.saving") : t("editor.save")}
        </Button>
        <Button variant="outline" onClick={onPrint} leftIcon={<FiPrinter aria-hidden="true" />} data-testid="open-print">
          {t("print.open")}
        </Button>
      </div>
      <p className="text-sm text-muted sm:basis-full" role="status" data-testid="save-state">
        {invalid ? (titleMissing ? t("errors.titleRequired") : invalidFieldText(t, invalidRef)) : dirty ? t("editor.unsaved") : t("editor.saved", { revision })}
      </p>
      {children}
    </Card>
  );
};

export default DocumentToolbar;
