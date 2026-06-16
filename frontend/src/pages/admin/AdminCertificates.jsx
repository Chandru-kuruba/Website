import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Trash2, Plus, Link2, Printer } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { INTERNSHIP_DOMAINS } from "../../lib/constants";
import DocPrintPreview from "../../components/DocPrintPreview";

const EMPTY = {
  application_id: "",
  student_name: "",
  student_email: "",
  domain: INTERNSHIP_DOMAINS[0],
  duration: "8 weeks",
  start_date: "",
  completion_date: "",
  letter_recommendation: false,
  letter_appreciation: false,
  certificate_url: "",
};

export default function AdminCertificates() {
  const [rows, setRows] = useState([]);
  const [applications, setApplications] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [previewCert, setPreviewCert] = useState(null);
  const [templateSvg, setTemplateSvg] = useState("");
  const [templatePages, setTemplatePages] = useState([]);

  const load = async () => {
    const [certsRes, appsRes] = await Promise.all([
      api.get("/admin/certificates"),
      api.get("/admin/internships"),
    ]);
    setRows(certsRes.data || []);
    setApplications(appsRes.data || []);
  };

  useEffect(() => { load().catch(() => {}); }, []);

  useEffect(() => {
    if (!previewCert) return;
    api.get("/admin/doc-templates/certificate")
      .then(({ data }) => {
        setTemplateSvg(data.svg || "");
        setTemplatePages(Array.isArray(data.svg_pages) ? data.svg_pages : []);
      })
      .catch(() => { setTemplateSvg(""); setTemplatePages([]); });
  }, [previewCert]);

  const formatDate = (s) => {
    if (!s) return "";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s;
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  };

  const certValues = (c) => ({
    // UPPER tokens used by user's CWT certificate SVG
    STUDENT_NAME: c.student_name || "",
    INTERNSHIP_DOMAIN: c.domain || "",
    START_DATE: formatDate(c.start_date || c.from_date),
    END_DATE: formatDate(c.completion_date || c.till_date),
    CERTIFICATE_ID: c.certificate_id || "",
    ISSUE_DATE: formatDate(c.issue_date || c.completion_date),
    // Lowercase aliases for any other template the user might upload
    name: c.student_name || "",
    student_name: c.student_name || "",
    id: c.certificate_id || "",
    certificate_id: c.certificate_id || "",
    domain: c.domain || "",
    duration: c.duration || "",
    from_date: formatDate(c.start_date || c.from_date),
    till_date: formatDate(c.completion_date || c.till_date),
    completion_date: formatDate(c.completion_date),
    issue_date: formatDate(c.issue_date || c.completion_date),
    date: formatDate(c.issue_date || c.completion_date),
  });

  const verifyUrl = (c) =>
    `${window.location.origin}/verify-certificate?id=${encodeURIComponent(c.certificate_id || "")}`;

  // Build a set of application_ids that already have certificates
  const certifiedAppIds = new Set(
    rows.filter((c) => c.application_id).map((c) => c.application_id)
  );
  const eligibleApps = applications.filter((a) => !certifiedAppIds.has(a.application_id));

  // When admin selects an application, auto-fill student info
  const selectApplication = (app_id) => {
    if (!app_id) {
      setForm({ ...EMPTY });
      return;
    }
    const app = applications.find((a) => a.application_id === app_id);
    if (!app) return;
    setForm((f) => ({
      ...f,
      application_id: app.application_id,
      student_name: app.name || "",
      student_email: app.email || "",
      domain: INTERNSHIP_DOMAINS.includes(app.domain) ? app.domain : INTERNSHIP_DOMAINS[0],
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      if (!payload.application_id) delete payload.application_id;
      await api.post("/admin/certificates", payload);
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
        <AdminHeader title="Certificates" tag="Issue & Verify" subtitle="Generate verifiable certificates. Link them to internship applications to reuse the same ID." />
        <button data-testid="cert-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200 mb-8">
          <Plus className="w-4 h-4" /> New
        </button>
      </div>

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="cert-form">
          {/* Application dropdown */}
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#E53935] mb-1 flex items-center gap-2">
              <Link2 className="w-3 h-3" /> Link to Internship Application (auto-fills + reuses application ID as certificate ID)
            </label>
            <select
              value={form.application_id}
              onChange={(e) => selectApplication(e.target.value)}
              data-testid="cert-link-app"
              className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
            >
              <option value="">— No link (auto-generate CWT2026-NNNN) —</option>
              {eligibleApps.map((a) => (
                <option key={a.application_id} value={a.application_id}>
                  {a.application_id} — {a.name} ({a.domain})
                </option>
              ))}
            </select>
            {form.application_id && (
              <div className="text-xs text-white/40 font-mono-tag mt-2">
                Certificate ID will be set to: <span className="text-[#E53935]">{form.application_id}</span>
              </div>
            )}
          </div>

          <In label="Student Name *" required value={form.student_name} onChange={(v) => setForm({ ...form, student_name: v })} testid="cert-name" />
          <In label="Student Email" type="email" value={form.student_email} onChange={(v) => setForm({ ...form, student_email: v })} testid="cert-email" />
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Domain *</label>
            <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} data-testid="cert-domain" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm">
              {INTERNSHIP_DOMAINS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <In label="Duration *" required value={form.duration} onChange={(v) => setForm({ ...form, duration: v })} testid="cert-duration" />
          <In label="Start Date *" type="date" required value={form.start_date} onChange={(v) => setForm({ ...form, start_date: v })} testid="cert-start-date" />
          <In label="Completion Date *" type="date" required value={form.completion_date} onChange={(v) => setForm({ ...form, completion_date: v })} testid="cert-date" />

          {/* Extras */}
          <div className="md:col-span-2">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-2 block">Include extras (optional — pick any, both, or none)</label>
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 bg-white/5 border border-white/10 px-4 py-2 text-sm cursor-pointer hover:border-[#002FA7] transition-colors duration-200">
                <input
                  type="checkbox"
                  checked={form.letter_recommendation}
                  onChange={(e) => setForm({ ...form, letter_recommendation: e.target.checked })}
                  data-testid="cert-letter-rec"
                  className="accent-[#002FA7]"
                />
                Letter of Recommendation
              </label>
              <label className="flex items-center gap-2 bg-white/5 border border-white/10 px-4 py-2 text-sm cursor-pointer hover:border-[#002FA7] transition-colors duration-200">
                <input
                  type="checkbox"
                  checked={form.letter_appreciation}
                  onChange={(e) => setForm({ ...form, letter_appreciation: e.target.checked })}
                  data-testid="cert-letter-app"
                  className="accent-[#002FA7]"
                />
                Letter of Appreciation
              </label>
            </div>
          </div>

          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="cert-submit" className="bg-[#002FA7] px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Issue Certificate</button>
            <button type="button" onClick={() => { setOpen(false); setForm(EMPTY); }} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="cert-table">
          <thead className="bg-white/5">
            <tr><Th>Cert ID</Th><Th>Student</Th><Th>Domain</Th><Th>Duration</Th><Th>Completion</Th><Th>Extras</Th><Th></Th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-white/40 font-mono-tag">No certificates yet.</td></tr>}
            {rows.map((c) => (
              <tr key={c.id} className="border-t border-white/10" data-testid={`cert-row-${c.id}`}>
                <Td className="font-mono-tag text-[#E53935]">{c.certificate_id}</Td>
                <Td>{c.student_name}</Td>
                <Td>{c.domain}</Td>
                <Td>{c.duration}</Td>
                <Td className="font-mono-tag text-xs">{c.completion_date}</Td>
                <Td>
                  <div className="flex gap-1 flex-wrap">
                    {c.letter_recommendation && <span className="bg-[#002FA7]/30 text-[#9bb3ff] text-[10px] font-mono-tag px-2 py-0.5">LOR</span>}
                    {c.letter_appreciation && <span className="bg-[#E53935]/30 text-[#ffaba8] text-[10px] font-mono-tag px-2 py-0.5">LOA</span>}
                  </div>
                </Td>
                <Td><div className="flex items-center gap-3">
                  <button
                    onClick={() => setPreviewCert(c)}
                    data-testid={`cert-print-${c.id}`}
                    className="text-white/60 hover:text-[#4FA3FF] inline-flex items-center gap-1 text-xs"
                  >
                    <Printer className="w-4 h-4" /> Print
                  </button>
                  <button data-testid={`cert-delete-${c.id}`} onClick={() => del(c.id)} className="text-white/40 hover:text-[#E53935]"><Trash2 className="w-4 h-4" /></button>
                </div></Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <DocPrintPreview
        open={!!previewCert}
        onClose={() => setPreviewCert(null)}
        svg={templateSvg}
        pages={templatePages}
        values={previewCert ? certValues(previewCert) : {}}
        qrUrl={previewCert ? verifyUrl(previewCert) : ""}
        title={previewCert ? `Certificate · ${previewCert.certificate_id} · ${previewCert.student_name}` : ""}
      />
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
