import { useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { INDUSTRIES, COMPANY } from "../../lib/constants";
import { toast } from "sonner";
import { Mail, Clock, MapPin, ArrowUpRight } from "lucide-react";
import SEO, { breadcrumbLd, organizationLd } from "../../components/SEO";

const TABS = [
  { key: "contact", label: "Contact" },
  { key: "quote", label: "Get a Quote" },
  { key: "consultation", label: "Free Consultation" },
];

const EMPTY = {
  name: "", email: "", phone: "", company: "", country: "",
  industry: "", service: "", budget: "", message: "",
  website_url: "", // honeypot
};

export default function Contact() {
  const [tab, setTab] = useState("contact");
  const [form, setForm] = useState(EMPTY);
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
      setForm(EMPTY);
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="contact-page">
      <SEO
        title="Contact — Get a quote, ask a question"
        description="Email us, request a fixed-price quote, or book a free 30-min consultation. We respond within 24 hours."
        path="/contact"
        jsonLd={[
          organizationLd(),
          breadcrumbLd([
            { name: "Home", url: "/" },
            { name: "Contact", url: "/contact" },
          ]),
        ]}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Get in touch</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            Tell us about your project.<br />A human replies in 24 hours.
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
            {/* Honeypot — hidden from humans, bots fill it */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={form.website_url}
              onChange={(e) => onChange("website_url", e.target.value)}
              name="website_url"
              aria-hidden="true"
              className="hidden"
              data-testid="honeypot-website-url"
            />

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
              <p className="text-[11px] text-[#9CA3AF] text-center mt-2 font-mono-tag">
                Protected by anti-spam · We never share your details.
              </p>
            </div>
          </form>
        </div>

        <aside className="lg:col-span-5 space-y-4" data-testid="contact-info">
          <div className="bg-[#0A0A0A] text-white p-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-5">/ Direct contact</div>
            <ul className="space-y-4">
              <ContactRow icon={<Mail className="w-4 h-4" />} label="General">
                <a href={`mailto:${COMPANY.officialEmail}`} className="hover:text-[#E53935]">{COMPANY.officialEmail}</a>
              </ContactRow>
              <ContactRow icon={<Mail className="w-4 h-4" />} label="Support">
                <a href={`mailto:${COMPANY.supportEmail}`} className="hover:text-[#E53935]">{COMPANY.supportEmail}</a>
              </ContactRow>
              <ContactRow icon={<Mail className="w-4 h-4" />} label="Internships">
                <a href={`mailto:${COMPANY.internshipEmail}`} className="hover:text-[#E53935]">{COMPANY.internshipEmail}</a>
              </ContactRow>
              <ContactRow icon={<Clock className="w-4 h-4" />} label="Hours">{COMPANY.hours}</ContactRow>
              <ContactRow icon={<MapPin className="w-4 h-4" />} label="Registered">{COMPANY.registeredState}</ContactRow>
            </ul>
          </div>
          <div className="bg-white border border-border p-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ Or skip the form</div>
            <p className="text-[#4B5563] mb-4">Book a 30-minute call. Pick a slot in your timezone.</p>
            <a href="/appointment" className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm font-medium hover:bg-[#001F75] transition-colors duration-200">
              Book a Call <ArrowUpRight className="w-4 h-4" />
            </a>
          </div>
          <div className="bg-white border border-border p-6 text-xs font-mono-tag text-[#4B5563]">
            <div className="text-[#9CA3AF] uppercase tracking-widest mb-2">Company on record</div>
            <div>{COMPANY.legal}</div>
            <div>CIN · {COMPANY.cin}</div>
            <div>Incorporated · {COMPANY.incorpDate}</div>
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

function ContactRow({ icon, label, children }) {
  return (
    <li className="flex items-start gap-3">
      <span className="text-[#E53935] mt-0.5">{icon}</span>
      <div className="flex-1 min-w-0">
        <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">{label}</div>
        <div className="text-sm mt-0.5 truncate">{children}</div>
      </div>
    </li>
  );
}
