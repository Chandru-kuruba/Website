import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { BLOG_CATEGORIES } from "../../lib/constants";

const EMPTY = { title: "", slug: "", category: BLOG_CATEGORIES[0], excerpt: "", content: "", cover_image: "", tags: "", is_published: true };

export default function AdminBlog() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = () => api.get("/blog").then(({ data }) => setRows(data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/admin/blog", {
        ...form,
        slug: form.slug || undefined,
        tags: typeof form.tags === "string" ? form.tags.split(",").map((s) => s.trim()).filter(Boolean) : form.tags,
      });
      toast.success("Post created");
      setOpen(false);
      setForm(EMPTY);
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Delete post?")) return;
    await api.delete(`/admin/blog/${id}`);
    load();
  };

  return (
    <div className="p-8" data-testid="admin-blog">
      <div className="flex items-end justify-between">
        <AdminHeader title="Blog Posts" tag="Content" subtitle="SEO-optimized articles published to the public blog." />
        <button data-testid="post-new" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] mb-8 transition-colors duration-200">
          <Plus className="w-4 h-4" /> New
        </button>
      </div>

      {open && (
        <form onSubmit={submit} className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="post-form">
          <In label="Title *" required value={form.title} onChange={(v) => setForm({ ...form, title: v })} testid="post-title" />
          <In label="Slug (auto if empty)" value={form.slug} onChange={(v) => setForm({ ...form, slug: v })} testid="post-slug" />
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Category *</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} data-testid="post-cat" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm">
              {BLOG_CATEGORIES.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <In label="Cover Image URL" value={form.cover_image} onChange={(v) => setForm({ ...form, cover_image: v })} testid="post-cover" />
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Excerpt *</label>
            <textarea required rows={2} value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} data-testid="post-excerpt" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm" />
          </div>
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Content (HTML) *</label>
            <textarea required rows={8} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} data-testid="post-content" className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm font-mono-tag" />
          </div>
          <In label="Tags (comma)" value={form.tags} onChange={(v) => setForm({ ...form, tags: v })} testid="post-tags" />
          <div className="md:col-span-2 flex gap-2">
            <button type="submit" data-testid="post-submit" className="bg-[#002FA7] px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200">Publish</button>
            <button type="button" onClick={() => setOpen(false)} className="border border-white/10 px-5 py-2 text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-white/5"><tr><Th>Title</Th><Th>Category</Th><Th>Slug</Th><Th>Date</Th><Th></Th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-white/40 font-mono-tag">No posts yet.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className="border-t border-white/10" data-testid={`post-row-${p.id}`}>
                <Td>{p.title}</Td>
                <Td className="text-xs font-mono-tag text-[#E53935]">{p.category}</Td>
                <Td className="text-xs font-mono-tag">{p.slug}</Td>
                <Td className="text-xs">{new Date(p.created_at).toLocaleDateString()}</Td>
                <Td><button data-testid={`post-delete-${p.id}`} onClick={() => del(p.id)} className="text-white/40 hover:text-[#E53935]"><Trash2 className="w-4 h-4" /></button></Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const Th = ({ children }) => <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
function In({ label, type = "text", value, onChange, testid, required }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input type={type} required={required} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid} className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]" />
    </div>
  );
}
