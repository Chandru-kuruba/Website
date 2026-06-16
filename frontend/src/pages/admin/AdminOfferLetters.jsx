import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2, Printer, FileText, Settings } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import SvgTemplateEditor from "../../components/SvgTemplateEditor";
import DocPrintPreview from "../../components/DocPrintPreview";
import { extractPlaceholders, extractPlaceholdersFromPages } from "../../components/SvgRenderer";
import { INTERNSHIP_DOMAINS } from "../../lib/constants";

// Tokens that are auto-derived. Everything else (any custom {{key}} in the SVG)
// is asked for as a free-form input.
const AUTO_KEYS = new Set(["name", "domain", "id", "offer_id", "issue_date"]);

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
  const [extraInputs, setExtraInputs] = useState({}); // { from_date: "...", till_date: "...", duration: "..." }

  const [templateSvg, setTemplateSvg] = useState("");
  const [templatePages, setTemplatePages] = useState([]);
  const [previewLetter, setPreviewLetter] = useState(null);

  const load = () => api.get("/admin/offer-letters").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  // Load template up-front so the form knows what extra fields to ask for.
  useEffect(() => {
    api.get("/admin/doc-templates/offer_letter")
      .then(({ data }) => {
        setTemplateSvg(data.svg || "");
        setTemplatePages(Array.isArray(data.svg_pages) ? data.svg_pages : []);
      })
      .catch(() => {});
  }, [tab]);

  const placeholders = useMemo(() => {
    if (templatePages && templatePages.length) return extractPlaceholdersFromPages(templatePages);
    return extractPlaceholders(templateSvg);
  }, [templatePages, templateSvg]);
  const extraKeys = useMemo(
    () => placeholders.filter((k) => !AUTO_KEYS.has(k)),
    [placeholders]
  );

  const formatDate = (s) => {
    if (!s) return "";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s;
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  };

  const buildValues = (l) => {
    const v = {
      name: l.student_name || "",
      domain: l.domain || "",
      id: l.offer_id || "",
      offer_id: l.offer_id || "",
      issue_date: formatDate(l.issue_date),
      ...(l.extra_fields || {}),
    };
    // friendly date formatting for any *date* extra key
    Object.keys(v).forEach((k) => {
      if (/date/i.test(k) && v[k] && /^\d{4}-\d{2}-\d{2}/.test(String(v[k]))) {
        v[k] = formatDate(v[k]);
      }
    });
    return v;
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        extra_fields: { ...(form.extra_fields || {}), ...extraInputs },
      };
      const { data } = await api.post("/admin/offer-letters", payload);
      toast.success(`Offer letter saved · ${data.offer_id}`);
      setOpen(false);
      setForm(EMPTY);
      setExtraInputs({});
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

  return (
    <div className="p-8" data-testid="admin-offer-letters">
      <AdminHeader
        title="Offer Letters"
        tag="HR · Internship"
        subtitle="Upload a background image and SVG overlay code per page — supports unlimited pages. Use {{name}} {{id}} {{from_date}} {{till_date}} {{domain}} placeholders, then issue + print per student."
      />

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

      {tab === "template" && <SvgTemplateEditor type="offer_letter" />}

      {tab === "issued" && (
        <>
          <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
            {!templateSvg && !(templatePages && templatePages.length) && (
              <div className="text-xs font-mono-tag text-[#E53935] bg-[#E53935]/10 border border-[#E53935]/30 px-3 py-2">
                ⚠ Upload a template in the Template tab first.
              </div>
            )}
            <div />
            <button
              data-testid="ol-new"
              onClick={() => setOpen(true)}
              disabled={!templateSvg && !(templatePages && templatePages.length)}
              className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" /> New Offer Letter
            </button>
          </div>

          {open && (
            <form
              onSubmit={submit}
              className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4"
              data-testid="ol-form"
            >
              <In label="Student Name *" required value={form.student_name} onChange={(v) => setForm({ ...form, student_name: v })} testid="ol-name" />
              <div className="flex flex-col">
                <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Domain *</label>
                <select
                  value={form.domain}
                  onChange={(e) => setForm({ ...form, domain: e.target.value })}
                  data-testid="ol-domain"
                  className="bg-[#0A0A0A] border border-white/10 text-white px-3 py-2.5 text-sm"
                >
                  {INTERNSHIP_DOMAINS.map((d) => <option key={d}>{d}</option>)}
                </select>
              </div>
              <In label="Issue Date *" type="date" required value={form.issue_date} onChange={(v) => setForm({ ...form, issue_date: v })} testid="ol-issue-date" />

              {/* Dynamic fields from template placeholders */}
              {extraKeys.length > 0 && (
                <div className="md:col-span-2">
                  <div className="text-xs font-mono-tag uppercase tracking-[0.3em] text-[#E53935] mb-2">
                    / Template Fields
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {extraKeys.map((k) => (
                      <In
                        key={k}
                        label={`{{${k}}}`}
                        type={/date/i.test(k) ? "date" : "text"}
                        value={extraInputs[k] || ""}
                        onChange={(v) => setExtraInputs({ ...extraInputs, [k]: v })}
                        testid={`ol-extra-${k}`}
                      />
                    ))}
                  </div>
                </div>
              )}

              <In label="Internal Notes (optional)" value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} testid="ol-notes" />

              <div className="md:col-span-2 flex gap-2">
                <button type="submit" data-testid="ol-submit" className="bg-[#002FA7] text-white px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">
                  Save & Issue
                </button>
                <button
                  type="button"
                  onClick={() => { setOpen(false); setForm(EMPTY); setExtraInputs({}); }}
                  className="border border-white/10 text-white px-5 py-2 text-sm"
                >
                  Cancel
                </button>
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
        svg={templateSvg}
        pages={templatePages}
        values={previewLetter ? buildValues(previewLetter) : {}}
        title={previewLetter ? `Offer Letter · ${previewLetter.offer_id} · ${previewLetter.student_name}` : ""}
      />
    </div>
  );
}

const Th = ({ children }) => (
  <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3">{children}</th>
);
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
