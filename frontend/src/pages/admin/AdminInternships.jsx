import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { toast } from "sonner";
import { Download, FileText } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import ExportMenu from "../../components/ExportMenu";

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
  const [selected, setSelected] = useState(() => new Set());
  const tableRef = useRef(null);

  const load = () => api.get("/admin/internships").then(({ data }) => {
    setRows(data);
    // prune selection of any rows that no longer exist
    setSelected((prev) => new Set([...prev].filter((id) => data.some((r) => r.id === id))));
  }).catch(() => {});
  useEffect(() => { load(); }, []);

  const update = async (id, status) => {
    await api.patch(`/admin/internships/${id}`, { status });
    toast.success("Updated");
    load();
  };

  const toggleOne = (id) => setSelected((p) => {
    const n = new Set(p);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const toggleAll = () => setSelected((p) => p.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  const clearSel = () => setSelected(new Set());

  const exportData = useMemo(
    () => (selected.size > 0 ? rows.filter((r) => selected.has(r.id)) : rows),
    [rows, selected]
  );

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

  const allChecked = rows.length > 0 && selected.size === rows.length;
  const someChecked = selected.size > 0 && !allChecked;

  return (
    <div className="p-8" data-testid="admin-internships">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <AdminHeader title="Internship Applications" tag="Program" subtitle="Inbound student applications across all domains." />
        <div className="mb-8 flex items-center gap-3">
          {selected.size > 0 && (
            <div className="text-xs font-mono text-white/70 inline-flex items-center gap-2" data-testid="intern-selection-info">
              <span className="bg-[#FFD43B] text-[#0A0A0A] px-2 py-0.5 font-bold">{selected.size}</span>
              selected
              <button onClick={clearSel} data-testid="intern-selection-clear"
                className="ml-1 underline hover:text-white">clear</button>
            </div>
          )}
          <ExportMenu
            data={exportData}
            columns={COLUMNS}
            filename={selected.size > 0 ? `internships_selected_${selected.size}` : "internship_applications"}
            elementRef={tableRef}
            testid="intern-export"
          />
        </div>
      </div>

      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="internships-table">
          <thead className="bg-white/5">
            <tr>
              <Th className="w-10">
                <input
                  type="checkbox"
                  checked={allChecked}
                  ref={(el) => { if (el) el.indeterminate = someChecked; }}
                  onChange={toggleAll}
                  data-testid="intern-select-all"
                  className="accent-[#FFD43B] cursor-pointer"
                  aria-label="Select all"
                />
              </Th>
              <Th>App ID</Th><Th>Name</Th><Th>Email</Th><Th>Domain</Th><Th>College</Th><Th>Year</Th>
              <Th>Heard from</Th><Th>Resume</Th><Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="p-6 text-center text-white/40 font-mono-tag">No applications yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}
                className={`border-t border-white/10 ${selected.has(r.id) ? "bg-[#FFD43B]/[0.06]" : "hover:bg-white/[0.02]"}`}
                data-testid={`intern-row-${r.id}`}
              >
                <Td>
                  <input
                    type="checkbox"
                    checked={selected.has(r.id)}
                    onChange={() => toggleOne(r.id)}
                    data-testid={`intern-select-${r.id}`}
                    className="accent-[#FFD43B] cursor-pointer"
                    aria-label={`Select ${r.application_id}`}
                  />
                </Td>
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
