import { useEffect, useMemo, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2, Printer, FileText, Settings, Link2, Download } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import SvgTemplateEditor from "../../components/SvgTemplateEditor";
import DocPrintPreview from "../../components/DocPrintPreview";
import { extractPlaceholders, extractPlaceholdersFromPages } from "../../components/SvgRenderer";
import { INTERNSHIP_DOMAINS } from "../../lib/constants";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const EXPORT_COLUMNS = [
  { key: "offer_id", label: "Offer ID" },
  { key: "application_id", label: "Application ID" },
  { key: "student_name", label: "Student" },
  { key: "student_email", label: "Email" },
  { key: "domain", label: "Domain" },
  { key: "issue_date", label: "Issue Date" },
  { key: "start_date", label: "Start Date" },
  { key: "end_date", label: "End Date" },
  { key: "stipend", label: "Stipend" },
  { key: "allowance", label: "Allowance" },
  { key: "acceptance_date", label: "Acceptance Date" },
  { key: "notes", label: "Notes" },
  { key: "created_at", label: "Created" },
];

// Tokens that we already wire up automatically. Anything else (custom
// {{key}} in the SVG) gets a free-form input.
const AUTO_KEYS = new Set([
  "name", "domain", "id", "offer_id", "issue_date",
  "stipend", "allowance", "acceptance_date",
  "start_date", "end_date", "from_date", "till_date", "duration",
]);

const EMPTY = {
  application_id: "",
  student_name: "",
  student_email: "",
  domain: INTERNSHIP_DOMAINS[0] || "",
  issue_date: new Date().toISOString().slice(0, 10),
  stipend: "",
  allowance: "",
  acceptance_date: "",
  start_date: "",
  end_date: "",
  extra_fields: {},
  notes: "",
};

export default function AdminOfferLetters() {
  const [tab, setTab] = useState("issued");
  const [rows, setRows] = useState([]);
  const [eligibleApps, setEligibleApps] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [extraInputs, setExtraInputs] = useState({});

  const [templateSvg, setTemplateSvg] = useState("");
  const [templatePages, setTemplatePages] = useState([]);
  const [previewLetter, setPreviewLetter] = useState(null);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = async () => {
    try {
      const [olRes, appRes] = await Promise.all([
        api.get("/admin/offer-letters"),
        api.get("/admin/internships/eligible-for-offer-letter"),
      ]);
      setRows(olRes.data || []);
      setEligibleApps(appRes.data || []);
    } catch (e) {
      // silent
    }
  };
  useEffect(() => { load(); }, []);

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

  const selectApplication = (app_id) => {
    if (!app_id) {
      setForm((f) => ({ ...f, application_id: "" }));
      return;
    }
    const app = eligibleApps.find((a) => a.application_id === app_id);
    if (!app) return;
    setForm((f) => ({
      ...f,
      application_id: app.application_id,
      student_name: app.name || "",
      student_email: app.email || "",
      domain: INTERNSHIP_DOMAINS.includes(app.domain) ? app.domain : INTERNSHIP_DOMAINS[0],
    }));
  };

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
      stipend: l.stipend || "",
      allowance: l.allowance || "",
      acceptance_date: formatDate(l.acceptance_date),
      start_date: formatDate(l.start_date),
      end_date: formatDate(l.end_date),
      from_date: formatDate(l.start_date),
      till_date: formatDate(l.end_date),
      ...(l.extra_fields || {}),
    };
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
        application_id: form.application_id || null,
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

  const downloadPdf = async (l) => {
    try {
      const res = await api.get(`/admin/offer-letters/${l.id}/pdf`, { responseType: "blob" });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safe = (l.student_name || "student").replace(/[^A-Za-z0-9_-]+/g, "_");
      a.download = `OfferLetter_${safe}_${l.offer_id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message || "Download failed");
    }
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
            <div className="flex items-center gap-2">
              <SelectionExportBar sel={sel} columns={EXPORT_COLUMNS} filename="offer_letters" elementRef={tableRef} testid="ol-export" />
              <button
                data-testid="ol-new"
                onClick={() => setOpen(true)}
                disabled={!templateSvg && !(templatePages && templatePages.length)}
                className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" /> New Offer Letter
              </button>
            </div>
          </div>

          {open && (
            <form
              onSubmit={submit}
              className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4"
              data-testid="ol-form"
            >
              {/* Application dropdown — drives the pipeline */}
              <div className="md:col-span-2 flex flex-col">
                <label className="text-xs font-mono-tag uppercase tracking-widest text-[#E53935] mb-1 flex items-center gap-2">
                  <Link2 className="w-3 h-3" /> Link to Internship Application (auto-fills student details)
                </label>
                <select
                  value={form.application_id}
                  onChange={(e) => selectApplication(e.target.value)}
                  data-testid="ol-link-app"
                  className="bg-[#0A0A0A] border border-white/10 text-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
                >
                  <option value="">— No link (manual entry) —</option>
                  {eligibleApps.map((a) => (
                    <option key={a.application_id} value={a.application_id}>
                      {a.application_id} — {a.name} ({a.domain})
                    </option>
                  ))}
                </select>
                {form.application_id && (
                  <div className="text-xs text-white/40 font-mono-tag mt-2">
                    Application <span className="text-[#E53935]">{form.application_id}</span> will move to{" "}
                    <span className="text-[#4FA3FF]">offer_issued</span> after saving.
                  </div>
                )}
              </div>

              <In label="Student Name *" required value={form.student_name} onChange={(v) => setForm({ ...form, student_name: v })} testid="ol-name" />
              <In label="Student Email" type="email" value={form.student_email} onChange={(v) => setForm({ ...form, student_email: v })} testid="ol-email" />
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
              <In label="Start Date" type="date" value={form.start_date} onChange={(v) => setForm({ ...form, start_date: v })} testid="ol-start-date" />
              <In label="End Date" type="date" value={form.end_date} onChange={(v) => setForm({ ...form, end_date: v })} testid="ol-end-date" />

              {/* New explicit fields the user asked for */}
              <In label="{{stipend}} — e.g. ₹10,000 / month" value={form.stipend} onChange={(v) => setForm({ ...form, stipend: v })} testid="ol-stipend" />
              <In label="{{allowance}} — e.g. Internet ₹500" value={form.allowance} onChange={(v) => setForm({ ...form, allowance: v })} testid="ol-allowance" />
              <In label="{{acceptance_date}} — last date to accept" type="date" value={form.acceptance_date} onChange={(v) => setForm({ ...form, acceptance_date: v })} testid="ol-acceptance-date" />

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

          <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
            <table className="w-full text-sm" data-testid="ol-table">
              <thead className="bg-white/5">
                <tr>
                  <Th className="w-10"><SelectAllCheckbox sel={sel} testid="ol-select-all" /></Th>
                  <Th>Offer ID</Th><Th>Student</Th><Th>Domain</Th><Th>Issue Date</Th><Th>Refer?</Th><Th></Th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={7} className="p-6 text-center text-white/40 font-mono-tag">No offer letters issued yet.</td></tr>
                )}
                {rows.map((l) => (
                  <tr key={l.id} className={`border-t border-white/10 ${sel.has(l.id) ? "bg-[#FFD43B]/[0.06]" : ""}`} data-testid={`ol-row-${l.id}`}>
                    <Td><RowCheckbox sel={sel} id={l.id} testid={`ol-select-${l.id}`} /></Td>
                    <Td className="font-mono-tag text-[#E53935]">{l.offer_id}</Td>
                    <Td>{l.student_name}</Td>
                    <Td>{l.domain}</Td>
                    <Td className="font-mono-tag text-xs">{l.issue_date}</Td>
                    <Td>
                      <button
                        onClick={async () => {
                          try {
                            await api.put(`/admin/offer-letters/${encodeURIComponent(l.offer_id)}/can-refer`, { can_refer: !l.can_refer });
                            toast.success(l.can_refer ? "Referrals disabled" : "Referrals enabled");
                            load();
                          } catch (e) {
                            toast.error(formatApiError(e.response?.data?.detail) || e.message);
                          }
                        }}
                        data-testid={`ol-can-refer-${l.id}`}
                        className={`px-2.5 py-1 text-[11px] font-medium ${
                          l.can_refer
                            ? "bg-green-500/20 text-green-300"
                            : "bg-white/10 text-white/50 hover:bg-white/20"
                        }`}
                        title="Allow this intern to share their referral link"
                      >
                        {l.can_refer ? "Enabled" : "Disabled"}
                      </button>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-3 flex-wrap">
                        <button
                          onClick={() => downloadPdf(l)}
                          data-testid={`ol-download-${l.id}`}
                          className="text-white/60 hover:text-green-400 inline-flex items-center gap-1 text-xs"
                        >
                          <Download className="w-4 h-4" /> PDF
                        </button>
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

const Th = ({ children, className = "" }) => (
  <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 ${className}`}>{children}</th>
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
