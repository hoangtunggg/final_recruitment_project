import { useTranslation } from "react-i18next";
import { sourceRows } from "../../utils/resume-studio/generate-result";

/** Where a generated suggestion comes from: kind, place in the saved CV, and the quoted text (an <ol>, in order of first use). */
const GenerationSources = ({ sources, resume }) => {
  const { t } = useTranslation("cvStudio");
  const rows = sourceRows(sources, resume);
  return (
    <section aria-labelledby="generation-sources-title" data-testid="generation-sources">
      <h3 id="generation-sources-title" className="font-semibold text-ink">{t("generate.sourcesTitle")}</h3>
      <p className="text-sm text-muted">{t("generate.sourcesIntro")}</p>
      <ol className="mt-2 space-y-2">
        {rows.map((row) => (
          <li key={row.ref} className="rounded-control border border-line p-2" data-testid="generation-source">
            <p className="text-xs font-bold text-muted">
              {t(row.kindKey)}
              {row.place && ` · ${row.place.bulletNumber ? t("generate.placeBullet", { section: t(`editor.sections.${row.place.section}`), item: row.place.itemNumber, bullet: row.place.bulletNumber }) : t("generate.place", { section: t(`editor.sections.${row.place.section}`), item: row.place.itemNumber })}`}
              {row.missing && ` · ${t("generate.missing")}`}
            </p>
            <blockquote className="mt-1 border-l-4 border-tint-line pl-3 text-sm text-ink">
              <span className="sr-only">{t("generate.quoted")} </span>
              {row.quote}
            </blockquote>
          </li>
        ))}
      </ol>
    </section>
  );
};

export default GenerationSources;
