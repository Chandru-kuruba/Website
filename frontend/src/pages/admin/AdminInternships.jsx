import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { toast } from "sonner";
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
  { key: "resume_url", label: "Resume" },
  { key: "status", label: "Status" },
  { key: "offer_id", label: "Offer ID" },
  { key: "certificate_id", label: "Certificate ID" },
  { key: "created_at", label: "Applied" },
];

export default function AdminInternships() {
  const [rows, setRows] = useState([]);
  const tableRef = useRef(null);

  const load = () => api.get("/admin/internships").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const update = async (id, status) => {
    await api.patch(`/admin/internships/${id}`, { status });
    toast.success("Updated");
    load();
  };

  return (
    <div className="p-8" data-testid="admin-internships">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <AdminHeader title="Internship Applications" tag="Program" subtitle="Inbound student applications across all domains." />
        <div className="mb-8">
          <ExportMenu data={rows} columns={COLUMNS} filename="internship_applications" elementRef={tableRef} testid="intern-export" />
        </div>
      </div>
      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="internships-table">
          <thead className="bg-white/5">
            <tr>
              <Th>App ID</Th><Th>Name</Th><Th>Email</Th><Th>Domain</Th><Th>College</Th><Th>Year</Th><Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-white/40 font-mono-tag">No applications yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/10 hover:bg-white/[0.02]" data-testid={`intern-row-${r.id}`}>
                <Td className="font-mono-tag text-xs text-[#E53935]">{r.application_id}</Td>
                <Td>{r.name}</Td>
                <Td className="text-xs">{r.email}</Td>
                <Td>{r.domain}</Td>
                <Td className="text-xs">{r.college}</Td>
                <Td>{r.year}</Td>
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

const Th = ({ children }) => <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
