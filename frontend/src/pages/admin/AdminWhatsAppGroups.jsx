import { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Trash2, Plus, ExternalLink, Search } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { INTERNSHIP_GROUPS } from "../../lib/constants";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const COLUMNS = [
  { key: "domain", label: "Domain" },
  { key: "group_link", label: "Group Link" },
  { key: "note", label: "Note" },
  { key: "created_at", label: "Created" },
];

const ALL_DOMAINS = INTERNSHIP_GROUPS.flatMap((g) => g.domains);

export default function AdminWhatsAppGroups() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ domain: ALL_DOMAINS[0], group_link: "", note: "" });
  const [filter, setFilter] = useState("");
  const tableRef = useRef(null);

  const load = async () => {
    try {
      const { data } = await api.get("/admin/whatsapp-groups");
      setRows(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/admin/whatsapp-groups", form);
      toast.success("Group link saved");
      setOpen(false);
      setForm({ domain: ALL_DOMAINS[0], group_link: "", note: "" });
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Remove this WhatsApp group?")) return;
    await api.delete(`/admin/whatsapp-groups/${id}`);
    load();
  };

  // Identify domains that don't have a group link yet
  const covered = new Set(rows.map((r) => r.domain));
  const uncovered = ALL_DOMAINS.filter((d) => !covered.has(d));

  const visible = filter
    ? rows.filter((r) => (r.domain + (r.note || "") + r.group_link).toLowerCase().includes(filter.toLowerCase()))
    : rows;
  const sel = useRowSelection(visible);

  return (
    <div className="p-8" data-testid="admin-whatsapp">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader title="WhatsApp Groups" tag="Per-domain links" subtitle="Each domain gets its own WhatsApp group. The link is auto-included in the application confirmation email." />
        <div className="mb-8 flex items-center gap-2">
          <SelectionExportBar sel={sel} columns={COLUMNS} filename="whatsapp_groups" elementRef={tableRef} testid="wa-export" />
          <button data-testid="wa-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#25D366] text-white px-4 py-2 text-sm hover:bg-[#1da851] transition-colors duration-200">
            <Plus className="w-4 h-4" /> New
          </button>
        </div>
      </div>

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="wa-form">
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Internship Domain *</label>
            <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} data-testid="wa-domain" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm">
              {INTERNSHIP_GROUPS.map((g) => (
                <optgroup key={g.title} label={g.title}>
                  {g.domains.map((d) => <option key={d} value={d}>{d}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <In label="WhatsApp Group Link *" required value={form.group_link} onChange={(v) => setForm({ ...form, group_link: v })} testid="wa-link" placeholder="https://chat.whatsapp.com/..." />
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Internal note (optional)</label>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} data-testid="wa-note" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]" />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="wa-submit" className="bg-[#25D366] text-white px-5 py-2 text-sm hover:bg-[#1da851] transition-colors duration-200">Save Group</button>
            <button type="button" onClick={() => setOpen(false)} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div ref={tableRef} className="lg:col-span-2 bg-[#0A0A0A] border border-white/10 overflow-x-auto">
          <div className="p-4 border-b border-white/10 flex items-center gap-3">
            <Search className="w-4 h-4 text-white/40" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search by domain or note"
              data-testid="wa-filter"
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
            <span className="text-xs font-mono-tag text-white/40">{rows.length} of {ALL_DOMAINS.length} domains</span>
          </div>
          <table className="w-full text-sm" data-testid="wa-table">
            <thead className="bg-white/5">
              <tr>
                <Th className="w-10"><SelectAllCheckbox sel={sel} testid="wa-select-all" /></Th>
                <Th>Domain</Th><Th>Link</Th><Th>Note</Th><Th>Created</Th><Th></Th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-white/40 font-mono-tag">No groups yet — add one above.</td></tr>}
              {visible.map((g) => (
                <tr key={g.id} className={`border-t border-white/10 ${sel.has(g.id) ? "bg-[#FFD43B]/[0.06]" : ""}`} data-testid={`wa-row-${g.id}`}>
                  <Td><RowCheckbox sel={sel} id={g.id} testid={`wa-select-${g.id}`} /></Td>
                  <Td className="font-medium">{g.domain}</Td>
                  <Td>
                    <a href={g.group_link} target="_blank" rel="noreferrer" className="text-[#25D366] hover:text-[#1da851] text-xs font-mono-tag inline-flex items-center gap-1 break-all">
                      {g.group_link.slice(0, 50)}{g.group_link.length > 50 ? "…" : ""}
                      <ExternalLink className="w-3 h-3 flex-shrink-0" />
                    </a>
                  </Td>
                  <Td className="text-xs text-white/60">{g.note || "-"}</Td>
                  <Td className="text-xs font-mono-tag text-white/40">{(g.created_at || "").slice(0, 10)}</Td>
                  <Td><button data-testid={`wa-delete-${g.id}`} onClick={() => del(g.id)} className="text-white/40 hover:text-[#E53935]"><Trash2 className="w-4 h-4" /></button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#E53935] mb-3">/ Domains without a group</div>
          <p className="text-xs text-white/40 mb-4">Applicants in these domains won't receive a WhatsApp link in their email.</p>
          {uncovered.length === 0 ? (
            <div className="text-sm text-green-400" data-testid="wa-all-covered">All domains have group links ✓</div>
          ) : (
            <ul className="space-y-1 text-xs font-mono-tag max-h-[480px] overflow-y-auto">
              {uncovered.map((d) => (
                <li key={d} className="text-white/60 border-b border-white/5 py-1.5">{d}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

const Th = ({ children, className = "" }) => <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap ${className}`}>{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
function In({ label, type = "text", value, onChange, testid, required, placeholder }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input type={type} required={required} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid} placeholder={placeholder} className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]" />
    </div>
  );
}
