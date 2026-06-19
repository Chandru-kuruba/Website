import { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { X, Pencil } from "lucide-react";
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
  const [metaEditing, setMetaEditing] = useState(null);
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
                  <div className="flex items-center gap-2">
                    <button data-testid={`appt-meta-${a.id}`} onClick={() => setMetaEditing(a)}
                      title="Set quote / payment link"
                      className="text-white/40 hover:text-[#FFD43B]"><Pencil className="w-4 h-4" /></button>
                    {a.status !== "cancelled" && (
                      <button data-testid={`appt-cancel-${a.id}`} onClick={() => cancel(a.id)} className="text-white/40 hover:text-[#E53935]"><X className="w-4 h-4" /></button>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {metaEditing && (
        <MetaModal appt={metaEditing} onClose={() => setMetaEditing(null)} onSaved={() => { setMetaEditing(null); load(); }} />
      )}
    </div>
  );
}

function MetaModal({ appt, onClose, onSaved }) {
  const [form, setForm] = useState({
    quoted_amount_inr: appt.quoted_amount_inr ?? "",
    deposit_percent: appt.deposit_percent ?? "",
    payment_link: appt.payment_link || "",
    notes: appt.notes || "",
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        quoted_amount_inr: form.quoted_amount_inr === "" ? null : Number(form.quoted_amount_inr),
        deposit_percent: form.deposit_percent === "" ? null : Number(form.deposit_percent),
        payment_link: form.payment_link || null,
        notes: form.notes || null,
      };
      await api.put(`/admin/appointments/${appt.id}/meta`, body);
      toast.success("Saved");
      onSaved();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-[#0A0A0A] border border-white/15 w-full max-w-lg" onClick={(e) => e.stopPropagation()} data-testid="appt-meta-modal">
        <div className="border-b border-white/10 p-4 flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">Quote &amp; Payment</div>
            <div className="text-white font-display text-lg">{appt.name}</div>
          </div>
          <button onClick={onClose} data-testid="appt-meta-close" className="text-white/40 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <Field label="Quoted amount (INR)">
            <input type="number" min="0" data-testid="appt-meta-amount"
              value={form.quoted_amount_inr}
              onChange={(e) => setForm({ ...form, quoted_amount_inr: e.target.value })}
              className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
          </Field>
          <Field label="Deposit % (0–100)">
            <input type="number" min="0" max="100" data-testid="appt-meta-deposit"
              value={form.deposit_percent}
              onChange={(e) => setForm({ ...form, deposit_percent: e.target.value })}
              className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
          </Field>
          <Field label="Payment / lock-in link">
            <input type="url" data-testid="appt-meta-link" placeholder="https://…"
              value={form.payment_link}
              onChange={(e) => setForm({ ...form, payment_link: e.target.value })}
              className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
          </Field>
          <Field label="Internal notes">
            <textarea rows={3} data-testid="appt-meta-notes"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm resize-y" />
          </Field>
        </div>
        <div className="border-t border-white/10 p-4 flex items-center justify-end gap-2">
          <button onClick={onClose} className="text-white/60 hover:text-white text-sm px-3 py-2">Cancel</button>
          <button onClick={save} disabled={saving} data-testid="appt-meta-save"
            className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold hover:bg-[#FFC107] disabled:opacity-50">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag block mb-1">{label}</span>
      {children}
    </label>
  );
}

const Th = ({ children, className = "" }) => <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 ${className}`}>{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
