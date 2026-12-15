import { useEffect, useState } from "react";
import axios from "axios";
import { useTranslation } from "react-i18next";
import { API_URL } from "../../utils/apiConfig";
import { resumeService } from "../../services/resumeService";
import { Button, Card, Select } from "../ui";
import MatchEvidence from "./MatchEvidence";

/**
 * Experimental CV-vs-job analysis (shown only when VITE_CVJD_MATCHING_ENABLED=true and the user is a candidate).
 * Behaviour and API calls are unchanged; the copy is bilingual (candidate:match.*).
 */
export default function JobMatchAnalysis({ jobId }) {
  const { t } = useTranslation("candidate");
  const [resumes, setResumes] = useState([]);
  const [resumeId, setResumeId] = useState("");
  const [status, setStatus] = useState("loading-resumes");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    resumeService
      .getMyResumes()
      .then((response) => {
        if (!active) return;
        const list = response.data || [];
        setResumes(list);
        setResumeId(String(list.find((r) => r.isDefault)?.id || list[0]?.id || ""));
        setStatus("idle");
      })
      .catch(() => {
        if (active) setStatus("resume-error");
      });
    return () => {
      active = false;
    };
  }, []);

  async function analyze() {
    if (!resumeId) return;
    setStatus("analyzing");
    setError("");
    setResult(null);
    try {
      const token = localStorage.getItem("token");
      const response = await axios.post(
        `${API_URL}/matches/jobs/${jobId}/resumes/${resumeId}`,
        {},
        { headers: { Authorization: `Bearer ${token}` }, timeout: 60000 }
      );
      setResult(response.data.data);
      setStatus("complete");
    } catch (err) {
      setError(err.response?.status === 422 ? err.response.data.detail : err.response?.status === 503 ? t("match.unavailable") : t("match.failed"));
      setStatus("error");
    }
  }

  return (
    <Card as="section" padding="md" className="mb-6" aria-labelledby="cvjd-title">
      <h2 id="cvjd-title" className="text-xl font-bold text-ink">{t("match.title")}</h2>
      <p className="mt-2 text-sm text-muted">{t("match.disclaimer")}</p>
      {status === "loading-resumes" && <p role="status" className="mt-4 text-muted">{t("match.loadingResumes")}</p>}
      {status === "resume-error" && <p role="alert" className="mt-4 font-medium text-danger">{t("match.resumeError")}</p>}
      {status === "idle" && resumes.length === 0 && <p className="mt-4 text-muted">{t("match.needResume")}</p>}
      {resumes.length > 0 && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Select
            className="flex-1"
            label={t("match.chooseResume")}
            value={resumeId}
            onChange={(e) => {
              setResumeId(e.target.value);
              setResult(null);
              setStatus("idle");
            }}
          >
            {resumes.map((resume) => (
              <option value={resume.id} key={resume.id}>{resume.name}</option>
            ))}
          </Select>
          <Button onClick={analyze} loading={status === "analyzing"}>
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
    </Card>
  );
}
