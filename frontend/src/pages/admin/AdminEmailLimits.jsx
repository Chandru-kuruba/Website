import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Save, RefreshCw, Gauge, AlertTriangle, CheckCircle2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminEmailLimits() {
  const [identities, setIdentities] = useState([]);
  const [stats, setStats] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState({});
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: ids }, { data: st }] = await Promise.all([
        api.get("/admin/email-identities"),
        api.get("/admin/email-queue/stats"),
      ]);
      setIdentities(Array.isArray(ids) ? ids : []);
      setStats(st);
      const d = {};
      (ids || []).forEach((i) => {
        d[i.id] = {
          daily_quota: i.daily_quota ?? 500,
          cooldown_seconds: i.cooldown_seconds ?? 6,
          burst_size: i.burst_size ?? 45,
          burst_break_seconds: i.burst_break_seconds ?? 60,
        };
      });
      setDrafts(d);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const update = (id, key, value) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [key]: value } }));
  };

  const save = async (it) => {
    setBusy((b) => ({ ...b, [it.id]: true }));
    try {
      const draft = drafts[it.id] || {};
      const payload = {
        ...it,
        daily_quota: Number(draft.daily_quota) || 0,
        cooldown_seconds: Number(draft.cooldown_seconds) || 0,
        burst_size: Number(draft.burst_size) || 0,
        burst_break_seconds: Number(draft.burst_break_seconds) || 0,
      };
      delete payload.id;
      delete payload.created_at;
      delete payload.updated_at;
      delete payload.updated_by;
      ["smtp", "resend", "zepto"].forEach((k) => {
        if (payload[k]) {
          delete payload[k].password_masked;
          delete payload[k].api_key_masked;
          delete payload[k].token_masked;
        }
      });
      await api.put(`/admin/email-identities/${it.id}`, payload);
      toast.success(`Limits updated for ${it.name}`);
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setBusy((b) => ({ ...b, [it.id]: false })); }
  };

  const totalQuota = identities.reduce((a, i) => a + (i.daily_quota || 0), 0);

  return (
    <div className="p-8" data-testid="admin-email-limits">
      <div className="flex items-end justify-between gap-3 flex-wrap mb-6">
        <AdminHeader title="Email Limits"
          tag="Throughput rules"
          subtitle="Set per-identity daily caps. Tune the 470 / 30 split (or whatever ratio you want) to stay within ZeptoMail / SMTP daily limits." />
        <button onClick={load} className="text-white/40 hover:text-white p-2" data-testid="limits-refresh">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-8">
        <Stat label="Identities" value={identities.length} />
        <Stat label="Total daily quota across all identities" value={totalQuota} tone="yellow" icon={Gauge} />
        <Stat label="IST date · today" value={stats?.today_ist || "—"} />
      </div>

      {identities.length === 0 ? (
        <div className="border border-dashed border-white/10 p-12 text-center text-white/50 font-mono-tag">
          No identities yet. Add one from the <b className="text-[#FFD43B]">Email · Identities</b> page first.
        </div>
      ) : (
        <div className="space-y-4" data-testid="identity-limits-list">
          {identities.map((it) => {
            const d = drafts[it.id] || {};
            const sent = stats?.sent_by_identity?.[it.id] ?? 0;
            const quota = Number(d.daily_quota) || 0;
            const pct = quota > 0 ? Math.min(100, Math.round((sent / quota) * 100)) : 0;
            const isDirty =
              d.daily_quota !== it.daily_quota ||
              d.cooldown_seconds !== it.cooldown_seconds ||
              d.burst_size !== it.burst_size ||
              d.burst_break_seconds !== it.burst_break_seconds;
            return (
              <div key={it.id} className="bg-[#0A0A0A] border border-white/10 p-5"
                data-testid={`limit-row-${it.id}`}>
                <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
                  <div>
                    <div className="font-display text-lg text-white inline-flex items-center gap-2">
                      {it.name}
                      <span className="text-[10px] uppercase tracking-widest font-mono text-white/40 bg-white/5 px-2 py-0.5">
                        {it.provider === "zepto"
                          ? `zepto · ${(it.zepto?.region || "in")}`
                          : it.provider}
                      </span>
                      {it.is_default && (
                        <span className="text-[10px] uppercase tracking-widest font-mono text-[#FFD43B] bg-[#FFD43B]/10 px-2 py-0.5">default</span>
                      )}
                      {it.enabled === false && (
                        <span className="text-[10px] uppercase tracking-widest font-mono text-red-400 bg-red-400/10 px-2 py-0.5">disabled</span>
                      )}
                    </div>
                    <div className="text-[11px] text-white/40 font-mono mt-0.5">{it.from_addr}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-widest font-mono text-white/40">Today</div>
                    <div className="text-2xl font-display font-bold">
                      {sent}<span className="text-white/30 text-base"> / {quota || "∞"}</span>
                    </div>
                  </div>
                </div>

                {quota > 0 && (
                  <div className="mb-4">
                    <div className="h-1.5 bg-white/5 overflow-hidden">
                      <div className={`h-full transition-all ${
                        pct >= 100 ? "bg-red-400" : pct >= 80 ? "bg-yellow-300" : "bg-green-400"
                      }`} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[10px] text-white/40 font-mono-tag mt-1 flex items-center gap-1">
                      {pct >= 100 ? (
                        <><AlertTriangle className="w-3 h-3 text-red-400" /> Cap hit — queued mail will pause until midnight IST</>
                      ) : pct >= 80 ? (
                        <><AlertTriangle className="w-3 h-3 text-yellow-300" /> {pct}% of cap used</>
                      ) : (
                        <><CheckCircle2 className="w-3 h-3 text-green-400" /> {pct}% used — {quota - sent} remaining</>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <NumField testid={`limit-quota-${it.id}`} label="Daily cap (emails/day)" min={0} max={1000000}
                    value={d.daily_quota}
                    onChange={(v) => update(it.id, "daily_quota", v)} />
                  <NumField testid={`limit-cooldown-${it.id}`} label="Cooldown (sec between sends)" min={0} max={3600} step={0.5}
                    value={d.cooldown_seconds}
                    onChange={(v) => update(it.id, "cooldown_seconds", v)} />
                  <NumField testid={`limit-burst-${it.id}`} label="Burst size (sends/burst)" min={1} max={5000}
                    value={d.burst_size}
                    onChange={(v) => update(it.id, "burst_size", v)} />
                  <NumField testid={`limit-burst-break-${it.id}`} label="Burst break (sec)" min={0} max={3600}
                    value={d.burst_break_seconds}
                    onChange={(v) => update(it.id, "burst_break_seconds", v)} />
                </div>

                <div className="mt-4 flex items-center justify-end gap-2">
                  {isDirty && <span className="text-[10px] uppercase tracking-widest font-mono text-yellow-300">unsaved</span>}
                  <button onClick={() => save(it)} disabled={!isDirty || busy[it.id]}
                    data-testid={`limit-save-${it.id}`}
                    className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107] disabled:opacity-40 disabled:cursor-not-allowed">
                    <Save className="w-3.5 h-3.5" /> {busy[it.id] ? "Saving…" : "Save limits"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-10 text-[11px] text-white/40 font-mono-tag max-w-3xl leading-relaxed">
        <b className="text-white/60">How it works:</b> The email queue worker reads each identity&apos;s daily cap before sending.
        When today&apos;s sent count for an identity reaches its daily_quota, queued mail destined for that
        identity is paused until 00:00 IST. Cooldown adds a pause between every send to avoid SMTP/ZeptoMail
        rate-throttling. Burst rules let N emails go out fast, then pause for the burst-break window.
      </div>
    </div>
  );
}

function NumField({ label, value, onChange, min, max, step = 1, testid }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag block mb-1">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value ?? ""}
        data-testid={testid}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm font-mono"
      />
    </label>
  );
}

function Stat({ label, value, tone, icon: Icon }) {
  const toneCls = { yellow: "text-yellow-300", red: "text-red-400", green: "text-green-400" }[tone] || "text-white";
  return (
    <div className="bg-[#0A0A0A] border border-white/10 p-4">
      <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag inline-flex items-center gap-1">
        {Icon && <Icon className="w-3 h-3" />} {label}
      </div>
      <div className={`text-2xl font-display font-bold mt-1 ${toneCls}`}>{value}</div>
    </div>
  );
}
