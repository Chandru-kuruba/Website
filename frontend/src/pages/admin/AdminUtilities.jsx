import { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import {
  Image as ImageIcon, Video, QrCode, Upload, Copy, ExternalLink,
  Download, Trash2, Plus, RefreshCw, Link as LinkIcon,
} from "lucide-react";
import AdminHeader from "./_AdminHeader";

const TABS = [
  { id: "images", label: "Images", icon: ImageIcon },
  { id: "videos", label: "Videos", icon: Video },
  { id: "qr",     label: "QR generator", icon: QrCode },
];

export default function AdminUtilities() {
  const [tab, setTab] = useState("images");

  return (
    <div className="p-8" data-testid="admin-utilities">
      <AdminHeader
        title="Utilities & Asset Library"
        tag="Tools"
        subtitle="Host images, save video links, and generate QR codes — all in one place."
      />

      <div className="mt-6 flex items-center gap-1 border-b border-white/10">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            data-testid={`util-tab-${id}`}
            className={`px-4 py-2.5 inline-flex items-center gap-2 text-sm font-mono-tag border-b-2 -mb-px transition-colors ${
              tab === id
                ? "border-[#FFD43B] text-[#FFD43B]"
                : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-8">
        {tab === "images" && <ImagesPanel />}
        {tab === "videos" && <VideosPanel />}
        {tab === "qr"     && <QRPanel />}
      </div>
    </div>
  );
}

function ImagesPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showUrlForm, setShowUrlForm] = useState(false);
  const fileRef = useRef(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/assets?kind=image");
      setRows(Array.isArray(data) ? data : []);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const onUpload = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", file.name);
    try {
      await api.post("/admin/assets/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success("Image uploaded");
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
  };

  const onDelete = async (id) => {
    if (!window.confirm("Delete this image?")) return;
    await api.delete(`/admin/assets/${id}`);
    toast.success("Deleted");
    load();
  };

  return (
    <div data-testid="util-images-panel">
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <input ref={fileRef} type="file" accept="image/*" className="hidden"
          data-testid="image-upload-input"
          onChange={(e) => { onUpload(e.target.files?.[0]); e.target.value = ""; }} />
        <button onClick={() => fileRef.current?.click()}
          data-testid="image-upload-btn"
          className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107]">
          <Upload className="w-3.5 h-3.5" /> Upload image
        </button>
        <button onClick={() => setShowUrlForm((v) => !v)}
          data-testid="image-add-url-btn"
          className="border border-white/15 text-white px-4 py-2 text-xs font-medium inline-flex items-center gap-1.5 hover:border-white/40">
          <LinkIcon className="w-3.5 h-3.5" /> Add by URL
        </button>
        <button onClick={load} className="text-white/40 hover:text-white p-2" data-testid="image-refresh">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {showUrlForm && <AddUrlForm kind="image" onSaved={() => { setShowUrlForm(false); load(); }} />}

      {rows.length === 0 ? (
        <div className="text-white/40 text-sm font-mono-tag border border-dashed border-white/10 p-12 text-center">
          No images yet. Upload one or add by URL above.
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4" data-testid="images-grid">
          {rows.map((r) => <ImageCard key={r.id} asset={r} onDelete={() => onDelete(r.id)} />)}
        </div>
      )}
    </div>
  );
}

function ImageCard({ asset, onDelete }) {
  const fullUrl = asset.url?.startsWith("http")
    ? asset.url
    : `${window.location.origin}${asset.url}`;
  const copy = () => { navigator.clipboard.writeText(fullUrl); toast.success("URL copied"); };
  return (
    <div className="bg-[#0A0A0A] border border-white/10 overflow-hidden group" data-testid={`image-card-${asset.id}`}>
      <div className="aspect-square bg-black/40 flex items-center justify-center overflow-hidden">
        <img src={fullUrl} alt={asset.title} loading="lazy"
          className="w-full h-full object-contain" />
      </div>
      <div className="p-3">
        <div className="text-white text-xs font-medium truncate" title={asset.title}>{asset.title}</div>
        <div className="text-[10px] text-white/40 font-mono mt-1 truncate" title={fullUrl}>{fullUrl}</div>
        <div className="flex items-center gap-1 mt-2">
          <button onClick={copy} title="Copy URL"
            data-testid={`image-copy-${asset.id}`}
            className="flex-1 text-[10px] uppercase tracking-widest font-mono-tag text-white/70 hover:text-white border border-white/10 py-1.5 inline-flex items-center justify-center gap-1">
            <Copy className="w-3 h-3" /> Copy
          </button>
          <a href={fullUrl} target="_blank" rel="noreferrer" title="Open"
            data-testid={`image-open-${asset.id}`}
            className="text-[10px] text-white/70 hover:text-[#FFD43B] border border-white/10 py-1.5 px-2 inline-flex items-center justify-center">
            <ExternalLink className="w-3 h-3" />
          </a>
          <button onClick={onDelete} title="Delete"
            data-testid={`image-delete-${asset.id}`}
            className="text-[10px] text-white/70 hover:text-red-400 border border-white/10 py-1.5 px-2 inline-flex items-center justify-center">
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

function VideosPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/assets?kind=video");
      setRows(Array.isArray(data) ? data : []);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const onDelete = async (id) => {
    if (!window.confirm("Delete this video?")) return;
    await api.delete(`/admin/assets/${id}`);
    toast.success("Deleted");
    load();
  };

  return (
    <div data-testid="util-videos-panel">
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <button onClick={() => setShowAdd((v) => !v)}
          data-testid="video-add-btn"
          className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107]">
          <Plus className="w-3.5 h-3.5" /> Add video URL
        </button>
        <button onClick={load} className="text-white/40 hover:text-white p-2" data-testid="video-refresh">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
        <span className="text-[11px] text-white/40 font-mono-tag">
          Tip: paste YouTube, Vimeo or any direct .mp4 URL.
        </span>
      </div>

      {showAdd && <AddUrlForm kind="video" onSaved={() => { setShowAdd(false); load(); }} />}

      {rows.length === 0 ? (
        <div className="text-white/40 text-sm font-mono-tag border border-dashed border-white/10 p-12 text-center">
          No videos yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="videos-grid">
          {rows.map((r) => <VideoCard key={r.id} asset={r} onDelete={() => onDelete(r.id)} />)}
        </div>
      )}
    </div>
  );
}

function VideoCard({ asset, onDelete }) {
  const copy = () => { navigator.clipboard.writeText(asset.url); toast.success("URL copied"); };
  return (
    <div className="bg-[#0A0A0A] border border-white/10 p-4" data-testid={`video-card-${asset.id}`}>
      <div className="aspect-video bg-black flex items-center justify-center mb-3 border border-white/10">
        <Video className="w-10 h-10 text-white/30" />
      </div>
      <div className="text-white text-sm font-medium">{asset.title}</div>
      <div className="text-[10px] text-white/40 font-mono mt-1 truncate" title={asset.url}>{asset.url}</div>
      {asset.description && (
        <div className="text-[11px] text-white/60 mt-2 line-clamp-2">{asset.description}</div>
      )}
      <div className="flex items-center gap-1 mt-3">
        <button onClick={copy}
          data-testid={`video-copy-${asset.id}`}
          className="flex-1 text-[10px] uppercase tracking-widest font-mono-tag text-white/70 hover:text-white border border-white/10 py-1.5 inline-flex items-center justify-center gap-1">
          <Copy className="w-3 h-3" /> Copy URL
        </button>
        <a href={asset.url} target="_blank" rel="noreferrer"
          data-testid={`video-open-${asset.id}`}
          className="text-[10px] text-white/70 hover:text-[#FFD43B] border border-white/10 py-1.5 px-2">
          <ExternalLink className="w-3 h-3" />
        </a>
        <button onClick={onDelete}
          data-testid={`video-delete-${asset.id}`}
          className="text-[10px] text-white/70 hover:text-red-400 border border-white/10 py-1.5 px-2">
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

function AddUrlForm({ kind, onSaved }) {
  const [form, setForm] = useState({ title: "", url: "", description: "", thumbnail: "" });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!form.url || !form.title) return toast.error("Title and URL are required");
    setBusy(true);
    try {
      await api.post("/admin/assets", { kind, ...form });
      toast.success(`${kind === "image" ? "Image" : "Video"} added`);
      onSaved();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="bg-[#0A0A0A] border border-white/15 p-4 mb-6" data-testid={`add-url-form-${kind}`}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <input placeholder="Title *" value={form.title}
          data-testid={`asset-title-${kind}`}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          className="bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
        <input placeholder={kind === "image" ? "Image URL *" : "Video URL *"} value={form.url}
          data-testid={`asset-url-${kind}`}
          onChange={(e) => setForm({ ...form, url: e.target.value })}
          className="bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
        {kind === "video" && (
          <input placeholder="Thumbnail URL (optional)" value={form.thumbnail}
            onChange={(e) => setForm({ ...form, thumbnail: e.target.value })}
            className="bg-black/40 border border-white/10 px-3 py-2 text-white text-sm md:col-span-2" />
        )}
        <textarea rows={2} placeholder="Description (optional)" value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          className="bg-black/40 border border-white/10 px-3 py-2 text-white text-sm md:col-span-2 resize-y" />
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button onClick={save} disabled={busy}
          data-testid={`asset-save-${kind}`}
          className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold disabled:opacity-50 hover:bg-[#FFC107]">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

function QRPanel() {
  const [text, setText] = useState("https://chandwebtechnology.com");
  const [size, setSize] = useState(10);
  const [border, setBorder] = useState(2);
  const [dark, setDark] = useState("#0A0A0A");
  const [light, setLight] = useState("#FFFFFF");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    if (!text.trim()) return toast.error("Enter a URL or text");
    setBusy(true);
    try {
      const { data } = await api.post("/admin/qr/generate", {
        text: text.trim(), size, border, dark, light,
      });
      setResult(data);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setBusy(false); }
  };

  const download = (kind) => {
    if (!result) return;
    const link = document.createElement("a");
    if (kind === "png") {
      link.href = result.png_data_url;
      link.download = "qr-code.png";
    } else {
      const blob = new Blob([result.svg], { type: "image/svg+xml" });
      link.href = URL.createObjectURL(blob);
      link.download = "qr-code.svg";
    }
    link.click();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8" data-testid="util-qr-panel">
      <div>
        <h3 className="text-sm uppercase tracking-widest font-mono-tag text-white/50 mb-4">/ Configure</h3>
        <div className="space-y-4">
          <Field label="URL or text">
            <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)}
              data-testid="qr-text"
              placeholder="https://chandwebtechnology.com"
              className="w-full bg-black/40 border border-white/10 px-3 py-2 text-white text-sm font-mono resize-y" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label={`Box size (${size})`}>
              <input type="range" min="4" max="30" value={size}
                data-testid="qr-size"
                onChange={(e) => setSize(Number(e.target.value))}
                className="w-full" />
            </Field>
            <Field label={`Border (${border})`}>
              <input type="range" min="0" max="10" value={border}
                data-testid="qr-border"
                onChange={(e) => setBorder(Number(e.target.value))}
                className="w-full" />
            </Field>
            <Field label="Dark color">
              <input type="color" value={dark} onChange={(e) => setDark(e.target.value)}
                data-testid="qr-dark"
                className="w-full h-9 bg-black/40 border border-white/10 cursor-pointer" />
            </Field>
            <Field label="Light color">
              <input type="color" value={light} onChange={(e) => setLight(e.target.value)}
                data-testid="qr-light"
                className="w-full h-9 bg-black/40 border border-white/10 cursor-pointer" />
            </Field>
          </div>
          <button onClick={generate} disabled={busy}
            data-testid="qr-generate"
            className="w-full bg-[#FFD43B] text-[#0A0A0A] px-4 py-2.5 text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#FFC107] disabled:opacity-50">
            <QrCode className="w-4 h-4" /> {busy ? "Generating…" : "Generate QR"}
          </button>
        </div>
      </div>

      <div>
        <h3 className="text-sm uppercase tracking-widest font-mono-tag text-white/50 mb-4">/ Preview</h3>
        {!result ? (
          <div className="aspect-square bg-[#0A0A0A] border border-dashed border-white/10 flex items-center justify-center">
            <span className="text-white/30 font-mono-tag text-xs">QR will appear here</span>
          </div>
        ) : (
          <div data-testid="qr-result">
            <div className="bg-white p-6 inline-block w-full">
              <img src={result.png_data_url} alt="QR code" className="w-full max-w-sm mx-auto block" />
            </div>
            <div className="flex items-center gap-2 mt-3">
              <button onClick={() => download("png")}
                data-testid="qr-download-png"
                className="flex-1 bg-[#0A0A0A] border border-white/10 text-white px-4 py-2 text-xs font-mono-tag uppercase tracking-widest hover:border-[#FFD43B] inline-flex items-center justify-center gap-1.5">
                <Download className="w-3 h-3" /> PNG
              </button>
              <button onClick={() => download("svg")}
                data-testid="qr-download-svg"
                className="flex-1 bg-[#0A0A0A] border border-white/10 text-white px-4 py-2 text-xs font-mono-tag uppercase tracking-widest hover:border-[#FFD43B] inline-flex items-center justify-center gap-1.5">
                <Download className="w-3 h-3" /> SVG
              </button>
              <button onClick={() => { navigator.clipboard.writeText(result.png_data_url); toast.success("Data URL copied"); }}
                data-testid="qr-copy-dataurl"
                className="flex-1 bg-[#0A0A0A] border border-white/10 text-white px-4 py-2 text-xs font-mono-tag uppercase tracking-widest hover:border-[#FFD43B] inline-flex items-center justify-center gap-1.5">
                <Copy className="w-3 h-3" /> Copy
              </button>
            </div>
            <div className="mt-3 text-[10px] text-white/40 font-mono break-all">
              {result.text}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag block mb-1">{label}</span>
      {children}
    </label>
  );
}
