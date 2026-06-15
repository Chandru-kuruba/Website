import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Trash2, Plus } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { INTERNSHIP_DOMAINS } from "../../lib/constants";

const EMPTY = { student_name: "", student_email: "", domain: INTERNSHIP_DOMAINS[0], duration: "8 weeks", completion_date: "", grade: "", certificate_url: "" };

export default function AdminCertificates() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = () => api.get("/admin/certificates").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/admin/certificates", form);
      toast.success("Certificate issued");
      setOpen(false);
      setForm(EMPTY);
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Delete certificate?")) return;
    await api.delete(`/admin/certificates/${id}`);
    load();
  };

  return (
    <div className="p-8" data-testid="admin-certificates">
      <div className="flex items-end justify-between">
        <AdminHeader title="Certificates" tag="Issue & Verify" subtitle="Generate verifiable certificates for graduating interns." />
        <button data-testid="cert-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200 mb-8">
          <Plus className="w-4 h-4" /> New
        </button>
      </div>

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="cert-form">
          <In label="Student Name *" required value={form.student_name} onChange={(v) => setForm({ ...form, student_name: v })} testid="cert-name" />
          <In label="Student Email" type="email" value={form.student_email} onChange={(v) => setForm({ ...form, student_email: v })} testid="cert-email" />
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Domain *</label>
            <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} data-testid="cert-domain" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm">
              {INTERNSHIP_DOMAINS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <In label="Duration *" required value={form.duration} onChange={(v) => setForm({ ...form, duration: v })} testid="cert-duration" />
          <In label="Completion Date *" type="date" required value={form.completion_date} onChange={(v) => setForm({ ...form, completion_date: v })} testid="cert-date" />
          <In label="Grade" value={form.grade} onChange={(v) => setForm({ ...form, grade: v })} testid="cert-grade" />
          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="cert-submit" className="bg-[#002FA7] px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Issue Certificate</button>
            <button type="button" onClick={() => setOpen(false)} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="cert-table">
          <thead className="bg-white/5">
            <tr><Th>Cert ID</Th><Th>Student</Th><Th>Domain</Th><Th>Duration</Th><Th>Completion</Th><Th></Th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-white/40 font-mono-tag">No certificates yet.</td></tr>}
            {rows.map((c) => (
              <tr key={c.id} className="border-t border-white/10" data-testid={`cert-row-${c.id}`}>
                <Td className="font-mono-tag text-[#E53935]">{c.certificate_id}</Td>
                <Td>{c.student_name}</Td>
                <Td>{c.domain}</Td>
                <Td>{c.duration}</Td>
                <Td className="font-mono-tag text-xs">{c.completion_date}</Td>
                <Td><button data-testid={`cert-delete-${c.id}`} onClick={() => del(c.id)} className="text-white/40 hover:text-[#E53935]"><Trash2 className="w-4 h-4" /></button></Td>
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
function In({ label, type = "text", value, onChange, testid, required }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input type={type} required={required} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid} className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]" />
    </div>
  );
}
