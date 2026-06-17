// Reusable Export menu for any admin list / table.
// Supports CSV, XLSX (Excel), PDF, and PNG.
// Usage:
//   <ExportMenu
//     data={rows}
//     columns={[{ key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }]}
//     filename="leads"
//     elementRef={tableRef}   // DOM ref to capture for PNG / PDF (optional)
//   />
import { useState, useRef, useEffect } from "react";
import { Download, ChevronDown, FileText, FileSpreadsheet, FileImage, FileDown } from "lucide-react";
import { toast } from "sonner";

function getCellValue(row, col) {
  if (typeof col.value === "function") return col.value(row);
  const k = col.key;
  if (!k) return "";
  const parts = k.split(".");
  let v = row;
  for (const p of parts) {
    if (v == null) return "";
    v = v[p];
  }
  if (v == null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return v;
}

function buildRows(data, columns) {
  return data.map((r) => {
    const obj = {};
    columns.forEach((c) => {
      obj[c.label] = getCellValue(r, c);
    });
    return obj;
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

export default function ExportMenu({
  data = [],
  columns = [],
  filename = "export",
  elementRef,
  testid = "export-menu",
  align = "right",
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    if (open) document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const empty = !Array.isArray(data) || data.length === 0;
  const fbase = `${filename}_${timestamp()}`;

  const exportCsv = () => {
    if (empty) return toast.error("Nothing to export");
    const rows = buildRows(data, columns);
    const head = columns.map((c) => c.label);
    const escape = (v) => {
      const s = String(v ?? "");
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const csv = [head.map(escape).join(",")]
      .concat(rows.map((r) => head.map((h) => escape(r[h])).join(",")))
      .join("\n");
    downloadBlob(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" }), `${fbase}.csv`);
    toast.success("CSV downloaded");
    setOpen(false);
  };

  const exportXlsx = async () => {
    if (empty) return toast.error("Nothing to export");
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(buildRows(data, columns));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
      const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      downloadBlob(
        new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        `${fbase}.xlsx`,
      );
      toast.success("Excel downloaded");
    } catch (e) {
      toast.error("Excel export failed: " + (e.message || e));
    }
    setOpen(false);
  };

  const exportPdf = async () => {
    if (empty) return toast.error("Nothing to export");
    try {
      const [{ jsPDF }] = await Promise.all([import("jspdf")]);
      if (elementRef?.current) {
        // Snapshot the DOM and embed as image — preserves the live layout
        const html2canvas = (await import("html2canvas")).default;
        const canvas = await html2canvas(elementRef.current, {
          backgroundColor: "#0A0A0A",
          scale: 2,
          useCORS: true,
        });
        const img = canvas.toDataURL("image/png");
        const orientation = canvas.width > canvas.height ? "landscape" : "portrait";
        const pdf = new jsPDF({ orientation, unit: "pt", format: "a4" });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const ratio = Math.min(pageW / canvas.width, pageH / canvas.height);
        const w = canvas.width * ratio;
        const h = canvas.height * ratio;
        pdf.addImage(img, "PNG", (pageW - w) / 2, (pageH - h) / 2, w, h);
        pdf.save(`${fbase}.pdf`);
      } else {
        // Build a simple table PDF from the data
        const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
        pdf.setFontSize(16);
        pdf.text(filename, 40, 40);
        pdf.setFontSize(10);
        let y = 70;
        const head = columns.map((c) => c.label).join("  |  ");
        pdf.text(head, 40, y);
        y += 14;
        pdf.setDrawColor(200);
        pdf.line(40, y, 800, y);
        y += 14;
        data.forEach((r) => {
          const line = columns.map((c) => String(getCellValue(r, c)).slice(0, 30)).join("  |  ");
          if (y > 560) {
            pdf.addPage();
            y = 40;
          }
          pdf.text(line, 40, y);
          y += 14;
        });
        pdf.save(`${fbase}.pdf`);
      }
      toast.success("PDF downloaded");
    } catch (e) {
      toast.error("PDF export failed: " + (e.message || e));
    }
    setOpen(false);
  };

  const exportPng = async () => {
    if (!elementRef?.current) {
      return toast.error("PNG export not available on this page");
    }
    try {
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(elementRef.current, {
        backgroundColor: "#0A0A0A",
        scale: 2,
        useCORS: true,
      });
      canvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, `${fbase}.png`);
        toast.success("PNG downloaded");
      }, "image/png");
    } catch (e) {
      toast.error("PNG export failed: " + (e.message || e));
    }
    setOpen(false);
  };

  return (
    <div className="relative inline-block" ref={wrapRef} data-testid={testid}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled || empty}
        data-testid={`${testid}-trigger`}
        className="inline-flex items-center gap-2 border border-white/10 bg-[#0A0A0A] text-white px-4 py-2 text-sm hover:border-[#4FA3FF] hover:text-[#4FA3FF] disabled:opacity-40 transition-colors duration-200"
      >
        <Download className="w-4 h-4" /> Export
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          className={`absolute z-30 mt-1 w-44 bg-[#0A0A0A] border border-white/15 shadow-xl ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <MenuItem onClick={exportCsv} icon={<FileText className="w-4 h-4" />} label="CSV (.csv)" testid={`${testid}-csv`} />
          <MenuItem onClick={exportXlsx} icon={<FileSpreadsheet className="w-4 h-4" />} label="Excel (.xlsx)" testid={`${testid}-xlsx`} />
          <MenuItem onClick={exportPdf} icon={<FileDown className="w-4 h-4" />} label="PDF (.pdf)" testid={`${testid}-pdf`} />
          {elementRef && (
            <MenuItem onClick={exportPng} icon={<FileImage className="w-4 h-4" />} label="PNG (.png)" testid={`${testid}-png`} />
          )}
        </div>
      )}
    </div>
  );
}

function MenuItem({ onClick, icon, label, testid }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testid}
      className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-white hover:bg-[#4FA3FF]/10 hover:text-[#4FA3FF] transition-colors duration-150 text-left"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
