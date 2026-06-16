// Render an SVG template inline with {{placeholder}} substitution.

const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractPlaceholders(svg = "") {
  const set = new Set();
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(svg)) !== null) set.add(m[1]);
  return Array.from(set);
}

export function substituteSvg(svg = "", values = {}) {
  return svg.replace(TOKEN_RE, (_, k) => {
    const v = values[k];
    if (v === undefined || v === null || v === "") return ""; // empty fallback
    return String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  });
}

export default function SvgRenderer({ svg, values = {}, className = "", testid = "svg-renderer" }) {
  if (!svg) {
    return (
      <div className="border-2 border-dashed border-white/15 p-12 text-center text-white/40 font-mono-tag text-xs">
        No SVG template uploaded
      </div>
    );
  }
  const final = substituteSvg(svg, values);
  return (
    <div
      data-testid={testid}
      className={`svg-doc bg-white inline-block ${className}`}
      dangerouslySetInnerHTML={{ __html: final }}
    />
  );
}
