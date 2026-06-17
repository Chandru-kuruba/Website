import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Save, Lock, Unlock } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminInternshipSettings() {
  const [form, setForm] = useState({
    is_open: true,
    open_date: "",
    close_date: "",
    closed_message: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const { data } = await api.get("/admin/internships/settings");
      setForm({
        is_open: data.is_open !== false,
        open_date: data.open_date || "",
        close_date: data.close_date || "",
        closed_message: data.closed_message || "",
      });
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setLoading(false);
    }
  };
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { load(); }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const save = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      await api.put("/admin/internships/settings", {
        is_open: form.is_open,
        open_date: form.open_date || null,
        close_date: form.close_date || null,
        closed_message: form.closed_message || null,
      });
      toast.success("Settings saved");
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setSaving(false);
    }
  };

  const toggle = () => setForm((f) => ({ ...f, is_open: !f.is_open }));

  if (loading) return <div className="p-8 text-white/60 font-mono-tag">Loading…</div>;

  return (
    <div className="p-8" data-testid="admin-internship-settings">
      <AdminHeader
        title="Internship Applications"
        tag="Open / Close Window"
        subtitle="Control whether new internship applications are accepted on the public site."
      />

      <form
        onSubmit={save}
        className="bg-[#0A0A0A] border border-white/10 p-8 grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl"
      >
        {/* Toggle card */}
        <div className="md:col-span-2 flex items-center justify-between border border-white/10 p-5">
          <div className="flex items-center gap-4">
            {form.is_open ? (
              <Unlock className="w-7 h-7 text-green-400" />
            ) : (
              <Lock className="w-7 h-7 text-red-400" />
            )}
            <div>
              <div className="font-display text-xl font-bold">
                {form.is_open ? "OPEN" : "CLOSED"}
              </div>
              <div className="text-xs text-white/60 mt-1">
                {form.is_open
                  ? "Public visitors can apply for internships."
                  : "Public visitors will see the Closed banner. Submissions are blocked."}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={toggle}
            data-testid="toggle-applications"
            className={`px-5 py-2.5 text-sm font-medium transition-colors duration-200 ${
              form.is_open
                ? "bg-red-500 hover:bg-red-600 text-white"
                : "bg-green-500 hover:bg-green-600 text-white"
            }`}
          >
            {form.is_open ? "Close Applications" : "Open Applications"}
          </button>
        </div>

        <In
          label="Open Date (display only)"
          type="date"
          value={form.open_date}
          onChange={(v) => setForm({ ...form, open_date: v })}
          testid="open-date"
        />
        <In
          label="Close Date (display only)"
          type="date"
          value={form.close_date}
          onChange={(v) => setForm({ ...form, close_date: v })}
          testid="close-date"
        />
        <div className="md:col-span-2 flex flex-col">
          <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
            Closed message (shown when applications are CLOSED)
          </label>
          <textarea
            rows={3}
            value={form.closed_message}
            onChange={(e) => setForm({ ...form, closed_message: e.target.value })}
            data-testid="closed-message"
            placeholder="e.g. Applications are currently closed. Next cohort opens Aug 15."
            className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
          />
        </div>

        <div className="md:col-span-2 flex gap-2">
          <button
            type="submit"
            disabled={saving}
            data-testid="save-settings"
            className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
          >
            <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}

function In({ label, type = "text", value, onChange, testid }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
      />
    </div>
  );
}
