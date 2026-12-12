import { useTranslation } from "react-i18next";
import { Card } from "../ui";
import { originalExtension, originalPreviewKind } from "../../utils/resume-studio/original-file-preview";

/**
 * The uploaded file itself, next to the fields the AI filled in, so the candidate can compare them.
 * `url` is a local object URL the page made from that File (and revokes): the file is not uploaded again or stored.
 */
const OriginalFilePane = ({ file, url }) => {
  const { t } = useTranslation("cvStudio");
  const kind = originalPreviewKind(file);
  if (!kind) return null;
  return (
    <Card as="section" padding="sm" aria-labelledby="original-file-title" data-testid="original-file-pane">
      <h3 id="original-file-title" className="font-bold text-ink">{t("confirm.original.title")}</h3>
      <p className="mt-1 break-all text-xs text-muted">{file.name}</p>
      {kind === "pdf" && url && (
        <>
          <iframe src={url} title={t("confirm.original.frameTitle", { name: file.name })} className="mt-3 h-[70vh] w-full rounded-control border border-line bg-white" data-testid="original-file-pdf" />
          <a href={url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-primary-text underline">
            {t("confirm.original.openTab")}
          </a>
        </>
      )}
      {kind === "image" && url && (
        <img src={url} alt={t("confirm.original.imageAlt", { name: file.name })} className="mt-3 w-full rounded-control border border-line" data-testid="original-file-image" />
      )}
      {kind === "none" && (
        <p className="mt-3 rounded-control bg-tint p-3 text-sm text-ink" data-testid="original-file-unsupported">
          {t("confirm.original.unsupported", { ext: originalExtension(file) || "?" })}
        </p>
      )}
      <p className="mt-2 text-xs text-muted">{t("confirm.original.privacy")}</p>
    </Card>
  );
};

export default OriginalFilePane;
