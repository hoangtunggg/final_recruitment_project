import { useTranslation } from "react-i18next";
import { FiCamera } from "react-icons/fi";
import { ocrGuideTips } from "../../utils/resume-studio/ocr-guide";

/** Tips for photos and scanned PDFs; the parent renders it only when capabilities offer OCR. `isImage` = the chosen file is a photo. */
const OcrGuidance = ({ capabilities, isImage }) => {
  const { t } = useTranslation("cvStudio");
  const tips = ocrGuideTips(t, capabilities);
  return (
    <div className="rounded-control border border-line bg-tint p-3 text-sm text-ink" data-testid="ocr-guidance">
      <p className="flex items-center gap-2 font-semibold">
        <FiCamera aria-hidden="true" />
        {t("source.ocrGuideTitle")}
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {tips.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
      {isImage && (
        <p className="mt-2 font-medium" data-testid="image-note">
          {t("source.imageNote")}
        </p>
      )}
    </div>
  );
};

export default OcrGuidance;
