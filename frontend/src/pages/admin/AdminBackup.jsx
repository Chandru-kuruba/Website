import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Cloud, Play, Save, Trash2, Download, CheckCircle2, AlertTriangle, RefreshCw, Loader2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminBackup() {
  const [status, setStatus] = useState(null);
  const [files, setFiles] = useState([]);
  const [running, setRunning] = useState(false);
  const [cfg, setCfg] = useState({ folder_id: "", retention_days: 30, schedule_hour: 3, enabled: false });

  const load = async () => {
    try {
      const [{ data: s }, { data: f }] = await Promise.all([
        api.get("/admin/backup/status"),
        api.get("/admin/backup/files").catch(() => ({ data: [] })),
      ]);
      setStatus(s);
      setCfg({
        folder_id: s.config?.folder_id || "",
        retention_days: s.config?.retention_days || 30,
        schedule_hour: s.config?.schedule_hour ?? 3,
        enabled: !!s.config?.enabled,
      });
      setFiles(f || []);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const saveCfg = async () => {
    try {
      await api.put("/admin/backup/config", cfg);
      toast.success("Saved");
      await load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const connect = async () => {
    try {
      const { data } = await api.get("/oauth/drive/start");
      window.location.href = data.authorization_url;
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const disconnect = async () => {
    if (!window.confirm("Disconnect Google Drive? Future backups won't run until you reconnect.")) return;
    try { await api.post("/admin/drive/disconnect"); toast.success("Disconnected"); load(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };

  const runNow = async () => {
    setRunning(true);
    try {
      const { data } = await api.post("/admin/backup/run-now");
      toast.success(`Uploaded ${data.filename} (${(data.size_bytes/1024/1024).toFixed(2)} MB)`);
      await load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setRunning(false); }
  };

  const downloadFile = async (f) => {
    try {
      const resp = await api.get(`/admin/backup/files/${f.id}/download`, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([resp.data], { type: "application/gzip" }));
      const a = document.createElement("a"); a.href = url; a.download = f.name;
      document.body.appendChild(a); a.click(); a.remove(); window.URL.revokeObjectURL(url);
    } catch (e) {
      toast.error("Download failed");
    }
  };

  const deleteFile = async (f) => {
    if (!window.confirm(`Delete ${f.name}? This permanently removes it from Drive.`)) return;
    try { await api.delete(`/admin/backup/files/${f.id}`); toast.success("Deleted"); load(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };

  const fmtSize = (b) => !b ? "—" : b > 1024*1024 ? `${(b/1024/1024).toFixed(2)} MB` : `${(b/1024).toFixed(1)} KB`;
  const connected = !!status?.connected;
  const last = status?.last_run;

  return (
    <div className="p-8" data-testid="admin-backup">
      <AdminHeader title="Backups" tag="Safety" subtitle="Daily MongoDB snapshot → your own Google Drive folder. 30-day retention by default." />

      {/* Connection state */}
      <div className="mb-6 bg-[#0A0A0A] border border-white/10 p-5 flex items-start justify-between gap-3">
        <div>
          <div className="text-[10px] uppercase tracking-[0.3em] text-white/40 font-mono inline-flex items-center gap-2">
            <Cloud className="w-3 h-3" /> Google Drive
          </div>
          <div className="font-display font-bold text-xl mt-1">
            {connected ? <span className="text-green-300 inline-flex items-center gap-2"><CheckCircle2 className="w-5 h-5" /> Connected</span>
                       : <span className="text-yellow-300 inline-flex items-center gap-2"><AlertTriangle className="w-5 h-5" /> Not connected</span>}
          </div>
          {!connected && (
            <div className="text-[11px] text-white/50 mt-2 leading-relaxed max-w-xl">
              Before clicking Connect, in <b className="text-white">Google Cloud Console</b>:
              <ol className="list-decimal ml-5 mt-1 space-y-0.5">
                <li>Enable <b>Google Drive API</b> on your existing project.</li>
                <li>OAuth consent screen → add scope <code className="text-[#FFD43B]">drive.file</code>.</li>
                <li>Add this redirect URI: <code className="text-[#FFD43B] break-all">{status?.redirect_uri}</code></li>
                <li>Create a Drive folder, copy its folder ID (the long string in the URL), paste below.</li>
              </ol>
            </div>
          )}
        </div>
        <div className="flex gap-2 flex-shrink-0">
          {connected ? (
            <button onClick={disconnect} data-testid="bk-disconnect" className="bg-white/10 text-white px-3 py-2 text-xs font-bold hover:bg-white/20">Disconnect</button>
          ) : (
            <button onClick={connect} data-testid="bk-connect" className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold hover:bg-[#FFC107] inline-flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5" /> Connect Drive
            </button>
          )}
        </div>
      </div>

      {/* Config */}
      <div className="mb-6 bg-[#0A0A0A] border border-white/10 p-5 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <Field label="Destination folder ID">
            <input value={cfg.folder_id} data-testid="bk-folder"
              onChange={(e) => setCfg({ ...cfg, folder_id: e.target.value })}
              placeholder="1A2B3C..." className="bk-input" />
          </Field>
          <Field label="Retention (days)">
            <input type="number" min="1" max="365" value={cfg.retention_days} data-testid="bk-retention"
              onChange={(e) => setCfg({ ...cfg, retention_days: Number(e.target.value) })} className="bk-input" />
          </Field>
          <Field label="Daily run at IST hour (0–23)">
            <input type="number" min="0" max="23" value={cfg.schedule_hour} data-testid="bk-hour"
              onChange={(e) => setCfg({ ...cfg, schedule_hour: Number(e.target.value) })} className="bk-input" />
          </Field>
          <Field label="Enabled">
            <select value={cfg.enabled ? "1" : "0"} data-testid="bk-enabled"
              onChange={(e) => setCfg({ ...cfg, enabled: e.target.value === "1" })} className="bk-input">
              <option value="1">Yes — daily auto-backup</option>
              <option value="0">No (manual only)</option>
            </select>
          </Field>
        </div>
        <div className="flex flex-col gap-2 justify-end">
          <button onClick={saveCfg} data-testid="bk-save-cfg"
            className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold hover:bg-[#FFC107] inline-flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" /> Save
          </button>
          <button onClick={runNow} disabled={running || !connected || !cfg.folder_id} data-testid="bk-run-now"
            className="bg-[#002FA7] text-white px-4 py-2 text-xs font-bold hover:bg-[#001F75] disabled:opacity-50 inline-flex items-center gap-1.5">
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />} Run backup now
          </button>
        </div>
      </div>

      {/* Last run */}
      {last && (
        <div className="mb-6 bg-[#0A0A0A] border border-white/10 p-5">
          <div className="text-[10px] uppercase tracking-[0.3em] text-white/40 font-mono mb-2">Last run</div>
          <div className="flex items-center gap-3 flex-wrap text-sm">
            <span className={`px-2 py-0.5 text-[11px] font-mono uppercase tracking-wider ${
              last.status === "success" ? "bg-green-500/20 text-green-300"
              : last.status === "failed" ? "bg-red-500/20 text-red-300"
              : "bg-yellow-500/20 text-yellow-300"
            }`}>{last.status}</span>
            <span className="text-white/70 font-mono text-xs">{last.filename || "—"}</span>
            <span className="text-white/40 font-mono text-xs">{fmtSize(last.size_bytes)}</span>
            <span className="text-white/40 font-mono text-xs">{(last.started_at || "").slice(0, 19).replace("T", " ")}</span>
            {last.error && <span className="text-red-300 text-xs">{last.error}</span>}
          </div>
        </div>
      )}

      {/* File list */}
      <div className="bg-[#0A0A0A] border border-white/10">
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
          <div className="text-[10px] uppercase tracking-[0.3em] text-white/40 font-mono">Stored backups · {files.length}</div>
          <button onClick={load} className="text-white/40 hover:text-white" data-testid="bk-refresh"><RefreshCw className="w-3.5 h-3.5" /></button>
        </div>
        <table className="w-full text-sm">
          <thead className="text-white/40 text-[11px] uppercase tracking-widest font-mono-tag">
            <tr>
              <th className="text-left px-5 py-2">Filename</th>
              <th className="text-right px-5 py-2">Size</th>
              <th className="text-left px-5 py-2">Created</th>
              <th className="text-right px-5 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {files.length === 0 ? (
              <tr><td colSpan={4} className="px-5 py-8 text-center text-white/40 font-mono-tag">No backups stored yet.</td></tr>
            ) : files.map((f) => (
              <tr key={f.id} className="hover:bg-white/[0.02]" data-testid={`bk-file-${f.id}`}>
                <td className="px-5 py-2 font-mono text-xs text-white/80">{f.name}</td>
                <td className="px-5 py-2 text-right font-mono text-xs text-white/60">{fmtSize(f.size)}</td>
                <td className="px-5 py-2 font-mono text-xs text-white/40">{(f.createdTime || "").slice(0, 19).replace("T", " ")}</td>
                <td className="px-5 py-2 text-right space-x-2">
                  <button onClick={() => downloadFile(f)} data-testid={`bk-dl-${f.id}`}
                    className="inline-flex items-center gap-1 text-xs text-[#002FA7] hover:underline">
                    <Download className="w-3 h-3" /> Download
                  </button>
                  <button onClick={() => deleteFile(f)} data-testid={`bk-del-${f.id}`}
                    className="inline-flex items-center gap-1 text-xs text-red-300 hover:underline">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <style>{`
        .bk-input { width:100%; padding:.55rem .75rem; background:#0A0A0A;
          border:1px solid rgba(255,255,255,0.1); color:white;
          font-family:ui-monospace, Menlo, monospace; font-size:.85rem; }
      `}</style>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-[0.25em] text-white/50 font-mono block mb-1">{label}</span>
      {children}
    </label>
  );
}
