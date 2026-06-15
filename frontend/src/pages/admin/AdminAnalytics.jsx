import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import AdminHeader from "./_AdminHeader";

export default function AdminAnalytics() {
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/admin/analytics").then(({ data }) => setData(data)).catch(() => {});
  }, []);

  if (!data) return <div className="p-8 text-white/40 font-mono-tag">Loading analytics…</div>;

  const max = Math.max(1, ...data.last_7_days.map((d) => d.visits));

  return (
    <div className="p-8" data-testid="admin-analytics">
      <AdminHeader title="Visitor Analytics" tag="Insights" subtitle="Traffic, conversion and behavioral data across the site." />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-px bg-white/5" data-testid="analytics-kpis">
        {[
          ["Total Visitors", data.total_visitors],
          ["Unique", data.unique_visitors],
          ["Returning", data.returning_visitors],
          ["USA", data.usa_visitors],
          ["Conv. Rate", `${data.conversion_rate}%`],
        ].map(([l, v]) => (
          <div key={l} className="bg-[#0A0A0A] p-5">
            <div className="text-xs uppercase tracking-widest text-white/40 font-display">{l}</div>
            <div className="font-display text-3xl font-bold mt-2">{v}</div>
          </div>
        ))}
      </div>

      <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#0A0A0A] border border-white/10 p-6">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#E53935] mb-4">/ Last 7 days</div>
          <div className="flex items-end gap-2 h-48" data-testid="visits-chart">
            {data.last_7_days.map((d) => (
              <div key={d.date} className="flex-1 flex flex-col items-center gap-2">
                <div className="text-xs font-mono-tag text-white/60">{d.visits}</div>
                <div className="w-full bg-[#002FA7] transition-all" style={{ height: `${(d.visits / max) * 100}%`, minHeight: 4 }} />
                <div className="text-[10px] font-mono-tag text-white/40">{d.date.slice(5)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-white/10 p-6">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#E53935] mb-4">/ Top pages</div>
          <ul className="space-y-2 text-sm">
            {data.top_pages.length === 0 && <li className="text-white/40 font-mono-tag">No data yet.</li>}
            {data.top_pages.map((p) => (
              <li key={p.page} className="flex justify-between border-b border-white/10 pb-2" data-testid={`top-page-${p.page}`}>
                <span className="font-mono-tag text-xs truncate">{p.page}</span>
                <span className="font-display font-bold">{p.count}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="top-countries-card">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#E53935] mb-4">/ Top countries</div>
          <ul className="space-y-2 text-sm">
            {(!data.top_countries || data.top_countries.length === 0) && <li className="text-white/40 font-mono-tag">No location data yet.</li>}
            {(data.top_countries || []).map((c) => (
              <li key={c.country} className="flex justify-between border-b border-white/10 pb-2">
                <span className="font-mono-tag">{c.country || "—"}</span>
                <span className="font-display font-bold">{c.count}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="top-cities-card">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#E53935] mb-4">/ Top cities</div>
          <ul className="space-y-2 text-sm">
            {(!data.top_cities || data.top_cities.length === 0) && <li className="text-white/40 font-mono-tag">No city data yet.</li>}
            {(data.top_cities || []).map((c, i) => (
              <li key={`${c.city}-${i}`} className="flex justify-between border-b border-white/10 pb-2">
                <span className="font-mono-tag">{c.city}{c.country ? `, ${c.country}` : ""}</span>
                <span className="font-display font-bold">{c.count}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
