import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2, Printer, FileText, Settings } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import TemplateEditor from "../../components/TemplateEditor";
import DocPrintPreview from "../../components/DocPrintPreview";
import { INTERNSHIP_DOMAINS } from "../../lib/constants";

const FIELDS = [
  { key: "student_name", label: "Student Name", placeholder: "Student Name" },
  { key: "domain", label: "Domain", placeholder: "Full Stack Development" },
  { key: "issue_date", label: "Date", placeholder: "16 February 2026" },
  { key: "offer_id", label: "Offer ID", placeholder: "CWT-OL-202602-ABC123" },
  { key: "duration", label: "Duration", placeholder: "8 weeks" },
  { key: "start_date", label: "Start Date", placeholder: "01 March 2026" },
];

const EMPTY = {
  student_name: "",
  domain: INTERNSHIP_DOMAINS[0] || "",
  issue_date: new Date().toISOString().slice(0, 10),
  extra_fields: {},
  notes: "",
};

export default function AdminOfferLetters() {
  const [tab, setTab] = useState("issued");
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [extraStartDate, setExtraStartDate] = useState("");
  const [extraDuration, setExtraDuration] = useState("8 weeks");

  // Print preview state
  const [previewLetter, setPreviewLetter] = useState(null);
  const [templatePages, setTemplatePages] = useState([]);

  const load = () => api.get("/admin/offer-letters").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  // Lazy-load the template pages when preview opens
  useEffect(() => {
    if (!previewLetter) return;
    api.get("/admin/doc-templates/offer_letter")
      .then(({ data }) => setTemplatePages(data.pages || []))
      .catch(() => setTemplatePages([]));
  }, [previewLetter]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        extra_fields: {
          ...(form.extra_fields || {}),
          ...(extraStartDate ? { start_date: extraStartDate } : {}),
          ...(extraDuration ? { duration: extraDuration } : {}),
        },
      };
      const { data } = await api.post("/admin/offer-letters", payload);
      toast.success(`Offer letter saved · ${data.offer_id}`);
      setOpen(false);
      setForm(EMPTY);
      setExtraStartDate("");
      setExtraDuration("8 weeks");
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Delete offer letter?")) return;
    await api.delete(`/admin/offer-letters/${id}`);
    load();
  };

  const formatDate = (s) => {
    if (!s) return "";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s;
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  };

  const buildValues = (l) => ({
    student_name: l.student_name || "",
    domain: l.domain || "",
    issue_date: formatDate(l.issue_date),
    offer_id: l.offer_id || "",
    duration: l.extra_fields?.duration || "",
    start_date: formatDate(l.extra_fields?.start_date),
    ...l.extra_fields,
  });

  return (
    <div className="p-8" data-testid="admin-offer-letters">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <AdminHeader
          title="Offer Letters"
          tag="HR · Internship"
          subtitle="Upload your 6-page offer letter PDF, drop {{name}}/{{domain}}/{{date}} placeholders, then issue + print per student."
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 -mt-4" data-testid="ol-tabs">
        <button
          onClick={() => setTab("issued")}
          data-testid="ol-tab-issued"
          className={`text-xs font-mono-tag px-4 py-2 border transition-colors duration-200 ${
            tab === "issued" ? "bg-[#002FA7] text-white border-[#002FA7]" : "bg-white border-border text-[#4B5563]"
          }`}
        >
          <FileText className="w-3 h-3 inline mr-1.5" /> Issued
        </button>
        <button
          onClick={() => setTab("template")}
          data-testid="ol-tab-template"
          className={`text-xs font-mono-tag px-4 py-2 border transition-colors duration-200 ${
            tab === "template" ? "bg-[#002FA7] text-white border-[#002FA7]" : "bg-white border-border text-[#4B5563]"
          }`}
        >
          <Settings className="w-3 h-3 inline mr-1.5" /> Template
        </button>
      </div>

      {tab === "template" && (
        <TemplateEditor type="offer_letter" fieldPresets={FIELDS} />
      )}

      {tab === "issued" && (
        <>
          <div className="flex justify-end mb-4">
            <button data-testid="ol-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">
              <Plus className="w-4 h-4" /> New Offer Letter
            </button>
          </div>

          {open && (
            <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="ol-form">
              <In label="Student Name *" required value={form.student_name} onChange={(v) => setForm({ ...form, student_name: v })} testid="ol-name" />
              <div className="flex flex-col">
                <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Domain *</label>
                <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} data-testid="ol-domain" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm text-white">
                  {INTERNSHIP_DOMAINS.map((d) => <option key={d}>{d}</option>)}
                </select>
              </div>
              <In label="Issue Date *" type="date" required value={form.issue_date} onChange={(v) => setForm({ ...form, issue_date: v })} testid="ol-issue-date" />
              <In label="Start Date (optional)" type="date" value={extraStartDate} onChange={setExtraStartDate} testid="ol-start-date" />
              <In label="Duration" value={extraDuration} onChange={setExtraDuration} testid="ol-duration" />
              <In label="Internal Notes (optional)" value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} testid="ol-notes" />
              <div className="md:col-span-2 flex gap-2">
                <button type="submit" data-testid="ol-submit" className="bg-[#002FA7] text-white px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Save & Issue</button>
                <button type="button" onClick={() => { setOpen(false); setForm(EMPTY); }} className="border border-white/10 text-white px-5 py-2 text-sm">Cancel</button>
              </div>
            </form>
          )}

          <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
            <table className="w-full text-sm" data-testid="ol-table">
              <thead className="bg-white/5">
                <tr><Th>Offer ID</Th><Th>Student</Th><Th>Domain</Th><Th>Issue Date</Th><Th></Th></tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={5} className="p-6 text-center text-white/40 font-mono-tag">No offer letters issued yet.</td></tr>
                )}
                {rows.map((l) => (
                  <tr key={l.id} className="border-t border-white/10" data-testid={`ol-row-${l.id}`}>
                    <Td className="font-mono-tag text-[#E53935]">{l.offer_id}</Td>
                    <Td>{l.student_name}</Td>
                    <Td>{l.domain}</Td>
                    <Td className="font-mono-tag text-xs">{l.issue_date}</Td>
                    <Td>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setPreviewLetter(l)}
                          data-testid={`ol-print-${l.id}`}
                          className="text-white/60 hover:text-[#4FA3FF] inline-flex items-center gap-1 text-xs"
                        >
                          <Printer className="w-4 h-4" /> Print
                        </button>
                        <button
                          onClick={() => del(l.id)}
                          data-testid={`ol-delete-${l.id}`}
                          className="text-white/40 hover:text-[#E53935]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <DocPrintPreview
        open={!!previewLetter}
        onClose={() => setPreviewLetter(null)}
        pages={templatePages}
        values={previewLetter ? buildValues(previewLetter) : {}}
        title={previewLetter ? `Offer Letter · ${previewLetter.offer_id} · ${previewLetter.student_name}` : ""}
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
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="bg-[#0A0A0A] border border-white/10 text-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
      />
    </div>
  );
}
