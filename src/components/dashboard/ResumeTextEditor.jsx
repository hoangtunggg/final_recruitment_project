import { useState } from "react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { API_URL } from "../../utils/apiConfig";
import { Button, Card, Select, Textarea } from "../ui";

export default function ResumeTextEditor({ resumes, onSaved }) {
  const { i18n } = useTranslation();
  const vi = i18n.language.startsWith("vi");
  const [id, setId] = useState("");
  const [text, setText] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function action(save) {
    setBusy(true); setMessage("");
    try {
      const config = { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, timeout: 60000 };
      if (save) {
        await axios.post(`${API_URL}/matches/resumes/${id}/revision`, { text }, config);
        setLoaded(false); setText("");
        setMessage(vi ? "Đã lưu bản DOCX mới. Chọn bản mới để phân tích hoặc ứng tuyển." : "Saved a new DOCX version. Select it for matching or applications.");
        onSaved();
      } else {
        const response = await axios.get(`${API_URL}/matches/resumes/${id}/text`, config);
        setText(response.data.data.text); setLoaded(true);
      }
    } catch (error) {
      setMessage(error.response?.data?.detail || (vi ? "Không thể xử lý CV. Vui lòng thử lại." : "Unable to process CV. Please retry."));
    } finally { setBusy(false); }
  }
  return <Card className="space-y-4">
    <h2 className="text-lg font-bold">{vi ? "Đọc và chỉnh sửa nội dung CV" : "Read and edit CV text"}</h2>
    <p className="text-sm text-muted">{vi ? "Chỉ đọc văn bản có trong tài liệu. Chỉnh sửa lưu thành bản DOCX mới, giữ nguyên hồ sơ đã nộp và không giữ bố cục cũ. PDF ảnh cần OCR bên ngoài." : "Extracts document text only. Edits create a new DOCX, preserve submitted versions, and do not retain layout. Scanned PDFs require OCR."}</p>
    <Select label={vi ? "CV cần chỉnh sửa" : "CV to edit"} value={id} onChange={(event) => { setId(event.target.value); setText(""); setLoaded(false); setMessage(""); }}>
      <option value="">{vi ? "Chọn CV" : "Select CV"}</option>
      {resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.name}</option>)}
    </Select>
    <Button disabled={!id || busy} onClick={() => action(false)}>{vi ? "Đọc văn bản CV" : "Read CV text"}</Button>
    {loaded && <><Textarea label={vi ? "Nội dung CV" : "CV content"} rows={12} maxLength={40000} value={text} onChange={(event) => setText(event.target.value)} />
      <Button disabled={text.trim().length < 20} loading={busy} onClick={() => action(true)}>{vi ? "Lưu bản DOCX mới" : "Save new DOCX"}</Button></>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </Card>;
}
