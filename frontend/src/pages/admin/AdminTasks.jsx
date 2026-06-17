import { useEffect, useRef, useState } from "react";
import { api, API_BASE, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2, Upload, FileText, Eye, Lock, Unlock, Save, X } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { INTERNSHIP_GROUPS } from "../../lib/constants";

const ALL_DOMAINS = INTERNSHIP_GROUPS.flatMap((g) => g.domains);

const DEFAULT_DURATIONS = ["1 Week", "2 Week", "4 Week", "5 Week", "Ongoing"];

export default function AdminTasks() {
  const [tracks, setTracks] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [activeTrack, setActiveTrack] = useState(null);
  const [showTrackForm, setShowTrackForm] = useState(false);
  const [editingTrack, setEditingTrack] = useState(null);
  const [showUpload, setShowUpload] = useState(false);

  const loadTracks = async () => {
    try {
      const { data } = await api.get("/admin/task-tracks");
      setTracks(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const loadTasks = async (trackId) => {
    if (!trackId) return setTasks([]);
    try {
      const { data } = await api.get(`/admin/tasks?track_id=${trackId}`);
      setTasks(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { loadTracks(); }, []);
  useEffect(() => { loadTasks(activeTrack?.id); }, [activeTrack?.id]);
  /* eslint-enable react-hooks/exhaustive-deps */

  // Keep activeTrack in sync with loaded tracks list (auto-pick first, refresh if updated)
  useEffect(() => {
    if (!tracks.length) { setActiveTrack(null); return; }
    if (!activeTrack) { setActiveTrack(tracks[0]); return; }
    const updated = tracks.find((t) => t.id === activeTrack.id);
    if (updated && updated !== activeTrack) setActiveTrack(updated);
  }, [tracks, activeTrack]);

  const toggleTrack = async (track) => {
    try {
      await api.put(`/admin/task-tracks/${track.id}`, {
        name: track.name,
        duration_label: track.duration_label,
        is_open: !track.is_open,
        open_date: track.open_date,
        close_date: track.close_date,
        description: track.description,
      });
      toast.success(track.is_open ? "Track CLOSED — hidden from public" : "Track OPENED — visible to interns");
      loadTracks();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const deleteTrack = async (track) => {
    if (!window.confirm(`Delete "${track.name}" and ALL its tasks? This cannot be undone.`)) return;
    try {
      await api.delete(`/admin/task-tracks/${track.id}`);
      toast.success("Track deleted");
      if (activeTrack?.id === track.id) setActiveTrack(null);
      loadTracks();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const deleteTask = async (task) => {
    if (!window.confirm(`Delete task "${task.title}"?`)) return;
    try {
      await api.delete(`/admin/tasks/${task.id}`);
      toast.success("Task deleted");
      loadTasks(activeTrack?.id);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  return (
    <div className="p-8" data-testid="admin-tasks">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader
          title="Internship Tasks"
          tag="Tracks & PDF assignments"
          subtitle="Create tracks (1 Week, 2 Week, etc.). Upload tasks per domain. Toggle Open to make tasks visible to interns on the public page."
        />
        <div className="mb-8 flex gap-2">
          <button
            onClick={() => { setEditingTrack(null); setShowTrackForm(true); }}
            data-testid="new-track-btn"
            className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200"
          >
            <Plus className="w-4 h-4" /> New Track
          </button>
        </div>
      </div>

      {showTrackForm && (
        <TrackForm
          initial={editingTrack}
          onClose={() => { setShowTrackForm(false); setEditingTrack(null); }}
          onSaved={() => { setShowTrackForm(false); setEditingTrack(null); loadTracks(); }}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
        {/* Tracks list */}
        <div className="bg-[#0A0A0A] border border-white/10">
          <div className="p-4 border-b border-white/10 font-mono-tag text-xs uppercase tracking-widest text-white/60">
            Tracks ({tracks.length})
          </div>
          {tracks.length === 0 && (
            <div className="p-6 text-center text-white/40 text-sm" data-testid="no-tracks-admin">
              No tracks yet. Create one above (e.g. &quot;1 Week&quot;, &quot;2 Week&quot;…).
            </div>
          )}
          <div className="divide-y divide-white/5">
            {tracks.map((t) => (
              <div
                key={t.id}
                data-testid={`track-row-${t.id}`}
                className={`p-4 cursor-pointer transition-colors duration-200 ${
                  activeTrack?.id === t.id ? "bg-white/5" : "hover:bg-white/5"
                }`}
                onClick={() => setActiveTrack(t)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="font-display font-bold text-sm truncate">{t.name}</div>
                    <div className="text-xs text-white/40 mt-0.5 font-mono-tag">
                      {t.duration_label || "—"}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono-tag uppercase tracking-widest px-1.5 py-0.5 ${
                      t.is_open ? "bg-green-500/20 text-green-300" : "bg-red-500/20 text-red-300"
                    }`}
                  >
                    {t.is_open ? "Open" : "Closed"}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <button
                    onClick={(e) => { e.stopPropagation(); toggleTrack(t); }}
                    data-testid={`toggle-track-${t.id}`}
                    className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium transition-colors duration-200 ${
                      t.is_open
                        ? "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                        : "bg-green-500/20 text-green-300 hover:bg-green-500/30"
                    }`}
                  >
                    {t.is_open ? (<><Lock className="w-3 h-3" /> Close</>) : (<><Unlock className="w-3 h-3" /> Open</>)}
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setEditingTrack(t); setShowTrackForm(true); }}
                    data-testid={`edit-track-${t.id}`}
                    className="px-2 py-1.5 text-xs border border-white/10 text-white/70 hover:bg-white/5"
                  >
                    Edit
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteTrack(t); }}
                    data-testid={`delete-track-${t.id}`}
                    className="px-2 py-1.5 text-xs text-white/40 hover:text-[#E53935]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tasks list */}
        <div className="bg-[#0A0A0A] border border-white/10 min-h-[400px]">
          {!activeTrack ? (
            <div className="p-12 text-center text-white/40 font-mono-tag">
              Select or create a track on the left to manage its tasks.
            </div>
          ) : (
            <div>
              <div className="p-5 border-b border-white/10 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="font-display text-2xl font-bold">{activeTrack.name}</div>
                  <div className="text-xs text-white/40 mt-1 font-mono-tag">
                    {tasks.length} task(s) · Domain-scoped · {activeTrack.is_open ? "Visible to interns" : "Hidden from public"}
                  </div>
                </div>
                <button
                  onClick={() => setShowUpload(true)}
                  data-testid="upload-task-btn"
                  className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200"
                >
                  <Upload className="w-4 h-4" /> Upload Task PDF
                </button>
              </div>

              {showUpload && (
                <UploadTaskForm
                  trackId={activeTrack.id}
                  onClose={() => setShowUpload(false)}
                  onUploaded={() => { setShowUpload(false); loadTasks(activeTrack.id); }}
                />
              )}

              {tasks.length === 0 ? (
                <div className="p-12 text-center text-white/40 text-sm" data-testid="no-tasks-admin">
                  No tasks uploaded yet for this track. Upload a PDF per domain so interns in that domain can access it.
                </div>
              ) : (
                <table className="w-full text-sm" data-testid="tasks-table">
                  <thead className="bg-white/5">
                    <tr>
                      <Th>Title</Th>
                      <Th>Domain</Th>
                      <Th>File</Th>
                      <Th>Uploaded</Th>
                      <Th></Th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((t) => (
                      <tr key={t.id} className="border-t border-white/10" data-testid={`task-row-${t.id}`}>
                        <Td className="font-medium">{t.title}</Td>
                        <Td className="text-[#E53935] font-mono-tag text-xs">{t.domain}</Td>
                        <Td>
                          <a
                            href={`${API_BASE}/admin/tasks/${t.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            data-testid={`view-task-pdf-${t.id}`}
                            className="inline-flex items-center gap-1 text-xs text-[#002FA7] hover:text-white"
                          >
                            <FileText className="w-3 h-3" /> {t.filename}
                          </a>
                          <div className="text-[10px] text-white/40 mt-0.5">
                            {(t.size_bytes / 1024).toFixed(1)} KB
                          </div>
                        </Td>
                        <Td className="text-xs text-white/40 font-mono-tag">{(t.created_at || "").slice(0, 16).replace("T", " ")}</Td>
                        <Td>
                          <button
                            onClick={() => deleteTask(t)}
                            data-testid={`delete-task-${t.id}`}
                            className="text-white/40 hover:text-[#E53935]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function TrackForm({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: initial?.name || "",
    duration_label: initial?.duration_label || initial?.name || "",
    is_open: initial?.is_open ?? false,
    open_date: initial?.open_date || "",
    close_date: initial?.close_date || "",
    description: initial?.description || "",
  });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        duration_label: form.duration_label.trim(),
        is_open: !!form.is_open,
        open_date: form.open_date || null,
        close_date: form.close_date || null,
        description: form.description || null,
      };
      if (initial) {
        await api.put(`/admin/task-tracks/${initial.id}`, payload);
        toast.success("Track updated");
      } else {
        await api.post("/admin/task-tracks", payload);
        toast.success("Track created");
      }
      onSaved();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      data-testid="track-form"
      className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl"
    >
      <div className="md:col-span-2 flex items-center justify-between">
        <div className="font-display text-xl font-bold">
          {initial ? `Edit "${initial.name}"` : "New Track"}
        </div>
        <button type="button" onClick={onClose} className="text-white/40 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="md:col-span-2 flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Track Name *</label>
        <input
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value, duration_label: form.duration_label || e.target.value })}
          data-testid="track-name"
          list="duration-suggestions"
          placeholder="e.g. 1 Week, 2 Week, 4 Week, 5 Week, Ongoing"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
        />
        <datalist id="duration-suggestions">
          {DEFAULT_DURATIONS.map((d) => <option key={d} value={d} />)}
        </datalist>
      </div>

      <DateIn label="Open Date (display only)" value={form.open_date} onChange={(v) => setForm({ ...form, open_date: v })} testid="track-open-date" />
      <DateIn label="Close Date (display only)" value={form.close_date} onChange={(v) => setForm({ ...form, close_date: v })} testid="track-close-date" />

      <div className="md:col-span-2 flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Description (optional)</label>
        <textarea
          rows={2}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          data-testid="track-description"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
        />
      </div>

      <label className="md:col-span-2 inline-flex items-center gap-2 text-sm text-white/70 cursor-pointer">
        <input
          type="checkbox"
          checked={form.is_open}
          onChange={(e) => setForm({ ...form, is_open: e.target.checked })}
          data-testid="track-is-open"
          className="w-4 h-4 accent-[#002FA7]"
        />
        Open this track immediately (interns can see it on /tasks)
      </label>

      <div className="md:col-span-2 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          data-testid="track-save-btn"
          className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
        >
          <Save className="w-4 h-4" /> {busy ? "Saving…" : "Save Track"}
        </button>
        <button type="button" onClick={onClose} className="border border-white/10 px-5 py-2.5 text-sm">Cancel</button>
      </div>
    </form>
  );
}

function UploadTaskForm({ trackId, onClose, onUploaded }) {
  const [domain, setDomain] = useState(ALL_DOMAINS[0]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();

  const submit = async (e) => {
    e.preventDefault();
    if (!file) { toast.error("Choose a PDF file"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("track_id", trackId);
      fd.append("domain", domain);
      fd.append("title", title);
      if (description) fd.append("description", description);
      fd.append("pdf", file);
      await api.post("/admin/tasks", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success("Task uploaded");
      onUploaded();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      data-testid="upload-task-form"
      className="bg-white/5 border-b border-white/10 p-5 grid grid-cols-1 md:grid-cols-2 gap-4"
    >
      <div className="flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Domain *</label>
        <select
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          data-testid="upload-task-domain"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm"
        >
          {INTERNSHIP_GROUPS.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.domains.map((d) => <option key={d} value={d}>{d}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Task Title *</label>
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          data-testid="upload-task-title"
          placeholder="e.g. Week 1 — Landing Page Build"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
        />
      </div>
      <div className="md:col-span-2 flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Description (optional)</label>
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          data-testid="upload-task-description"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
        />
      </div>
      <div className="md:col-span-2 flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Task PDF * (max 15 MB)</label>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          data-testid="upload-task-file"
          className="text-sm text-white/70 file:bg-[#002FA7] file:text-white file:border-0 file:px-4 file:py-2 file:text-xs file:mr-3 file:cursor-pointer cursor-pointer"
        />
        {file && (
          <div className="text-xs text-white/40 mt-1 font-mono-tag">
            {file.name} · {(file.size / 1024).toFixed(1)} KB
          </div>
        )}
      </div>
      <div className="md:col-span-2 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          data-testid="upload-task-submit"
          className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
        >
          <Upload className="w-4 h-4" /> {busy ? "Uploading…" : "Upload Task"}
        </button>
        <button type="button" onClick={onClose} className="border border-white/10 px-5 py-2.5 text-sm">Cancel</button>
      </div>
    </form>
  );
}

const Th = ({ children }) => <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;

function DateIn({ label, value, onChange, testid }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input
        type="date"
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
      />
    </div>
  );
}
