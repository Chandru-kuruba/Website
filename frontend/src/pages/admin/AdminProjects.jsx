import { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { INDUSTRIES } from "../../lib/constants";
import SelectionExportBar from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "industry", label: "Industry" },
  { key: "url", label: "Live URL" },
  { key: "description", label: "Description" },
  { key: "technologies", label: "Technologies", value: (r) => (Array.isArray(r.technologies) ? r.technologies.join(", ") : r.technologies || "") },
  { key: "features", label: "Features", value: (r) => (Array.isArray(r.features) ? r.features.join(", ") : r.features || "") },
  { key: "views", label: "Views" },
  { key: "clicks", label: "Clicks" },
  { key: "is_published", label: "Published" },
];

const EMPTY = { name: "", industry: INDUSTRIES[0], url: "", thumbnail: "", screenshots: [], description: "", features: [], technologies: [], is_published: true };

export default function AdminProjects() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = () => api.get("/projects").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const csv = (v) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        features: typeof form.features === "string" ? csv(form.features) : form.features,
        technologies: typeof form.technologies === "string" ? csv(form.technologies) : form.technologies,
        screenshots: typeof form.screenshots === "string" ? csv(form.screenshots) : form.screenshots,
      };
      await api.post("/admin/projects", payload);
      toast.success("Project created");
      setOpen(false);
      setForm(EMPTY);
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Delete project?")) return;
    await api.delete(`/admin/projects/${id}`);
    load();
  };

  return (
    <div className="p-8" data-testid="admin-projects">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader title="Projects" tag="Showcase" subtitle="Live websites built for clients — visible on the public projects page." />
        <div className="mb-8 flex items-center gap-2">
          <button
            type="button"
            onClick={() => (sel.count === rows.length ? sel.clear() : sel.toggleAll())}
            data-testid="proj-select-all"
            className="text-xs font-mono-tag border border-white/10 px-3 py-2 hover:bg-white/10"
          >
            {sel.count === rows.length && rows.length > 0 ? "Unselect all" : "Select all"}
          </button>
          <SelectionExportBar sel={sel} columns={COLUMNS} filename="projects" elementRef={tableRef} testid="proj-export" />
          <button data-testid="proj-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">
            <Plus className="w-4 h-4" /> New
          </button>
        </div>
      </div>

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="proj-form">
          <In label="Name *" required value={form.name} onChange={(v) => setForm({ ...form, name: v })} testid="proj-name" />
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Industry *</label>
            <select value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} data-testid="proj-industry" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm">
              {INDUSTRIES.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <In label="Live URL *" required value={form.url} onChange={(v) => setForm({ ...form, url: v })} testid="proj-url" />
          <In label="Thumbnail URL" value={form.thumbnail} onChange={(v) => setForm({ ...form, thumbnail: v })} testid="proj-thumb" />
          <In label="Screenshots (comma URLs)" value={form.screenshots} onChange={(v) => setForm({ ...form, screenshots: v })} testid="proj-screens" />
          <In label="Features (comma)" value={form.features} onChange={(v) => setForm({ ...form, features: v })} testid="proj-features" />
          <In label="Technologies (comma)" value={form.technologies} onChange={(v) => setForm({ ...form, technologies: v })} testid="proj-tech" />
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Description *</label>
            <textarea required rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} data-testid="proj-desc" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm" />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="proj-submit" className="bg-[#002FA7] px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Create</button>
            <button type="button" onClick={() => setOpen(false)} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div ref={tableRef} className="grid grid-cols-1 md:grid-cols-3 gap-px bg-white/5" data-testid="proj-grid">
        {rows.length === 0 && <div className="bg-[#0A0A0A] p-6 text-center text-white/40 font-mono-tag md:col-span-3">No projects yet.</div>}
        {rows.map((p) => (
          <div key={p.id}
            className={`bg-[#0A0A0A] p-4 group relative ${sel.has(p.id) ? "ring-2 ring-[#FFD43B]" : ""}`}
            data-testid={`proj-card-${p.id}`}
          >
            <input
              type="checkbox"
              checked={sel.has(p.id)}
              onChange={() => sel.toggle(p.id)}
              data-testid={`proj-select-${p.id}`}
              className="absolute top-2 left-2 z-10 accent-[#FFD43B] cursor-pointer w-4 h-4"
              aria-label={`Select ${p.name}`}
            />
            {p.thumbnail && <img src={p.thumbnail} alt={p.name} className="w-full aspect-[4/3] object-cover" />}
            <div className="mt-3 flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono-tag text-white/40">{p.industry}</div>
                <div className="font-display font-bold mt-1">{p.name}</div>
                <div className="text-xs text-white/40 mt-1 font-mono-tag">{p.views || 0} views · {p.clicks || 0} clicks</div>
              </div>
              <button data-testid={`proj-delete-${p.id}`} onClick={() => del(p.id)} className="text-white/40 hover:text-[#E53935]"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function In({ label, type = "text", value, onChange, testid, required }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input type={type} required={required} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid} className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]" />
    </div>
  );
}
