import { useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { INDUSTRIES, COMPANY } from "../../lib/constants";
import { toast } from "sonner";
import { Mail, Phone, MapPin } from "lucide-react";

const TABS = [
  { key: "contact", label: "Contact" },
  { key: "quote", label: "Get a Quote" },
  { key: "consultation", label: "Free Consultation" },
];

export default function Contact() {
  const [tab, setTab] = useState("contact");
  const [form, setForm] = useState({
    name: "", email: "", phone: "", company: "", country: "",
    industry: "", service: "", budget: "", message: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const onChange = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post("/leads", {
        ...form,
        form_type: tab,
        source_url: window.location.href,
      });
      toast.success("Thanks! We'll get back to you within 24 hours.");
      setForm({ name: "", email: "", phone: "", company: "", country: "", industry: "", service: "", budget: "", message: "" });
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="contact-page">
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Get in touch</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            Tell us about your project.<br />We reply within a day.
          </h1>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16 grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-7">
          <div className="flex gap-1 border border-border bg-white" data-testid="contact-tabs">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                data-testid={`tab-${t.key}`}
                className={`flex-1 px-4 py-3 text-sm font-medium transition-colors duration-200 ${
                  tab === t.key ? "bg-[#002FA7] text-white" : "hover:bg-[#FAFAFA]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="bg-white border-x border-b border-border p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="contact-form">
            <Field label="Full name" required value={form.name} onChange={(v) => onChange("name", v)} testid="field-name" />
            <Field label="Email" required type="email" value={form.email} onChange={(v) => onChange("email", v)} testid="field-email" />
            <Field label="Phone" value={form.phone} onChange={(v) => onChange("phone", v)} testid="field-phone" />
            <Field label="Company" value={form.company} onChange={(v) => onChange("company", v)} testid="field-company" />
            <Field label="Country" value={form.country} onChange={(v) => onChange("country", v)} testid="field-country" />

            <div className="flex flex-col">
              <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">Industry</label>
              <select
                value={form.industry}
                onChange={(e) => onChange("industry", e.target.value)}
                data-testid="field-industry"
                className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
              >
                <option value="">Select…</option>
                {INDUSTRIES.map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>

            {tab === "quote" && (
              <>
                <Field label="Service Needed" value={form.service} onChange={(v) => onChange("service", v)} testid="field-service" />
                <Field label="Budget Range" value={form.budget} onChange={(v) => onChange("budget", v)} testid="field-budget" placeholder="$2k - $10k" />
              </>
            )}

            <div className="md:col-span-2 flex flex-col">
              <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">Message *</label>
              <textarea
                required
                rows={5}
                value={form.message}
                onChange={(e) => onChange("message", e.target.value)}
                data-testid="field-message"
                className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
                placeholder="Tell us about your project…"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                data-testid="contact-submit"
                className="w-full bg-[#002FA7] text-white py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
              >
                {submitting ? "Sending…" : tab === "consultation" ? "Request Consultation" : tab === "quote" ? "Request Quote" : "Send Message"}
              </button>
            </div>
          </form>
        </div>

        <aside className="lg:col-span-5 space-y-4" data-testid="contact-info">
          <div className="bg-[#0A0A0A] text-white p-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-4">/ Direct contact</div>
            <div className="space-y-4">
              <div className="flex items-center gap-3"><Mail className="w-4 h-4" /><span>{COMPANY.email}</span></div>
              <div className="flex items-center gap-3"><Phone className="w-4 h-4" /><span>{COMPANY.phone}</span></div>
              <div className="flex items-center gap-3"><MapPin className="w-4 h-4" /><span>{COMPANY.address}</span></div>
            </div>
          </div>
          <div className="bg-white border border-border p-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Response time</div>
            <p className="text-[#4B5563]">We reply to every inquiry within <b className="text-[#111827]">24 hours</b>, Monday through Saturday.</p>
          </div>
        </aside>
      </section>
    </div>
  );
}

function Field({ label, type = "text", value, onChange, testid, required, placeholder }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">
        {label}{required && " *"}
      </label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        placeholder={placeholder}
        className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
      />
    </div>
  );
}
