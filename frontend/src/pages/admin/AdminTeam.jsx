import { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import SelectionExportBar from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "role", label: "Role" },
  { key: "bio", label: "Bio" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "order", label: "Order" },
];

const EMPTY = { name: "", role: "", bio: "", avatar: "", linkedin: "", order: 0 };

export default function AdminTeam() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = () => api.get("/team").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/admin/team", { ...form, order: Number(form.order) });
      toast.success("Added");
      setOpen(false);
      setForm(EMPTY);
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Delete?")) return;
    await api.delete(`/admin/team/${id}`);
    load();
  };

  return (
    <div className="p-8" data-testid="admin-team">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader title="Team" tag="People" subtitle="Public team members shown on the About page." />
        <div className="mb-8 flex items-center gap-2">
          <button type="button" onClick={() => (sel.count === rows.length ? sel.clear() : sel.toggleAll())}
            data-testid="team-select-all"
            className="text-xs font-mono-tag border border-white/10 px-3 py-2 hover:bg-white/10">
            {sel.count === rows.length && rows.length > 0 ? "Unselect all" : "Select all"}
          </button>
          <SelectionExportBar sel={sel} columns={COLUMNS} filename="team" elementRef={tableRef} testid="team-export" />
          <button data-testid="team-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">
            <Plus className="w-4 h-4" /> New
          </button>
        </div>
      </div>

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="team-form">
          <In label="Name *" required value={form.name} onChange={(v) => setForm({ ...form, name: v })} testid="team-name" />
          <In label="Role *" required value={form.role} onChange={(v) => setForm({ ...form, role: v })} testid="team-role" />
          <In label="Avatar URL" value={form.avatar} onChange={(v) => setForm({ ...form, avatar: v })} testid="team-avatar" />
          <In label="LinkedIn URL" value={form.linkedin} onChange={(v) => setForm({ ...form, linkedin: v })} testid="team-linkedin" />
          <In label="Order" type="number" value={form.order} onChange={(v) => setForm({ ...form, order: v })} testid="team-order" />
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Bio</label>
            <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} data-testid="team-bio" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm" />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="team-submit" className="bg-[#002FA7] px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Add</button>
            <button type="button" onClick={() => setOpen(false)} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div ref={tableRef} className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/5">
        {rows.length === 0 && <div className="bg-[#0A0A0A] p-6 text-center text-white/40 font-mono-tag md:col-span-4">No team members yet.</div>}
        {rows.map((m) => (
          <div key={m.id}
            className={`bg-[#0A0A0A] p-4 flex flex-col relative ${sel.has(m.id) ? "ring-2 ring-[#FFD43B]" : ""}`}
            data-testid={`team-card-${m.id}`}
          >
            <input
              type="checkbox"
              checked={sel.has(m.id)}
              onChange={() => sel.toggle(m.id)}
              data-testid={`team-select-${m.id}`}
              className="absolute top-2 left-2 z-10 accent-[#FFD43B] cursor-pointer w-4 h-4"
              aria-label={`Select ${m.name}`}
            />
            {m.avatar && <img src={m.avatar} alt={m.name} className="w-20 h-20 object-cover" />}
            <div className="font-display font-bold mt-3">{m.name}</div>
            <div className="text-xs text-white/40 font-mono-tag">{m.role}</div>
            <button data-testid={`team-delete-${m.id}`} onClick={() => del(m.id)} className="text-white/40 hover:text-[#E53935] mt-3 self-start"><Trash2 className="w-4 h-4" /></button>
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
