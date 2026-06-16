// Render an SVG template inline with {{placeholder}} substitution.
// Supports two modes:
//   1) legacy: pass `svg` (a single SVG markup string)
//   2) multi-page: pass `pages` = [{ background_b64, svg }, ...] which renders
//      each page as a printable A4 sheet with the bg image + svg overlay on top.
//
// A special {{QR_CODE}} token is replaced with a generated QR data URI when
// `qrUrl` is provided.

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";

const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractPlaceholders(svg = "") {
  const set = new Set();
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(svg)) !== null) set.add(m[1]);
  return Array.from(set);
}

export function extractPlaceholdersFromPages(pages = []) {
  const set = new Set();
  pages.forEach((p) => extractPlaceholders(p?.svg || "").forEach((k) => set.add(k)));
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

// Parse the page dimensions out of an SVG overlay string.
// Prefers `viewBox`, then explicit width/height on the root <svg>.
function parseSvgDims(svg = "") {
  if (!svg) return null;
  const vb = svg.match(/viewBox\s*=\s*["']\s*([\d.\s,-]+)["']/i);
  if (vb) {
    const parts = vb[1].split(/[\s,]+/).map(parseFloat).filter((n) => !Number.isNaN(n));
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      return { w: parts[2], h: parts[3] };
    }
  }
  const svgTag = svg.match(/<svg\b[^>]*>/i);
  if (svgTag) {
    const wm = svgTag[0].match(/\swidth\s*=\s*["']?(\d+(?:\.\d+)?)/i);
    const hm = svgTag[0].match(/\sheight\s*=\s*["']?(\d+(?:\.\d+)?)/i);
    if (wm && hm) {
      const w = parseFloat(wm[1]);
      const h = parseFloat(hm[1]);
      if (w > 0 && h > 0) return { w, h };
    }
  }
  return null;
}

// A single printable page: background image + SVG overlay on top.
// Page sizing priority:
//   1. SVG overlay's viewBox / width-height (so user's coords always line up)
//   2. Background image's natural pixel dimensions
//   3. A4 portrait fallback (794×1123)
const PAGE_W = 794;
const PAGE_H = 1123;

function PageSheet({ page, values, className = "", testid, scale }) {
  const bg = page?.background_b64 || "";
  const svg = page?.svg || "";
  const overlayHtml = svg ? substituteSvg(svg, values) : "";

  const svgDims = useMemo(() => parseSvgDims(svg), [svg]);
  const [bgDims, setBgDims] = useState(null);

  useEffect(() => {
    if (!bg) {
      setBgDims(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalWidth && img.naturalHeight) {
        setBgDims({ w: img.naturalWidth, h: img.naturalHeight });
      }
    };
    img.src = bg;
    return () => {
      cancelled = true;
    };
  }, [bg]);

  const dims = svgDims || bgDims || { w: PAGE_W, h: PAGE_H };

  const sheet = (
    <div
      data-testid={testid}
      className={`svg-doc print-page bg-white relative overflow-hidden inline-block ${className}`}
      style={{ width: `${dims.w}px`, height: `${dims.h}px` }}
    >
      {bg && (
        <img
          src={bg}
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            // Page size is dictated by the SVG (or bg) so `fill` stretches the
            // bg to exactly cover the page with no cropping or letterboxing.
            // If the user's bg already matches the SVG's aspect, no distortion.
            objectFit: "fill",
            pointerEvents: "none",
          }}
        />
      )}
      {overlayHtml && (
        <div
          className="absolute inset-0 svg-overlay"
          style={{ width: "100%", height: "100%" }}
          dangerouslySetInnerHTML={{ __html: overlayHtml }}
        />
      )}
    </div>
  );

  // When a scale is supplied (used by the editor preview), wrap the sheet in a
  // container that reserves the visually-scaled footprint so neighbouring
  // pages flow correctly without overlapping.
  if (scale && scale > 0 && scale < 1) {
    return (
      <div
        style={{
          width: `${dims.w * scale}px`,
          height: `${dims.h * scale}px`,
          position: "relative",
        }}
      >
        <div
          style={{
            width: `${dims.w}px`,
            height: `${dims.h}px`,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            position: "absolute",
            top: 0,
            left: 0,
          }}
        >
          {sheet}
        </div>
      </div>
    );
  }

  return sheet;
}

export default function SvgRenderer({
  svg,
  pages,
  values = {},
  qrUrl,
  className = "",
  testid = "svg-renderer",
  // when >0 and <1, render each page at true A4 dims but visually scaled down
  // (used by the editor preview so the full page fits in view).
  previewScale,
}) {
  const [resolvedValues, setResolvedValues] = useState(values);

  // Collect all svg strings to scan for QR_CODE placeholder
  const allSvg = (pages && pages.length ? pages.map((p) => p?.svg || "").join("\n") : svg) || "";

  useEffect(() => {
    let cancelled = false;
    const placeholders = extractPlaceholders(allSvg);
    const needsQr = placeholders.includes("QR_CODE") && qrUrl;
    if (!needsQr) {
      setResolvedValues(values);
      return;
    }
    generateQrDataUri(qrUrl).then((uri) => {
      if (!cancelled) setResolvedValues({ ...values, QR_CODE: uri });
    });
    return () => {
      cancelled = true;
    };
  }, [allSvg, qrUrl, values]);

  // Multi-page mode
  if (pages && pages.length > 0) {
    const scale =
      previewScale && previewScale > 0 && previewScale < 1 ? previewScale : undefined;
    return (
      <div className={`flex flex-col items-center gap-6 ${className}`} data-testid={testid}>
        {pages.map((p, i) => (
          <PageSheet
            key={i}
            page={p}
            values={resolvedValues}
            scale={scale}
            testid={`${testid}-page-${i}`}
          />
        ))}
      </div>
    );
  }

  // Legacy single-svg mode (no background image)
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
