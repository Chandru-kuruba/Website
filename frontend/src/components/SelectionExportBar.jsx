import ExportMenu from "./ExportMenu";

/**
 * Wraps ExportMenu with a "N selected · clear" chip when a hook from
 * useRowSelection has items picked. The export filename / data both
 * react to the selection state automatically.
 */
export default function SelectionExportBar({
  sel,
  columns,
  filename,
  elementRef,
  testid = "export",
  rightSlot = null,
}) {
  const exportRows = sel?.exportData || [];
  const count = sel?.count || 0;
  return (
    <div className="flex items-center gap-3" data-testid={`${testid}-bar`}>
      {count > 0 && (
        <div
          className="text-xs font-mono text-white/70 inline-flex items-center gap-2"
          data-testid={`${testid}-selection-info`}
        >
          <span className="bg-[#FFD43B] text-[#0A0A0A] px-2 py-0.5 font-bold">{count}</span>
          selected
          <button
            type="button"
            onClick={sel.clear}
            data-testid={`${testid}-selection-clear`}
            className="ml-1 underline hover:text-white"
          >
            clear
          </button>
        </div>
      )}
      {rightSlot}
      <ExportMenu
        data={exportRows}
        columns={columns}
        filename={count > 0 ? `${filename}_selected_${count}` : filename}
        elementRef={elementRef}
        testid={testid}
      />
    </div>
  );
}

/** A header checkbox component bound to a useRowSelection hook. */
export function SelectAllCheckbox({ sel, testid = "select-all" }) {
  return (
    <input
      type="checkbox"
      checked={!!sel.allChecked}
      ref={(el) => { if (el) el.indeterminate = !!sel.someChecked; }}
      onChange={sel.toggleAll}
      data-testid={testid}
      className="accent-[#FFD43B] cursor-pointer"
      aria-label="Select all"
    />
  );
}

/** A row checkbox bound to a useRowSelection hook. */
export function RowCheckbox({ sel, id, testid }) {
  return (
    <input
      type="checkbox"
      checked={sel.has(id)}
      onChange={() => sel.toggle(id)}
      data-testid={testid || `row-select-${id}`}
      className="accent-[#FFD43B] cursor-pointer"
      aria-label="Select row"
    />
  );
}
