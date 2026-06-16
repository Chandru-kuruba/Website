import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import {
  Upload,
  Save,
  Loader2,
  FileCode,
  Image as ImageIcon,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import SvgRenderer, { extractPlaceholdersFromPages } from "./SvgRenderer";

// Helper: read a file as a data URL (base64)
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error("Read failed"));
    r.readAsDataURL(file);
  });
}

// Helper: read a file as text
function fileToText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error || new Error("Read failed"));
    r.readAsText(file);
  });
}

// Normalize SVG pasted/uploaded by the user:
// - Rewrites the bare "C.png" reference (used in the legacy template) to our
//   hosted asset so it doesn't 404 when rendered standalone.
// - Strips the redundant full-page <image href="C.png" ... /> tag so it does
//   not paint over the new background-image layer we render behind the SVG.
function normalizeSvgInput(text) {
  if (!text || typeof text !== "string") return text || "";
  // Drop the inline C.png background — we render the user's uploaded bg image
  // behind the SVG instead.
  text = text.replace(
    /<image\b[^>]*(?:xlink:href|href)\s*=\s*["']C\.png["'][^>]*\/?\s*>/gi,
    "",
  );
  // Any remaining C.png references → hosted asset.
  text = text.replace(/(xlink:href|href)=("|')C\.png\2/gi, '$1=$2/cwt-cert-bg.png$2');
  return text;
}

const BLANK_PAGE = { background_b64: "", svg: "" };

// Reference list of common placeholders the admin can drop into the SVG
// overlay. Shown as click-to-copy chips in the editor.
const COMMON_PLACEHOLDERS = {
  certificate: [
    { tag: "STUDENT_NAME", desc: "Full student name" },
    { tag: "INTERNSHIP_DOMAIN", desc: "Internship domain / track" },
    { tag: "CERTIFICATE_ID", desc: "Unique certificate ID" },
    { tag: "START_DATE", desc: "Internship start date" },
    { tag: "END_DATE", desc: "Internship end / completion date" },
    { tag: "ISSUE_DATE", desc: "Certificate issue date" },
    { tag: "QR_CODE", desc: "Verification QR (use inside <image href>)" },
    { tag: "duration", desc: "Internship duration label" },
  ],
  offer_letter: [
    { tag: "name", desc: "Student full name" },
    { tag: "domain", desc: "Internship domain / track" },
    { tag: "offer_id", desc: "Unique offer letter ID" },
    { tag: "id", desc: "Alias of offer_id" },
    { tag: "issue_date", desc: "Date the offer was issued" },
    { tag: "start_date", desc: "Internship start date" },
    { tag: "end_date", desc: "Internship end date" },
    { tag: "stipend", desc: "Monthly stipend (e.g. ₹5,000)" },
    { tag: "allowance", desc: "Allowance / perks" },
    { tag: "acceptance_date", desc: "Last date to accept the offer" },
    { tag: "from_date", desc: "Alias of start_date" },
    { tag: "till_date", desc: "Alias of end_date" },
  ],
};

// type: 'certificate' | 'offer_letter'
// certificate => single page only; offer_letter => unlimited pages
export default function SvgTemplateEditor({ type }) {
  const multiPage = type === "offer_letter";
  const [pages, setPages] = useState([{ ...BLANK_PAGE }]);
  const [saving, setSaving] = useState(false);
  const [previewValues, setPreviewValues] = useState({});

  useEffect(() => {
    api
      .get(`/admin/doc-templates/${type}`)
      .then(({ data }) => {
        if (Array.isArray(data?.svg_pages) && data.svg_pages.length) {
          setPages(
            data.svg_pages.map((p) => ({
              background_b64: p?.background_b64 || "",
              svg: p?.svg || "",
            })),
          );
        } else if (data?.svg) {
          // Backward compat: legacy single-svg template
          setPages([{ background_b64: "", svg: data.svg }]);
        } else {
          setPages([{ ...BLANK_PAGE }]);
        }
      })
      .catch(() => {});
  }, [type]);

  const placeholders = useMemo(() => extractPlaceholdersFromPages(pages), [pages]);
  const commonTags = COMMON_PLACEHOLDERS[type] || [];

  const copyTag = (tag) => {
    const token = `{{${tag}}}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(token).then(
        () => toast.success(`Copied ${token}`),
        () => toast.message(`Use ${token} in your SVG`),
      );
    } else {
      toast.message(`Use ${token} in your SVG`);
    }
  };

  const updatePage = (idx, patch) =>
    setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));

  const addPage = () => {
    if (!multiPage) return;
    setPages((prev) => [...prev, { ...BLANK_PAGE }]);
  };

  const removePage = (idx) => {
    setPages((prev) => {
      if (prev.length <= 1) return [{ ...BLANK_PAGE }];
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleBgUpload = async (idx, e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Upload a PNG / JPG image");
      return;
    }
    // Cap at ~5 MB to keep documents reasonable
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Background image must be under 5 MB");
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      updatePage(idx, { background_b64: dataUrl });
      toast.success("Background uploaded");
    } catch (err) {
      toast.error(`Read failed: ${err.message}`);
    }
  };

  const handleSvgFileUpload = async (idx, e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".svg") && file.type !== "image/svg+xml") {
      toast.error("Upload a .svg file (or paste SVG code instead)");
      return;
    }
    try {
      let text = await fileToText(file);
      if (!text.includes("<svg")) {
        toast.error("File does not appear to be a valid SVG");
        return;
      }
      text = normalizeSvgInput(text);
      updatePage(idx, { svg: text });
      toast.success("SVG loaded");
    } catch (err) {
      toast.error(`Read failed: ${err.message}`);
    }
  };

  const save = async () => {
    // Validate: each page must have at least a background or SVG
    const hasAny = pages.some((p) => p.background_b64 || p.svg);
    if (!hasAny) {
      toast.error("Add a background image or SVG code first");
      return;
    }
    setSaving(true);
    try {
      // Trim empty trailing pages
      const cleaned = pages.filter((p) => p.background_b64 || p.svg);
      const firstSvg = cleaned.find((p) => p.svg)?.svg || "";
      await api.put(`/admin/doc-templates/${type}`, {
        type,
        svg: firstSvg, // legacy field
        svg_pages: cleaned,
      });
      toast.success("Template saved");
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" data-testid={`svg-tpl-editor-${type}`}>
      {/* LEFT — editor controls */}
      <div className="lg:col-span-5 space-y-5">
        <div className="bg-[#0A0A0A] border border-white/10 p-5 space-y-2">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">
            / Template Builder
          </div>
          <p className="text-[11px] text-white/50 font-mono-tag leading-relaxed">
            For each page: upload a <span className="text-[#4FA3FF]">background image</span> (PNG/JPG)
            and paste/upload the <span className="text-[#4FA3FF]">SVG overlay code</span> with
            tokens like{" "}
            <span className="text-[#4FA3FF]">{"{{name}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{id}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{from_date}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{till_date}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{domain}}"}</span>.{" "}
            {multiPage
              ? "Offer letters support unlimited pages — add one per sheet."
              : "Certificates are single-page only."}
          </p>
        </div>

        {commonTags.length > 0 && (
          <div className="bg-[#0A0A0A] border border-white/10 p-5" data-testid="svg-tag-reference">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#4FA3FF] mb-3">
              / Available placeholders — click to copy
            </div>
            <div className="flex flex-wrap gap-2" data-testid="svg-tag-chips">
              {commonTags.map((t) => (
                <button
                  type="button"
                  key={t.tag}
                  onClick={() => copyTag(t.tag)}
                  data-testid={`svg-tag-${t.tag}`}
                  title={t.desc}
                  className="group inline-flex flex-col items-start gap-0.5 border border-white/10 bg-black/30 hover:border-[#4FA3FF] hover:bg-[#4FA3FF]/10 transition-colors duration-200 px-3 py-2 text-left"
                >
                  <span className="font-mono text-[12px] text-[#4FA3FF] group-hover:text-white">
                    {"{{"}{t.tag}{"}}"}
                  </span>
                  <span className="text-[10px] text-white/40 font-mono-tag">{t.desc}</span>
                </button>
              ))}
            </div>
            <p className="text-[10px] text-white/40 font-mono-tag mt-3">
              Drop any of these tokens into your SVG{" "}
              <span className="text-white/60">&lt;text&gt;</span> elements — values get filled when
              the {type === "certificate" ? "certificate" : "offer letter"} is issued.
            </p>
          </div>
        )}

        {pages.map((page, idx) => (
          <PageCard
            key={idx}
            idx={idx}
            page={page}
            removable={multiPage || pages.length > 1}
            onRemove={() => removePage(idx)}
            onBgUpload={(e) => handleBgUpload(idx, e)}
            onBgClear={() => updatePage(idx, { background_b64: "" })}
            onSvgFile={(e) => handleSvgFileUpload(idx, e)}
            onSvgChange={(svg) => updatePage(idx, { svg: normalizeSvgInput(svg) })}
            onSvgClear={() => updatePage(idx, { svg: "" })}
          />
        ))}

        {multiPage && (
          <button
            type="button"
            onClick={addPage}
            data-testid="svg-tpl-add-page"
            className="w-full inline-flex justify-center items-center gap-2 border border-dashed border-white/20 text-white/70 px-4 py-3 text-sm font-mono-tag hover:border-[#4FA3FF] hover:text-[#4FA3FF] transition-colors duration-200"
          >
            <Plus className="w-4 h-4" /> Add another page
          </button>
        )}

        <div className="bg-[#0A0A0A] border border-white/10 p-5" data-testid="svg-placeholders-panel">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3 flex items-center gap-2">
            <FileCode className="w-3 h-3" /> Detected Placeholders
          </div>
          {placeholders.length === 0 ? (
            <div className="text-xs text-white/40 font-mono-tag">
              No <span className="text-[#4FA3FF]">{"{{ }}"}</span> tokens found in your SVG overlays.
            </div>
          ) : (
            <div className="space-y-2" data-testid="svg-preview-values">
              <p className="text-[10px] text-white/40 font-mono-tag mb-2">
                Sample values for live preview:
              </p>
              {placeholders.map((k) => (
                <div key={k} className="flex flex-col">
                  <label className="text-[10px] font-mono-tag uppercase tracking-widest text-white/50 mb-1">
                    {"{{"}
                    {k}
                    {"}}"}
                  </label>
                  <input
                    type="text"
                    value={previewValues[k] || ""}
                    onChange={(e) =>
                      setPreviewValues({ ...previewValues, [k]: e.target.value })
                    }
                    placeholder={k}
                    data-testid={`svg-preview-${k}`}
                    className="bg-[#0A0A0A] border border-white/10 text-white px-2 py-1.5 text-xs focus:outline-none focus:border-[#002FA7]"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-5">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">
            / Save Template
          </div>
          <button
            onClick={save}
            disabled={saving}
            data-testid="svg-tpl-save"
            className="inline-flex items-center gap-2 bg-[#E53935] text-white px-5 py-3 text-sm hover:bg-[#b9211c] disabled:opacity-50 transition-colors duration-200 w-full justify-center"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? "Saving…" : `Save ${multiPage ? `${pages.length}-page ` : ""}Template`}
          </button>
        </div>
      </div>

      {/* RIGHT — preview */}
      <div className="lg:col-span-7">
        {pages.every((p) => !p.background_b64 && !p.svg) ? (
          <div
            className="border-2 border-dashed border-white/15 p-20 text-center text-white/40 font-mono-tag"
            data-testid="svg-tpl-empty"
          >
            Upload a background and/or paste SVG code to preview your template
          </div>
        ) : (
          <div className="bg-white/5 border border-white/10 p-5">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-white/60 mb-3">
              / Live Preview {multiPage && `(${pages.length} page${pages.length > 1 ? "s" : ""})`}
            </div>
            <div className="overflow-auto max-h-[80vh] flex justify-center bg-[#1a1a1a] p-4">
              <SvgRenderer
                pages={pages}
                values={previewValues}
                previewScale={0.6}
                qrUrl={
                  previewValues.QR_CODE
                    ? ""
                    : `${window.location.origin}/verify-certificate?id=PREVIEW`
                }
                testid="svg-tpl-preview"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PageCard({
  idx,
  page,
  removable,
  onRemove,
  onBgUpload,
  onBgClear,
  onSvgFile,
  onSvgChange,
  onSvgClear,
}) {
  return (
    <div
      className="bg-[#0A0A0A] border border-white/10 p-5 space-y-4"
      data-testid={`svg-tpl-page-${idx}`}
    >
      <div className="flex items-center justify-between">
        <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#4FA3FF]">
          / Page {idx + 1}
        </div>
        {removable && (
          <button
            type="button"
            onClick={onRemove}
            data-testid={`svg-tpl-page-${idx}-remove`}
            className="text-white/40 hover:text-[#E53935] inline-flex items-center gap-1 text-xs font-mono-tag"
          >
            <Trash2 className="w-3 h-3" /> Remove
          </button>
        )}
      </div>

      {/* Background image */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <div className="text-[10px] font-mono-tag uppercase tracking-widest text-white/60">
            Background image
          </div>
          <div className="text-[9px] font-mono-tag text-white/35">
            bg stretches to your SVG's viewBox size
          </div>
        </div>
        {page.background_b64 ? (
          <div className="flex items-start gap-3">
            <img
              src={page.background_b64}
              alt="bg preview"
              className="w-24 h-32 object-cover border border-white/10"
              data-testid={`svg-tpl-page-${idx}-bg-thumb`}
            />
            <div className="flex flex-col gap-2">
              <label className="block">
                <input
                  type="file"
                  accept="image/*"
                  onChange={onBgUpload}
                  className="hidden"
                  data-testid={`svg-tpl-page-${idx}-bg-replace-input`}
                />
                <span
                  data-testid={`svg-tpl-page-${idx}-bg-replace-btn`}
                  className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-3 py-2 text-xs font-mono-tag cursor-pointer hover:bg-[#001F75] transition-colors duration-200"
                >
                  <Upload className="w-3 h-3" /> Replace
                </span>
              </label>
              <button
                type="button"
                onClick={onBgClear}
                data-testid={`svg-tpl-page-${idx}-bg-clear`}
                className="inline-flex items-center gap-2 border border-white/10 text-white/70 px-3 py-2 text-xs font-mono-tag hover:border-[#E53935] hover:text-[#E53935]"
              >
                <X className="w-3 h-3" /> Remove
              </button>
            </div>
          </div>
        ) : (
          <label className="block">
            <input
              type="file"
              accept="image/*"
              onChange={onBgUpload}
              className="hidden"
              data-testid={`svg-tpl-page-${idx}-bg-input`}
            />
            <span
              data-testid={`svg-tpl-page-${idx}-bg-btn`}
              className="inline-flex w-full justify-center items-center gap-2 bg-[#002FA7] text-white px-3 py-2.5 text-xs font-mono-tag cursor-pointer hover:bg-[#001F75] transition-colors duration-200"
            >
              <ImageIcon className="w-3.5 h-3.5" /> Upload background (PNG / JPG)
            </span>
          </label>
        )}
      </div>

      {/* SVG overlay */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-[10px] font-mono-tag uppercase tracking-widest text-white/60">
            SVG overlay code
          </div>
          <div className="flex items-center gap-2">
            <label className="block">
              <input
                type="file"
                accept=".svg,image/svg+xml"
                onChange={onSvgFile}
                className="hidden"
                data-testid={`svg-tpl-page-${idx}-svg-file-input`}
              />
              <span
                data-testid={`svg-tpl-page-${idx}-svg-file-btn`}
                className="inline-flex items-center gap-1 text-[10px] font-mono-tag text-white/70 hover:text-[#4FA3FF] cursor-pointer"
              >
                <Upload className="w-3 h-3" /> Upload .svg
              </span>
            </label>
            {page.svg && (
              <button
                type="button"
                onClick={onSvgClear}
                data-testid={`svg-tpl-page-${idx}-svg-clear`}
                className="inline-flex items-center gap-1 text-[10px] font-mono-tag text-white/40 hover:text-[#E53935]"
              >
                <X className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
        </div>
        <textarea
          value={page.svg || ""}
          onChange={(e) => onSvgChange(e.target.value)}
          placeholder={`Paste SVG code here, e.g.\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 794 1123">\n  <text x="397" y="540" font-size="36" text-anchor="middle">{{name}}</text>\n</svg>`}
          rows={8}
          spellCheck={false}
          data-testid={`svg-tpl-page-${idx}-svg-textarea`}
          className="w-full bg-black border border-white/10 text-white/80 px-3 py-2 text-[11px] font-mono leading-relaxed focus:outline-none focus:border-[#002FA7] resize-y"
        />
      </div>
    </div>
  );
}
