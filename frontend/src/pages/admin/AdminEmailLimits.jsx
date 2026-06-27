import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import {
  Save, RefreshCw, Gauge, AlertTriangle, CheckCircle2,
  Briefcase, GraduationCap, Sparkles,
} from "lucide-react";
import AdminHeader from "./_AdminHeader";

const PRESETS = [
  { label: "Daily Default (470 / 30)", client: 30,  intern: 470 },
  { label: "Light day  (100 / 20)",   client: 20,  intern: 100 },
  { label: "Burst day  (900 / 100)",  client: 100, intern: 900 },
];

export default function AdminEmailLimits() {
  const [identities, setIdentities] = useState([]);
  const [stats, setStats] = useState(null);
  const [caps, setCaps] = useState({ client: 30, intern: 470 });
  const [capsDraft, setCapsDraft] = useState({ client: 30, intern: 470 });
  const [savingCaps, setSavingCaps] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState({});
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: ids }, { data: st }, { data: c }] = await Promise.all([
        api.get("/admin/email-identities"),
        api.get("/admin/email-queue/stats"),
        api.get("/admin/email-limits/category-caps"),
      ]);
      setIdentities(Array.isArray(ids) ? ids : []);
      setStats(st);
      setCaps(c);
      setCapsDraft(c);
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

  // ---- category caps (the 470 / 30 control) -------------------------------
  const capsDirty =
    Number(capsDraft.client) !== Number(caps.client) ||
    Number(capsDraft.intern) !== Number(caps.intern);

  const applyPreset = (p) => setCapsDraft({ client: p.client, intern: p.intern });

  const saveCaps = async () => {
    setSavingCaps(true);
    try {
      const { data } = await api.put("/admin/email-limits/category-caps", {
        client: Number(capsDraft.client) || 0,
        intern: Number(capsDraft.intern) || 0,
      });
      setCaps(data);
      setCapsDraft(data);
      toast.success(`Category caps saved · client ${data.client} / intern ${data.intern}`);
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setSavingCaps(false); }
  };

  // ---- per-identity throttle (secondary) ---------------------------------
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
      toast.success(`Throttle updated for ${it.name}`);
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setBusy((b) => ({ ...b, [it.id]: false })); }
  };

  // ---- derived: today's send counts split by category --------------------
  const clientSent = stats?.sent_today?.client ?? 0;
  const internSent = stats?.sent_today?.intern ?? 0;
  const clientPct = caps.client > 0 ? Math.min(100, Math.round((clientSent / caps.client) * 100)) : 0;
  const internPct = caps.intern > 0 ? Math.min(100, Math.round((internSent / caps.intern) * 100)) : 0;

  return (
    <div className="p-8" data-testid="admin-email-limits">
      <div className="flex items-end justify-between gap-3 flex-wrap mb-6">
        <AdminHeader title="Email Limits"
          tag="Throughput rules"
          subtitle="Set the per-category daily cap (e.g. 470 for intern, 30 for client). The queue worker pauses any category that hits its cap until the next IST midnight." />
        <button onClick={load} className="text-white/40 hover:text-white p-2" data-testid="limits-refresh">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* ========== PRIMARY: category caps (the 470 / 30 rule) ========== */}
      <section className="bg-[#0A0A0A] border border-[#FFD43B]/30 p-6 mb-8"
        data-testid="category-caps-card">
        <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
          <div>
            <div className="text-[10px] uppercase tracking-[0.3em] text-[#FFD43B] font-mono">
              ▍ THE 470 / 30 RULE
            </div>
            <h2 className="font-display font-bold text-2xl mt-1">Per-category daily cap</h2>
            <p className="text-xs text-white/50 font-mono-tag mt-1 max-w-2xl">
              Mails are tagged by category at enqueue. <b className="text-white/80">Intern bucket</b> covers offer letters,
              certificates, task reminders, intern application acks, referral payouts, newsletter broadcasts and staff invites.
              <b className="text-white/80"> Client bucket</b> covers leads, quotes, appointments and admin test sends.
            </p>
          </div>
          <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">
            IST · {stats?.today_ist || "—"}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CategoryCapInput
            testid="cap-intern"
            icon={GraduationCap}
            tone="yellow"
            label="Intern bucket"
            help="intern + newsletter + offer letters + certificates + staff invites"
            value={capsDraft.intern}
            sent={internSent}
            pct={internPct}
            savedValue={caps.intern}
            onChange={(v) => setCapsDraft((d) => ({ ...d, intern: v }))}
          />
          <CategoryCapInput
            testid="cap-client"
            icon={Briefcase}
            tone="blue"
            label="Client bucket"
            help="leads + quotes + appointments + admin test sends"
            value={capsDraft.client}
            sent={clientSent}
            pct={clientPct}
            savedValue={caps.client}
            onChange={(v) => setCapsDraft((d) => ({ ...d, client: v }))}
          />
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] uppercase tracking-widest font-mono text-white/40 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Presets
            </span>
            {PRESETS.map((p) => (
              <button key={p.label} onClick={() => applyPreset(p)}
                data-testid={`preset-${p.client}-${p.intern}`}
                className="text-[11px] font-mono px-2.5 py-1 bg-white/5 hover:bg-white/10 border border-white/10 text-white/70">
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {capsDirty && (
              <span className="text-[10px] uppercase tracking-widest font-mono text-yellow-300">unsaved</span>
            )}
            <button onClick={saveCaps} disabled={!capsDirty || savingCaps}
              data-testid="caps-save"
              className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107] disabled:opacity-40 disabled:cursor-not-allowed">
              <Save className="w-3.5 h-3.5" /> {savingCaps ? "Saving…" : "Save category caps"}
            </button>
          </div>
        </div>
      </section>

      {/* ========== SECONDARY: per-identity throttle =================== */}
      <div className="flex items-end justify-between gap-3 flex-wrap mb-3">
        <div>
          <div className="text-[10px] uppercase tracking-[0.3em] text-white/40 font-mono">▍ ADVANCED</div>
          <h3 className="font-display text-lg text-white mt-1">Per-identity throttle</h3>
          <p className="text-[11px] text-white/40 font-mono-tag max-w-2xl">
            Fine-tune cooldown, burst and a soft per-mailbox cap on each sender identity (SMTP / Resend / ZeptoMail).
            The category cap above is enforced first — these are mailbox-level rate-limit safety knobs.
          </p>
        </div>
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
                    <div className="text-[10px] uppercase tracking-widest font-mono text-white/40">Today (this mailbox)</div>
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
                        <><AlertTriangle className="w-3 h-3 text-red-400" /> Mailbox cap hit</>
                      ) : pct >= 80 ? (
                        <><AlertTriangle className="w-3 h-3 text-yellow-300" /> {pct}% of mailbox cap used</>
                      ) : (
                        <><CheckCircle2 className="w-3 h-3 text-green-400" /> {pct}% used — {quota - sent} remaining</>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <NumField testid={`limit-quota-${it.id}`} label="Mailbox cap (sends/day)" min={0} max={1000000}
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
                    className="bg-white/10 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed">
                    <Save className="w-3.5 h-3.5" /> {busy[it.id] ? "Saving…" : "Save throttle"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-10 text-[11px] text-white/40 font-mono-tag max-w-3xl leading-relaxed">
        <b className="text-white/60">How it works:</b> Every mail is tagged with a category (client / intern / newsletter)
        when it&apos;s enqueued. The worker checks the category cap before sending; when today&apos;s count for that
        category reaches its cap, items in that bucket are deferred until 00:00 IST. After that, the per-mailbox
        cooldown/burst rules kick in to keep SMTP / ZeptoMail happy.
      </div>
    </div>
  );
}

function CategoryCapInput({ icon: Icon, tone, label, help, value, sent, pct, savedValue, onChange, testid }) {
  const accent = tone === "yellow" ? "text-[#FFD43B]" : "text-[#5B8CFF]";
  const bar = pct >= 100 ? "bg-red-400" : pct >= 80 ? "bg-yellow-300" : tone === "yellow" ? "bg-[#FFD43B]" : "bg-[#5B8CFF]";
  return (
    <div className="bg-black/40 border border-white/10 p-5" data-testid={testid}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="inline-flex items-center gap-2">
          <Icon className={`w-4 h-4 ${accent}`} />
          <div>
            <div className="font-display font-bold text-base">{label}</div>
            <div className="text-[10px] uppercase tracking-widest font-mono text-white/30 mt-0.5">{help}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-widest font-mono text-white/40">Today</div>
          <div className="text-xl font-display font-bold">
            {sent}<span className="text-white/30 text-sm"> / {savedValue}</span>
          </div>
        </div>
      </div>

      <div className="h-1.5 bg-white/5 overflow-hidden mb-3">
        <div className={`h-full transition-all ${bar}`} style={{ width: `${pct}%` }} />
      </div>

      <label className="block">
        <span className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag block mb-1">
          Daily cap (emails / day)
        </span>
        <input
          type="number"
          min={0}
          max={1000000}
          value={value ?? ""}
          data-testid={`${testid}-input`}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
          className="w-full bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-white text-lg font-mono font-bold"
        />
      </label>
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
