import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { CheckCircle2, XCircle, Link as LinkIcon, AlertTriangle, Copy } from "lucide-react";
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
          <div className="font-display text-2xl font-bold mt-2">WhatsApp · Stripe · GA4</div>
          <p className="text-sm text-white/60 mt-2 leading-relaxed">
            Twilio/Meta WhatsApp for instant booking pings; Stripe for paid plans; GA4 for behavior cohorts. Wire when ready.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 text-sm text-white/40">
            <XCircle className="w-4 h-4" /> Not configured
          </div>
        </div>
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
