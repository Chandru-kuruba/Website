import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { toast } from "sonner";
import { Download, FileText } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const STATUSES = ["pending", "shortlisted", "accepted", "rejected", "completed", "offer_issued", "certificate_issued"];

const COLUMNS = [
  { key: "application_id", label: "Application ID" },
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "domain", label: "Domain" },
  { key: "college", label: "College" },
  { key: "degree", label: "Degree" },
  { key: "year", label: "Year" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "github", label: "GitHub" },
  { key: "resume_url", label: "Resume URL" },
  { key: "resume_filename", label: "Resume Filename" },
  { key: "heard_from", label: "Heard From" },
  { key: "heard_from_other", label: "Heard From (other)" },
  { key: "utm_source", label: "UTM Source" },
  { key: "referred_by", label: "Referred By" },
  { key: "status", label: "Status" },
  { key: "offer_id", label: "Offer ID" },
  { key: "certificate_id", label: "Certificate ID" },
  { key: "created_at", label: "Applied" },
];

export default function AdminInternships() {
  const [rows, setRows] = useState([]);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = () => api.get("/admin/internships").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const update = async (id, status) => {
    await api.patch(`/admin/internships/${id}`, { status });
    toast.success("Updated");
    load();
  };

  const downloadResume = async (r) => {
    const aid = r.application_id || r.id;
    try {
      const resp = await api.get(`/admin/internships/${aid}/resume`, { responseType: "blob" });
      const fname = r.resume_filename || `resume_${aid}.pdf`;
      const blob = new Blob([resp.data], { type: resp.headers["content-type"] || "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fname; document.body.appendChild(a); a.click();
      a.remove(); window.URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(e?.response?.status === 404 ? "No file uploaded for this application" : "Download failed");
    }
  };

  return (
    <div className="p-8" data-testid="admin-internships">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <AdminHeader title="Internship Applications" tag="Program" subtitle="Inbound student applications across all domains." />
        <div className="mb-8">
          <SelectionExportBar
            sel={sel}
            columns={COLUMNS}
            filename="internship_applications"
            elementRef={tableRef}
            testid="intern-export"
          />
        </div>
      </div>

      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="internships-table">
          <thead className="bg-white/5">
            <tr>
              <Th className="w-10"><SelectAllCheckbox sel={sel} testid="intern-select-all" /></Th>
              <Th>App ID</Th><Th>Name</Th><Th>Email</Th><Th>Domain</Th><Th>College</Th><Th>Year</Th>
              <Th>Heard from</Th><Th>Resume</Th><Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="p-6 text-center text-white/40 font-mono-tag">No applications yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}
                className={`border-t border-white/10 ${sel.has(r.id) ? "bg-[#FFD43B]/[0.06]" : "hover:bg-white/[0.02]"}`}
                data-testid={`intern-row-${r.id}`}
              >
                <Td><RowCheckbox sel={sel} id={r.id} testid={`intern-select-${r.id}`} /></Td>
                <Td className="font-mono-tag text-xs text-[#E53935]">{r.application_id}</Td>
                <Td>{r.name}</Td>
                <Td className="text-xs">{r.email}</Td>
                <Td>{r.domain}</Td>
                <Td className="text-xs">{r.college}</Td>
                <Td>{r.year}</Td>
                <Td className="text-[11px] font-mono text-white/70">
                  {r.heard_from
                    ? (r.heard_from === "other" ? (r.heard_from_other || "other") : r.heard_from.replace(/_/g, " "))
                    : <span className="text-white/30">—</span>}
                </Td>
                <Td>
                  {r.resume_filename ? (
                    <button
                      onClick={() => downloadResume(r)}
                      data-testid={`intern-resume-dl-${r.id}`}
                      className="inline-flex items-center gap-1.5 text-xs bg-white/10 hover:bg-white/20 px-2 py-1 transition-colors"
                      title={r.resume_filename}
                    >
                      <Download className="w-3 h-3" />
                      <span className="max-w-[140px] truncate">{r.resume_filename}</span>
                    </button>
                  ) : r.resume_url ? (
                    <a
                      href={r.resume_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`intern-resume-link-${r.id}`}
                      className="inline-flex items-center gap-1.5 text-xs text-[#002FA7] hover:underline"
                    >
                      <FileText className="w-3 h-3" /> Link
                    </a>
                  ) : (
                    <span className="text-white/30 text-xs">—</span>
                  )}
                </Td>
                <Td>
                  <select
                    value={r.status}
                    onChange={(e) => update(r.id, e.target.value)}
                    data-testid={`intern-status-${r.id}`}
                    className="text-xs px-2 py-1 font-mono-tag bg-white/5 border border-white/10"
                  >
                    {STATUSES.map((s) => <option key={s} value={s} className="bg-[#0A0A0A]">{s}</option>)}
                  </select>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const Th = ({ children, className = "" }) => (
  <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 ${className}`}>{children}</th>
);
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
