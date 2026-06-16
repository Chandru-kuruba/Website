import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { pdfToImages, imageToPage } from "../lib/docTemplate";
import TemplateRenderer from "./TemplateRenderer";
import { Plus, Trash2, Save, Upload, Loader2 } from "lucide-react";

// type: 'certificate' | 'offer_letter'
// fieldPresets: [{ key, label, placeholder }]
export default function TemplateEditor({ type, fieldPresets }) {
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activePage, setActivePage] = useState(0);
  const [selectedKey, setSelectedKey] = useState(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    api.get(`/admin/doc-templates/${type}`)
      .then(({ data }) => setPages(data.pages || []))
      .catch(() => {});
  }, [type]);

  const currentPage = pages[activePage];
  const selectedField = useMemo(
    () => currentPage?.fields?.find((f) => f.key === selectedKey) || null,
    [currentPage, selectedKey]
  );

  const updatePages = (newPages) => setPages(newPages);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      let newPages = [];
      if (file.type === "application/pdf") {
        newPages = await pdfToImages(file, 1.5);
      } else if (file.type.startsWith("image/")) {
        newPages = [await imageToPage(file)];
      } else {
        toast.error("Upload a PDF or image file");
        return;
      }
      // Carry over fields from old pages by index (admin re-uploads w/ same layout)
      const merged = newPages.map((p, i) => ({
        ...p,
        fields: pages[i]?.fields || [],
      }));
      setPages(merged);
      setActivePage(0);
      toast.success(`Loaded ${merged.length} page(s)`);
    } catch (err) {
      toast.error(`Upload failed: ${err.message}`);
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const addField = (preset) => {
    if (!currentPage) {
      toast.error("Upload a template first");
      return;
    }
    if (currentPage.fields.some((f) => f.key === preset.key)) {
      toast.error("Field already added on this page");
      return;
    }
    const newField = {
      key: preset.key,
      label: preset.label,
      placeholder: preset.placeholder || `{{${preset.key}}}`,
      x: 50,
      y: 50,
      font_size: 36,
      color: "#0A0A0A",
      font_weight: "bold",
      font_family: "serif",
      align: "center",
      max_width: 60,
    };
    const next = [...pages];
    next[activePage] = { ...currentPage, fields: [...currentPage.fields, newField] };
    updatePages(next);
    setSelectedKey(preset.key);
  };

  const updateSelected = (patch) => {
    if (!selectedField) return;
    const next = [...pages];
    next[activePage] = {
      ...currentPage,
      fields: currentPage.fields.map((f) => (f.key === selectedField.key ? { ...f, ...patch } : f)),
    };
    updatePages(next);
  };

  const removeSelected = () => {
    if (!selectedField) return;
    const next = [...pages];
    next[activePage] = {
      ...currentPage,
      fields: currentPage.fields.filter((f) => f.key !== selectedField.key),
    };
    updatePages(next);
    setSelectedKey(null);
  };

  const moveField = (key, x, y) => {
    const next = [...pages];
    next[activePage] = {
      ...currentPage,
      fields: currentPage.fields.map((f) => (f.key === key ? { ...f, x, y } : f)),
    };
    updatePages(next);
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/admin/doc-templates/${type}`, { type, pages });
      toast.success("Template saved");
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setSaving(false);
    }
  };

  const usedKeys = new Set(currentPage?.fields?.map((f) => f.key) || []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" data-testid={`tpl-editor-${type}`}>
      {/* LEFT: Upload + tools */}
      <div className="lg:col-span-4 space-y-6">
        <div className="bg-[#0A0A0A] border border-white/10 p-5 space-y-3">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Step 1 — Upload</div>
          <label className="block">
            <input
              type="file"
              accept={type === "certificate" ? "image/*" : "application/pdf,image/*"}
              onChange={handleUpload}
              className="hidden"
              data-testid="tpl-upload-input"
            />
            <span
              data-testid="tpl-upload-btn"
              className="inline-flex w-full justify-center items-center gap-2 bg-[#002FA7] text-white px-4 py-3 text-sm font-mono-tag cursor-pointer hover:bg-[#001F75] transition-colors duration-200"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {loading ? "Processing…" : (type === "certificate" ? "Upload Certificate Image" : "Upload Offer Letter PDF/Images")}
            </span>
          </label>
          <p className="text-[10px] text-white/40 font-mono-tag leading-relaxed">
            {type === "certificate"
              ? "PNG/JPG of your certificate background. Field positions are dragged below."
              : "PDF (preferred) — each page is rendered to an image. Then drag {{name}}/{{domain}}/{{date}} into place."}
          </p>
        </div>

        {pages.length > 0 && (
          <>
            <div className="bg-[#0A0A0A] border border-white/10 p-5">
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">/ Step 2 — Add Fields</div>
              <div className="grid grid-cols-2 gap-2">
                {fieldPresets.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => addField(p)}
                    disabled={usedKeys.has(p.key)}
                    data-testid={`tpl-add-${p.key}`}
                    className="text-xs border border-white/10 px-3 py-2 text-left hover:border-[#002FA7] disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-200"
                  >
                    <Plus className="w-3 h-3 inline mr-1" /> {p.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-white/40 font-mono-tag mt-3">
                Drag fields directly on the page · click to select · tweak styles below.
              </p>
            </div>

            {selectedField && (
              <div className="bg-[#0A0A0A] border border-[#002FA7] p-5 space-y-3" data-testid="tpl-field-inspector">
                <div className="flex items-center justify-between">
                  <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#4FA3FF]">
                    / Edit: {selectedField.label}
                  </div>
                  <button onClick={removeSelected} data-testid="tpl-remove-field" className="text-white/40 hover:text-[#E53935]">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <Slider label="X (% from left)" value={selectedField.x} min={0} max={100} onChange={(v) => updateSelected({ x: v })} testid="tpl-x" />
                <Slider label="Y (% from top)" value={selectedField.y} min={0} max={100} onChange={(v) => updateSelected({ y: v })} testid="tpl-y" />
                <Slider label="Font size" value={selectedField.font_size} min={10} max={120} onChange={(v) => updateSelected({ font_size: v })} testid="tpl-fs" />
                <Slider label="Max width %" value={selectedField.max_width} min={10} max={100} onChange={(v) => updateSelected({ max_width: v })} testid="tpl-mw" />

                <div className="grid grid-cols-2 gap-2">
                  <SelectField label="Weight" value={selectedField.font_weight} options={["normal", "bold"]} onChange={(v) => updateSelected({ font_weight: v })} testid="tpl-weight" />
                  <SelectField label="Align" value={selectedField.align} options={["left", "center", "right"]} onChange={(v) => updateSelected({ align: v })} testid="tpl-align" />
                  <SelectField label="Family" value={selectedField.font_family} options={["serif", "sans-serif", "monospace"]} onChange={(v) => updateSelected({ font_family: v })} testid="tpl-family" />
                  <div className="flex flex-col">
                    <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Color</label>
                    <input
                      type="color"
                      value={selectedField.color}
                      onChange={(e) => updateSelected({ color: e.target.value })}
                      data-testid="tpl-color"
                      className="bg-[#0A0A0A] border border-white/10 h-9 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="bg-[#0A0A0A] border border-white/10 p-5">
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">/ Step 3 — Save</div>
              <button
                onClick={save}
                disabled={saving}
                data-testid="tpl-save"
                className="inline-flex items-center gap-2 bg-[#E53935] text-white px-5 py-3 text-sm hover:bg-[#b9211c] disabled:opacity-50 transition-colors duration-200 w-full justify-center"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {saving ? "Saving…" : "Save Template"}
              </button>
            </div>
          </>
        )}
      </div>

      {/* RIGHT: Page preview */}
      <div className="lg:col-span-8">
        {pages.length === 0 ? (
          <div className="border-2 border-dashed border-white/15 p-20 text-center text-white/40 font-mono-tag" data-testid="tpl-no-pages">
            Upload a template to start designing
          </div>
        ) : (
          <div className="bg-white/5 border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex gap-2 flex-wrap" data-testid="tpl-page-tabs">
                {pages.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => { setActivePage(i); setSelectedKey(null); }}
                    data-testid={`tpl-page-tab-${i}`}
                    className={`text-xs font-mono-tag px-3 py-1.5 border transition-colors duration-200 ${
                      activePage === i ? "bg-[#002FA7] text-white border-[#002FA7]" : "border-white/10 text-white/60"
                    }`}
                  >
                    Page {i + 1}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs text-white/60 font-mono-tag">
                Zoom
                <input type="range" min="0.2" max="1" step="0.05" value={scale} onChange={(e) => setScale(parseFloat(e.target.value))} data-testid="tpl-zoom" />
                <span>{Math.round(scale * 100)}%</span>
              </div>
            </div>
            <div className="overflow-auto max-h-[75vh] flex justify-center bg-[#1a1a1a] p-4">
              <TemplateRenderer
                page={currentPage}
                pageIndex={activePage}
                editable
                selectedKey={selectedKey}
                onSelectField={setSelectedKey}
                onMoveField={moveField}
                scale={scale}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, onChange, testid }) {
  return (
    <div>
      <div className="flex justify-between text-xs font-mono-tag text-white/60 mb-1">
        <span>{label}</span>
        <span>{Number(value).toFixed(0)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        data-testid={testid}
        className="w-full"
      />
    </div>
  );
}

function SelectField({ label, value, options, onChange, testid }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="bg-[#0A0A0A] border border-white/10 text-white px-2 py-1.5 text-xs"
      >
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </div>
  );
}
