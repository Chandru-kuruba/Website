import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const STATUSES = ["new", "contacted", "qualified", "won", "lost"];
const STATUS_COLORS = {
  new: "bg-blue-500/20 text-blue-300",
  contacted: "bg-yellow-500/20 text-yellow-300",
  qualified: "bg-purple-500/20 text-purple-300",
  won: "bg-green-500/20 text-green-300",
  lost: "bg-red-500/20 text-red-300",
};

const EXPORT_COLUMNS = [
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "company", label: "Company" },
  { key: "country", label: "Country" },
  { key: "industry", label: "Industry" },
  { key: "form_type", label: "Type" },
  { key: "status", label: "Status" },
  { key: "message", label: "Message" },
  { key: "created_at", label: "Created" },
];

export default function AdminLeads() {
  const [leads, setLeads] = useState([]);
  const [filter, setFilter] = useState("");
  const tableRef = useRef(null);
  const sel = useRowSelection(leads);

  const load = () =>
    api.get(filter ? `/admin/leads?status=${filter}` : "/admin/leads")
      .then(({ data }) => setLeads(data))
      .catch(() => {});

  useEffect(() => { load(); }, [filter]);

  const updateStatus = async (id, status) => {
    await api.patch(`/admin/leads/${id}`, { status });
    toast.success("Lead updated");
    load();
  };

  const del = async (id) => {
    if (!window.confirm("Delete lead?")) return;
    await api.delete(`/admin/leads/${id}`);
    load();
  };

  return (
    <div className="p-8" data-testid="admin-leads">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <AdminHeader title="Leads" tag="CRM" subtitle="Inbound contact, quote and consultation requests." />
        <div className="mb-8">
          <SelectionExportBar sel={sel} columns={EXPORT_COLUMNS} filename="leads" elementRef={tableRef} testid="leads-export" />
        </div>
      </div>
      <div className="flex gap-2 mb-6 flex-wrap">
        <button data-testid="leads-filter-all" onClick={() => setFilter("")} className={`px-3 py-1.5 text-xs font-mono-tag border border-white/10 ${!filter ? "bg-[#002FA7]" : "bg-white/5"}`}>All</button>
        {STATUSES.map((s) => (
          <button key={s} data-testid={`leads-filter-${s}`} onClick={() => setFilter(s)} className={`px-3 py-1.5 text-xs font-mono-tag border border-white/10 ${filter === s ? "bg-[#002FA7]" : "bg-white/5"}`}>{s}</button>
        ))}
      </div>
      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="leads-table">
          <thead className="bg-white/5">
            <tr>
              <Th className="w-10"><SelectAllCheckbox sel={sel} testid="leads-select-all" /></Th>
              <Th>Name</Th><Th>Email</Th><Th>Type</Th><Th>Country</Th><Th>Industry</Th><Th>Status</Th><Th>Date</Th><Th></Th>
            </tr>
          </thead>
          <tbody>
            {leads.length === 0 && (
              <tr><td colSpan={9} className="p-6 text-center text-white/40 font-mono-tag">No leads yet.</td></tr>
            )}
            {leads.map((l) => (
              <tr key={l.id} className={`border-t border-white/10 ${sel.has(l.id) ? "bg-[#FFD43B]/[0.06]" : "hover:bg-white/[0.02]"}`} data-testid={`lead-row-${l.id}`}>
                <Td><RowCheckbox sel={sel} id={l.id} testid={`leads-select-${l.id}`} /></Td>
                <Td><div className="font-medium">{l.name}</div><div className="text-xs text-white/40">{l.company || "-"}</div></Td>
                <Td>{l.email}</Td>
                <Td><span className="font-mono-tag text-xs uppercase">{l.form_type}</span></Td>
                <Td>{l.country || "-"}</Td>
                <Td>{l.industry || "-"}</Td>
                <Td>
                  <select
                    value={l.status}
                    onChange={(e) => updateStatus(l.id, e.target.value)}
                    data-testid={`lead-status-${l.id}`}
                    className={`text-xs px-2 py-1 font-mono-tag border-0 ${STATUS_COLORS[l.status]}`}
                  >
                    {STATUSES.map((s) => <option key={s} value={s} className="bg-[#0A0A0A] text-white">{s}</option>)}
                  </select>
                </Td>
                <Td className="text-xs text-white/60 font-mono-tag">{new Date(l.created_at).toLocaleDateString()}</Td>
                <Td>
                  <button data-testid={`lead-delete-${l.id}`} onClick={() => del(l.id)} className="text-white/40 hover:text-[#E53935]"><Trash2 className="w-4 h-4" /></button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const Th = ({ children, className = "" }) => <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 ${className}`}>{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
