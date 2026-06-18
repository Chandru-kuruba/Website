import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { INTERNSHIP_GROUPS } from "../../lib/constants";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { ArrowUpRight, CheckCircle2, Search, Lock, Calendar, Sparkles } from "lucide-react";
import SEO, { breadcrumbLd } from "../../components/SEO";

export default function Internships() {
  const [searchParams] = useSearchParams();
  const refCode = searchParams.get("ref") || "";
  const [referrer, setReferrer] = useState(null);
  const [filter, setFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState("");
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({
    name: "", email: "", phone: "", college: "", degree: "", year: "",
    linkedin: "", github: "", resume_url: "", cover_note: "",
    heard_from: "", heard_from_other: "",
    resume_filename: "", resume_b64: "",
    website_url: "", // honeypot
  });
  const [submitting, setSubmitting] = useState(false);
  const [appId, setAppId] = useState(null);

  useEffect(() => {
    api.get("/internships/settings").then(({ data }) => setSettings(data)).catch(() => setSettings({ is_open: true }));
    if (refCode) {
      api.get(`/referrals/lookup?code=${encodeURIComponent(refCode)}`)
        .then(({ data }) => { if (data.valid) setReferrer(data); })
        .catch(() => {});
    }
  }, [refCode]);

  const isOpen = settings?.is_open !== false;

  const filteredGroups = filter
    ? INTERNSHIP_GROUPS
        .map((g) => ({
          ...g,
          domains: g.domains.filter((d) => d.toLowerCase().includes(filter.toLowerCase())),
        }))
        .filter((g) => g.domains.length > 0)
    : INTERNSHIP_GROUPS;

  const apply = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data } = await api.post("/internships/apply", {
        ...form, domain: selectedDomain,
        referred_by: refCode || null,
        utm_source: searchParams.get("utm_source") || null,
        utm_medium: searchParams.get("utm_medium") || null,
        utm_campaign: searchParams.get("utm_campaign") || null,
        utm_content: searchParams.get("utm_content") || null,
      });
      setAppId(data.application_id);
      toast.success("Application received! Check your inbox.");
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (appId) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-24" data-testid="application-success">
        <div className="bg-white border border-border p-10">
          <CheckCircle2 className="w-12 h-12 text-[#002FA7]" strokeWidth={1.5} />
          <h1 className="font-display text-4xl font-bold tracking-tight mt-6">Application received.</h1>
          <p className="text-[#4B5563] mt-2">Your <b>{selectedDomain}</b> internship application has been logged.</p>
          <div className="mt-6 p-4 bg-[#FAFAFA] border border-border">
            <div className="text-xs uppercase tracking-widest font-mono-tag text-[#4B5563]">Application ID</div>
            <div className="font-display text-2xl font-bold mt-1" data-testid="application-id">{appId}</div>
          </div>
          <p className="mt-6 text-sm text-[#4B5563]">
            We&apos;ve emailed you the next steps — including the WhatsApp group invite and internship guidelines.
          </p>
        </div>
      </div>
    );
  }

  if (showForm) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16" data-testid="internship-form">
        <button onClick={() => setShowForm(false)} className="text-sm text-[#4B5563] hover:text-[#002FA7] font-mono-tag mb-6" data-testid="back-to-domains">
          ← Back to domains
        </button>
        <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">Application</div>
        <h1 className="font-display text-4xl font-bold tracking-tight">Apply for {selectedDomain}</h1>
        <p className="text-[#4B5563] mt-2">Fill the form below. We&apos;ll get back within 48 hours.</p>

        <form onSubmit={apply} className="mt-8 bg-white border border-border p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Honeypot */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={form.website_url}
            onChange={(e) => setForm({ ...form, website_url: e.target.value })}
            className="hidden md:col-span-2"
            data-testid="intern-honeypot"
          />
          <Field label="Full name *" required value={form.name} onChange={(v) => setForm({ ...form, name: v })} testid="intern-name" />
          <Field label="Email *" type="email" required value={form.email} onChange={(v) => setForm({ ...form, email: v })} testid="intern-email" />
          <Field label="Phone *" required value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} testid="intern-phone" />
          <Field label="College *" required value={form.college} onChange={(v) => setForm({ ...form, college: v })} testid="intern-college" />
          <Field label="Degree *" required value={form.degree} onChange={(v) => setForm({ ...form, degree: v })} testid="intern-degree" />
          <Field label="Year *" required value={form.year} onChange={(v) => setForm({ ...form, year: v })} testid="intern-year" placeholder="3rd year / 2026" />
          <Field label="LinkedIn URL" value={form.linkedin} onChange={(v) => setForm({ ...form, linkedin: v })} testid="intern-linkedin" />
          <Field label="GitHub URL" value={form.github} onChange={(v) => setForm({ ...form, github: v })} testid="intern-github" />
          <div className="md:col-span-2">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 block">
              Resume (PDF / DOC, max 2 MB) *
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              required
              data-testid="intern-resume-file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) { setForm((p) => ({ ...p, resume_filename: "", resume_b64: "" })); return; }
                if (f.size > 2 * 1024 * 1024) {
                  toast.error("File too large (max 2 MB). Use a Drive/Dropbox link instead in the field below.");
                  e.target.value = "";
                  return;
                }
                const reader = new FileReader();
                reader.onload = (ev) => {
                  const dataUrl = String(ev.target.result || "");
                  const b64 = dataUrl.split(",")[1] || "";
                  setForm((p) => ({ ...p, resume_filename: f.name, resume_b64: b64 }));
                };
                reader.readAsDataURL(f);
              }}
              className="w-full file:mr-3 file:py-2 file:px-3 file:border-0 file:bg-[#0A0A0A] file:text-white file:text-xs file:font-medium file:cursor-pointer border border-border bg-white text-sm text-[#4B5563]"
            />
            {form.resume_filename && (
              <div className="text-[11px] text-[#16a34a] mt-1 font-mono">
                ✓ {form.resume_filename}
              </div>
            )}
            <div className="text-[11px] text-[#6B7280] mt-1">
              Or paste a public link if your file is larger than 2 MB:
            </div>
            <input
              type="url"
              value={form.resume_url}
              onChange={(e) => setForm({ ...form, resume_url: e.target.value })}
              placeholder="https://drive.google.com/..."
              data-testid="intern-resume"
              className="mt-1 w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 block">
              Where did you hear about us? *
            </label>
            <select
              required
              value={form.heard_from}
              data-testid="intern-heard-from"
              onChange={(e) => setForm({ ...form, heard_from: e.target.value, heard_from_other: "" })}
              className="w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
            >
              <option value="">— Choose one —</option>
              <option value="social_media">Social media (Instagram, LinkedIn, X, etc.)</option>
              <option value="college_placement_cell">College / placement cell</option>
              <option value="friends_family">Friends or family</option>
              <option value="search_engine">Google / search engine</option>
              <option value="referral_link">Friend's referral link</option>
              <option value="other">Other</option>
            </select>
            {form.heard_from === "other" && (
              <input
                value={form.heard_from_other}
                data-testid="intern-heard-from-other"
                onChange={(e) => setForm({ ...form, heard_from_other: e.target.value })}
                placeholder="Tell us briefly…"
                className="mt-2 w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
              />
            )}
          </div>
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">Why this domain?</label>
            <textarea
              rows={4}
              value={form.cover_note}
              onChange={(e) => setForm({ ...form, cover_note: e.target.value })}
              data-testid="intern-cover"
              className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              data-testid="intern-submit"
              className="w-full bg-[#002FA7] text-white py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
            >
              {submitting ? "Submitting…" : "Submit Application"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div data-testid="internships-page">
      <SEO
        title="Internships — 30+ tracks, real client projects"
        description="Mentored remote internships across 30+ tech domains. Real client work, verifiable certificates, letter of recommendation. Apply free."
        path="/internships"
        jsonLd={breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Internships", url: "/internships" },
        ])}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Internship Program</div>
            <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
              Learn by shipping<br />real client projects.
            </h1>
            <p className="mt-6 text-lg text-[#4B5563] max-w-2xl leading-relaxed">
              6 to 12 weeks. Remote. 30+ domains. Mentors who actually ship. Certificate on completion.
            </p>
            <ApplicationStatusBanner settings={settings} />
            {referrer && (
              <div data-testid="referrer-banner" className="mt-4 inline-flex items-center gap-2 border border-[#FFD43B] bg-[#FFF8E1] px-4 py-2 text-sm">
                <Sparkles className="w-4 h-4 text-[#664D00]" />
                <span><b>{referrer.referrer_name}</b> from <b>{referrer.referrer_domain}</b> referred you. Apply below to get a head-start.</span>
              </div>
            )}
          </div>
          <div className="md:col-span-4 bg-[#0A0A0A] text-white p-6 grid grid-cols-2 gap-4">
            {[
              ["6-12", "weeks"],
              ["30+", "domains"],
              ["100%", "remote"],
              ["Cert.", "issued"],
            ].map(([n, l]) => (
              <div key={l}>
                <div className="font-display text-3xl font-bold">{n}</div>
                <div className="text-xs uppercase tracking-widest text-white/60 mt-1">{l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
        <div className="flex items-end justify-between gap-4 mb-8 flex-wrap">
          <div>
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-2">/ Domains</div>
            <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight">Pick your track.</h2>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-[#9CA3AF]" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search domains…"
              data-testid="domain-search"
              className="pl-9 pr-3 py-2.5 border border-border bg-white text-sm focus:outline-none focus:border-[#002FA7] w-72"
            />
          </div>
        </div>
        <div className="space-y-12" data-testid="domain-groups">
          {filteredGroups.length === 0 && (
            <div className="text-center py-12 text-[#9CA3AF] font-mono-tag" data-testid="domains-empty">
              No domains match your search.
            </div>
          )}
          {filteredGroups.map((group, gi) => (
            <div key={group.title} data-testid={`group-${group.title.toLowerCase().replace(/\s/g, "-")}`}>
              <div className="flex items-end justify-between gap-4 mb-4 border-b border-border pb-3">
                <div>
                  <div className="font-mono-tag text-xs text-[#9CA3AF]">/ Track {String(gi + 1).padStart(2, "0")}</div>
                  <h3 className="font-display font-bold text-2xl mt-1">{group.title}</h3>
                </div>
                <div className="text-xs font-mono-tag text-[#9CA3AF]">{group.domains.length} domains</div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-px bg-border">
                {group.domains.map((d, i) => (
                  <button
                    key={d}
                    onClick={() => { if (!isOpen) { toast.error(settings?.closed_message || "Applications are currently closed."); return; } setSelectedDomain(d); setShowForm(true); }}
                    disabled={!isOpen}
                    data-testid={`domain-apply-${d.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                    className={`bg-white p-5 text-left group transition-colors duration-200 ${isOpen ? "hover:bg-[#002FA7] hover:text-white" : "opacity-50 cursor-not-allowed"}`}
                  >
                    <div className="font-mono-tag text-xs text-[#9CA3AF] group-hover:text-white/60">
                      {String(i + 1).padStart(2, "0")}
                    </div>
                    <div className="font-display font-bold text-base mt-2 leading-tight">{d}</div>
                    <div className="flex items-center gap-1 text-xs mt-3 opacity-60 group-hover:opacity-100">
                      {isOpen ? (<>Apply <ArrowUpRight className="w-3 h-3" /></>) : (<><Lock className="w-3 h-3" /> Closed</>)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#FAFAFA] border-y border-border py-16">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ FAQ</div>
          <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight mb-10">Common questions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border">
            {[
              ["Is this paid?", "It's an unpaid learning program. Top performers are offered paid contract gigs after."],
              ["Will I get a certificate?", "Yes. Every successful intern gets a verifiable certificate (search by ID or name)."],
              ["How many hours per week?", "8-15 hours. Async-first, flexible."],
              ["Do I need experience?", "No prior client work needed. Curiosity + commitment matter most."],
            ].map(([q, a]) => (
              <div key={q} className="bg-white p-6">
                <div className="font-display font-bold">{q}</div>
                <p className="text-sm text-[#4B5563] mt-2 leading-relaxed">{a}</p>
              </div>
            ))}
          </div>
          <div className="mt-10">
            <Link to="/verify-certificate" data-testid="verify-cert-link" className="inline-flex items-center gap-2 text-[#002FA7] font-medium">
              Verify a certificate → <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

function Field({ label, type = "text", value, onChange, testid, required, placeholder }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">{label}</label>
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

function ApplicationStatusBanner({ settings }) {
  if (!settings) return null;
  const isOpen = settings.is_open !== false;
  return (
    <div
      data-testid="application-status-banner"
      className={`mt-6 inline-flex flex-col gap-1 border px-4 py-3 ${
        isOpen ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"
      }`}
    >
      <div className="flex items-center gap-2 text-sm font-medium">
        <span className={`w-2 h-2 rounded-full ${isOpen ? "bg-green-500" : "bg-red-500"}`} />
        {isOpen ? "Applications are OPEN" : "Applications are CLOSED"}
      </div>
      {(settings.open_date || settings.close_date) && (
        <div className="flex items-center gap-2 text-xs text-[#4B5563] font-mono-tag">
          <Calendar className="w-3 h-3" />
          {settings.open_date || "—"} → {settings.close_date || "—"}
        </div>
      )}
      {!isOpen && settings.closed_message && (
        <div className="text-xs text-[#4B5563] mt-1 max-w-xl">{settings.closed_message}</div>
      )}
    </div>
  );
}
