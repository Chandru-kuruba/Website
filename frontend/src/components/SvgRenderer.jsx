// Render an SVG template inline with {{placeholder}} substitution.
// Supports two modes:
//   1) legacy: pass `svg` (a single SVG markup string)
//   2) multi-page: pass `pages` = [{ background_b64, svg }, ...] which renders
//      each page as a printable A4 sheet with the bg image + svg overlay on top.
//
// A special {{QR_CODE}} token is replaced with a generated QR data URI when
// `qrUrl` is provided.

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

// A single printable page: background image + SVG overlay on top.
// PAGE_W / PAGE_H reflect an A4 sheet at ~96dpi and are used as a fallback
// when the user has not uploaded a background image yet.
const PAGE_W = 794;
const PAGE_H = 1123;

function PageSheet({ page, values, className = "", testid, scale }) {
  const bg = page?.background_b64 || "";
  const svg = page?.svg || "";
  const overlayHtml = svg ? substituteSvg(svg, values) : "";

  // The page canvas adapts to the uploaded background's natural dimensions so
  // the bg always fills its page edge-to-edge regardless of aspect ratio.
  // Falls back to A4 portrait when there's no bg image.
  const [dims, setDims] = useState({ w: PAGE_W, h: PAGE_H });

  useEffect(() => {
    if (!bg) {
      setDims({ w: PAGE_W, h: PAGE_H });
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalWidth && img.naturalHeight) {
        setDims({ w: img.naturalWidth, h: img.naturalHeight });
      }
    };
    img.src = bg;
    return () => {
      cancelled = true;
    };
  }, [bg]);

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
            // page == image size, so plain `fill` displays the bg perfectly
            // without cropping or distortion.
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
