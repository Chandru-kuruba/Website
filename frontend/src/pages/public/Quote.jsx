import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import SEO from "../../components/SEO";
import { toast } from "sonner";
import {
  CheckCircle2, ArrowRight, Sparkles, Plus, AlertCircle, X, Calendar,
} from "lucide-react";

export default function Quote() {
  const [cfg, setCfg] = useState(null);
  const [step, setStep] = useState(1);
  const [projectId, setProjectId] = useState("");
  const [tierId, setTierId] = useState("");
  const [addons, setAddons] = useState({}); // id → true
  const [currency, setCurrency] = useState(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", company: "", message: "" });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    api.get("/quote/config")
      .then(({ data }) => {
        setCfg(data);
        if (data.tiers?.[0]) setTierId(data.tiers[0].id);
        setCurrency(data.suggested_currency || data.default_currency || "INR");
      })
      .catch(() => toast.error("Couldn't load pricing right now."));
  }, []);

  const currencyMeta = useMemo(
    () => (cfg?.currencies || []).find((c) => c.code === currency) || { code: currency || "INR", symbol: "₹" },
    [cfg, currency]
  );
  const symbol = currencyMeta.symbol || "";
  const fallback = cfg?.default_currency || "INR";

  const priceOf = (item) => {
    if (!item) return 0;
    const p = item.prices || {};
    if (currency && p[currency] != null) return p[currency];
    if (p[fallback] != null) return p[fallback];
    const first = Object.values(p)[0];
    return first ?? 0;
  };

  const project = useMemo(() => cfg?.project_types.find((p) => p.id === projectId), [cfg, projectId]);
  const tier = useMemo(() => cfg?.tiers.find((t) => t.id === tierId), [cfg, tierId]);
  const selectedAddons = useMemo(() => (cfg?.addons || []).filter((a) => addons[a.id]), [cfg, addons]);

  const tierSubtotal = project && tier ? Math.round(priceOf(project) * tier.multiplier) : 0;
  const addonsSubtotal = selectedAddons.reduce((s, a) => s + priceOf(a), 0);
  const total = tierSubtotal + addonsSubtotal;

  const fmt = (n) => {
    const v = n || 0;
    if (currency === "INR") {
      // Indian comma format
      const ipart = String(Math.round(v));
      if (ipart.length <= 3) return `${symbol}${ipart}`;
      const last3 = ipart.slice(-3);
      let rest = ipart.slice(0, -3);
      const groups = [];
      while (rest.length > 2) { groups.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
      if (rest) groups.unshift(rest);
      return `${symbol}${groups.join(",")},${last3}`;
    }
    return `${symbol}${v.toLocaleString("en-US")}`;
  };

  const canGoToStep2 = !!projectId;
  const canSubmit = !!projectId && !!tierId && form.name.trim() && form.email.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit) { toast.error("Please complete required fields."); return; }
    setSubmitting(true);
    try {
      const { data } = await api.post("/quote/submit", {
        customer_name: form.name, customer_email: form.email, customer_phone: form.phone || null,
        company: form.company || null, project_type_id: projectId, tier_id: tierId,
        addon_ids: selectedAddons.map((a) => a.id), message: form.message || null,
        currency: currency,
        website_url: "",
      });
      setDone(data);
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally { setSubmitting(false); }
  };

  if (!cfg) return <div className="p-12 text-center text-[#9CA3AF] font-mono-tag">Loading pricing…</div>;

  if (done) {
    return (
      <PageShell>
        <SEO title="Quote submitted" path="/quote" />
        <div className="max-w-2xl">
          <CheckCircle2 className="w-12 h-12 text-green-500" strokeWidth={1.6} />
          <h1 className="font-display text-5xl font-bold tracking-tight mt-4">Got it!</h1>
          <p className="text-[#4B5563] mt-3 text-lg">
            Your estimate has landed in our inbox. Chandru will reach out within 24h with a tailored proposal.
          </p>
          <div className="bg-[#0A0A0A] text-white p-6 mt-8" data-testid="estimate-summary">
            <div className="text-xs font-mono-tag uppercase tracking-widest text-white/40">Your estimate</div>
            <div className="font-display text-4xl font-bold mt-2">{fmtFromEstimate(done.estimate)}</div>
            <div className="text-sm text-white/60 mt-2">
              {done.estimate.project.name} · {done.estimate.tier.name} tier · {done.estimate.currency}
            </div>
          </div>
          <a href="/appointment" className="mt-6 inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75]">
            <Calendar className="w-4 h-4" /> Book a free consultation
          </a>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <SEO title="Get a Quote" description="Self-serve project estimate" path="/quote" />

      {/* Currency switcher */}
      <CurrencyBar cfg={cfg} value={currency} onChange={setCurrency} country={cfg.country} />

      {/* Sticky estimate strip */}
      <div className="sticky top-0 z-30 bg-[#0A0A0A] text-white border-y border-white/10 -mx-6 md:-mx-10 lg:-mx-16 px-6 md:px-10 lg:px-16 py-3 mb-6">
        <div className="max-w-[1400px] mx-auto flex items-center justify-between flex-wrap gap-3" data-testid="sticky-estimate">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-[#FFD43B]" />
            <div>
              <div className="text-[10px] font-mono-tag uppercase tracking-widest text-white/40">Estimate so far</div>
              <div className="font-display text-2xl md:text-3xl font-bold leading-none">{project ? fmt(total) : "—"}</div>
            </div>
          </div>
          <div className="text-xs text-white/50 font-mono-tag">
            {project ? `${project.name} · ${tier?.name || "—"} · ${selectedAddons.length} add-on(s)` : "Pick a project type below"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-8">
        {/* LEFT: stepper */}
        <div className="space-y-10">
          {/* Step 1 */}
          <section>
            <StepHeader n={1} title="What do you need?" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3" data-testid="project-grid">
              {cfg.project_types.map((p) => {
                const sel = projectId === p.id;
                return (
                  <button
                    key={p.id} type="button"
                    onClick={() => { setProjectId(p.id); if (step === 1) setStep(2); }}
                    data-testid={`project-${p.id}`}
                    className={`text-left p-5 border transition-all duration-200 ${
                      sel ? "border-[#002FA7] bg-[#002FA7]/5 shadow-sm" : "border-border bg-white hover:border-[#002FA7]"
                    }`}
                  >
                    <div className="font-display text-lg font-bold">{p.name}</div>
                    {p.description && <div className="text-xs text-[#4B5563] mt-1">{p.description}</div>}
                    <div className="font-mono-tag text-xs uppercase tracking-widest mt-3 text-[#002FA7]">
                      from {fmt(priceOf(p))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2 */}
          <section className={!projectId ? "opacity-40 pointer-events-none" : ""}>
            <StepHeader n={2} title="Pick a tier" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-testid="tier-grid">
              {cfg.tiers.map((t) => {
                const sel = tierId === t.id;
                const sub = project ? Math.round(priceOf(project) * t.multiplier) : 0;
                return (
                  <button
                    key={t.id} type="button"
                    onClick={() => setTierId(t.id)}
                    data-testid={`tier-${t.id}`}
                    className={`text-left p-5 border transition-all duration-200 ${
                      sel ? "border-[#FFD43B] bg-[#FFD43B]/10" : "border-border bg-white hover:border-[#FFD43B]"
                    }`}
                  >
                    <div className="font-mono-tag text-[10px] uppercase tracking-widest text-[#9CA3AF]">×{t.multiplier}</div>
                    <div className="font-display text-xl font-bold mt-1">{t.name}</div>
                    {t.description && <div className="text-xs text-[#4B5563] mt-1">{t.description}</div>}
                    <div className="font-display font-bold mt-3 text-lg">{project ? fmt(sub) : "—"}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 3 */}
          <section className={!projectId ? "opacity-40 pointer-events-none" : ""}>
            <StepHeader n={3} title="Add-ons" subtitle="Optional — pick what you'll need." />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="addons-grid">
              {cfg.addons.map((a) => {
                const sel = !!addons[a.id];
                return (
                  <button
                    key={a.id} type="button"
                    onClick={() => setAddons({ ...addons, [a.id]: !sel })}
                    data-testid={`addon-${a.id}`}
                    className={`flex items-center justify-between gap-3 p-4 border text-left transition-colors duration-200 ${
                      sel ? "border-[#002FA7] bg-[#002FA7]/5" : "border-border bg-white hover:border-[#002FA7]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-5 h-5 border flex items-center justify-center shrink-0 ${sel ? "bg-[#002FA7] border-[#002FA7] text-white" : "border-border"}`}>
                        {sel ? <CheckCircle2 className="w-4 h-4" strokeWidth={2.5} /> : <Plus className="w-3 h-3 text-[#9CA3AF]" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm truncate">{a.name}</div>
                        {a.description && <div className="text-xs text-[#9CA3AF] truncate">{a.description}</div>}
                      </div>
                    </div>
                    <div className="font-mono-tag text-xs text-[#002FA7] shrink-0">+{fmt(priceOf(a))}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 4 */}
          <section className={!projectId ? "opacity-40 pointer-events-none" : ""}>
            <StepHeader n={4} title="Get your tailored proposal" subtitle="We'll email the estimate + reach out within 24h." />
            <form onSubmit={submit} className="bg-white border border-border p-6 grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl">
              <In label="Your name *" value={form.name} onChange={(v) => setForm({ ...form, name: v })} testid="quote-name" required />
              <In label="Email *" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} testid="quote-email" required />
              <In label="Phone" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} testid="quote-phone" />
              <In label="Company" value={form.company} onChange={(v) => setForm({ ...form, company: v })} testid="quote-company" />
              <div className="md:col-span-2 flex flex-col">
                <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">Anything we should know? (optional)</label>
                <textarea
                  rows={3} value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  data-testid="quote-message"
                  className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit" disabled={!canSubmit || submitting}
                  data-testid="quote-submit"
                  className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
                >
                  {submitting ? "Submitting…" : (<>Submit & see tailored proposal <ArrowRight className="w-4 h-4" /></>)}
                </button>
                <p className="text-[10px] text-[#9CA3AF] mt-2 font-mono-tag">No spam. We typically respond within 8 business hours.</p>
              </div>
            </form>
          </section>
        </div>

        {/* RIGHT: live summary */}
        <aside className="hidden lg:block sticky top-24 self-start" data-testid="summary-card">
          <div className="bg-[#0A0A0A] text-white p-6 border border-white/10">
            <div className="text-xs font-mono-tag uppercase tracking-widest text-white/40">Your Estimate</div>
            <div className="font-display text-5xl font-bold mt-2">{project ? fmt(total) : "—"}</div>
            <div className="text-xs text-white/40 mt-1 font-mono-tag">{currency} · ballpark</div>

            <div className="border-t border-white/10 mt-5 pt-4 space-y-2 text-sm">
              {project ? (
                <Row label={`${project.name} (${tier?.name || "?"})`} value={fmt(tierSubtotal)} />
              ) : (
                <Row label="Project not chosen" value="—" muted />
              )}
              {selectedAddons.map((a) => <Row key={a.id} label={a.name} value={`+${fmt(priceOf(a))}`} />)}
              {!selectedAddons.length && project && (
                <div className="text-xs text-white/40 italic">No add-ons selected</div>
              )}
            </div>

            <div className="border-t border-white/10 mt-4 pt-4 flex items-center justify-between">
              <div className="font-mono-tag text-xs uppercase tracking-widest text-white/40">Total</div>
              <div className="font-display text-2xl font-bold text-[#FFD43B]">{project ? fmt(total) : "—"}</div>
            </div>
          </div>

          <div className="bg-[#FFF8E1] border border-[#FFD43B] p-4 mt-4 text-xs text-[#664D00] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              This is a <b>rough estimate</b>. Your final quote may be 10–20% lower once we map shortcuts to your specific brief.
            </div>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}

function fmtFromEstimate(est) {
  const sym = est.currency_symbol || "";
  if (est.currency === "INR") {
    const ipart = String(Math.round(est.total));
    if (ipart.length <= 3) return `${sym}${ipart}`;
    const last3 = ipart.slice(-3);
    let rest = ipart.slice(0, -3);
    const groups = [];
    while (rest.length > 2) { groups.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
    if (rest) groups.unshift(rest);
    return `${sym}${groups.join(",")},${last3}`;
  }
  return `${sym}${(est.total || 0).toLocaleString("en-US")}`;
}

function CurrencyBar({ cfg, value, onChange, country }) {
  if (!cfg) return null;
  return (
    <div className="bg-[#FAFAFA] border border-border p-4 mb-6 flex items-center flex-wrap gap-3" data-testid="currency-bar">
      <div className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563]">/ Currency</div>
      <div className="flex flex-wrap gap-2">
        {cfg.currencies.map((c) => {
          const active = c.code === value;
          return (
            <button
              key={c.code} type="button"
              onClick={() => onChange(c.code)}
              data-testid={`currency-${c.code}`}
              className={`px-3 py-1.5 text-xs font-mono-tag uppercase tracking-widest border transition-colors duration-200 ${
                active ? "bg-[#0A0A0A] text-white border-[#0A0A0A]" : "bg-white border-border hover:border-[#0A0A0A]"
              }`}
              title={(c.country_codes || []).join(", ") || c.code}
            >
              {c.symbol} {c.code}
            </button>
          );
        })}
      </div>
      <div className="text-[10px] text-[#9CA3AF] font-mono-tag ml-auto">
        {country ? `Detected from ${country} — switch if you'd like a different currency.` : "Switch currency anytime."}
      </div>
    </div>
  );
}

function PageShell({ children }) {
  return (
    <div data-testid="quote-page">
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Get a Quote</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            See what your<br />project might cost.
          </h1>
          <p className="text-lg text-[#4B5563] mt-6 max-w-2xl">
            Pick the type, tier and add-ons — get an instant rough estimate. We'll follow up with a tailored proposal within 24h.
          </p>
        </div>
      </section>
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">{children}</section>
    </div>
  );
}

function StepHeader({ n, title, subtitle }) {
  return (
    <div className="flex items-end gap-3 mb-4">
      <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7]">
        / Step {String(n).padStart(2, "0")}
      </div>
      <div className="flex-1">
        <h2 className="font-display text-3xl font-bold tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm text-[#4B5563] mt-1">{subtitle}</p>}
      </div>
    </div>
  );
}

function In({ label, value, onChange, testid, type = "text", required }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">{label}</label>
      <input
        type={type} required={required}
        value={value} onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
      />
    </div>
  );
}

function Row({ label, value, muted }) {
  return (
    <div className={`flex items-center justify-between text-sm ${muted ? "text-white/40" : "text-white/80"}`}>
      <span className="truncate mr-3">{label}</span>
      <span className="font-mono-tag shrink-0">{value}</span>
    </div>
  );
}
