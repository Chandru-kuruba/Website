import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import AdminHeader from "./_AdminHeader";
import { Save, Plus, Trash2, Settings, Search, ExternalLink, X } from "lucide-react";

export default function AdminQuotes() {
  const [tab, setTab] = useState("requests");
  return (
    <div className="p-8" data-testid="admin-quotes">
      <AdminHeader
        title="Quote Builder"
        tag="Submissions + Pricing config"
        subtitle="See incoming quote requests and tune your dynamic pricing matrix."
      />
      <div className="flex gap-1 mb-6 border-b border-white/10">
        {[["requests", "Submissions"], ["pricing", "Pricing Config"], ["followup", "Post-meeting Follow-up"]].map(([id, label]) => (
          <button
            key={id} onClick={() => setTab(id)} data-testid={`tab-${id}`}
            className={`px-4 py-2 text-sm font-medium border-b-2 ${tab === id ? "border-[#FFD43B] text-white" : "border-transparent text-white/50 hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "requests" && <RequestsTab />}
      {tab === "pricing" && <PricingTab />}
      {tab === "followup" && <FollowupTab />}
    </div>
  );
}

function RequestsTab() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const load = async () => {
    const url = `/admin/quotes${statusFilter ? `?status=${statusFilter}` : ""}`;
    try { const { data } = await api.get(url); setRows(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [statusFilter]);
  const filtered = rows.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (r.customer_name || "").toLowerCase().includes(q)
      || (r.customer_email || "").toLowerCase().includes(q)
      || (r.company || "").toLowerCase().includes(q);
  });

  const setStatus = async (id, status) => {
    await api.put(`/admin/quotes/${id}?status=${status}`);
    toast.success(`Marked as ${status}`); load();
  };
  const remove = async (id) => {
    if (!window.confirm("Delete this quote?")) return;
    await api.delete(`/admin/quotes/${id}`); load();
  };

  return (
    <div data-testid="quotes-requests">
      <div className="bg-[#0A0A0A] border border-white/10 p-3 flex items-center gap-2 mb-3">
        <Search className="w-4 h-4 text-white/40" />
        <input
          value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name / email / company"
          className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-white/30"
        />
        <select
          value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2 text-sm"
        >
          <option value="">All</option><option value="new">New</option>
          <option value="quoted">Quoted</option><option value="won">Won</option><option value="lost">Lost</option>
        </select>
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-white/40 font-mono-tag">No quote requests yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-white/5">
              <tr><Th>Customer</Th><Th>Project</Th><Th>Tier</Th><Th>Total</Th><Th>Status</Th><Th>Created</Th><Th></Th></tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-t border-white/10" data-testid={`quote-row-${r.id}`}>
                  <Td>
                    <div className="font-medium">{r.customer_name}</div>
                    <a href={`mailto:${r.customer_email}`} className="text-xs text-white/40 hover:text-[#FFD43B]">{r.customer_email}</a>
                  </Td>
                  <Td>{r.project_type_name}</Td>
                  <Td className="text-xs text-white/60">{r.tier_name}</Td>
                  <Td className="font-display font-bold text-[#FFD43B]">{r.estimated_total_display || `${r.currency_symbol || ""}${(r.estimated_total || 0).toLocaleString("en-US")}`}<div className="text-[10px] text-white/40 font-mono-tag font-normal">{r.currency || "INR"}{r.country_code ? ` · ${r.country_code}` : ""}</div></Td>
                  <Td>
                    <select
                      value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}
                      data-testid={`status-${r.id}`}
                      className="bg-[#0A0A0A] border border-white/10 px-2 py-1 text-xs"
                    >
                      <option value="new">New</option><option value="quoted">Quoted</option>
                      <option value="won">Won</option><option value="lost">Lost</option>
                    </select>
                  </Td>
                  <Td className="text-xs text-white/40 font-mono-tag">{(r.created_at || "").slice(0, 16).replace("T", " ")}</Td>
                  <Td>
                    <button onClick={() => remove(r.id)} className="text-white/40 hover:text-[#E53935]">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function PricingTab() {
  const [cfg, setCfg] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/admin/quote/config").then(({ data }) => setCfg(data)).catch((e) => toast.error(e.message));
  }, []);
  if (!cfg) return <div className="text-white/40 font-mono-tag">Loading…</div>;

  const update = (key, fn) => setCfg({ ...cfg, [key]: fn(cfg[key]) });
  const currencyCodes = (cfg.currencies || []).map((c) => c.code);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/admin/quote/config", cfg);
      toast.success("Pricing saved");
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6" data-testid="pricing-tab">
      {/* Currencies */}
      <div className="bg-[#0A0A0A] border border-white/10" data-testid="currencies-editor">
        <div className="p-3 border-b border-white/10 flex items-center justify-between">
          <div className="font-display font-bold">Currencies <span className="text-white/40 text-xs font-mono-tag ml-2">(visitor sees prices in their country&apos;s currency)</span></div>
          <button
            onClick={() => update("currencies", (cs) => [...(cs || []), { code: "", symbol: "", country_codes: [] }])}
            className="inline-flex items-center gap-1 text-xs border border-white/10 px-3 py-1.5 hover:bg-white/5">
            <Plus className="w-3 h-3" /> Add
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white/5">
              <tr>
                <th className="text-left text-[10px] uppercase tracking-widest text-white/60 px-3 py-2">Code</th>
                <th className="text-left text-[10px] uppercase tracking-widest text-white/60 px-3 py-2">Symbol</th>
                <th className="text-left text-[10px] uppercase tracking-widest text-white/60 px-3 py-2">Country codes (comma-sep, ISO-2)</th>
                <th className="text-left text-[10px] uppercase tracking-widest text-white/60 px-3 py-2">Default?</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {(cfg.currencies || []).map((c, idx) => (
                <tr key={idx} className="border-t border-white/10">
                  <td className="px-2 py-1">
                    <input value={c.code} onChange={(e) => {
                      const next = [...cfg.currencies];
                      next[idx] = { ...next[idx], code: e.target.value.toUpperCase().slice(0, 3) };
                      setCfg({ ...cfg, currencies: next });
                    }} style={{ width: 70 }} className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm font-mono" />
                  </td>
                  <td className="px-2 py-1">
                    <input value={c.symbol} onChange={(e) => {
                      const next = [...cfg.currencies];
                      next[idx] = { ...next[idx], symbol: e.target.value.slice(0, 5) };
                      setCfg({ ...cfg, currencies: next });
                    }} style={{ width: 70 }} className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm" />
                  </td>
                  <td className="px-2 py-1">
                    <input value={(c.country_codes || []).join(", ")} onChange={(e) => {
                      const next = [...cfg.currencies];
                      next[idx] = { ...next[idx], country_codes: e.target.value.split(/[,\s]+/).filter(Boolean).map((s) => s.toUpperCase()) };
                      setCfg({ ...cfg, currencies: next });
                    }} style={{ width: 380 }} className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm font-mono" placeholder="IN, BD, LK" />
                  </td>
                  <td className="px-2 py-1">
                    <input type="radio" name="default_currency" checked={cfg.default_currency === c.code}
                      onChange={() => setCfg({ ...cfg, default_currency: c.code })}
                      className="accent-[#FFD43B]" />
                  </td>
                  <td className="px-2 py-1">
                    <button onClick={() => {
                      if (!window.confirm("Remove this currency? Prices for it will also be removed.")) return;
                      const next = (cfg.currencies || []).filter((_, i) => i !== idx);
                      setCfg({ ...cfg, currencies: next });
                    }} className="text-white/40 hover:text-[#E53935] p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PriceMatrixEditor
        title="Project types"
        items={cfg.project_types} currencyCodes={currencyCodes}
        onChange={(next) => setCfg({ ...cfg, project_types: next })}
        defaults={{ id: "", name: "", description: "", prices: {} }}
        testid="project-types"
      />
      <PriceMatrixEditor
        title="Add-ons"
        items={cfg.addons} currencyCodes={currencyCodes}
        onChange={(next) => setCfg({ ...cfg, addons: next })}
        defaults={{ id: "", name: "", description: "", prices: {} }}
        testid="addons"
      />

      <ListEditor
        title="Tiers (multipliers — same across currencies)"
        items={cfg.tiers}
        onChange={(items) => update("tiers", () => items)}
        fields={[
          { key: "id", label: "ID", width: 130 },
          { key: "name", label: "Name", width: 180 },
          { key: "description", label: "Description", width: 280 },
          { key: "multiplier", label: "Multiplier (×)", width: 130, type: "number", step: "0.1" },
        ]}
        defaults={{ id: "", name: "", description: "", multiplier: 1 }}
        testid="tiers"
      />

      <div>
        <button
          onClick={save} disabled={saving}
          data-testid="save-pricing"
          className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 hover:bg-[#001F75] disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save pricing"}
        </button>
      </div>
    </div>
  );
}

function PriceMatrixEditor({ title, items, currencyCodes, onChange, defaults, testid }) {
  const update = (idx, key, value) => {
    const next = [...items];
    next[idx] = { ...next[idx], [key]: value };
    onChange(next);
  };
  const updatePrice = (idx, code, value) => {
    const next = [...items];
    const prices = { ...(next[idx].prices || {}) };
    if (value === "" || value === null) delete prices[code];
    else prices[code] = Number(value);
    next[idx] = { ...next[idx], prices };
    onChange(next);
  };
  const add = () => onChange([...items, { ...defaults, prices: {} }]);
  const remove = (idx) => {
    if (!window.confirm("Remove this row?")) return;
    onChange(items.filter((_, i) => i !== idx));
  };

  return (
    <div className="bg-[#0A0A0A] border border-white/10" data-testid={testid}>
      <div className="p-3 border-b border-white/10 flex items-center justify-between">
        <div className="font-display font-bold">{title}</div>
        <button onClick={add} data-testid={`${testid}-add`} className="inline-flex items-center gap-1 text-xs border border-white/10 px-3 py-1.5 hover:bg-white/5">
          <Plus className="w-3 h-3" /> Add
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-white/5">
            <tr>
              <th className="text-left text-[10px] uppercase tracking-widest text-white/60 px-3 py-2 whitespace-nowrap">ID</th>
              <th className="text-left text-[10px] uppercase tracking-widest text-white/60 px-3 py-2 whitespace-nowrap">Name</th>
              <th className="text-left text-[10px] uppercase tracking-widest text-white/60 px-3 py-2 whitespace-nowrap">Description</th>
              {currencyCodes.map((c) => (
                <th key={c} className="text-left text-[10px] uppercase tracking-widest text-[#FFD43B] px-3 py-2 whitespace-nowrap font-mono">{c}</th>
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((row, idx) => (
              <tr key={idx} className="border-t border-white/10">
                <td className="px-2 py-1"><input value={row.id || ""} onChange={(e) => update(idx, "id", e.target.value)} style={{ width: 110 }} className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm" /></td>
                <td className="px-2 py-1"><input value={row.name || ""} onChange={(e) => update(idx, "name", e.target.value)} style={{ width: 220 }} className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm" /></td>
                <td className="px-2 py-1"><input value={row.description || ""} onChange={(e) => update(idx, "description", e.target.value)} style={{ width: 220 }} className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm" /></td>
                {currencyCodes.map((c) => (
                  <td key={c} className="px-2 py-1">
                    <input
                      type="number" min="0"
                      value={row.prices?.[c] ?? ""}
                      onChange={(e) => updatePrice(idx, c, e.target.value)}
                      data-testid={`${testid}-price-${row.id}-${c}`}
                      placeholder="—"
                      style={{ width: 110 }}
                      className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm font-mono"
                    />
                  </td>
                ))}
                <td className="px-2 py-1">
                  <button onClick={() => remove(idx)} className="text-white/40 hover:text-[#E53935] p-1">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ListEditor({ title, items, onChange, fields, defaults, testid }) {
  const updateField = (idx, key, value) => {
    const next = [...items];
    next[idx] = { ...next[idx], [key]: ["base_price", "price", "multiplier"].includes(key) ? Number(value) : value };
    onChange(next);
  };
  const add = () => onChange([...items, { ...defaults }]);
  const remove = (idx) => {
    if (!window.confirm("Remove this row?")) return;
    onChange(items.filter((_, i) => i !== idx));
  };
  return (
    <div className="bg-[#0A0A0A] border border-white/10" data-testid={testid}>
      <div className="p-3 border-b border-white/10 flex items-center justify-between">
        <div className="font-display font-bold">{title}</div>
        <button onClick={add} data-testid={`${testid}-add`} className="inline-flex items-center gap-1 text-xs border border-white/10 px-3 py-1.5 hover:bg-white/5">
          <Plus className="w-3 h-3" /> Add
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-white/5">
            <tr>
              {fields.map((f) => (
                <th key={f.key} className="text-left text-[10px] uppercase tracking-widest font-display text-white/60 px-3 py-2 whitespace-nowrap">
                  {f.label}
                </th>
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((row, idx) => (
              <tr key={idx} className="border-t border-white/10">
                {fields.map((f) => (
                  <td key={f.key} className="px-2 py-1">
                    <input
                      type={f.type || "text"} step={f.step}
                      value={row[f.key] ?? ""}
                      onChange={(e) => updateField(idx, f.key, e.target.value)}
                      style={{ width: f.width || 180 }}
                      className="bg-[#0A0A0A] border border-white/10 px-2 py-1.5 text-sm focus:outline-none focus:border-[#002FA7]"
                    />
                  </td>
                ))}
                <td className="px-2 py-1">
                  <button onClick={() => remove(idx)} className="text-white/40 hover:text-[#E53935] p-1">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FollowupTab() {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get("/admin/followup/settings").then(({ data }) => setForm(data)).catch((e) => toast.error(e.message));
  }, []);
  if (!form) return <div className="text-white/40 font-mono-tag">Loading…</div>;
  const save = async (e) => {
    e.preventDefault(); setSaving(true);
    try {
      await api.put("/admin/followup/settings", form);
      toast.success("Saved");
    } catch (e2) { toast.error(formatApiError(e2.response?.data?.detail) || e2.message); }
    finally { setSaving(false); }
  };

  return (
    <form onSubmit={save} className="bg-[#0A0A0A] border border-white/10 p-6 grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl" data-testid="followup-tab">
      <label className="md:col-span-2 inline-flex items-center gap-2 text-sm text-white/80 cursor-pointer">
        <input
          type="checkbox" checked={form.enabled}
          onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          data-testid="followup-enabled"
          className="w-4 h-4 accent-[#002FA7]"
        />
        Send post-meeting follow-up emails (30 min after each appointment ends)
      </label>
      <In label="Default deposit % (used in follow-up CTA if set on the appointment)" type="number"
        value={form.default_deposit_percent} onChange={(v) => setForm({ ...form, default_deposit_percent: Number(v) })} testid="default-deposit" />
      <In label="Google review URL (one-click review link)" value={form.google_review_url || ""}
        onChange={(v) => setForm({ ...form, google_review_url: v })} testid="google-review-url" placeholder="https://g.page/r/..." />
      <In label="Fallback &quot;Lock-in&quot; URL (when no payment link on appt)" value={form.cta_lock_in_url || ""}
        onChange={(v) => setForm({ ...form, cta_lock_in_url: v })} testid="cta-lock-in-url" placeholder="https://chandwebtechnology.com/quote" />
      <div className="md:col-span-2">
        <button
          type="submit" disabled={saving} data-testid="save-followup"
          className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 hover:bg-[#001F75] disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save"}
        </button>
        <div className="text-[10px] text-white/40 font-mono-tag mt-3">
          To send a custom Razorpay payment link per appointment, open the Appointments page and click the appointment row → set quoted amount + payment link.
        </div>
      </div>
    </form>
  );
}

function In({ label, value, onChange, testid, placeholder, type = "text" }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input
        type={type} value={value} onChange={(e) => onChange(e.target.value)}
        data-testid={testid} placeholder={placeholder}
        className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
      />
    </div>
  );
}

const Th = ({ children }) => <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
