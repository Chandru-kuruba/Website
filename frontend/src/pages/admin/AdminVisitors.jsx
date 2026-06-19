import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import AdminHeader from "./_AdminHeader";
import { Globe, Monitor, Smartphone, MapPin } from "lucide-react";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const PAGE_SIZE = 50;

const EXPORT_COLUMNS = [
  { key: "created_at", label: "When (UTC)" },
  { key: "ip", label: "IP" },
  { key: "country", label: "Country" },
  { key: "region", label: "Region" },
  { key: "city", label: "City" },
  { key: "page", label: "Page" },
  { key: "referrer", label: "Referrer" },
  { key: "utm_source", label: "UTM Source" },
  { key: "utm_medium", label: "UTM Medium" },
  { key: "utm_campaign", label: "UTM Campaign" },
  { key: "device", label: "Device" },
  { key: "browser", label: "Browser" },
  { key: "os", label: "OS" },
  { key: "language", label: "Language" },
  { key: "timezone", label: "Timezone" },
];

export default function AdminVisitors() {
  const [data, setData] = useState({ rows: [], total: 0 });
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const tableRef = useRef(null);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/admin/visitors?limit=${PAGE_SIZE}&skip=${page * PAGE_SIZE}`)
      .then(({ data }) => setData(data))
      .finally(() => setLoading(false));
  }, [page]);

  const visible = filter
    ? data.rows.filter((v) =>
        [v.page, v.country, v.city, v.browser, v.os, v.referrer, v.ip]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(filter.toLowerCase())
      )
    : data.rows;
  const sel = useRowSelection(visible);

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <div className="p-8" data-testid="admin-visitors">
      <AdminHeader title="Visitors" tag="Geolocation & sessions" subtitle="Every page view we've captured, with country, city, device & referrer." />

      <div className="flex items-end justify-between gap-4 mb-6 flex-wrap">
        <div className="flex gap-4 items-center" data-testid="visitors-summary">
          <div className="bg-[#0A0A0A] border border-white/10 px-5 py-3">
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-display">Total visits</div>
            <div className="font-display text-2xl font-bold mt-1">{data.total}</div>
          </div>
          <div className="bg-[#0A0A0A] border border-white/10 px-5 py-3">
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-display">Showing</div>
            <div className="font-display text-2xl font-bold mt-1">{visible.length}</div>
          </div>
          <div className="bg-[#0A0A0A] border border-white/10 px-5 py-3">
            <div className="text-[10px] uppercase tracking-widest text-white/40 font-display">Page</div>
            <div className="font-display text-2xl font-bold mt-1">{page + 1} / {totalPages}</div>
          </div>
        </div>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by country, city, page, IP…"
          data-testid="visitors-filter"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#002FA7] w-72"
        />
      </div>

      <div className="flex justify-end mb-3">
        <SelectionExportBar sel={sel} columns={EXPORT_COLUMNS} filename="visitors" elementRef={tableRef} testid="visitors-export" />
      </div>

      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="visitors-table">
          <thead className="bg-white/5">
            <tr>
              <Th className="w-10"><SelectAllCheckbox sel={sel} testid="visitors-select-all" /></Th>
              <Th>When (UTC)</Th>
              <Th>Location</Th>
              <Th>Page</Th>
              <Th>Device</Th>
              <Th>Browser · OS</Th>
              <Th>IP</Th>
              <Th>Referrer / UTM</Th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={8} className="p-6 text-center text-white/40 font-mono-tag">Loading…</td></tr>
            )}
            {!loading && visible.length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-white/40 font-mono-tag">No visitors match.</td></tr>
            )}
            {!loading && visible.map((v) => (
              <tr key={v.id} className={`border-t border-white/10 ${sel.has(v.id) ? "bg-[#FFD43B]/[0.06]" : "hover:bg-white/[0.02]"}`} data-testid={`visitor-row-${v.id}`}>
                <Td><RowCheckbox sel={sel} id={v.id} testid={`visitors-select-${v.id}`} /></Td>
                <Td className="text-xs font-mono-tag whitespace-nowrap">{(v.created_at || "").slice(0, 19).replace("T", " ")}</Td>
                <Td>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3 h-3 text-[#E53935]" />
                    <span>
                      {v.city || "—"}
                      {v.region ? `, ${v.region}` : ""}
                      {v.country ? ` · ${v.country}` : ""}
                    </span>
                  </div>
                </Td>
                <Td className="font-mono-tag text-xs">{v.page}</Td>
                <Td>
                  <span className="inline-flex items-center gap-1 text-xs">
                    {v.device === "mobile" ? <Smartphone className="w-3 h-3" /> : <Monitor className="w-3 h-3" />}
                    {v.device || "-"}
                  </span>
                </Td>
                <Td className="text-xs">{v.browser || "-"} · {v.os || "-"}</Td>
                <Td className="font-mono-tag text-xs">{v.ip || "-"}</Td>
                <Td className="text-xs">
                  <div className="truncate max-w-[200px]" title={v.referrer || "-"}>
                    {v.referrer ? <span className="text-white/70">{v.referrer}</span> : <span className="text-white/30">direct</span>}
                  </div>
                  {(v.utm_source || v.utm_medium || v.utm_campaign) && (
                    <div className="text-[10px] mt-0.5">
                      <span className="text-[#E53935]">utm:</span> {[v.utm_source, v.utm_medium, v.utm_campaign].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-6">
        <button
          disabled={page === 0}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
          data-testid="visitors-prev"
          className="border border-white/10 px-4 py-2 text-sm disabled:opacity-40 hover:bg-white/5 transition-colors duration-200"
        >
          ← Previous
        </button>
        <div className="text-xs text-white/40 font-mono-tag">{data.total} total visits</div>
        <button
          disabled={(page + 1) * PAGE_SIZE >= data.total}
          onClick={() => setPage((p) => p + 1)}
          data-testid="visitors-next"
          className="border border-white/10 px-4 py-2 text-sm disabled:opacity-40 hover:bg-white/5 transition-colors duration-200"
        >
          Next →
        </button>
      </div>
    </div>
  );
}

const Th = ({ children, className = "" }) => <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap ${className}`}>{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
