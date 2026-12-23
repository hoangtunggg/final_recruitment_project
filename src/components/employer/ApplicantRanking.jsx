import { useCallback, useEffect, useMemo, useState } from "react";
import { FiAlertCircle, FiInfo, FiRefreshCw, FiUsers } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { API_URL } from "../../utils/apiConfig";
import { Button, Card, EmptyState } from "../ui";
import { buildRankingRows, lacksRequiredSkills, requestErrorKey } from "./applicant-ranking/applicant-ranking-model.js";
import RankedApplicantRow from "./applicant-ranking/RankedApplicantRow";

const RANKING_TIMEOUT_MS = 180000; // CVs not scored before are analysed one after another

const RankingSkeleton = ({ label }) => (
  <div role="status">
    <p className="px-5 pt-5 text-sm text-muted">{label}</p>
    <div aria-hidden="true" className="divide-y divide-line">
      {[1, 2, 3, 4].map((item) => (
        <div key={item} className="flex animate-pulse items-center gap-4 px-5 py-5">
          <div className="h-10 w-10 rounded-full bg-line" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-40 max-w-full rounded bg-line" />
            <div className="h-3 w-24 rounded bg-line" />
          </div>
          <div className="h-6 w-20 rounded bg-line" />
        </div>
      ))}
    </div>
  </div>
);

/** Applicants of one job ordered by how well their CV matches it. Decision support only: it never changes a status by itself. */
export default function ApplicantRanking({ jobId, applicants, downloadingResumeId, onReview, onChangeStatus, onDownloadResume }) {
  const { t } = useTranslation("employer");
  const [response, setResponse] = useState(null);
  const [errorKey, setErrorKey] = useState(null);
  const [busy, setBusy] = useState(true);

  const load = useCallback(
    async (signal) => {
      setBusy(true);
      setErrorKey(null);
      try {
        const { data } = await axios.post(`${API_URL}/matches/jobs/${jobId}/ranking`, {}, {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
          timeout: RANKING_TIMEOUT_MS,
          signal,
        });
        setResponse(data);
      } catch (error) {
        if (axios.isCancel(error)) return;
        setErrorKey(requestErrorKey(error));
      }
      setBusy(false);
    },
    [jobId]
  );

  useEffect(() => {
    const controller = new AbortController();
    // Deferred so React StrictMode's throw-away first mount never starts a second analysis on the server
    const timer = setTimeout(() => load(controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load]);

  const rows = useMemo(() => buildRankingRows(response?.data, applicants), [response, applicants]);
  const total = response?.totalApplications ?? 0;
  const limit = response?.limit ?? 20;

  return (
    <Card as="section" padding="none" className="overflow-hidden" aria-labelledby="ranking-title" aria-busy={busy}>
      <header className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl">
          <h2 id="ranking-title" className="text-lg font-bold text-ink">{t("ranking.title")}</h2>
          <p className="mt-1 text-sm text-muted">{t("ranking.subtitle")}</p>
          {total > limit && <p className="mt-1 text-sm text-muted">{t("ranking.limited", { limit, total })}</p>}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="shrink-0 self-start"
          loading={busy}
          leftIcon={<FiRefreshCw />}
          onClick={() => load()}
        >
          {busy ? t("ranking.analyzing") : t("ranking.refresh")}
        </Button>
      </header>

      {errorKey && (
        <p role="alert" className="flex items-center gap-2 border-b border-line bg-danger/10 px-5 py-3 text-sm font-medium text-danger">
          <FiAlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t(`ranking.error.${errorKey}`)}
        </p>
      )}
      {lacksRequiredSkills(rows) && (
        <p className="flex items-start gap-2 border-b border-line bg-tint px-5 py-3 text-sm text-ink">
          <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-primary-text" aria-hidden="true" />
          {t("ranking.noRequiredSkills")}
        </p>
      )}

      {!response && busy && <RankingSkeleton label={t("ranking.analyzingHint")} />}
      {response && rows.length === 0 && (
        <EmptyState className="m-5" icon={<FiUsers />} title={t("applicants.empty.noneTitle")} description={t("ranking.emptyText")} />
      )}
      {rows.length > 0 && (
        <ol className="divide-y divide-line">
          {rows.map((row) => (
            <RankedApplicantRow
              key={row.id}
              row={row}
              downloading={downloadingResumeId === row.id}
              onReview={onReview}
              onChangeStatus={onChangeStatus}
              onDownloadResume={onDownloadResume}
            />
          ))}
        </ol>
      )}
    </Card>
  );
}
