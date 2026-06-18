import { useMemo, useState, useEffect } from "react";

/**
 * Row selection hook with stable id-based selection.
 *
 *   const sel = useRowSelection(rows, (r) => r.id);
 *   ...
 *   <input type="checkbox" checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} />
 *   <input type="checkbox" checked={sel.allChecked}
 *          ref={(el) => el && (el.indeterminate = sel.someChecked)}
 *          onChange={sel.toggleAll} />
 *   <ExportMenu data={sel.exportData(rows)} ... />
 */
export function useRowSelection(rows = [], getKey = (r) => r.id) {
  const [ids, setIds] = useState(() => new Set());

  // Prune selection when rows change (rows that no longer exist disappear from selection)
  useEffect(() => {
    setIds((prev) => {
      const live = new Set(rows.map(getKey));
      const next = new Set();
      prev.forEach((id) => { if (live.has(id)) next.add(id); });
      return next.size === prev.size ? prev : next;
    });
  }, [rows]);

  const toggle = (id) => setIds((p) => {
    const n = new Set(p);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const toggleAll = () => setIds((p) =>
    p.size === rows.length ? new Set() : new Set(rows.map(getKey))
  );
  const clear = () => setIds(new Set());
  const has = (id) => ids.has(id);

  const allChecked = rows.length > 0 && ids.size === rows.length;
  const someChecked = ids.size > 0 && !allChecked;

  const exportData = useMemo(
    () => (ids.size > 0 ? rows.filter((r) => ids.has(getKey(r))) : rows),
    [rows, ids]
  );

  return {
    ids, count: ids.size,
    toggle, toggleAll, clear, has,
    allChecked, someChecked,
    exportData,
  };
}
