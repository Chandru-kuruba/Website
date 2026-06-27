import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { UserPlus, Trash2, KeyRound, ShieldOff, RefreshCw, Copy, X } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminUsers() {
  const [rows, setRows] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: users }, { data: cat }] = await Promise.all([
        api.get("/admin/users"),
        api.get("/admin/permissions/_catalog"),
      ]);
      setRows(Array.isArray(users) ? users : []);
      setCatalog(Array.isArray(cat) ? cat : []);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const onDelete = async (u) => {
    if (!window.confirm(`Delete ${u.email}? This cannot be undone.`)) return;
    try {
      await api.delete(`/admin/users/${u.id}`);
      toast.success("User deleted");
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };

  const onResetPw = async (u) => {
    if (!window.confirm(`Reset password for ${u.email}? They'll get a new temporary password.`)) return;
    try {
      const { data } = await api.patch(`/admin/users/${u.id}`, { reset_password: true });
      const tmpW = data.temp_password;
      navigator.clipboard.writeText(tmpW);
      toast.success(`New temp password copied to clipboard: ${tmpW}`);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };

  const onResetTotp = async (u) => {
    if (!window.confirm(`Reset 2FA for ${u.email}? They'll need to re-enrol Google Authenticator.`)) return;
    try {
      await api.patch(`/admin/users/${u.id}`, { reset_totp: true });
      toast.success("2FA reset — user must re-enrol on next login");
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };

  const onToggle = async (u) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { enabled: !u.enabled });
      toast.success(u.enabled ? "User disabled" : "User enabled");
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };

  return (
    <div className="p-8" data-testid="admin-users-page">
      <div className="flex items-end justify-between gap-3 flex-wrap mb-6">
        <AdminHeader title="Users & Permissions" tag="Access Control"
          subtitle="Create staff users and grant per-module access. Staff must set up Google Authenticator on first login." />
        <div className="flex items-center gap-2">
          <button onClick={load} className="text-white/40 hover:text-white p-2" data-testid="users-refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button onClick={() => { setEditing(null); setShowForm(true); }}
            data-testid="users-add-btn"
            className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107]">
            <UserPlus className="w-3.5 h-3.5" /> Add staff user
          </button>
        </div>
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="users-table">
          <thead className="bg-white/5 text-white/60 text-[11px] uppercase tracking-widest font-mono-tag">
            <tr>
              <th className="text-left px-3 py-3">User</th>
              <th className="text-left px-3 py-3">Role</th>
              <th className="text-left px-3 py-3">Permissions</th>
              <th className="text-left px-3 py-3">2FA</th>
              <th className="text-left px-3 py-3">Status</th>
              <th className="text-left px-3 py-3">Actions</th>
            </tr>
          </thead>
          <tbody data-testid="users-rows">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-white/40 font-mono-tag">No users yet.</td></tr>
            ) : rows.map((u) => (
              <tr key={u.id} className="border-t border-white/5 hover:bg-white/[0.02]" data-testid={`user-row-${u.id}`}>
                <td className="px-3 py-2">
                  <div className="text-white font-medium">{u.name}</div>
                  <div className="text-[10px] text-white/40 font-mono">{u.email}</div>
                </td>
                <td className="px-3 py-2">
                  <span className={`text-[10px] px-2 py-0.5 font-mono uppercase ${
                    u.role === "super_admin" || u.role === "admin"
                      ? "bg-[#FFD43B] text-[#0A0A0A]" : "bg-white/10 text-white"
                  }`}>{u.role}</span>
                </td>
                <td className="px-3 py-2 text-[11px] text-white/70 max-w-[280px]">
                  {(u.role === "admin" || u.role === "super_admin")
                    ? <span className="text-[#FFD43B]">All</span>
                    : (u.permissions?.length ? u.permissions.join(", ") : <span className="text-white/30">None</span>)}
                </td>
                <td className="px-3 py-2 text-[11px]">
                  {u.totp_enabled
                    ? <span className="text-green-400">Enabled</span>
                    : u.must_setup_totp
                      ? <span className="text-yellow-300">Pending setup</span>
                      : <span className="text-white/40">Off</span>}
                </td>
                <td className="px-3 py-2 text-[11px]">
                  {u.enabled === false
                    ? <span className="text-red-400">Disabled</span>
                    : <span className="text-green-400">Active</span>}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1">
                    {u.role !== "super_admin" && u.role !== "admin" && (
                      <>
                        <button onClick={() => { setEditing(u); setShowForm(true); }} title="Edit"
                          data-testid={`user-edit-${u.id}`}
                          className="text-white/60 hover:text-[#FFD43B] border border-white/10 px-2 py-1 text-[10px]">Edit</button>
                        <button onClick={() => onResetPw(u)} title="Reset password"
                          data-testid={`user-reset-pw-${u.id}`}
                          className="text-white/60 hover:text-[#FFD43B] border border-white/10 p-1.5">
                          <KeyRound className="w-3 h-3" />
                        </button>
                        <button onClick={() => onResetTotp(u)} title="Reset 2FA"
                          data-testid={`user-reset-totp-${u.id}`}
                          className="text-white/60 hover:text-[#FFD43B] border border-white/10 p-1.5">
                          <ShieldOff className="w-3 h-3" />
                        </button>
                        <button onClick={() => onToggle(u)} title={u.enabled === false ? "Enable" : "Disable"}
                          data-testid={`user-toggle-${u.id}`}
                          className="text-white/60 hover:text-[#FFD43B] border border-white/10 px-2 py-1 text-[10px]">
                          {u.enabled === false ? "Enable" : "Disable"}
                        </button>
                        <button onClick={() => onDelete(u)} title="Delete"
                          data-testid={`user-delete-${u.id}`}
                          className="text-white/60 hover:text-red-400 border border-white/10 p-1.5">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showForm && (
        <UserModal
          user={editing}
          catalog={catalog}
          onClose={() => { setShowForm(false); setEditing(null); }}
          onSaved={() => { setShowForm(false); setEditing(null); load(); }}
        />
      )}
    </div>
  );
}

function UserModal({ user, catalog, onClose, onSaved }) {
  const isEdit = !!user;
  const [form, setForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    send_invite: true,
    permissions: new Set(user?.permissions || []),
  });
  const [busy, setBusy] = useState(false);
  const [tempPw, setTempPw] = useState(null);

  const togglePerm = (key) => {
    const next = new Set(form.permissions);
    if (next.has(key)) next.delete(key); else next.add(key);
    setForm({ ...form, permissions: next });
  };

  const selectAll = (val) => {
    setForm({ ...form, permissions: val ? new Set(catalog.map((p) => p.key)) : new Set() });
  };

  const save = async () => {
    if (!form.name || (!isEdit && !form.email)) return toast.error("Name and email required");
    setBusy(true);
    try {
      const perms = Array.from(form.permissions);
      if (isEdit) {
        await api.patch(`/admin/users/${user.id}`, { name: form.name, permissions: perms });
        toast.success("User updated");
        onSaved();
      } else {
        const { data } = await api.post("/admin/users", {
          name: form.name, email: form.email,
          permissions: perms, send_invite: form.send_invite,
        });
        setTempPw(data.temp_password);
        toast.success("Staff user created");
        // Don't auto-close — show temp password first
      }
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-[#0A0A0A] border border-white/15 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()} data-testid="user-modal">
        <div className="border-b border-white/10 p-4 flex items-center justify-between sticky top-0 bg-[#0A0A0A] z-10">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">
              {isEdit ? "Edit" : "Add"} staff user
            </div>
            <div className="text-white font-display text-lg">{form.name || form.email || "New user"}</div>
          </div>
          <button onClick={onClose} className="text-white/40 hover:text-white" data-testid="user-modal-close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {tempPw ? (
          <div className="p-6" data-testid="temp-pw-display">
            <div className="bg-yellow-400/10 border border-yellow-400/40 p-4 mb-4">
              <div className="text-[10px] uppercase tracking-widest text-yellow-300 font-mono-tag mb-1">⚠ Save this NOW</div>
              <div className="text-white text-sm">
                Temporary password for <b>{form.email}</b>:
              </div>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 bg-black px-3 py-2 text-[#FFD43B] font-mono text-sm">{tempPw}</code>
                <button onClick={() => { navigator.clipboard.writeText(tempPw); toast.success("Copied"); }}
                  className="bg-[#FFD43B] text-[#0A0A0A] px-3 py-2 text-xs font-bold inline-flex items-center gap-1">
                  <Copy className="w-3 h-3" /> Copy
                </button>
              </div>
              <div className="text-[11px] text-white/50 mt-3">
                {form.send_invite ? "Invite email was sent. " : ""}
                User must set up Google Authenticator (TOTP) and change this password on first login.
              </div>
            </div>
            <button onClick={onSaved}
              className="w-full bg-[#FFD43B] text-[#0A0A0A] px-4 py-2.5 text-sm font-bold hover:bg-[#FFC107]">
              Done
            </button>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Field label="Full name *">
                <input type="text" value={form.name} data-testid="user-name"
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
              </Field>
              <Field label="Email *">
                <input type="email" value={form.email} data-testid="user-email"
                  disabled={isEdit}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm disabled:opacity-60" />
              </Field>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">Permissions ({form.permissions.size})</span>
                <div className="flex items-center gap-2 text-[10px]">
                  <button onClick={() => selectAll(true)} className="text-white/60 hover:text-[#FFD43B]" data-testid="select-all">Select all</button>
                  <span className="text-white/20">·</span>
                  <button onClick={() => selectAll(false)} className="text-white/60 hover:text-[#FFD43B]" data-testid="clear-all">Clear</button>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-[40vh] overflow-y-auto p-3 bg-black/30 border border-white/10">
                {catalog.map((p) => (
                  <label key={p.key} className="flex items-center gap-2 cursor-pointer text-sm" data-testid={`perm-${p.key}`}>
                    <input type="checkbox" checked={form.permissions.has(p.key)}
                      onChange={() => togglePerm(p.key)}
                      className="accent-[#FFD43B]" />
                    <span className="text-white/80">{p.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {!isEdit && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.send_invite}
                  data-testid="send-invite"
                  onChange={(e) => setForm({ ...form, send_invite: e.target.checked })}
                  className="accent-[#FFD43B]" />
                <span className="text-white/80">Send invite email with login URL + temporary password</span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button onClick={onClose} className="text-white/60 hover:text-white text-sm px-3 py-2">Cancel</button>
              <button onClick={save} disabled={busy}
                data-testid="user-save"
                className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold hover:bg-[#FFC107] disabled:opacity-50">
                {busy ? "Saving…" : isEdit ? "Save changes" : "Create user"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag block mb-1">{label}</span>
      {children}
    </label>
  );
}
