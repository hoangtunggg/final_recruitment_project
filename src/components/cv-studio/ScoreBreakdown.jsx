import { useTranslation } from "react-i18next";
import { Badge } from "../ui";
import { hasJobBasis, isDegraded, scoreGroups } from "../../utils/resume-studio/review-model";

const round = (n) => Math.round(n * 10) / 10;

/**
 * The fit score and its groups, with the facts that decide how far it can be trusted: which basis it was computed on,
 * whether the fallback ran (degraded) and whether the CV changed since. It never compares with another basis or run.
 */
const ScoreBreakdown = ({ review, needsRecheck, stale }) => {
  const { t } = useTranslation("cvStudio");
  const { result } = review;
  const groups = scoreGroups(result);
  return (
    <div className="space-y-3" data-testid="score-breakdown">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-4xl font-extrabold text-ink" data-testid="fit-score">
          {t("review.score", { score: Math.round(result.fit_score) })}
        </p>
        {needsRecheck && (
          <Badge tone="warning" data-testid="needs-recheck">
            {t("review.needsRecheck")}
          </Badge>
        )}
        {isDegraded(review) && <Badge tone="warning">{t("review.degradedBadge")}</Badge>}
        <Badge tone="neutral">{hasJobBasis(result) ? t("review.basisWithJd") : t("review.basisWithoutJd")}</Badge>
      </div>
      {!hasJobBasis(result) && <p className="text-sm text-muted">{t("review.noJd")}</p>}
      {isDegraded(review) && <p className="text-sm text-warning">{t("review.degraded")}</p>}
      {needsRecheck && <p className="text-sm text-muted">{t("review.needsRecheckHint")}</p>}
      {stale && <p className="text-sm text-muted" data-testid="review-stale">{t("review.stale")}</p>}
      <div>
        <h3 className="text-sm font-bold text-ink">{t("review.groups")}</h3>
        <ul className="mt-1 divide-y divide-line text-sm">
          {groups.map((g) => (
            <li key={g.id} className="flex justify-between gap-3 py-1.5">
              <span className="text-ink">{t(`review.group.${g.id}`)}</span>
              <span className="font-semibold text-ink">
                {round(g.score)}/{round(g.max)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default ScoreBreakdown;
