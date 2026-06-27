import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import {
  Plus, Save, Trash2, Loader2, Mail, Server, Send, Star, StarOff, X,
} from "lucide-react";
import AdminHeader from "./_AdminHeader";

const EMPTY = {
  name: "",
  provider: "smtp",
  from_addr: "",
  reply_to: "",
  enabled: true,
  is_default: false,
  daily_quota: 500,
  cooldown_seconds: 6,
  burst_size: 45,
  burst_break_seconds: 60,
  smtp: { host: "", port: 465, user: "", password: "", use_ssl: true },
  resend: { api_key: "" },
  zepto: { token: "", region: "in" },
};

export default function AdminEmailIdentities() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); 
  const [testEmail, setTestEmail] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/email-identities");
      setItems(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const startEdit = (it) => {
    setEditing({
      ...EMPTY,
      ...it,
      smtp: { ...EMPTY.smtp, ...(it.smtp || {}), password: "" },
      resend: { ...EMPTY.resend, ...(it.resend || {}), api_key: "" },
      zepto: { ...EMPTY.zepto, ...(it.zepto || {}), token: "" },
    });
  };
  const startNew = () => setEditing({ ...EMPTY });
  const cancelEdit = () => setEditing(null);

  const save = async (e) => {
    e?.preventDefault?.();
    try {
      const payload = JSON.parse(JSON.stringify(editing));

      delete payload.smtp.password_masked;
      delete payload.resend.api_key_masked;
      delete payload.zepto.token_masked;
      delete payload.created_at;
      delete payload.updated_at;
      delete payload.updated_by;
      if (!payload.smtp.password) delete payload.smtp.password;
      if (!payload.resend.api_key) delete payload.resend.api_key;
      if (!payload.zepto.token) delete payload.zepto.token;

      if (editing.id) {
        await api.put(`/admin/email-identities/${editing.id}`, payload);
      } else {
        await api.post("/admin/email-identities", payload);
      }
      toast.success("Saved");
      setEditing(null);
      await load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (it) => {
    if (!window.confirm(`Delete identity "${it.name}"?`)) return;
    try {
      await api.delete(`/admin/email-identities/${it.id}`);
      toast.success("Deleted");
      await load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const makeDefault = async (it) => {
    try {
      await api.post(`/admin/email-identities/${it.id}/make-default`);
      toast.success(`${it.name} is now the default`);
      await load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const testOne = async (it) => {
    if (!testEmail || !testEmail.includes("@")) {
      toast.error("Enter a valid test email at the top first");
      return;
    }
    try {
      const { data } = await api.post(
        `/admin/email-identities/${it.id}/test`,
        { to_email: testEmail }
      );
      toast.success(`Test sent via ${data.identity} (${data.provider})`);
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  return (
    <div className="p-8" data-testid="admin-email-identities">
      <AdminHeader
        title="Sender Identities"
        subtitle="Each identity is a sender mailbox (SMTP or Resend) with its own throttle + daily quota. Route any event to any identity in the Event Routing page."
      />

      {}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px]">
          <label className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono block mb-1">
            Test recipient (used by per-row Test buttons)
          </label>
          <input
            value={testEmail}
            data-testid="identities-test-email"
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
          />
        </div>
        <button
          onClick={startNew}
          data-testid="identities-add-btn"
          className="self-end inline-flex items-center gap-1.5 bg-[#FFD43B] text-[#0A0A0A] px-4 py-2.5 text-sm font-bold hover:bg-[#FFC107]"
        >
          <Plus className="w-4 h-4" /> Add identity
        </button>
      </div>

      {}
      <div className="mt-6">
        {loading ? (
          <div className="text-white/60 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
        ) : items.length === 0 ? (
          <div className="text-white/60">No identities yet.</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="identities-list">
            {items.map((it) => (
              <IdentityCard
                key={it.id}
                it={it}
                onEdit={() => startEdit(it)}
                onDelete={() => del(it)}
                onTest={() => testOne(it)}
                onMakeDefault={() => makeDefault(it)}
              />
            ))}
          </div>
        )}
      </div>

      {editing && (
        <IdentityModal
          editing={editing}
          setEditing={setEditing}
          onCancel={cancelEdit}
          onSave={save}
        />
      )}
    </div>
  );
}

function IdentityCard({ it, onEdit, onDelete, onTest, onMakeDefault }) {
  const isResend = it.provider === "resend";
  const isZepto = it.provider === "zepto";
  return (
    <div className="bg-[#111] border border-white/10 p-5" data-testid={`identity-row-${it.name}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] font-mono text-white/40">
            {isResend ? <Send className="w-3 h-3" /> : isZepto ? <Mail className="w-3 h-3" /> : <Server className="w-3 h-3" />}
            {isZepto ? `zepto · ${it.zepto?.region || "in"}` : it.provider}
          </div>
          <div className="font-display font-bold text-xl mt-1 inline-flex items-center gap-2">
            {it.name}
            {it.is_default && (
              <span className="text-[10px] bg-[#FFD43B] text-[#0A0A0A] px-2 py-0.5 font-mono font-bold tracking-wider">DEFAULT</span>
            )}
            {!it.enabled && (
              <span className="text-[10px] bg-red-500/20 text-red-300 px-2 py-0.5 font-mono">DISABLED</span>
            )}
          </div>
          <div className="text-xs text-white/60 font-mono mt-1 break-all">{it.from_addr}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-4 text-xs">
        <div className="bg-[#0A0A0A] border border-white/5 px-3 py-2">
          <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono">Daily quota</div>
          <div className="font-display font-bold mt-0.5">{it.daily_quota}</div>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 px-3 py-2">
          <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono">Cooldown</div>
          <div className="font-display font-bold mt-0.5">{it.cooldown_seconds}s</div>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 px-3 py-2">
          <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono">Burst</div>
          <div className="font-display font-bold mt-0.5">{it.burst_size}</div>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 px-3 py-2">
          <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono">Burst break</div>
          <div className="font-display font-bold mt-0.5">{it.burst_break_seconds}s</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mt-4">
        <button onClick={onEdit} data-testid={`identity-edit-${it.name}`}
          className="bg-[#002FA7] text-white px-3 py-2 text-xs font-bold hover:bg-[#001F75]">Edit</button>
        <button onClick={onTest} data-testid={`identity-test-${it.name}`}
          className="bg-white/10 text-white px-3 py-2 text-xs font-bold hover:bg-white/20 inline-flex items-center gap-1.5">
          <Send className="w-3 h-3" /> Test send
        </button>
        {!it.is_default && (
          <button onClick={onMakeDefault} data-testid={`identity-default-${it.name}`}
            className="bg-white/10 text-white px-3 py-2 text-xs font-bold hover:bg-white/20 inline-flex items-center gap-1.5">
            <Star className="w-3 h-3" /> Make default
          </button>
        )}
        {!it.is_default && (
          <button onClick={onDelete} data-testid={`identity-delete-${it.name}`}
            className="ml-auto bg-red-500/20 text-red-300 px-3 py-2 text-xs font-bold hover:bg-red-500/30 inline-flex items-center gap-1.5">
            <Trash2 className="w-3 h-3" /> Delete
          </button>
        )}
      </div>
    </div>
  );
}

function IdentityModal({ editing, setEditing, onCancel, onSave }) {
  const isResend = editing.provider === "resend";
  const isZepto = editing.provider === "zepto";
  const upd = (path, val) => {
    setEditing((prev) => {
      const next = { ...prev };
      const parts = path.split(".");
      let cur = next;
      for (let i = 0; i < parts.length - 1; i++) {
        cur[parts[i]] = { ...(cur[parts[i]] || {}) };
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = val;
      return next;
    });
  };
  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-start justify-center overflow-y-auto p-6">
      <form
        onSubmit={onSave}
        className="bg-[#111] border border-white/15 w-full max-w-2xl p-6 my-6"
        data-testid="identity-modal"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono">
              {editing.id ? "Edit identity" : "New identity"}
            </div>
            <h2 className="font-display font-bold text-2xl mt-1 inline-flex items-center gap-2">
              <Mail className="w-5 h-5" /> {editing.name || "Untitled"}
            </h2>
          </div>
          <button type="button" onClick={onCancel} data-testid="identity-modal-close"
            className="text-white/60 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Name (slug, unique)">
            <input value={editing.name} data-testid="id-field-name"
              onChange={(e) => upd("name", e.target.value)} required
              className="input" placeholder="e.g. godaddy-info" />
          </Field>
          <Field label="Provider">
            <select value={editing.provider} data-testid="id-field-provider"
              onChange={(e) => upd("provider", e.target.value)} className="input">
              <option value="smtp">SMTP</option>
              <option value="resend">Resend</option>
              <option value="zepto">ZeptoMail (Zoho)</option>
            </select>
          </Field>
          <Field label="From address (full RFC)">
            <input value={editing.from_addr} data-testid="id-field-from"
              onChange={(e) => upd("from_addr", e.target.value)} required
              className="input" placeholder='Brand <hi@example.com>' />
          </Field>
          <Field label="Reply-To (optional)">
            <input value={editing.reply_to || ""} data-testid="id-field-replyto"
              onChange={(e) => upd("reply_to", e.target.value)}
              className="input" placeholder="support@example.com" />
          </Field>
        </div>

        {!isResend && (
          <fieldset className="mt-5 border border-white/10 p-4">
            <legend className="text-[11px] uppercase tracking-[0.3em] text-white/50 font-mono px-1">SMTP credentials</legend>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Host">
                <input value={editing.smtp?.host || ""} data-testid="id-smtp-host"
                  onChange={(e) => upd("smtp.host", e.target.value)} className="input" />
              </Field>
              <Field label="Port">
                <input type="number" value={editing.smtp?.port || 465} data-testid="id-smtp-port"
                  onChange={(e) => upd("smtp.port", Number(e.target.value))} className="input" />
              </Field>
              <Field label="User">
                <input value={editing.smtp?.user || ""} data-testid="id-smtp-user"
                  onChange={(e) => upd("smtp.user", e.target.value)} className="input" />
              </Field>
              <Field label="Password (blank = keep)">
                <input type="password" value={editing.smtp?.password || ""} data-testid="id-smtp-pass"
                  onChange={(e) => upd("smtp.password", e.target.value)} className="input"
                  placeholder={editing.smtp?.password_masked || ""} />
              </Field>
              <Field label="Use SSL">
                <select value={editing.smtp?.use_ssl ? "1" : "0"} data-testid="id-smtp-ssl"
                  onChange={(e) => upd("smtp.use_ssl", e.target.value === "1")} className="input">
                  <option value="1">Yes (port 465)</option>
                  <option value="0">No / STARTTLS (port 587)</option>
                </select>
              </Field>
            </div>
          </fieldset>
        )}

        {isResend && (
          <fieldset className="mt-5 border border-white/10 p-4">
            <legend className="text-[11px] uppercase tracking-[0.3em] text-white/50 font-mono px-1">Resend credentials</legend>
            <Field label="API key (blank = keep)">
              <input type="password" value={editing.resend?.api_key || ""} data-testid="id-resend-key"
                onChange={(e) => upd("resend.api_key", e.target.value)} className="input"
                placeholder={editing.resend?.api_key_masked || "re_..."} />
            </Field>
          </fieldset>
        )}

        {isZepto && (
          <fieldset className="mt-5 border border-white/10 p-4">
            <legend className="text-[11px] uppercase tracking-[0.3em] text-white/50 font-mono px-1">ZeptoMail (Zoho) credentials</legend>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Send Token (blank = keep)">
                <input type="password" value={editing.zepto?.token || ""} data-testid="id-zepto-token"
                  onChange={(e) => upd("zepto.token", e.target.value)} className="input"
                  placeholder={editing.zepto?.token_masked || "Zoho-enczapikey ..."} />
              </Field>
              <Field label="Region">
                <select value={editing.zepto?.region || "in"} data-testid="id-zepto-region"
                  onChange={(e) => upd("zepto.region", e.target.value)} className="input">
                  <option value="in">India · api.zeptomail.in</option>
                  <option value="com">Global · api.zeptomail.com</option>
                </select>
              </Field>
            </div>
            <p className="text-[11px] text-white/40 font-mono-tag mt-2">
              Get the token from ZeptoMail → Mail Agents → Setup Info → &ldquo;Send mail using API&rdquo; → Send Mail Token.
              The &ldquo;from&rdquo; address above MUST be on a domain you&apos;ve verified in ZeptoMail.
            </p>
          </fieldset>
        )}

        <fieldset className="mt-5 border border-white/10 p-4">
          <legend className="text-[11px] uppercase tracking-[0.3em] text-white/50 font-mono px-1">Throttle &amp; quota</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Daily quota">
              <input type="number" min="0" value={editing.daily_quota} data-testid="id-quota"
                onChange={(e) => upd("daily_quota", Number(e.target.value))} className="input" />
            </Field>
            <Field label="Cooldown (sec)">
              <input type="number" step="0.5" min="0" value={editing.cooldown_seconds} data-testid="id-cooldown"
                onChange={(e) => upd("cooldown_seconds", Number(e.target.value))} className="input" />
            </Field>
            <Field label="Burst size">
              <input type="number" min="1" value={editing.burst_size} data-testid="id-burst"
                onChange={(e) => upd("burst_size", Number(e.target.value))} className="input" />
            </Field>
            <Field label="Burst break (sec)">
              <input type="number" min="0" value={editing.burst_break_seconds} data-testid="id-burst-break"
                onChange={(e) => upd("burst_break_seconds", Number(e.target.value))} className="input" />
            </Field>
          </div>
        </fieldset>

        <div className="mt-5 flex items-center gap-4 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={editing.enabled}
              onChange={(e) => upd("enabled", e.target.checked)} /> Enabled
          </label>
          {!editing.id && (
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={editing.is_default}
                onChange={(e) => upd("is_default", e.target.checked)} /> Make default
            </label>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2 pt-4 border-t border-white/10">
          <button type="button" onClick={onCancel}
            className="bg-white/10 text-white px-4 py-2 text-sm hover:bg-white/20">Cancel</button>
          <button type="submit" data-testid="identity-save-btn"
            className="bg-[#FFD43B] text-[#0A0A0A] px-5 py-2 text-sm font-bold hover:bg-[#FFC107] inline-flex items-center gap-1.5">
            <Save className="w-4 h-4" /> Save
          </button>
        </div>

        <style>{`
          .input { width: 100%; padding: 0.55rem 0.75rem; background: #0A0A0A;
                   border: 1px solid rgba(255,255,255,0.1); color: white;
                   font-family: ui-monospace, Menlo, monospace; font-size: 0.85rem; }
        `}</style>
      </form>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-[0.2em] text-white/50 font-mono block mb-1">{label}</span>
      {children}
    </label>
  );
}
