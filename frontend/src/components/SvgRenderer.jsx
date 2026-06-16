// Render an SVG template inline with {{placeholder}} substitution.
// Supports a special {{QR_CODE}} token that gets replaced with a generated QR
// data URI when `qrUrl` is provided.

import { useEffect, useState } from "react";
import QRCode from "qrcode";

const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractPlaceholders(svg = "") {
  const set = new Set();
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(svg)) !== null) set.add(m[1]);
  return Array.from(set);
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function substituteSvg(svg = "", values = {}) {
  return svg.replace(TOKEN_RE, (_, k) => {
    const v = values[k];
    if (v === undefined || v === null || v === "") return "";
    // Data URIs (e.g. for {{QR_CODE}}) must NOT be HTML-escaped or the data: URL breaks
    if (typeof v === "string" && v.startsWith("data:")) return v;
    return escapeXml(v);
  });
}

async function generateQrDataUri(text) {
  if (!text) return "";
  try {
    return await QRCode.toDataURL(text, { margin: 0, scale: 8, errorCorrectionLevel: "M" });
  } catch {
    return "";
  }
}

export default function SvgRenderer({ svg, values = {}, qrUrl, className = "", testid = "svg-renderer" }) {
  const [resolvedValues, setResolvedValues] = useState(values);

  useEffect(() => {
    let cancelled = false;
    const placeholders = extractPlaceholders(svg || "");
    const needsQr = placeholders.includes("QR_CODE") && qrUrl;
    if (!needsQr) {
      setResolvedValues(values);
      return;
    }
    generateQrDataUri(qrUrl).then((uri) => {
      if (!cancelled) setResolvedValues({ ...values, QR_CODE: uri });
    });
    return () => { cancelled = true; };
  }, [svg, qrUrl, values]);

  if (!svg) {
    return (
      <div className="border-2 border-dashed border-white/15 p-12 text-center text-white/40 font-mono-tag text-xs">
        No SVG template uploaded
      </div>
    );
  }
  const final = substituteSvg(svg, resolvedValues);
  return (
    <div
      data-testid={testid}
      className={`svg-doc bg-white inline-block ${className}`}
      dangerouslySetInnerHTML={{ __html: final }}
    />
  );
}
