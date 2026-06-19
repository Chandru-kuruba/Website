import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Loader2, Server, Send } from "lucide-react";
import AdminHeader from "./_AdminHeader";

const CATEGORY_COLOR = {
  client: "bg-emerald-500/20 text-emerald-300",
  intern: "bg-amber-500/20 text-amber-300",
  newsletter: "bg-violet-500/20 text-violet-300",
};

export default function AdminEmailRouting() {
  const [events, setEvents] = useState([]);
  const [identities, setIdentities] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: ev }, { data: ids }] = await Promise.all([
        api.get("/admin/email-events"),
        api.get("/admin/email-identities"),
      ]);
      setEvents(ev);
      setIdentities(ids);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const setRoute = async (eventKey, identityId) => {
    try {
      await api.put(`/admin/email-events/${eventKey}`, { identity_id: identityId });
      toast.success(identityId === "__default__" ? "Override cleared" : "Routed");
      await load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const grouped = events.reduce((acc, e) => {
    (acc[e.category] = acc[e.category] || []).push(e);
    return acc;
  }, {});

  return (
    <div className="p-8" data-testid="admin-email-routing">
      <AdminHeader
        title="Event Routing"
        subtitle="Pick which sender identity handles each of the 21 transactional events. Leave a row on 'Use default' to inherit the default identity automatically."
      />

      {loading ? (
        <div className="mt-8 text-white/60 inline-flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading…
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {["client", "intern", "newsletter"].map((cat) =>
            grouped[cat] ? (
              <section key={cat} data-testid={`routing-section-${cat}`}>
                <div className="flex items-baseline gap-3 mb-3">
                  <div className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono">
                    {cat} lane
                  </div>
                  <div className="text-white/30 text-xs font-mono">
                    {cat === "client" && "immediate"}
                    {cat === "intern" && "30 s delay"}
                    {cat === "newsletter" && "slow lane"}
                  </div>
                </div>

                <div className="bg-[#111] border border-white/10 divide-y divide-white/10">
                  {grouped[cat].map((e) => (
                    <div
                      key={e.key}
                      className="grid grid-cols-1 md:grid-cols-[1fr_auto_280px] items-center gap-3 px-5 py-4"
                      data-testid={`routing-row-${e.key}`}
                    >
                      <div>
                        <div className="font-display font-bold text-sm inline-flex items-center gap-2">
                          {e.label}
                          <span className={`text-[10px] px-1.5 py-0.5 font-mono uppercase tracking-wider ${CATEGORY_COLOR[e.category]}`}>
                            {e.category}
                          </span>
                        </div>
                        <div className="text-[11px] text-white/40 mt-0.5 font-mono">{e.key} · {e.description}</div>
                      </div>

                      <div className="text-xs font-mono text-white/60 inline-flex items-center gap-1.5 min-w-0">
                        {e.resolved_identity?.provider === "resend"
                          ? <Send className="w-3 h-3" />
                          : <Server className="w-3 h-3" />}
                        {e.resolved_identity?.name || "(none)"}
                      </div>

                      <select
                        value={e.identity_id || "__default__"}
                        data-testid={`routing-select-${e.key}`}
                        onChange={(ev) => setRoute(e.key, ev.target.value)}
                        className="bg-[#0A0A0A] border border-white/10 text-white text-xs font-mono px-2 py-2"
                      >
                        <option value="__default__">Use default ({identities.find(i => i.is_default)?.name || "—"})</option>
                        {identities.map((i) => (
                          <option key={i.id} value={i.id} disabled={!i.enabled}>
                            {i.name} ({i.provider}){i.enabled ? "" : " — disabled"}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </section>
            ) : null
          )}
        </div>
      )}
    </div>
  );
}
