import { useEffect, useRef, useState } from "react";
import { api, formatApiError, API_BASE } from "../../lib/api";
import { toast } from "sonner";
import { Trash2, Plus, Link2, Printer, Lock, CheckCircle2, Download, IndianRupee, Save, Loader2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { INTERNSHIP_DOMAINS } from "../../lib/constants";
import DocPrintPreview from "../../components/DocPrintPreview";
import ExportMenu from "../../components/ExportMenu";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const EXPORT_COLUMNS = [
  { key: "certificate_id", label: "Certificate ID" },
  { key: "application_id", label: "Application ID" },
  { key: "offer_id", label: "Offer ID" },
  { key: "student_name", label: "Student" },
  { key: "student_email", label: "Email" },
  { key: "domain", label: "Domain" },
  { key: "duration", label: "Duration" },
  { key: "start_date", label: "Start Date" },
  { key: "completion_date", label: "Completion Date" },
  { key: "issue_date", label: "Issue Date" },
  { key: "letter_recommendation", label: "LOR" },
  { key: "letter_appreciation", label: "LOA" },
  { key: "require_payment", label: "Require Payment" },
  { key: "paid", label: "Paid" },
  { key: "amount_inr", label: "Amount (INR)" },
  { key: "payment_method", label: "Payment Method" },
  { key: "paid_at", label: "Paid At" },
];

const EMPTY = {
  application_id: "",
  offer_id: "",
  student_name: "",
  student_email: "",
  domain: INTERNSHIP_DOMAINS[0],
  duration: "8 weeks",
  start_date: "",
  completion_date: "",
  letter_recommendation: false,
  letter_appreciation: false,
  certificate_url: "",
  require_payment: true,
};

export default function AdminCertificates() {
  const [rows, setRows] = useState([]);
  const [eligibleOffers, setEligibleOffers] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [previewCert, setPreviewCert] = useState(null);
  const [templateSvg, setTemplateSvg] = useState("");
  const [templatePages, setTemplatePages] = useState([]);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = async () => {
    const [certsRes, offersRes] = await Promise.all([
      api.get("/admin/certificates"),
      api.get("/admin/offer-letters/eligible-for-certificate"),
    ]);
    setRows(certsRes.data || []);
    setEligibleOffers(offersRes.data || []);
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

  // Build a set of offer_ids that already have certificates
  const certifiedOfferIds = new Set(
    rows.filter((c) => c.offer_id).map((c) => c.offer_id)
  );
  const eligibleOffersFiltered = eligibleOffers.filter((o) => !certifiedOfferIds.has(o.offer_id));

  // When admin selects an offer letter, auto-fill student info + dates
  const selectOffer = (offer_id) => {
    if (!offer_id) {
      setForm({ ...EMPTY });
      return;
    }
    const o = eligibleOffers.find((x) => x.offer_id === offer_id);
    if (!o) return;
    setForm((f) => ({
      ...f,
      offer_id: o.offer_id,
      application_id: o.application_id || "",
      student_name: o.student_name || "",
      student_email: o.student_email || "",
      domain: INTERNSHIP_DOMAINS.includes(o.domain) ? o.domain : INTERNSHIP_DOMAINS[0],
      start_date: o.start_date || f.start_date,
      completion_date: o.end_date || f.completion_date,
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      if (!payload.application_id) delete payload.application_id;
      if (!payload.offer_id) delete payload.offer_id;
      await api.post("/admin/certificates", payload);
      toast.success("Certificate issued");
      setOpen(false);
      setForm(EMPTY);
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const markPaid = async (id) => {
    if (!window.confirm("Mark this certificate as paid (manual override)?")) return;
    try {
      await api.post(`/admin/certificates/${id}/mark-paid`);
      toast.success("Marked paid · certificate unlocked");
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Delete certificate?")) return;
    await api.delete(`/admin/certificates/${id}`);
    load();
  };

  return (
    <div className="p-8" data-testid="admin-certificates">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader title="Certificates" tag="Issue & Verify" subtitle="Generate verifiable certificates. Link them to internship applications to reuse the same ID." />
        <div className="mb-8 flex items-center gap-2">
          <SelectionExportBar sel={sel} columns={EXPORT_COLUMNS} filename="certificates" elementRef={tableRef} testid="cert-export" />
          <button data-testid="cert-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">
            <Plus className="w-4 h-4" /> New
          </button>
        </div>
      </div>

      <CertPriceQuickEdit />

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="cert-form">
          {/* Offer Letter dropdown (preferred entry) */}
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#E53935] mb-1 flex items-center gap-2">
              <Link2 className="w-3 h-3" /> Link to Offer Letter (issue completion certificate for an issued offer)
            </label>
            <select
              value={form.offer_id}
              onChange={(e) => selectOffer(e.target.value)}
              data-testid="cert-link-offer"
              className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
            >
              <option value="">— No link (manual / standalone certificate) —</option>
              {eligibleOffersFiltered.map((o) => (
                <option key={o.offer_id} value={o.offer_id}>
                  {o.offer_id} — {o.student_name} ({o.domain})
                </option>
              ))}
            </select>
            {form.offer_id && (
              <div className="text-xs text-white/40 font-mono-tag mt-2">
                Student auto-filled from offer letter <span className="text-[#E53935]">{form.offer_id}</span>.
                {form.application_id && (
                  <> Cert ID will be set to <span className="text-[#E53935]">{form.application_id}</span>.</>
                )}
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

          {/* Payment-gating toggle */}
          <div className="md:col-span-2">
            <label className="flex items-start gap-3 bg-[#E53935]/5 border border-[#E53935]/20 px-4 py-3 text-sm cursor-pointer hover:border-[#E53935] transition-colors duration-200">
              <input
                type="checkbox"
                checked={form.require_payment}
                onChange={(e) => setForm({ ...form, require_payment: e.target.checked })}
                data-testid="cert-require-payment"
                className="accent-[#E53935] mt-0.5"
              />
              <div>
                <div className="text-white font-medium">Require payment to unlock certificate</div>
                <div className="text-xs text-white/50 font-mono-tag mt-0.5">
                  Student receives a "Get your certificate" email with a Razorpay payment link.
                  Certificate stays hidden on the public verify page until paid.
                </div>
              </div>
            </label>
          </div>

          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="cert-submit" className="bg-[#002FA7] px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Issue Certificate</button>
            <button type="button" onClick={() => { setOpen(false); setForm(EMPTY); }} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="cert-table">
          <thead className="bg-white/5">
            <tr>
              <Th className="w-10"><SelectAllCheckbox sel={sel} testid="cert-select-all" /></Th>
              <Th>Cert ID</Th><Th>Student</Th><Th>Domain</Th><Th>Status</Th><Th>Extras</Th><Th></Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-white/40 font-mono-tag">No certificates yet.</td></tr>}
            {rows.map((c) => (
              <tr key={c.id} className={`border-t border-white/10 ${sel.has(c.id) ? "bg-[#FFD43B]/[0.06]" : ""}`} data-testid={`cert-row-${c.id}`}>
                <Td><RowCheckbox sel={sel} id={c.id} testid={`cert-select-${c.id}`} /></Td>
                <Td className="font-mono-tag text-[#E53935]">{c.certificate_id}</Td>
                <Td>{c.student_name}</Td>
                <Td>{c.domain}</Td>
                <Td>
                  {c.require_payment === false || c.paid ? (
                    <span className="inline-flex items-center gap-1 bg-green-500/20 text-green-300 text-[10px] font-mono-tag px-2 py-1">
                      <CheckCircle2 className="w-3 h-3" /> {c.paid ? "PAID" : "FREE"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 bg-[#E53935]/20 text-[#ffaba8] text-[10px] font-mono-tag px-2 py-1">
                      <Lock className="w-3 h-3" /> LOCKED · ₹{c.amount_inr || 499}
                    </span>
                  )}
                </Td>
                <Td>
                  <div className="flex gap-1 flex-wrap">
                    {c.letter_recommendation && <span className="bg-[#002FA7]/30 text-[#9bb3ff] text-[10px] font-mono-tag px-2 py-0.5">LOR</span>}
                    {c.letter_appreciation && <span className="bg-[#E53935]/30 text-[#ffaba8] text-[10px] font-mono-tag px-2 py-0.5">LOA</span>}
                  </div>
                </Td>
                <Td><div className="flex items-center gap-3 flex-wrap">
                  {(c.paid || c.require_payment === false) && (
                    <a
                      href={`${API_BASE}/certificates/${encodeURIComponent(c.certificate_id || "")}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      data-testid={`cert-download-${c.id}`}
                      className="text-white/60 hover:text-green-400 inline-flex items-center gap-1 text-xs"
                    >
                      <Download className="w-4 h-4" /> PDF
                    </a>
                  )}
                  {c.require_payment && !c.paid && (
                    <button
                      onClick={() => markPaid(c.id)}
                      data-testid={`cert-mark-paid-${c.id}`}
                      className="text-white/60 hover:text-green-400 inline-flex items-center gap-1 text-xs"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Mark Paid
                    </button>
                  )}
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

const Th = ({ children, className = "" }) => <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 ${className}`}>{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
function In({ label, type = "text", value, onChange, testid, required }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input type={type} required={required} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid} className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]" />
    </div>
  );
}

function CertPriceQuickEdit() {
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [original, setOriginal] = useState("");

  useEffect(() => {
    api.get("/admin/settings/certificate-pricing")
      .then(({ data }) => {
        setAmount(String(data.amount_inr || 499));
        setOriginal(String(data.amount_inr || 499));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      // Re-read full pricing object so we don't overwrite copy/features.
      const { data: cur } = await api.get("/admin/settings/certificate-pricing");
      const cleaned = {
        ...cur,
        amount_inr: Math.max(1, parseInt(amount, 10) || 0),
      };
      await api.put("/admin/settings/certificate-pricing", cleaned);
      setOriginal(String(cleaned.amount_inr));
      setAmount(String(cleaned.amount_inr));
      toast.success(`Price set to ₹${cleaned.amount_inr}`);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setSaving(false);
    }
  };

  const dirty = String(amount) !== String(original);

  return (
    <div className="bg-[#0A0A0A] border border-white/10 p-5 mb-6 flex items-center gap-4 flex-wrap" data-testid="cert-price-quick">
      <div className="flex items-center gap-2 text-[#E53935]">
        <IndianRupee className="w-4 h-4" />
        <span className="font-mono-tag text-xs uppercase tracking-[0.3em]">/ Certificate Price</span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-white/40 font-mono-tag">₹</span>
        <input
          type="number"
          min="1"
          value={loading ? "" : amount}
          onChange={(e) => setAmount(e.target.value)}
          disabled={loading}
          data-testid="cert-price-quick-input"
          className="bg-black border border-white/10 text-white px-3 py-2 text-lg font-bold focus:outline-none focus:border-[#002FA7] w-32"
        />
      </div>
      <button
        onClick={save}
        disabled={!dirty || saving || loading}
        data-testid="cert-price-quick-save"
        className="inline-flex items-center gap-2 bg-[#E53935] text-white px-4 py-2 text-sm hover:bg-[#b9211c] disabled:opacity-40 transition-colors duration-200"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        {saving ? "Saving" : "Save Price"}
      </button>
      <div className="text-xs font-mono-tag text-white/40 ml-auto">
        Edit full copy in <span className="text-[#9bb3ff]">Integrations</span>.
      </div>
    </div>
  );
}
