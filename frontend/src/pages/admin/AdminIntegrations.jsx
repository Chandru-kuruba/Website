import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { CheckCircle2, XCircle, Link as LinkIcon, AlertTriangle, Copy, Save, Loader2, Plus, X } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminIntegrations() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [params, setParams] = useSearchParams();

  const load = async () => {
    try {
      const { data } = await api.get("/google/status");
      setStatus(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  useEffect(() => {
    load();
    // Read URL params from OAuth callback redirect
    if (params.get("google") === "connected") {
      toast.success(`Google Calendar connected: ${params.get("email") || ""}`);
      setParams({});
    }
    const err = params.get("google_error");
    if (err) {
      toast.error(`Google OAuth failed: ${err}`);
      setParams({});
    }
    // eslint-disable-next-line
  }, []);

  const connect = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/oauth/calendar/start");
      window.location.href = data.authorization_url;
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
      setLoading(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm("Disconnect Google Calendar? New bookings won't get auto-generated Meet links until you reconnect.")) return;
    await api.post("/google/disconnect");
    toast.success("Disconnected");
    load();
  };

  const copyRedirect = () => {
    navigator.clipboard.writeText(status?.redirect_uri || "");
    toast.success("Redirect URI copied");
  };

  if (!status) return <div className="p-8 text-white/40 font-mono-tag">Loading…</div>;

  return (
    <div className="p-8" data-testid="admin-integrations">
      <AdminHeader title="Integrations" tag="External Services" subtitle="Wire third-party services into bookings, notifications & content." />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Google Calendar / Meet card */}
        <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="google-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Google Calendar + Meet</div>
              <div className="font-display text-2xl font-bold mt-2">Auto-create Meet links</div>
              <p className="text-sm text-white/60 mt-2 leading-relaxed">
                Every USA appointment gets a real Google Meet link + a calendar event with the client & company added as attendees. Email reminders fire 24h and 1h before.
              </p>
            </div>
            <StatusBadge ok={status.connected} configured={status.configured} />
          </div>

          {!status.configured && (
            <div className="mt-5 bg-yellow-900/30 border border-yellow-600/30 text-yellow-200 p-4 text-sm flex gap-2" data-testid="google-not-configured">
              <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <div>
                Server is missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REDIRECT_URI in env. Add them and restart the backend.
              </div>
            </div>
          )}

          {status.configured && (
            <>
              <div className="mt-5 border-t border-white/10 pt-5 text-xs space-y-2">
                <Row label="Redirect URI">
                  <span className="font-mono-tag text-[11px] text-white/80 break-all">{status.redirect_uri}</span>
                  <button onClick={copyRedirect} className="ml-2 text-white/40 hover:text-white" aria-label="Copy" data-testid="copy-redirect"><Copy className="w-3 h-3" /></button>
                </Row>
                {status.connected && (
                  <>
                    <Row label="Connected as"><span className="font-mono-tag">{status.account}</span></Row>
                    <Row label="Connected at"><span className="font-mono-tag">{status.connected_at?.slice(0, 19).replace("T", " ")}</span></Row>
                  </>
                )}
              </div>

              <div className="mt-6 flex flex-wrap gap-2">
                {!status.connected ? (
                  <button
                    onClick={connect}
                    disabled={loading}
                    data-testid="google-connect"
                    className="inline-flex items-center gap-2 bg-[#002FA7] px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
                  >
                    <LinkIcon className="w-4 h-4" /> {loading ? "Redirecting…" : "Connect Google Calendar"}
                  </button>
                ) : (
                  <>
                    <button
                      onClick={connect}
                      data-testid="google-reconnect"
                      className="inline-flex items-center gap-2 border border-white/10 px-5 py-2.5 text-sm hover:bg-white/5 transition-colors duration-200"
                    >
                      Re-authorize
                    </button>
                    <button
                      onClick={disconnect}
                      data-testid="google-disconnect"
                      className="inline-flex items-center gap-2 border border-red-500/40 text-red-300 px-5 py-2.5 text-sm hover:bg-red-500/10 transition-colors duration-200"
                    >
                      Disconnect
                    </button>
                  </>
                )}
              </div>

              {!status.connected && (
                <div className="mt-6 border-t border-white/10 pt-5 text-xs text-white/60 space-y-2">
                  <div className="font-mono-tag uppercase tracking-widest text-white/40">Before you click connect:</div>
                  <ol className="list-decimal pl-5 space-y-1">
                    <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer" className="text-[#9bb3ff] underline">Google Cloud → APIs &amp; Credentials</a></li>
                    <li>Edit your OAuth 2.0 Client ID</li>
                    <li>Under <b>Authorized redirect URIs</b>, paste the URI shown above &amp; save</li>
                    <li>Make sure <b>Google Calendar API</b> is enabled under APIs &amp; Services → Library</li>
                    <li>Add your Google account as a test user under OAuth consent screen if app is in Testing mode</li>
                  </ol>
                </div>
              )}
            </>
          )}
        </div>

        {/* SMTP card */}
        <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="smtp-card">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Transactional Email</div>
          <div className="font-display text-2xl font-bold mt-2">SMTP (GoDaddy)</div>
          <p className="text-sm text-white/60 mt-2 leading-relaxed">
            All leads, bookings, internship & certificate emails go through chandru@chandwebtechnology.com via secureserver.net SSL.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 text-sm text-green-400">
            <CheckCircle2 className="w-4 h-4" /> Live
          </div>
        </div>

        {/* ipinfo card */}
        <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="ipinfo-card">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Visitor Geolocation</div>
          <div className="font-display text-2xl font-bold mt-2">ipinfo.io</div>
          <p className="text-sm text-white/60 mt-2 leading-relaxed">
            Resolves visitor IPs to country, region & city. Shown in Analytics → Top Countries / Top Cities.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 text-sm text-green-400">
            <CheckCircle2 className="w-4 h-4" /> Live
          </div>
        </div>

        {/* Future placeholders */}
        <div className="bg-[#0A0A0A] border border-white/10 p-6 opacity-70" data-testid="future-card">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-white/40">/ Coming next</div>
          <div className="font-display text-2xl font-bold mt-2">WhatsApp · GA4</div>
          <p className="text-sm text-white/60 mt-2 leading-relaxed">
            Twilio/Meta WhatsApp for instant booking pings; GA4 for behavior cohorts. Wire when ready.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 text-sm text-white/40">
            <XCircle className="w-4 h-4" /> Not configured
          </div>
        </div>
      </div>

      {/* Razorpay + Certificate Pricing — full-width, lots of controls */}
      <div className="mt-8">
        <CertPricingCard />
      </div>
    </div>
  );
}

function CertPricingCard() {
  const [pricing, setPricing] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get("/admin/settings/certificate-pricing")
      .then(({ data }) => setPricing(data))
      .catch(() => {});
  }, []);

  if (!pricing) {
    return <div className="bg-[#0A0A0A] border border-white/10 p-6 text-white/40 font-mono-tag">Loading certificate pricing…</div>;
  }

  const updateFeature = (i, v) =>
    setPricing({ ...pricing, features: pricing.features.map((f, idx) => (idx === i ? v : f)) });
  const removeFeature = (i) =>
    setPricing({ ...pricing, features: pricing.features.filter((_, idx) => idx !== i) });
  const addFeature = () =>
    setPricing({ ...pricing, features: [...pricing.features, ""] });

  const save = async () => {
    setSaving(true);
    try {
      const cleaned = {
        ...pricing,
        amount_inr: Math.max(1, parseInt(pricing.amount_inr, 10) || 0),
        features: pricing.features.map((f) => (f || "").trim()).filter(Boolean),
      };
      await api.put("/admin/settings/certificate-pricing", cleaned);
      setPricing(cleaned);
      toast.success("Pricing updated");
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="razorpay-card">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Certificate Pricing · Razorpay</div>
          <div className="font-display text-2xl font-bold mt-2">Pay-to-unlock certificates</div>
          <p className="text-sm text-white/60 mt-2 leading-relaxed max-w-3xl">
            Students see this copy on the public verify page when their certificate is locked. After a successful Razorpay payment the certificate auto-unlocks and a confirmation email goes out.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-mono-tag bg-green-500/20 text-green-300 px-3 py-1">
          <CheckCircle2 className="w-3 h-3" /> LIVE MODE
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-6">
        <div className="md:col-span-1">
          <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1 block">Amount (INR)</label>
          <div className="flex items-center gap-2">
            <span className="text-white/40 font-mono-tag">₹</span>
            <input
              type="number"
              min="1"
              value={pricing.amount_inr}
              onChange={(e) => setPricing({ ...pricing, amount_inr: e.target.value })}
              data-testid="cert-price-amount"
              className="bg-black border border-white/10 text-white px-3 py-2.5 text-lg font-bold focus:outline-none focus:border-[#002FA7] w-full"
            />
          </div>
          <p className="text-[10px] font-mono-tag text-white/40 mt-1">Charged once per certificate</p>
        </div>

        <div className="md:col-span-2">
          <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1 block">Headline title</label>
          <input
            value={pricing.title}
            onChange={(e) => setPricing({ ...pricing, title: e.target.value })}
            data-testid="cert-price-title"
            className="bg-black border border-white/10 text-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7] w-full"
          />
        </div>

        <div className="md:col-span-3">
          <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1 block">Subtitle / value pitch</label>
          <textarea
            value={pricing.subtitle}
            onChange={(e) => setPricing({ ...pricing, subtitle: e.target.value })}
            rows={2}
            data-testid="cert-price-subtitle"
            className="bg-black border border-white/10 text-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7] w-full"
          />
        </div>

        <div className="md:col-span-3">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60">What's included (bullet list)</label>
            <button
              type="button"
              onClick={addFeature}
              data-testid="cert-price-add-feature"
              className="inline-flex items-center gap-1 text-xs font-mono-tag text-[#4FA3FF] hover:text-white"
            >
              <Plus className="w-3 h-3" /> Add bullet
            </button>
          </div>
          <div className="space-y-2">
            {pricing.features.map((f, i) => (
              <div key={i} className="flex items-center gap-2" data-testid={`cert-price-feature-${i}`}>
                <input
                  value={f}
                  onChange={(e) => updateFeature(i, e.target.value)}
                  placeholder="e.g. Verifiable certificate with QR code"
                  className="bg-black border border-white/10 text-white px-3 py-2 text-sm focus:outline-none focus:border-[#002FA7] flex-1"
                />
                <button
                  type="button"
                  onClick={() => removeFeature(i)}
                  data-testid={`cert-price-remove-feature-${i}`}
                  className="text-white/40 hover:text-[#E53935] p-2"
                  aria-label="Remove bullet"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-white/10 pt-5 flex items-center justify-between gap-3 flex-wrap">
        <div className="text-[11px] font-mono-tag text-white/40 leading-relaxed max-w-2xl">
          Razorpay live keys are set via backend env (<span className="text-white/60">RAZORPAY_KEY_ID</span> /
          <span className="text-white/60"> RAZORPAY_KEY_SECRET</span>). Webhook URL:{" "}
          <span className="text-[#9bb3ff]">/api/payments/webhook</span> — add{" "}
          <span className="text-white/60">RAZORPAY_WEBHOOK_SECRET</span> to enable signature verification.
        </div>
        <button
          onClick={save}
          disabled={saving}
          data-testid="cert-price-save"
          className="inline-flex items-center gap-2 bg-[#E53935] text-white px-5 py-2.5 text-sm hover:bg-[#b9211c] disabled:opacity-50 transition-colors duration-200"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? "Saving…" : "Save Pricing"}
        </button>
      </div>
    </div>
  );
}

function StatusBadge({ ok, configured }) {
  if (!configured) {
    return <span className="text-xs font-mono-tag bg-yellow-500/20 text-yellow-300 px-3 py-1">SETUP</span>;
  }
  if (ok) {
    return <span className="inline-flex items-center gap-1.5 text-xs font-mono-tag bg-green-500/20 text-green-300 px-3 py-1"><CheckCircle2 className="w-3 h-3" /> CONNECTED</span>;
  }
  return <span className="inline-flex items-center gap-1.5 text-xs font-mono-tag bg-red-500/20 text-red-300 px-3 py-1"><XCircle className="w-3 h-3" /> NOT CONNECTED</span>;
}

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap gap-2 items-start">
      <span className="text-white/40 uppercase tracking-widest min-w-[120px]">{label}</span>
      <span className="flex-1 break-all">{children}</span>
    </div>
  );
}
