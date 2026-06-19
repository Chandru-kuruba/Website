import { useMemo, useState, useEffect } from "react";

export function useRowSelection(rows = [], getKey = (r) => r.id) {
  const [ids, setIds] = useState(() => new Set());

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
