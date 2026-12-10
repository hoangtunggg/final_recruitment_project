import { useTranslation } from "react-i18next";
import { FiArrowLeft, FiPrinter } from "react-icons/fi";
import { Button } from "../ui";
import PrintableResume from "./PrintableResume";

/** Print preview: toolbar (hidden when printing) and the single CV template. window.print() does the PDF through the browser. */
const PrintView = ({ resume, onBack }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <div data-testid="print-view">
      <div className="cv-screen-only mx-auto mb-4 max-w-[210mm] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" onClick={onBack} leftIcon={<FiArrowLeft aria-hidden="true" />}>
            {t("print.back")}
          </Button>
          <Button onClick={() => window.print()} leftIcon={<FiPrinter aria-hidden="true" />} data-testid="print-button">
            {t("print.button")}
          </Button>
        </div>
        <p className="text-sm text-muted">{t("print.note")}</p>
      </div>
      <PrintableResume resume={resume} />
    </div>
  );
};

export default PrintView;
