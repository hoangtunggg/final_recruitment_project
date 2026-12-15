import { useTranslation } from "react-i18next";

/** Displays the frozen scorer output; never infers a missing skill from absent evidence. */
export default function MatchEvidence({ result }) {
  const { i18n } = useTranslation();
  const vi = i18n.language.startsWith("vi");
  const label = (status) => status === "matched" ? (vi ? "Có bằng chứng" : "Supported")
    : status === "contradicted" ? (vi ? "Có bằng chứng mâu thuẫn" : "Contradicted")
      : status === "partial" ? (vi ? "Bằng chứng một phần" : "Partial evidence")
        : (vi ? "Chưa đủ bằng chứng" : "Insufficient evidence");
  return <div className="space-y-3" data-testid="match-evidence">
    <p className="text-xl font-bold text-primary-text">{vi ? "Điểm phù hợp" : "Match score"}: {result.overallScore}/100</p>
    <p className="text-sm text-muted">{vi
      ? "Điểm hỗ trợ đánh giá, không phải xác suất được tuyển. Không tự động loại ứng viên. Thiếu bằng chứng trong CV không khẳng định thiếu kỹ năng."
      : "Decision support, not a hiring probability. No automatic rejection. Missing CV evidence does not prove a skill is absent."}</p>
    <ul className="space-y-2">{[...(result.required || []), ...(result.preferred || []), ...(result.unspecified || [])].map((item, index) =>
      <li key={`${item.requirement}-${index}`} className="rounded-control border border-line p-3 text-sm">
        <strong>{item.requirement}</strong> — {label(item.status)}
        {item.evidence && <blockquote className="mt-1 whitespace-pre-wrap break-words border-l-2 border-primary-600 pl-3 text-muted">{item.evidence}</blockquote>}
      </li>)}</ul>
    {result.experience && <p className="text-sm">{vi ? "Kinh nghiệm" : "Experience"}: {label(result.experience.status)}{result.experience.evidence && ` — ${result.experience.evidence}`}</p>}
    {result.seniority && <p className="text-sm">{vi ? "Cấp bậc" : "Seniority"}: {label(result.seniority.status)}{result.seniority.evidence && ` — ${result.seniority.evidence}`}</p>}
    {result.education && <p className="text-sm">{vi ? "Học vấn" : "Education"}: {label(result.education.status)}{result.education.evidence && ` — ${result.education.evidence}`}</p>}
    {!!result.recommendations?.length && <div><h4 className="font-semibold">{vi ? "Gợi ý bổ sung CV" : "CV suggestions"}</h4><ul className="list-disc space-y-1 pl-5 text-sm">{result.recommendations.map((text, index) => <li key={index}>{text}</li>)}</ul></div>}
    <p className="text-xs text-muted">{(result.limitations || []).join(" ")}</p>
  </div>;
}
