import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Upload, Save, Loader2, FileCode } from "lucide-react";
import SvgRenderer, { extractPlaceholders } from "./SvgRenderer";

// type: 'certificate' | 'offer_letter'
export default function SvgTemplateEditor({ type }) {
  const [svg, setSvg] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewValues, setPreviewValues] = useState({});

  useEffect(() => {
    api.get(`/admin/doc-templates/${type}`)
      .then(({ data }) => setSvg(data.svg || ""))
      .catch(() => {});
  }, [type]);

  const placeholders = useMemo(() => extractPlaceholders(svg), [svg]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".svg") && file.type !== "image/svg+xml") {
      toast.error("Upload an .svg file");
      e.target.value = "";
      return;
    }
    setLoading(true);
    try {
      let text = await file.text();
      if (!text.includes("<svg")) {
        toast.error("File does not appear to be a valid SVG");
        return;
      }
      // Rewrite the bare 'C.png' reference (CWT certificate background) to our hosted asset
      text = text.replace(/(xlink:href|href)=("|')C\.png\2/gi, '$1=$2/cwt-cert-bg.png$2');
      setSvg(text);
      const found = extractPlaceholders(text);
      toast.success(
        found.length
          ? `Loaded — detected ${found.length} placeholder${found.length > 1 ? "s" : ""}`
          : "Loaded — no {{placeholders}} detected"
      );
    } catch (err) {
      toast.error(`Read failed: ${err.message}`);
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const save = async () => {
    if (!svg) {
      toast.error("Upload an SVG first");
      return;
    }
    setSaving(true);
    try {
      await api.put(`/admin/doc-templates/${type}`, { type, svg });
      toast.success("Template saved");
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" data-testid={`svg-tpl-editor-${type}`}>
      {/* LEFT */}
      <div className="lg:col-span-4 space-y-6">
        <div className="bg-[#0A0A0A] border border-white/10 p-5 space-y-3">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Step 1 — Upload SVG</div>
          <label className="block">
            <input
              type="file"
              accept=".svg,image/svg+xml"
              onChange={handleUpload}
              className="hidden"
              data-testid="svg-upload-input"
            />
            <span
              data-testid="svg-upload-btn"
              className="inline-flex w-full justify-center items-center gap-2 bg-[#002FA7] text-white px-4 py-3 text-sm font-mono-tag cursor-pointer hover:bg-[#001F75] transition-colors duration-200"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {loading ? "Reading…" : (svg ? "Replace SVG" : "Upload SVG Template")}
            </span>
          </label>
          <p className="text-[10px] text-white/40 font-mono-tag leading-relaxed">
            Use placeholders like <span className="text-[#4FA3FF]">{"{{name}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{id}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{from_date}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{till_date}}"}</span>{" "}
            <span className="text-[#4FA3FF]">{"{{domain}}"}</span> in your SVG.{" "}
            {type === "offer_letter" && "For 6 pages, stack them vertically inside one SVG."}
          </p>
        </div>

        {svg && (
          <>
            <div className="bg-[#0A0A0A] border border-white/10 p-5" data-testid="svg-placeholders-panel">
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3 flex items-center gap-2">
                <FileCode className="w-3 h-3" /> Detected Placeholders
              </div>
              {placeholders.length === 0 ? (
                <div className="text-xs text-white/40 font-mono-tag">
                  No <span className="text-[#4FA3FF]">{"{{ }}"}</span> tokens found in your SVG.
                </div>
              ) : (
                <div className="space-y-2" data-testid="svg-preview-values">
                  <p className="text-[10px] text-white/40 font-mono-tag mb-2">Try sample values below to preview:</p>
                  {placeholders.map((k) => (
                    <div key={k} className="flex flex-col">
                      <label className="text-[10px] font-mono-tag uppercase tracking-widest text-white/50 mb-1">
                        {"{{"}{k}{"}}"}
                      </label>
                      <input
                        type="text"
                        value={previewValues[k] || ""}
                        onChange={(e) => setPreviewValues({ ...previewValues, [k]: e.target.value })}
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
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">/ Step 2 — Save</div>
              <button
                onClick={save}
                disabled={saving}
                data-testid="svg-tpl-save"
                className="inline-flex items-center gap-2 bg-[#E53935] text-white px-5 py-3 text-sm hover:bg-[#b9211c] disabled:opacity-50 transition-colors duration-200 w-full justify-center"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {saving ? "Saving…" : "Save Template"}
              </button>
            </div>
          </>
        )}
      </div>

      {/* RIGHT — preview */}
      <div className="lg:col-span-8">
        {!svg ? (
          <div
            className="border-2 border-dashed border-white/15 p-20 text-center text-white/40 font-mono-tag"
            data-testid="svg-tpl-empty"
          >
            Upload an SVG to preview your template
          </div>
        ) : (
          <div className="bg-white/5 border border-white/10 p-5">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-white/60 mb-3">
              / Live Preview
            </div>
            <div className="overflow-auto max-h-[80vh] flex justify-center bg-[#1a1a1a] p-4">
              <SvgRenderer
                svg={svg}
                values={previewValues}
                qrUrl={previewValues.QR_CODE ? "" : `${window.location.origin}/verify-certificate?id=PREVIEW`}
                testid="svg-tpl-preview"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
