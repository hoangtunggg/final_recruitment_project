import { useTranslation } from "react-i18next";
import { FiEye } from "react-icons/fi";
import { Card } from "../ui";

/** Shown on the confirmation screen when the CV was read by OCR: every line must be checked before saving. */
const OcrNotice = () => {
  const { t } = useTranslation("cvStudio");
  return (
    <Card padding="sm" tone="tint" data-testid="ocr-notice" role="note">
      <p className="flex items-start gap-2 text-sm font-medium text-ink">
        <FiEye aria-hidden="true" className="mt-0.5 shrink-0" />
        {t("confirm.ocrNotice")}
      </p>
    </Card>
  );
};

export default OcrNotice;
