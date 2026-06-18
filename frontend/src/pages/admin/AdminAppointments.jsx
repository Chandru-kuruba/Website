import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { toast } from "sonner";
import { X } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const COLUMNS = [
  { key: "slot_utc", label: "Slot (UTC)" },
  { key: "name", label: "Client" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "country", label: "Country" },
  { key: "timezone", label: "Timezone" },
  { key: "topic", label: "Topic" },
  { key: "status", label: "Status" },
  { key: "meeting_link", label: "Meeting Link" },
  { key: "created_at", label: "Created" },
];

export default function AdminAppointments() {
  const [rows, setRows] = useState([]);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = () => api.get("/admin/appointments").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const cancel = async (id) => {
    if (!window.confirm("Cancel this appointment?")) return;
    await api.delete(`/admin/appointments/${id}`);
    toast.success("Cancelled");
    load();
  };

  return (
    <div className="p-8" data-testid="admin-appointments">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <AdminHeader title="Appointments" tag="Booking" subtitle="All USA & global consultation bookings." />
        <div className="mb-8">
          <SelectionExportBar sel={sel} columns={COLUMNS} filename="appointments" elementRef={tableRef} testid="appts-export" />
        </div>
      </div>
      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="appointments-table">
          <thead className="bg-white/5">
            <tr>
              <Th className="w-10"><SelectAllCheckbox sel={sel} testid="appts-select-all" /></Th>
              <Th>When (UTC)</Th><Th>Client</Th><Th>Country</Th><Th>TZ</Th><Th>Topic</Th><Th>Status</Th><Th>Link</Th><Th></Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-white/40 font-mono-tag">No appointments yet.</td></tr>}
            {rows.map((a) => (
              <tr key={a.id} className={`border-t border-white/10 ${sel.has(a.id) ? "bg-[#FFD43B]/[0.06]" : "hover:bg-white/[0.02]"}`} data-testid={`appt-row-${a.id}`}>
                <Td><RowCheckbox sel={sel} id={a.id} testid={`appts-select-${a.id}`} /></Td>
                <Td className="font-mono-tag text-xs">{new Date(a.slot_utc).toUTCString()}</Td>
                <Td><div className="font-medium">{a.name}</div><div className="text-xs text-white/40">{a.email}</div></Td>
                <Td>{a.country || "-"}</Td>
                <Td className="font-mono-tag text-xs">{a.timezone}</Td>
                <Td>{a.topic || "-"}</Td>
                <Td><span className={`text-xs font-mono-tag uppercase ${a.status === "cancelled" ? "text-red-400" : "text-green-400"}`}>{a.status}</span></Td>
                <Td><a href={a.meeting_link} target="_blank" rel="noreferrer" className="text-[#002FA7] underline text-xs">open</a></Td>
                <Td>
                  {a.status !== "cancelled" && (
                    <button data-testid={`appt-cancel-${a.id}`} onClick={() => cancel(a.id)} className="text-white/40 hover:text-[#E53935]"><X className="w-4 h-4" /></button>
                  )}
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
