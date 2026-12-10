import { useTranslation } from "react-i18next";
import { evidenceTargets, rowAction, skillRows } from "../../utils/resume-studio/skill-match-model";
import { Badge } from "../ui";

const TONE = { strong: "success", weak: "warning", missing: "neutral" };
const STATUS_KEY = { strong: "jd.table.strong", weak: "jd.table.weak", missing: "jd.table.missing" };
const round = (n) => Math.round(n * 10) / 10;

function goToBullet(id) {
  const box = document.querySelector(`[data-bullet-id="${CSS.escape(id)}"] textarea`);
  if (!box) return;
  box.scrollIntoView?.({ block: "center" });
  box.focus();
}

function goToIssue(id) {
  const el = document.getElementById(`issue-${id}`);
  if (!el) return;
  el.scrollIntoView?.({ block: "center" });
  el.focus?.();
}

/**
 * Evidence per JD skill. strong = evidence bullets (links jump to the editor); weak = only mentioned, optionally one
 * "I have used this skill" button that opens the usual confirmation dialog; missing = a note, never a button.
 * Status is always text plus a badge (never colour only).
 */
const SkillMatchTable = ({ result, resume, applyAllowed, isConflictDisabled, onApply }) => {
  const { t } = useTranslation("cvStudio");
  const rows = skillRows(result);
  if (result?.flags?.jd_no_skills || rows.length === 0) return <p className="text-sm text-muted" data-testid="jd-no-skills">{t("jd.table.noSkills")}</p>;

  const links = (ids, related) =>
    evidenceTargets(resume, ids)
      .filter((tg) => tg.exists || !related)
      .map((tg) =>
        tg.exists ? (
          <button key={tg.id} type="button" onClick={() => goToBullet(tg.id)} className="mr-2 min-h-8 cursor-pointer text-sm font-semibold text-primary-text underline" data-testid="skill-evidence-link">
            {t("jd.table.bullet", { n: tg.label })}{related ? ` ${t("jd.table.related")}` : ""}
          </button>
        ) : (
          <span key={tg.id} className="mr-2 text-sm text-muted">{t("jd.table.edited")}</span>
        )
      );

  const cell = (row) => {
    const action = rowAction(row, { applyAllowed, conflictDisabled: isConflictDisabled(row.suggestion?.conflict_key) });
    if (row.status === "strong") return links(row.evidenceIds, false);
    if (row.status === "missing") return <span className="text-sm text-muted">{t("jd.table.missingNote")}</span>;
    return (
      <>
        {links(row.relatedIds, true)}
        {action === "confirm" && (
          <button type="button" onClick={() => onApply(row.suggestion)} className="min-h-8 cursor-pointer text-sm font-semibold text-primary-text underline" data-testid="skill-confirm">
            {t("jd.table.confirm")}
          </button>
        )}
        {action === "see_issue" && (
          <button type="button" onClick={() => goToIssue(row.issue.id)} className="min-h-8 cursor-pointer text-sm font-semibold text-primary-text underline" data-testid="skill-see-issue">
            {t("jd.table.seeIssue")}
          </button>
        )}
      </>
    );
  };

  return (
    <div data-testid="skill-match-section">
      <h3 className="font-bold text-ink">{t("jd.table.title")}</h3>
      {result?.flags?.degraded && <p className="mt-1 text-sm text-warning">{t("jd.table.degraded")}</p>}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="skill-match-table">
          <caption className="sr-only">{t("jd.table.caption")}</caption>
          <thead>
            <tr className="border-b border-line text-xs uppercase text-muted">
              {["skill", "importance", "status", "score", "evidence"].map((c) => <th key={c} scope="col" className="py-1.5 pr-2 font-bold">{t(`jd.table.${c}`)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.name} data-testid="skill-row" data-status={row.status} className="align-top">
                <th scope="row" className="py-2 pr-2 font-semibold text-ink">{row.name}</th>
                <td className="py-2 pr-2 text-ink">{t(row.importance === "required" ? "jd.table.required" : "jd.table.nice")}</td>
                <td className="py-2 pr-2"><Badge size="sm" tone={TONE[row.status] ?? "neutral"}>{t(STATUS_KEY[row.status] ?? "jd.table.weak")}</Badge></td>
                <td className="py-2 pr-2 text-ink">{round(row.score)}/{round(row.max)}</td>
                <td className="py-2">{cell(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SkillMatchTable;
