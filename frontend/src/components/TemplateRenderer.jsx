// Renders a document page (image background) with text fields overlaid.
// Used both in the live editor (interactive) and in preview/print (read-only).

export default function TemplateRenderer({
  page,
  values = {},        // { field_key: "actual text" }
  selectedKey,        // currently selected field (editor only)
  onSelectField,      // (key) => void
  onMoveField,        // (key, x_pct, y_pct) => void
  editable = false,
  scale = 1,
  pageIndex = 0,
}) {
  if (!page?.image_b64) {
    return (
      <div
        className="border-2 border-dashed border-white/15 flex items-center justify-center text-white/40 font-mono-tag text-xs"
        style={{ width: 600 * scale, height: 800 * scale }}
        data-testid={`page-empty-${pageIndex}`}
      >
        No page image
      </div>
    );
  }

  const w = (page.width || 1240) * scale;
  const h = (page.height || 1754) * scale;

  const handlePointerDown = (e, key) => {
    if (!editable) return;
    e.preventDefault();
    onSelectField?.(key);
    const wrapper = e.currentTarget.parentElement;
    const rect = wrapper.getBoundingClientRect();
    const move = (ev) => {
      const x = ((ev.clientX - rect.left) / rect.width) * 100;
      const y = ((ev.clientY - rect.top) / rect.height) * 100;
      onMoveField?.(key, Math.max(0, Math.min(100, x)), Math.max(0, Math.min(100, y)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      className="relative bg-white shadow-lg"
      style={{ width: w, height: h }}
      data-testid={`page-${pageIndex}`}
    >
      <img
        src={page.image_b64}
        alt={`page-${pageIndex}`}
        className="w-full h-full select-none pointer-events-none"
        draggable={false}
      />
      {(page.fields || []).map((f) => {
        const text = values[f.key] ?? f.placeholder ?? `{{${f.key}}}`;
        const isSel = editable && selectedKey === f.key;
        return (
          <div
            key={f.key}
            data-testid={`field-${f.key}-page-${pageIndex}`}
            onPointerDown={(e) => handlePointerDown(e, f.key)}
            style={{
              position: "absolute",
              left: `${f.x}%`,
              top: `${f.y}%`,
              transform: "translate(-50%, -50%)",
              fontSize: (f.font_size || 24) * scale,
              color: f.color || "#0A0A0A",
              fontWeight: f.font_weight || "normal",
              fontFamily: f.font_family || "serif",
              textAlign: f.align || "center",
              width: `${f.max_width || 60}%`,
              cursor: editable ? "move" : "default",
              border: isSel ? "2px dashed #002FA7" : "none",
              padding: isSel ? 4 : 0,
              background: isSel ? "rgba(0,47,167,0.08)" : "transparent",
              lineHeight: 1.2,
              whiteSpace: "pre-wrap",
              userSelect: editable ? "none" : "auto",
            }}
          >
            {text}
          </div>
        );
      })}
    </div>
  );
}
