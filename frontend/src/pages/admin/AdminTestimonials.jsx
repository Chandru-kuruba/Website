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
  { key: "company", label: "Company" },
  { key: "rating", label: "Rating" },
  { key: "quote", label: "Quote" },
  { key: "created_at", label: "Created" },
];

const EMPTY = { name: "", role: "", company: "", quote: "", rating: 5, avatar: "" };

export default function AdminTestimonials() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = () => api.get("/testimonials").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/admin/testimonials", { ...form, rating: Number(form.rating) });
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
    await api.delete(`/admin/testimonials/${id}`);
    load();
  };

  return (
    <div className="p-8" data-testid="admin-testimonials">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader title="Testimonials" tag="Social Proof" subtitle="Client quotes shown across the public site." />
        <div className="mb-8 flex items-center gap-2">
          <button type="button" onClick={() => (sel.count === rows.length ? sel.clear() : sel.toggleAll())}
            data-testid="testi-select-all"
            className="text-xs font-mono-tag border border-white/10 px-3 py-2 hover:bg-white/10">
            {sel.count === rows.length && rows.length > 0 ? "Unselect all" : "Select all"}
          </button>
          <SelectionExportBar sel={sel} columns={COLUMNS} filename="testimonials" elementRef={tableRef} testid="testi-export" />
          <button data-testid="testi-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">
            <Plus className="w-4 h-4" /> New
          </button>
        </div>
      </div>

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="testi-form">
          <In label="Name *" required value={form.name} onChange={(v) => setForm({ ...form, name: v })} testid="testi-name" />
          <In label="Role" value={form.role} onChange={(v) => setForm({ ...form, role: v })} testid="testi-role" />
          <In label="Company" value={form.company} onChange={(v) => setForm({ ...form, company: v })} testid="testi-company" />
          <In label="Rating (1-5)" type="number" value={form.rating} onChange={(v) => setForm({ ...form, rating: v })} testid="testi-rating" />
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Quote *</label>
            <textarea required rows={3} value={form.quote} onChange={(e) => setForm({ ...form, quote: e.target.value })} data-testid="testi-quote" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm" />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="testi-submit" className="bg-[#002FA7] px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Add</button>
            <button type="button" onClick={() => setOpen(false)} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div ref={tableRef} className="grid grid-cols-1 md:grid-cols-3 gap-px bg-white/5">
        {rows.length === 0 && <div className="bg-[#0A0A0A] p-6 text-center text-white/40 font-mono-tag md:col-span-3">No testimonials yet.</div>}
        {rows.map((t) => (
          <div key={t.id}
            className={`bg-[#0A0A0A] p-5 relative ${sel.has(t.id) ? "ring-2 ring-[#FFD43B]" : ""}`}
            data-testid={`testi-card-${t.id}`}
          >
            <input
              type="checkbox"
              checked={sel.has(t.id)}
              onChange={() => sel.toggle(t.id)}
              data-testid={`testi-select-${t.id}`}
              className="absolute top-2 left-2 z-10 accent-[#FFD43B] cursor-pointer w-4 h-4"
              aria-label={`Select ${t.name}`}
            />
            <div className="text-[#E53935] mb-3">{"★".repeat(t.rating)}</div>
            <p className="text-sm text-white/80">"{t.quote}"</p>
            <div className="mt-4 pt-3 border-t border-white/10 flex justify-between items-center">
              <div>
                <div className="font-display font-bold">{t.name}</div>
                <div className="text-xs text-white/40 font-mono-tag">{t.role} · {t.company}</div>
              </div>
              <button data-testid={`testi-delete-${t.id}`} onClick={() => del(t.id)} className="text-white/40 hover:text-[#E53935]"><Trash2 className="w-4 h-4" /></button>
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
