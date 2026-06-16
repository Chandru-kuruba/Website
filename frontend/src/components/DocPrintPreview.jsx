// Modal preview that renders all template pages with values substituted,
// plus a Print button that uses window.print() with print-only styles.

import { useEffect } from "react";
import { X, Printer } from "lucide-react";
import TemplateRenderer from "./TemplateRenderer";

export default function DocPrintPreview({ open, onClose, pages, values, title = "Document", testid = "doc-preview" }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] bg-black/80" data-testid={testid}>
      <div className="absolute inset-0 overflow-auto print-area">
        {/* Toolbar — hidden in print */}
        <div className="no-print sticky top-0 z-10 bg-[#0A0A0A] border-b border-white/10 flex items-center justify-between px-6 py-3">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-white/70">/ {title}</div>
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

        {/* Pages */}
        <div className="flex flex-col items-center gap-8 py-8 print-stack">
          {pages.map((p, i) => (
            <div key={i} className="print-page">
              <TemplateRenderer page={p} pageIndex={i} values={values} scale={1} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
