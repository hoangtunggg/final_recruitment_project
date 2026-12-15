import { useState } from "react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { API_URL } from "../../utils/apiConfig";
import { Button, Card } from "../ui";
import MatchEvidence from "../candidate/MatchEvidence";

export default function ApplicantRanking({ jobId, onReview }) {
  const { i18n } = useTranslation();
  const vi = i18n.language.startsWith("vi");
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [total, setTotal] = useState(null);
  async function rank() {
    setBusy(true); setError(""); setRows(null);
    try {
      const response = await axios.post(`${API_URL}/matches/jobs/${jobId}/ranking`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, timeout: 180000,
      });
      setRows(response.data.data); setTotal(response.data.totalApplications);
    } catch (err) {
      setError(err.response?.data?.detail || (vi ? "Không thể xếp hạng. Vui lòng thử lại." : "Ranking unavailable. Please retry."));
    } finally { setBusy(false); }
  }
  return <Card as="section" className="space-y-4" aria-label={vi ? "Xếp hạng phù hợp" : "Match ranking"}>
    <h2 className="text-lg font-bold">{vi ? "Xếp hạng ứng viên theo CV–JD" : "CV–job candidate ranking"}</h2>
    <p className="text-sm text-muted">{vi ? "Demo T0 với tối đa 20 hồ sơ mới nhất cho vị trí này. Nhà tuyển dụng quyết định trạng thái hồ sơ." : "T0 demo for the latest 20 applications to this job. Employers decide application status."}{total > 20 && ` (${total})`}</p>
    <Button loading={busy} onClick={rank}>{busy ? (vi ? "Đang phân tích…" : "Analyzing…") : (vi ? "Phân tích và xếp hạng" : "Analyze and rank")}</Button>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {rows?.length === 0 && <p role="status">{vi ? "Chưa có hồ sơ ứng tuyển." : "No applications yet."}</p>}
    {rows?.map((row, index) => <details key={row.applicationId} className="rounded-control border border-line p-3" data-testid="ranked-applicant">
      <summary className="cursor-pointer font-semibold">{index + 1}. {row.applicantName} — {row.data ? `${row.data.overallScore}/100` : (vi ? "Chưa đánh giá" : "Unavailable")}</summary>
      <div className="mt-4">{row.data ? <MatchEvidence result={row.data} /> : <p role="status">{row.error}</p>}</div>
      <Button variant="outline" className="mt-3" onClick={() => onReview(row.applicationId)}>{vi ? "Xem hồ sơ" : "View application"}</Button>
    </details>)}
  </Card>;
}
