import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Spinner } from "../ui";
import { isContractSupported } from "../../utils/resume-studio/apply-flow";
import StudioDialog from "./StudioDialog";
import StudioError from "./StudioError";

/**
 * Rewrite of one SAVED bullet: ask the server, show before/after; "apply" hands the variant to the shared apply flow,
 * which opens the same SuggestionDialog when inputs or confirmations are needed. `target` = null closes it.
 */
const RewriteDialog = ({ withJd, target, rewrite, rewriting, rewriteError, contractVersion, onApply, onClose }) => {
  const { t } = useTranslation("cvStudio");
  const [answer, setAnswer] = useState(null); // {target, result}: an answer counts only for the target it was asked for
  const asked = useRef(null);

  useEffect(() => {
    if (!target) {
      asked.current = null;
      return;
    }
    if (asked.current === target) return;
    asked.current = target;
    rewrite(target).then((res) => {
      if (asked.current === target) setAnswer({ target, result: res ?? { suggestion_status: "failed" } });
    });
  }, [target, rewrite]);

  const result = answer?.target === target ? answer.result : null;
  const variant = result?.suggestion_status === "ready" ? result.variant : null;
  const supported = isContractSupported(contractVersion);
  const close = () => onClose();
  const apply = (suggestion) => {
    onApply(suggestion);
    onClose();
  };

  return (
    <StudioDialog
      open={Boolean(target)}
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
      {rewriting || (!result && !rewriteError) ? (
        <p className="flex items-center gap-2 text-muted" role="status">
          <Spinner size="sm" /> {t("rewrite.running")}
        </p>
      ) : rewriteError ? (
        <StudioError error={rewriteError} />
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
