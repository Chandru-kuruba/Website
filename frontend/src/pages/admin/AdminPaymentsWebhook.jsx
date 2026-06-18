import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import AdminHeader from "./_AdminHeader";
import {
  CheckCircle2, AlertTriangle, RefreshCw, Webhook, Copy, Clock,
} from "lucide-react";

export default function AdminPaymentsWebhook() {
  const [status, setStatus] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: s }, { data: e }] = await Promise.all([
        api.get("/admin/payments/webhook-status"),
        api.get("/admin/payments/webhook-events"),
      ]);
      setStatus(s);
      setEvents(e);
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || err.message);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const copy = (txt) => {
    navigator.clipboard.writeText(txt);
    toast.success("Copied!");
  };

  return (
    <div className="p-8" data-testid="admin-webhook-events">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader
          title="Razorpay Webhook"
          tag="Live events from payment gateway"
          subtitle="Monitor webhook deliveries from Razorpay. Useful for debugging payment / refund issues."
        />
        <button
          onClick={load}
          data-testid="refresh-webhook"
          className="mb-8 inline-flex items-center gap-2 border border-white/10 text-white/70 px-4 py-2 text-sm hover:bg-white/5"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Status banner */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-px bg-white/10 mb-6">
        <div className="bg-[#0A0A0A] p-5" data-testid="status-secret">
          <div className="flex items-center gap-2 text-xs font-mono-tag uppercase tracking-widest text-white/60">
            <Webhook className="w-3.5 h-3.5" /> Secret
          </div>
          <div className={`font-display text-xl font-bold mt-2 inline-flex items-center gap-2 ${status?.secret_configured ? "text-green-400" : "text-red-400"}`}>
            {status?.secret_configured ? (<><CheckCircle2 className="w-5 h-5" /> Configured</>) : (<><AlertTriangle className="w-5 h-5" /> Missing</>)}
          </div>
        </div>
        <div className="bg-[#0A0A0A] p-5" data-testid="status-total">
          <div className="text-xs font-mono-tag uppercase tracking-widest text-white/60">Total events</div>
          <div className="font-display text-3xl font-bold mt-2">{status?.total_events ?? "—"}</div>
        </div>
        <div className="bg-[#0A0A0A] p-5" data-testid="status-last">
          <div className="text-xs font-mono-tag uppercase tracking-widest text-white/60">Last event</div>
          <div className="font-display text-sm font-bold mt-2 text-[#FFD43B]">
            {status?.last_received_at ? new Date(status.last_received_at).toLocaleString() : "—"}
          </div>
        </div>
        <div className="bg-[#0A0A0A] p-5" data-testid="status-url">
          <div className="text-xs font-mono-tag uppercase tracking-widest text-white/60">Webhook URL</div>
          <button
            onClick={() => copy(status?.webhook_url || "")}
            className="font-mono-tag text-xs text-white/80 mt-2 inline-flex items-center gap-1 hover:text-[#FFD43B] truncate w-full text-left"
            data-testid="copy-webhook-url"
            title="Click to copy"
          >
            <Copy className="w-3 h-3 shrink-0" />
            <span className="truncate">{status?.webhook_url}</span>
          </button>
        </div>
      </div>

      {/* Event-type breakdown */}
      {status?.by_event && Object.keys(status.by_event).length > 0 && (
        <div className="mb-6">
          <div className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-2">By event type</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(status.by_event).map(([ev, n]) => (
              <span key={ev} className="bg-[#0A0A0A] border border-white/10 px-3 py-1.5 text-xs font-mono-tag">
                <span className="text-[#FFD43B]">{ev}</span>
                <span className="text-white/40"> · </span>
                <span className="font-bold">{n}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Events table */}
      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2">
          <Clock className="w-4 h-4 text-white/40" />
          <div className="font-mono-tag text-xs uppercase tracking-widest text-white/60">
            Recent webhook events ({events.length})
          </div>
        </div>
        {loading ? (
          <div className="p-8 text-center text-white/40 font-mono-tag">Loading…</div>
        ) : events.length === 0 ? (
          <div className="p-12 text-center" data-testid="no-events">
            <Webhook className="w-10 h-10 text-white/30 mx-auto" strokeWidth={1.5} />
            <div className="font-display text-lg font-bold mt-4">No webhook events yet.</div>
            <p className="text-sm text-white/40 mt-2 max-w-md mx-auto">
              Trigger a test from Razorpay (Webhooks → click your webhook → <b className="text-white/70">Test Webhook</b>), or make a real payment.
              Successful deliveries will appear here within a few seconds.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-white/5">
              <tr>
                <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap">Received</th>
                <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap">Event</th>
                <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap">Event ID</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="border-t border-white/10" data-testid={`event-row-${e.id}`}>
                  <td className="px-4 py-2.5 text-xs text-white/60 font-mono-tag whitespace-nowrap">
                    {new Date(e.received_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-mono-tag text-xs text-[#FFD43B]">{e.event}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-white/40 font-mono-tag truncate max-w-md">{e.id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
