import { useEffect, useRef, useState } from "react";
import { api, API_BASE, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import {
  Plus, Trash2, Upload, FileText, Lock, Unlock, Save, X,
  CheckCircle2, Search, AlertCircle, Calendar, Eye, EyeOff,
} from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { INTERNSHIP_GROUPS } from "../../lib/constants";

const ALL_DOMAINS = INTERNSHIP_GROUPS.flatMap((g) => g.domains);

const DURATION_PRESETS = [4, 6, 8, 10, 12];

export default function AdminTasks() {
  const [configs, setConfigs] = useState([]);          // [{domain, duration_weeks, is_open, ...}]
  const [tasksByDomain, setTasksByDomain] = useState({}); // domain → tasks[]
  const [activeDomain, setActiveDomain] = useState(null);
  const [search, setSearch] = useState("");
  const [showAddDomain, setShowAddDomain] = useState(false);

  const loadAll = async () => {
    try {
      const [{ data: cfgs }, { data: ts }] = await Promise.all([
        api.get("/admin/domain-configs"),
        api.get("/admin/tasks"),
      ]);
      setConfigs(cfgs);
      const map = {};
      for (const t of ts) (map[t.domain] = map[t.domain] || []).push(t);
      setTasksByDomain(map);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { loadAll(); }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const activeConfig = configs.find((c) => c.domain === activeDomain) || null;
  const activeTasks = tasksByDomain[activeDomain] || [];

  const filteredConfigs = search
    ? configs.filter((c) => c.domain.toLowerCase().includes(search.toLowerCase()))
    : configs;

  const toggleDomain = async (cfg) => {
    try {
      await api.put(`/admin/domain-configs/${encodeURIComponent(cfg.domain)}`, {
        duration_weeks: cfg.duration_weeks,
        is_open: !cfg.is_open,
        open_date: cfg.open_date,
        close_date: cfg.close_date,
        description: cfg.description,
      });
      toast.success(cfg.is_open ? "Domain CLOSED" : "Domain OPENED");
      loadAll();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const removeDomain = async (cfg) => {
    if (!window.confirm(`Remove configuration for "${cfg.domain}"? (Tasks will remain, just hidden.)`)) return;
    await api.delete(`/admin/domain-configs/${encodeURIComponent(cfg.domain)}`);
    if (activeDomain === cfg.domain) setActiveDomain(null);
    loadAll();
  };

  return (
    <div className="p-8" data-testid="admin-tasks">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader
          title="Internship Tasks"
          tag="Domain × Week tasks"
          subtitle="Set each domain's internship duration (e.g. 4 weeks, 6 weeks), then upload one PDF per week. Interns unlock by Offer Letter ID and see only their domain's tasks."
        />
        <div className="mb-8">
          <button
            onClick={() => setShowAddDomain(true)}
            data-testid="configure-domain-btn"
            className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200"
          >
            <Plus className="w-4 h-4" /> Configure Domain
          </button>
        </div>
      </div>

      {showAddDomain && (
        <DomainConfigForm
          configs={configs}
          onClose={() => setShowAddDomain(false)}
          onSaved={(domain) => { setShowAddDomain(false); loadAll(); setActiveDomain(domain); }}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
        {/* LEFT: domains list */}
        <div className="bg-[#0A0A0A] border border-white/10 self-start">
          <div className="p-3 border-b border-white/10 flex items-center gap-2">
            <Search className="w-4 h-4 text-white/40" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search domains…"
              data-testid="domain-search-admin"
              className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-white/30"
            />
          </div>
          <div className="px-3 py-2 text-xs font-mono-tag text-white/40 border-b border-white/5">
            Configured domains ({configs.length})
          </div>
          {filteredConfigs.length === 0 ? (
            <div className="p-6 text-center text-white/40 text-sm" data-testid="no-configs">
              No domains configured. Click&nbsp;
              <span className="text-[#E53935]">Configure Domain</span> to start.
            </div>
          ) : (
            <div className="divide-y divide-white/5 max-h-[700px] overflow-y-auto">
              {filteredConfigs.map((c) => {
                const count = (tasksByDomain[c.domain] || []).length;
                const isActive = activeDomain === c.domain;
                return (
                  <div
                    key={c.domain}
                    data-testid={`config-row-${c.domain.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
                    className={`p-4 cursor-pointer transition-colors duration-200 ${
                      isActive ? "bg-white/5" : "hover:bg-white/5"
                    }`}
                    onClick={() => setActiveDomain(c.domain)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="font-display font-bold text-sm truncate">{c.domain}</div>
                        <div className="text-[10px] text-white/40 mt-0.5 font-mono-tag uppercase tracking-widest">
                          {c.duration_weeks}-week · {count}/{c.duration_weeks} uploaded
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono-tag uppercase tracking-widest px-1.5 py-0.5 ${
                          c.is_open ? "bg-green-500/20 text-green-300" : "bg-red-500/20 text-red-300"
                        }`}
                      >
                        {c.is_open ? "Open" : "Closed"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-3">
                      <button
                        onClick={(e) => { e.stopPropagation(); toggleDomain(c); }}
                        data-testid={`toggle-${c.domain.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
                        className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium transition-colors duration-200 ${
                          c.is_open
                            ? "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                            : "bg-green-500/20 text-green-300 hover:bg-green-500/30"
                        }`}
                      >
                        {c.is_open ? (<><Lock className="w-3 h-3" /> Close</>) : (<><Unlock className="w-3 h-3" /> Open</>)}
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); removeDomain(c); }}
                        title="Remove config"
                        className="px-2 py-1.5 text-xs text-white/40 hover:text-[#E53935]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: weeks grid for active domain */}
        <div className="bg-[#0A0A0A] border border-white/10 min-h-[400px]">
          {!activeConfig ? (
            <div className="p-12 text-center text-white/40 font-mono-tag">
              Pick a domain on the left, or click <b className="text-white/70">Configure Domain</b> to add one.
            </div>
          ) : (
            <DomainPanel
              config={activeConfig}
              tasks={activeTasks}
              onChanged={loadAll}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function DomainPanel({ config, tasks, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [uploadWeek, setUploadWeek] = useState(null);

  const tasksByWeek = {};
  for (const t of tasks) tasksByWeek[t.week_number] = t;
  const weeks = Array.from({ length: config.duration_weeks }, (_, i) => ({
    week: i + 1,
    task: tasksByWeek[i + 1] || null,
  }));

  const deleteTask = async (task) => {
    if (!window.confirm(`Delete Week ${task.week_number} task "${task.title}"?`)) return;
    await api.delete(`/admin/tasks/${task.id}`);
    toast.success("Task deleted");
    onChanged();
  };

  const toggleTaskOpen = async (task) => {
    try {
      await api.put(`/admin/tasks/${task.id}/visibility`, { is_open: !task.is_open });
      toast.success(task.is_open ? "Task closed (hidden from interns)" : "Task is now LIVE — interns notified");
      onChanged();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const scheduleTask = async (task, isoDatetime) => {
    try {
      await api.put(`/admin/tasks/${task.id}/visibility`, { scheduled_open_at: isoDatetime || "" });
      toast.success(isoDatetime ? "Task scheduled to auto-open" : "Schedule cleared");
      onChanged();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  return (
    <div data-testid="domain-panel">
      <div className="p-5 border-b border-white/10 flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="font-display text-2xl font-bold">{config.domain}</div>
          <div className="text-xs text-white/40 mt-1 font-mono-tag uppercase tracking-widest">
            {config.duration_weeks}-week internship ·{" "}
            <span className={config.is_open ? "text-green-300" : "text-red-300"}>
              {config.is_open ? "OPEN — interns can see this" : "CLOSED — hidden from public"}
            </span>
          </div>
          {config.description && (
            <p className="text-sm text-white/60 mt-2 max-w-2xl">{config.description}</p>
          )}
        </div>
        <button
          onClick={() => setEditing(true)}
          data-testid="edit-domain-config"
          className="border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5"
        >
          Edit duration & dates
        </button>
      </div>

      {editing && (
        <DomainConfigForm
          configs={[]}
          initial={config}
          inline
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); onChanged(); }}
        />
      )}

      <div className="p-5">
        <div className="font-mono-tag text-xs uppercase tracking-widest text-white/40 mb-3">
          / {config.duration_weeks} weeks · {tasks.length} uploaded
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {weeks.map(({ week, task }) => (
            <div
              key={week}
              data-testid={`week-card-${week}`}
              className={`border p-4 transition-colors duration-200 ${
                task ? "border-green-500/30 bg-green-500/5" : "border-white/10 bg-white/[0.02]"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div
                    className={`w-10 h-10 flex items-center justify-center font-display font-bold text-sm ${
                      task ? "bg-green-500 text-white" : "bg-white/10 text-white/60"
                    }`}
                  >
                    W{String(week).padStart(2, "0")}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-display font-bold text-sm">Week {week}</div>
                    {task ? (
                      <>
                        <div className="text-xs text-white/80 mt-1 truncate">{task.title}</div>
                        <a
                          href={`${API_BASE}/admin/tasks/${task.id}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-[#FFD43B] font-mono-tag mt-1 inline-flex items-center gap-1 hover:underline"
                          data-testid={`view-week-pdf-${week}`}
                        >
                          <FileText className="w-3 h-3" /> {task.filename} ({(task.size_bytes / 1024).toFixed(0)} KB)
                        </a>
                      </>
                    ) : (
                      <div className="text-xs text-white/40 mt-1 font-mono-tag inline-flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> not uploaded
                      </div>
                    )}
                  </div>
                </div>
                {task ? <CheckCircle2 className="w-5 h-5 text-green-400 shrink-0" /> : null}
              </div>

              <div className="flex items-center gap-2 mt-3">
                <button
                  onClick={() => setUploadWeek(week)}
                  data-testid={`upload-week-${week}`}
                  className="flex-1 inline-flex items-center justify-center gap-1 bg-[#002FA7] text-white px-3 py-1.5 text-xs font-medium hover:bg-[#001F75] transition-colors duration-200"
                >
                  <Upload className="w-3 h-3" /> {task ? "Replace PDF" : "Upload PDF"}
                </button>
                {task && (
                  <button
                    onClick={() => deleteTask(task)}
                    data-testid={`delete-week-${week}`}
                    className="px-2 py-1.5 text-xs text-white/40 hover:text-[#E53935] border border-white/10"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {task && (
                <TaskVisibilityRow
                  task={task}
                  week={week}
                  onToggle={() => toggleTaskOpen(task)}
                  onSchedule={(iso) => scheduleTask(task, iso)}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {uploadWeek !== null && (
        <UploadModal
          domain={config.domain}
          week={uploadWeek}
          existing={tasksByWeek[uploadWeek]}
          onClose={() => setUploadWeek(null)}
          onUploaded={() => { setUploadWeek(null); onChanged(); }}
        />
      )}
    </div>
  );
}

function TaskVisibilityRow({ task, week, onToggle, onSchedule }) {
  const sched = task.scheduled_open_at || "";
  // <input type="datetime-local"> wants "YYYY-MM-DDTHH:MM"
  const localValue = sched ? sched.slice(0, 16) : "";

  const isLive = !!task.is_open;
  const status = isLive
    ? { label: "LIVE", cls: "bg-green-500/20 text-green-300 border-green-500/30", Icon: Eye }
    : sched
      ? { label: "SCHEDULED", cls: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30", Icon: Calendar }
      : { label: "HIDDEN", cls: "bg-white/10 text-white/60 border-white/10", Icon: EyeOff };

  return (
    <div className="mt-3 border-t border-white/10 pt-3" data-testid={`task-visibility-${week}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className={`inline-flex items-center gap-1.5 border px-2 py-1 text-[10px] font-mono-tag uppercase tracking-widest ${status.cls}`}>
          <status.Icon className="w-3 h-3" /> {status.label}
        </span>
        <button
          onClick={onToggle}
          data-testid={`toggle-task-open-${week}`}
          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors duration-200 ${
            isLive ? "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                  : "bg-green-500/20 text-green-300 hover:bg-green-500/30"
          }`}
        >
          {isLive ? (<><Lock className="w-3 h-3" /> Close</>) : (<><Unlock className="w-3 h-3" /> Open now</>)}
        </button>
      </div>
      <div className="mt-2 grid grid-cols-[1fr_auto] gap-2 items-center">
        <input
          type="datetime-local"
          defaultValue={localValue}
          data-testid={`schedule-open-${week}`}
          className="bg-[#0A0A0A] border border-white/10 px-2 py-1 text-[11px] text-white/80 focus:outline-none focus:border-[#002FA7]"
          onBlur={(e) => {
            const v = e.target.value;
            // ISO with seconds + 'Z' for UTC interpretation? keep local — backend parses fromisoformat.
            const iso = v ? new Date(v).toISOString() : "";
            if (iso !== sched) onSchedule(iso);
          }}
        />
        {sched && (
          <button
            onClick={() => onSchedule("")}
            data-testid={`clear-schedule-${week}`}
            className="text-[10px] text-white/40 hover:text-white border border-white/10 px-2 py-1"
            title="Clear schedule"
          >Clear</button>
        )}
      </div>
      {sched && !isLive && (
        <div className="text-[10px] text-white/40 mt-1 font-mono-tag">
          Auto-opens at {new Date(sched).toLocaleString()}
        </div>
      )}
    </div>
  );
}

function DomainConfigForm({ configs, initial, inline, onClose, onSaved }) {
  const existingDomains = new Set(configs.map((c) => c.domain));
  const availableDomains = ALL_DOMAINS.filter((d) => !existingDomains.has(d) || d === initial?.domain);

  const [domain, setDomain] = useState(initial?.domain || availableDomains[0] || ALL_DOMAINS[0]);
  const [durationWeeks, setDurationWeeks] = useState(initial?.duration_weeks || 4);
  const [isOpen, setIsOpen] = useState(initial?.is_open ?? false);
  const [openDate, setOpenDate] = useState(initial?.open_date || "");
  const [closeDate, setCloseDate] = useState(initial?.close_date || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put(`/admin/domain-configs/${encodeURIComponent(domain)}`, {
        duration_weeks: parseInt(durationWeeks, 10),
        is_open: !!isOpen,
        open_date: openDate || null,
        close_date: closeDate || null,
        description: description || null,
      });
      toast.success(initial ? "Config updated" : `${domain} configured`);
      onSaved(domain);
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      data-testid="domain-config-form"
      className={`bg-white/5 border ${inline ? "border-t border-white/10 border-x-0 border-b-0" : "border-white/10"} p-6 grid grid-cols-1 md:grid-cols-2 gap-4 ${inline ? "" : "mb-8 max-w-5xl"}`}
    >
      <div className="md:col-span-2 flex items-center justify-between">
        <div className="font-display text-xl font-bold">
          {initial ? `Edit "${initial.domain}"` : "Configure a domain"}
        </div>
        <button type="button" onClick={onClose} className="text-white/40 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>

      {!initial && (
        <div className="flex flex-col">
          <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Domain *</label>
          <select
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            data-testid="config-domain-select"
            className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm"
          >
            {INTERNSHIP_GROUPS.map((g) => (
              <optgroup key={g.title} label={g.title}>
                {g.domains
                  .filter((d) => !existingDomains.has(d))
                  .map((d) => <option key={d} value={d}>{d}</option>)}
              </optgroup>
            ))}
          </select>
          <p className="text-[10px] text-white/40 mt-1 font-mono-tag">
            Already configured domains are hidden. To edit one, click it on the left rail.
          </p>
        </div>
      )}

      <div className="flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
          Internship duration (weeks) *
        </label>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={52}
            required
            value={durationWeeks}
            onChange={(e) => setDurationWeeks(e.target.value)}
            data-testid="config-duration-weeks"
            className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7] w-24"
          />
          <div className="flex gap-1">
            {DURATION_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDurationWeeks(d)}
                className={`text-xs px-2 py-1 font-mono-tag ${
                  parseInt(durationWeeks, 10) === d
                    ? "bg-[#002FA7] text-white"
                    : "border border-white/10 text-white/60 hover:bg-white/5"
                }`}
              >
                {d}w
              </button>
            ))}
          </div>
        </div>
      </div>

      <DateIn label="Open Date (display only)" value={openDate} onChange={setOpenDate} testid="config-open-date" />
      <DateIn label="Close Date (display only)" value={closeDate} onChange={setCloseDate} testid="config-close-date" />

      <div className="md:col-span-2 flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
          Description (optional)
        </label>
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          data-testid="config-description"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
        />
      </div>

      <label className="md:col-span-2 inline-flex items-center gap-2 text-sm text-white/70 cursor-pointer">
        <input
          type="checkbox"
          checked={isOpen}
          onChange={(e) => setIsOpen(e.target.checked)}
          data-testid="config-is-open"
          className="w-4 h-4 accent-[#002FA7]"
        />
        Open this domain immediately (interns of this domain will see their week-wise tasks)
      </label>

      <div className="md:col-span-2 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          data-testid="config-save-btn"
          className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
        >
          <Save className="w-4 h-4" /> {busy ? "Saving…" : "Save Configuration"}
        </button>
        <button type="button" onClick={onClose} className="border border-white/10 px-5 py-2.5 text-sm">Cancel</button>
      </div>
    </form>
  );
}

function UploadModal({ domain, week, existing, onClose, onUploaded }) {
  const [title, setTitle] = useState(existing?.title || `Week ${week} — `);
  const [description, setDescription] = useState(existing?.description || "");
  const [file, setFile] = useState(null);
  const [openMode, setOpenMode] = useState(existing?.scheduled_open_at ? "schedule" : (existing?.is_open === false ? "draft" : "now"));
  const [scheduleAt, setScheduleAt] = useState(existing?.scheduled_open_at ? existing.scheduled_open_at.slice(0, 16) : "");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();

  const submit = async (e) => {
    e.preventDefault();
    if (!file) { toast.error("Please choose a PDF file."); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("domain", domain);
      fd.append("week_number", String(week));
      fd.append("title", title);
      if (description) fd.append("description", description);
      fd.append("pdf", file);
      fd.append("is_open", openMode === "now" ? "true" : "false");
      if (openMode === "schedule" && scheduleAt) {
        fd.append("scheduled_open_at", new Date(scheduleAt).toISOString());
      }
      await api.post("/admin/tasks", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(`Week ${week} task uploaded for ${domain}`);
      onUploaded();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-6"
      onClick={onClose}
      data-testid="upload-modal"
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#0A0A0A] border border-white/10 p-6 w-full max-w-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="font-display text-xl font-bold">
              {existing ? "Replace" : "Upload"} Week {week} Task
            </div>
            <div className="text-xs text-white/40 mt-1 font-mono-tag">
              Domain: <span className="text-[#FFD43B]">{domain}</span>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-white/40 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="upload-task-title"
              placeholder={`Week ${week} — Build a landing page`}
              className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
              Description (optional)
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              data-testid="upload-task-description"
              className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
            />
          </div>
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
              Task PDF * (max 15 MB)
            </label>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              required
              data-testid="upload-task-file"
              className="text-sm text-white/70 file:bg-[#002FA7] file:text-white file:border-0 file:px-4 file:py-2 file:text-xs file:mr-3 file:cursor-pointer cursor-pointer"
            />
            {file && (
              <div className="text-xs text-white/40 mt-1 font-mono-tag">
                {file.name} · {(file.size / 1024).toFixed(1)} KB
              </div>
            )}
            {existing && !file && (
              <div className="text-xs text-yellow-300 mt-1">
                Uploading a new PDF will replace the existing one for this week.
              </div>
            )}
          </div>

          <div className="border border-white/10 p-3 space-y-2">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 block">
              Visibility
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { v: "now", label: "Open now", hint: "Interns notified immediately" },
                { v: "schedule", label: "Schedule", hint: "Auto-opens at a date/time" },
                { v: "draft", label: "Keep hidden", hint: "Open later from the card" },
              ].map((m) => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setOpenMode(m.v)}
                  data-testid={`upload-mode-${m.v}`}
                  className={`px-3 py-2 text-xs border text-left ${
                    openMode === m.v
                      ? "bg-[#002FA7] border-[#002FA7] text-white"
                      : "bg-[#0A0A0A] border-white/10 text-white/70 hover:bg-white/5"
                  }`}
                >
                  <div className="font-bold">{m.label}</div>
                  <div className="text-[10px] opacity-70 mt-0.5">{m.hint}</div>
                </button>
              ))}
            </div>
            {openMode === "schedule" && (
              <div className="mt-2">
                <label className="text-[10px] font-mono-tag uppercase tracking-widest text-white/40 block mb-1">
                  Open at *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduleAt}
                  onChange={(e) => setScheduleAt(e.target.value)}
                  data-testid="upload-schedule-at"
                  className="bg-[#0A0A0A] border border-white/10 px-3 py-2 text-sm focus:outline-none focus:border-[#002FA7]"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-2 mt-5">
          <button
            type="submit"
            disabled={busy}
            data-testid="upload-task-submit"
            className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
          >
            <Upload className="w-4 h-4" /> {busy ? "Uploading…" : `Upload Week ${week}`}
          </button>
          <button type="button" onClick={onClose} className="border border-white/10 px-5 py-2.5 text-sm">Cancel</button>
        </div>
      </form>
    </div>
  );
}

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
