import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { API_URL } from "../../utils/apiConfig";
import { Button, Card, EmptyState, Input, PageHeader } from "../../components/ui";

export default function CompanyManagement() {
  const { i18n } = useTranslation();
  const vi = i18n.language.startsWith("vi");
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
  useEffect(() => {
    let active = true;
    setBusy(true); setError("");
    axios.get(`${API_URL}/companies/all?page=${page}&limit=50`, { headers: headers() })
      .then((response) => { if (active) setRows(response.data.data); })
      .catch(() => { if (active) setError(vi ? "Không tải được danh sách công ty." : "Unable to load companies."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [page, vi]);
  async function toggle(row) {
    setBusy(true); setError("");
    try {
      const response = await axios.patch(`${API_URL}/companies/${row.id}/status`, { status: row.status === "active" ? "inactive" : "active" }, { headers: headers() });
      setRows((old) => old.map((item) => item.id === row.id ? response.data.data : item));
    } catch { setError(vi ? "Không cập nhật được trạng thái." : "Unable to update status."); }
    finally { setBusy(false); }
  }
  const filtered = rows.filter((row) => `${row.name} ${row.location || ""}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="space-y-5">
    <PageHeader title={vi ? "Quản lý công ty" : "Company management"} subtitle={vi ? "Quản lý thông tin công khai và trạng thái hiển thị công ty. Không thay đổi trạng thái ứng viên." : "Manage public company information and directory visibility. Candidate status is unchanged."} />
    <Input label={vi ? "Tìm trên trang này" : "Search this page"} value={search} onChange={(event) => setSearch(event.target.value)} />
    {error && <p role="alert" className="text-danger">{error}</p>}
    {busy && <p role="status">{vi ? "Đang xử lý…" : "Loading…"}</p>}
    {!busy && !error && !filtered.length && <EmptyState title={vi ? "Không có công ty" : "No companies"} />}
    {filtered.map((row) => <Card key={row.id} className="flex flex-wrap items-center justify-between gap-4">
      <div><h2 className="font-bold">{row.name}</h2><p className="text-sm text-muted">{row.location} · {row.status}</p><p className="mt-2 text-sm">{row.description}</p></div>
      <Button disabled={busy} variant="outline" onClick={() => toggle(row)}>{row.status === "active" ? (vi ? "Ẩn khỏi danh bạ" : "Hide from directory") : (vi ? "Hiện trong danh bạ" : "Show in directory")}</Button>
    </Card>)}
    <div className="flex gap-3"><Button variant="outline" disabled={page === 1 || busy} onClick={() => setPage((n) => n - 1)}>{vi ? "Trang trước" : "Previous"}</Button><Button variant="outline" disabled={rows.length < 50 || busy} onClick={() => setPage((n) => n + 1)}>{vi ? "Trang sau" : "Next"}</Button></div>
  </div>;
}
