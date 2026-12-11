import { useTranslation } from "react-i18next";
import { diffView, isUnchanged, unusedFacts } from "../../utils/resume-studio/generate-diff";

// Every state has a text cue (struck, bold, italic, boxed) AND a screen-reader label, so colour is never the only signal.
const Label = ({ k, values }) => {
  const { t } = useTranslation("cvStudio");
  return <span className="sr-only">{t(k, values)} </span>;
};

const SourceWord = ({ word }) => {
  if (word.state === "dropped") return <s className="text-muted line-through" data-state="dropped"><Label k="generate.diff.dropped" />{word.text}</s>;
  if (word.state === "replaced") return <span className="underline decoration-dotted" data-state="replaced"><Label k="generate.diff.replaced" />{word.text}</span>;
  return <span data-state="kept">{word.text}</span>;
};

const ResultWord = ({ word }) => {
  const { t } = useTranslation("cvStudio");
  switch (word.state) {
    case "changed":
      return (
        <mark className="rounded-sm bg-tint px-0.5 font-bold text-ink" data-state="changed" title={t("generate.diff.changedFrom", { word: word.from })}>
          <Label k="generate.diff.changedFrom" values={{ word: word.from }} />{word.text}
        </mark>
      );
    case "added":
      return <span className="italic" data-state="added"><Label k="generate.diff.added" />{word.text}</span>;
    case "placeholder":
      return (
        <span className="inline-block rounded-control border border-dashed border-warning px-1 font-semibold" data-state="placeholder" data-key={word.key}>
          {word.text} <span className="text-xs font-normal">({t("generate.diff.placeholder")})</span>
        </span>
      );
    case "computed":
      return (
        <span className="rounded-control border border-line px-1 font-semibold" data-state="computed" title={t("generate.diff.computed")}>
          <Label k="generate.diff.computed" />{word.text}
        </span>
      );
    default:
      return <span data-state="kept">{word.text}</span>;
  }
};

const Words = ({ words, render }) => words.map((w, i) => <span key={i}>{w.gap ? " " : ""}{render(w)}</span>);

/**
 * Word diff of a generated suggestion, built from its tokens[] provenance: "Lời bạn" (the source words, dropped ones struck through)
 * and "Gợi ý" (kept / changed / added words, placeholders and computed years). `facts` (optional) lists the facts the plan left out.
 */
const GenerationDiff = ({ tokens, sources, facts }) => {
  const { t } = useTranslation("cvStudio");
  const view = diffView(tokens, sources);
  const unused = unusedFacts(facts, sources);
  return (
    <section className="space-y-2 rounded-control border border-line p-3" aria-label={t("generate.diff.suggestion")} data-testid="generation-diff">
      <p className="text-xs text-muted">{t("generate.diff.legend")}</p>
      {isUnchanged(view) && <p className="font-semibold text-ink" data-testid="diff-unchanged">{t("generate.diff.unchanged")}</p>}
      <div>
        <p className="text-xs font-bold uppercase text-muted">{t("generate.diff.yours")}</p>
        {view.sourcesView.map((s) => (
          <p key={s.ref} className="mt-1 whitespace-pre-wrap break-words text-sm text-ink" data-testid="diff-source">
            <Words words={s.words} render={(w) => <SourceWord word={w} />} />
          </p>
        ))}
      </div>
      <div>
        <p className="text-xs font-bold uppercase text-muted">{t("generate.diff.suggestion")}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-ink" data-testid="diff-result">
          <Words words={view.resultView} render={(w) => <ResultWord word={w} />} />
        </p>
      </div>
      {unused.length > 0 && <p className="text-sm text-muted" data-testid="diff-unused">{t("generate.diff.unused", { list: unused.join(", ") })}</p>}
    </section>
  );
};

export default GenerationDiff;
