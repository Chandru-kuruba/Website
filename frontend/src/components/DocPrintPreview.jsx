// Print-friendly preview for SVG / image templates.
// Supports legacy `svg` (single SVG string) and the new `pages` mode
// ([{ background_b64, svg }, ...]) used by certificates & offer letters.
import { useEffect } from "react";
import { X, Printer } from "lucide-react";
import SvgRenderer from "./SvgRenderer";

export default function DocPrintPreview({
  open,
  onClose,
  svg,
  pages,
  values,
  qrUrl,
  title = "Document",
  testid = "doc-preview",
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const hasPages = Array.isArray(pages) && pages.length > 0;
  const hasContent = hasPages || !!svg;

  return (
    <div className="fixed inset-0 z-[100] bg-black/80" data-testid={testid}>
      <div className="absolute inset-0 overflow-auto print-area">
        <div className="no-print sticky top-0 z-10 bg-[#0A0A0A] border-b border-white/10 flex items-center justify-between px-6 py-3">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-white/70 truncate max-w-[60%]">
            / {title}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              data-testid="doc-print"
              className="inline-flex items-center gap-2 bg-[#E53935] text-white px-4 py-2 text-sm hover:bg-[#b9211c] transition-colors duration-200"
            >
              <Printer className="w-4 h-4" /> Print / Save as PDF
            </button>
            <button
              onClick={onClose}
              data-testid="doc-close"
              className="inline-flex items-center gap-2 border border-white/10 text-white/80 px-3 py-2 text-sm hover:border-white/30"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex justify-center py-8 print-stack">
          {hasContent ? (
            <SvgRenderer
              svg={hasPages ? undefined : svg}
              pages={hasPages ? pages : undefined}
              values={values}
              qrUrl={qrUrl}
              testid="doc-svg"
            />
          ) : (
            <div className="bg-white text-[#9CA3AF] font-mono-tag px-12 py-20">
              No template uploaded yet. Go to the Template tab and upload your design.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
