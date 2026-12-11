import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isJdNotReady } from "../../services/studio-errors";
import { MAX_JD_RETRIES, PASTED_MAX, pastedJdState } from "../../utils/resume-studio/jd-model";
import { Button, Spinner } from "../ui";
import StudioError from "./StudioError";

const REASON_KEY = { too_short: "jd.source.tooShort", too_long: "jd.source.tooLong", invalid_chars: "jd.source.invalidChars" };
const skillNames = (jd) => [...(jd?.skills_required ?? []), ...(jd?.skills_nice_to_have ?? [])].map((s) => s?.name).filter(Boolean);

/**
 * Where the JD of a review comes from: none, the job the user arrived from (`?jobId`), or pasted text. Pasted text
 * lives in this component's state only (no autofill, no storage) and is cleared as soon as it was analysed.
 * `source` = useStudioJob(); `reviewError` shows the "job JD not analysable" hint for a degraded job.
 */
const JobSourcePicker = ({ source, hasJobId, reviewError, busy, onRetry, onRelogin }) => {
  const { t } = useTranslation("cvStudio");
  const [pasteMode, setPasteMode] = useState(false);
  const [text, setText] = useState("");
  const { selection, jdAvailable } = source;
  const mode = pasteMode || selection.kind === "pasted" ? "pasted" : selection.kind;
  const state = pastedJdState(text);
  const choose = (kind) => {
    setPasteMode(kind === "pasted");
    setText("");
    source.select(kind === "pasted" ? "none" : kind);
  };
  const analyze = async () => {
    if (await source.analyzePasted(text)) {
      setText("");
      setPasteMode(false);
    }
  };
  const radio = (kind, label, id) => (
    <label key={kind} className="flex min-h-10 items-center gap-2 text-ink">
      <input type="radio" name="jd-source" checked={mode === kind} disabled={busy} onChange={() => choose(kind)} data-testid={id} />
      {label}
    </label>
  );
  const detected = selection.kind === "pasted" ? skillNames(selection.jdStructured) : null;
  const title = source.job?.title ? source.job.title : t("jd.source.jobMissing");
  const waiting = source.waiting;
  return (
    <div className="space-y-2">
      <fieldset className="space-y-2 rounded-control border border-line p-3" data-testid="jd-source" disabled={busy}>
        <legend className="px-1 text-sm font-bold text-ink">{t("jd.source.title")}</legend>
        {!jdAvailable && <p className="text-sm text-muted" data-testid="jd-source-off">{t("jd.source.off")}</p>}
        {radio("none", t("jd.source.none"), "jd-source-none")}
        {jdAvailable && hasJobId && radio("job", `${t("jd.source.job")}: ${title}`, "jd-source-job")}
        {jdAvailable && radio("pasted", t("jd.source.pasted"), "jd-source-pasted")}
        {mode === "pasted" && selection.kind !== "pasted" && (
          <div className="space-y-2">
            <textarea
              value={text} onChange={(e) => setText(e.target.value)} rows={6} autoComplete="off" spellCheck={false}
              placeholder={t("jd.source.pastePlaceholder")} aria-label={t("jd.source.pasted")} data-testid="jd-paste-input"
              className="w-full rounded-control border border-line bg-surface p-2 text-sm text-ink"
            />
            <p className="text-xs text-muted">{t("jd.source.counter", { size: state.size, max: PASTED_MAX })} · {t("jd.source.quotaNote")}</p>
            {state.reason && text && <p className="text-xs text-danger" role="status">{t(REASON_KEY[state.reason])}</p>}
            <Button size="sm" onClick={analyze} disabled={!state.ok} loading={source.analyzing} data-testid="jd-analyze">
              {source.analyzing ? t("jd.source.analyzing") : t("jd.source.analyze")}
            </Button>
            <p className="text-xs text-muted">{t("jd.source.privacyNote")}</p>
          </div>
        )}
        {detected && (
          <div data-testid="jd-detected" className="text-sm text-ink">
            {selection.degraded && <p className="text-warning">{t("jd.source.degraded")}</p>}
            <p>{t("jd.source.detected")} {detected.length ? detected.join(", ") : t("jd.source.noneDetected")}</p>
          </div>
        )}
        {waiting && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted" data-testid="jd-waiting">
            <Spinner size="sm" /> {t("jd.waiting", { seconds: Math.round(waiting.ms / 1000), attempt: waiting.attempt, max: MAX_JD_RETRIES })}
          </p>
        )}
        {mode === "job" && isJdNotReady(reviewError) ? (
          <div role="alert" className="text-sm text-danger" data-testid="jd-job-degraded">
            <p>{t("jd.source.jobDegraded")}</p>
            <Button size="sm" variant="outline" onClick={onRetry}>{t("jd.source.retry")}</Button>
          </div>
        ) : (
          <StudioError error={source.error} onRetry={analyze} onRelogin={onRelogin} />
        )}
      </fieldset>
    {waiting && (
      <Button size="sm" variant="outline" onClick={source.cancel} data-testid="jd-cancel-wait">{t("jd.source.cancelWait")}</Button>
    )}
    </div>
  );
};

export default JobSourcePicker;
