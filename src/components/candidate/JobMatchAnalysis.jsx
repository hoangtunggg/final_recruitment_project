import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FaFileAlt } from "react-icons/fa";
import { useTranslation } from "react-i18next";
import { matchService } from "../../services/matchService";
import { resumeService } from "../../services/resumeService";
import { studioJobUrl } from "../../utils/resume-studio/jd-model";
import { Button, Card, Select } from "../ui";
import MatchEvidence from "./MatchEvidence";

/**
 * Experimental CV-vs-job analysis (shown only when VITE_CVJD_MATCHING_ENABLED=true and the user is a candidate).
 * Opened by the "check fit" button of the job header, so it scores the default CV right away; another CV can be picked after.
 * The copy is bilingual (candidate:match.*). With `studioEnabled` the CV Studio button is the next step after a result; it also
 * shows when there is no CV or the scoring failed, so a scorer problem never closes the way to CV Studio.
 */
export default function JobMatchAnalysis({ jobId, studioEnabled = false }) {
  const { t } = useTranslation(["candidate", "public"]);
  const [resumes, setResumes] = useState([]);
  const [resumeId, setResumeId] = useState("");
  const [status, setStatus] = useState("loading-resumes");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const panelRef = useRef(null);

  async function analyze(id) {
    if (!id) return;
    setStatus("analyzing");
    setError("");
    setResult(null);
    try {
      setResult(await matchService.scoreResume(jobId, id));
      setStatus("complete");
    } catch (err) {
      setError(err.response?.status === 422 ? t("match.unreadable") : err.response?.status === 503 ? t("match.unavailable") : t("match.failed"));
      setStatus("error");
    }
  }

  useEffect(() => {
    let active = true;
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    resumeService
      .getMyResumes()
      .then((response) => {
        if (!active) return;
        const list = response.data || [];
        setResumes(list);
        const id = String(list.find((r) => r.isDefault)?.id || list[0]?.id || "");
        setResumeId(id);
        setStatus("idle");
        analyze(id);
      })
      .catch(() => {
        if (active) setStatus("resume-error");
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening; the page remounts the panel for another job
  }, []);

  const noResume = status === "idle" && resumes.length === 0;
  const showStudio = studioEnabled && (noResume || ["complete", "error", "resume-error"].includes(status));

  return (
    <Card as="section" ref={panelRef} padding="md" className="mt-4 scroll-mt-24" aria-labelledby="cvjd-title" data-testid="job-fit-panel">
      <h2 id="cvjd-title" className="text-xl font-bold text-ink">{t("match.title")}</h2>
      <p className="mt-2 text-sm text-muted">{t("match.disclaimer")}</p>
      {status === "loading-resumes" && <p role="status" className="mt-4 text-muted">{t("match.loadingResumes")}</p>}
      {status === "resume-error" && <p role="alert" className="mt-4 font-medium text-danger">{t("match.resumeError")}</p>}
      {noResume && <p className="mt-4 text-muted">{t("match.needResume")}</p>}
      {resumes.length > 0 && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Select
            className="flex-1"
            label={t("match.chooseResume")}
            value={resumeId}
            disabled={status === "analyzing"}
            onChange={(e) => {
              setResumeId(e.target.value);
              setResult(null);
              setError("");
              setStatus("idle");
            }}
          >
            {resumes.map((resume) => (
              <option value={resume.id} key={resume.id}>{resume.name}</option>
            ))}
          </Select>
          <Button onClick={() => analyze(resumeId)} loading={status === "analyzing"}>
            {status === "analyzing" ? t("match.analyzing") : status === "error" ? t("common.retry") : t("match.analyze")}
          </Button>
        </div>
      )}
      {error && <p role="alert" className="mt-3 font-medium text-danger">{error}</p>}
      {result && (
        <div aria-live="polite" className="mt-5 space-y-4 text-ink">
          <MatchEvidence result={result} />
        </div>
      )}
      {showStudio && (
        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">
          <Button as={Link} to={studioJobUrl(jobId, undefined, resumeId)} variant="outline" leftIcon={<FaFileAlt />} data-testid="job-cv-check-cta">
            {t(noResume ? "public:jobDetail.createCv" : "public:jobDetail.checkCv")}
          </Button>
          {!noResume && <p className="text-sm text-muted">{t("public:jobDetail.checkCvHint")}</p>}
        </div>
      )}
    </Card>
  );
}
