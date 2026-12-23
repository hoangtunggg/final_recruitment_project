import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Spinner } from "../ui";
import { isContractSupported, needsDialog } from "../../utils/resume-studio/apply-flow";
import StudioDialog from "./StudioDialog";
import StudioError from "./StudioError";

/**
 * Suggestion for one SAVED bullet. `known` = the one the suggestions column already shows: no request is sent for it.
 * Otherwise the server is asked. A suggestion with blanks or confirmations goes straight to the shared SuggestionDialog;
 * only one that needs neither is previewed here, so nothing is applied unseen. `target` = null closes it.
 */
const RewriteDialog = ({ withJd, target, known = null, rewrite, rewriting, rewriteError, contractVersion, onApply, onClose }) => {
  const { t } = useTranslation("cvStudio");
  const [answer, setAnswer] = useState(null); // {target, result}: an answer counts only for the target it was asked for
  const asked = useRef(null);

  useEffect(() => {
    if (!target || known) {
      asked.current = null;
      return;
    }
    if (asked.current === target) return;
    asked.current = target;
    rewrite(target).then((res) => {
      if (asked.current === target) setAnswer({ target, result: res ?? { suggestion_status: "failed" } });
    });
  }, [target, known, rewrite]);

  const asking = !known && rewriting;
  const error = known ? null : rewriteError;
  const result = answer && answer.target === target ? answer.result : null;
  const variant = known ?? (result?.suggestion_status === "ready" ? result.variant : null);
  const supported = isContractSupported(contractVersion);
  const handOver = Boolean(target && variant && supported && needsDialog(variant));
  useEffect(() => {
    if (!handOver) return;
    onApply(variant);
    onClose();
  }, [handOver, variant, onApply, onClose]);

  const close = () => onClose();
  const apply = (suggestion) => {
    onApply(suggestion);
    onClose();
  };

  return (
    <StudioDialog
      open={Boolean(target) && !handOver}
      title={t("rewrite.title")}
      onClose={close}
      testId="rewrite-dialog"
      wide
      footer={
        <>
          <Button variant="outline" onClick={close}>
            {t("apply.cancel")}
          </Button>
          {variant && supported && (
            <Button onClick={() => apply(variant)} data-testid="rewrite-apply">
              {t("apply.confirm")}
            </Button>
          )}
        </>
      }
    >
      {asking || (!variant && !result && !error) ? (
        <p className="flex items-center gap-2 text-muted" role="status">
          <Spinner size="sm" /> {t("rewrite.running")}
        </p>
      ) : error ? (
        <StudioError error={error} />
      ) : variant ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-2" data-testid="before-after">
            <div className="rounded-control border border-line p-3">
              <dt className="text-xs font-bold uppercase text-muted">{t("apply.before")}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-ink">{variant.original_text}</dd>
            </div>
            <div className="rounded-control border border-primary-500 bg-tint p-3">
              <dt className="text-xs font-bold uppercase text-muted">{t("apply.after")}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-ink">{typeof variant.value === "string" ? variant.value : ""}</dd>
            </div>
          </dl>
          {withJd && <p className="mt-2 text-xs text-muted">{t("rewrite.withJd")}</p>}
          {!supported && <p className="text-sm text-warning">{t("review.versionUnsupported", { version: contractVersion ?? "?" })}</p>}
        </>
      ) : (
        <p className="text-ink">{t(`rewrite.reasons.${result?.reason_code}`, { defaultValue: t("rewrite.unavailable") })}</p>
      )}
    </StudioDialog>
  );
};

export default RewriteDialog;
