import { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Eye, EyeOff } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import { BLOG_CATEGORIES } from "../../lib/constants";
import RichEditor from "../../components/RichEditor";
import SelectionExportBar, { SelectAllCheckbox, RowCheckbox } from "../../components/SelectionExportBar";
import { useRowSelection } from "../../hooks/useRowSelection";

const EXPORT_COLUMNS = [
  { key: "title", label: "Title" },
  { key: "slug", label: "Slug" },
  { key: "category", label: "Category" },
  { key: "excerpt", label: "Excerpt" },
  { key: "tags", label: "Tags", value: (r) => (Array.isArray(r.tags) ? r.tags.join(", ") : r.tags || "") },
  { key: "is_published", label: "Published" },
  { key: "created_at", label: "Created" },
];

const EMPTY = {
  title: "",
  slug: "",
  category: BLOG_CATEGORIES[0],
  excerpt: "",
  content: "",
  cover_image: "",
  tags: "",
  is_published: true,
};

export default function AdminBlog() {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null); // post id when editing
  const [form, setForm] = useState(EMPTY);
  const tableRef = useRef(null);
  const sel = useRowSelection(rows);

  const load = () =>
    api.get("/admin/blog").then(({ data }) => setRows(data)).catch(() => {});

  useEffect(() => {
    load();
  }, []);

  const reset = () => {
    setForm(EMPTY);
    setEditing(null);
    setOpen(false);
  };

  const startEdit = (p) => {
    setForm({
      title: p.title || "",
      slug: p.slug || "",
      category: p.category || BLOG_CATEGORIES[0],
      excerpt: p.excerpt || "",
      content: p.content || "",
      cover_image: p.cover_image || "",
      tags: Array.isArray(p.tags) ? p.tags.join(", ") : p.tags || "",
      is_published: p.is_published !== false,
    });
    setEditing(p.id);
    setOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.content || form.content === "<p></p>") {
      toast.error("Content cannot be empty");
      return;
    }
    const payload = {
      ...form,
      slug: form.slug || undefined,
      tags:
        typeof form.tags === "string"
          ? form.tags.split(",").map((s) => s.trim()).filter(Boolean)
          : form.tags,
    };
    try {
      if (editing) {
        await api.put(`/admin/blog/${editing}`, payload);
        toast.success("Post updated");
      } else {
        await api.post("/admin/blog", payload);
        toast.success("Post created");
      }
      reset();
      load();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    }
  };

  const del = async (id) => {
    if (!window.confirm("Delete post?")) return;
    await api.delete(`/admin/blog/${id}`);
    if (editing === id) reset();
    load();
  };

  return (
    <div className="p-8" data-testid="admin-blog">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader
          title="Blog Posts"
          tag="Content"
          subtitle="SEO-optimised articles published to the public blog."
        />
        <div className="mb-8 flex items-center gap-2">
          <SelectionExportBar sel={sel} columns={EXPORT_COLUMNS} filename="blog_posts" elementRef={tableRef} testid="blog-export" />
          {!open && (
            <button
              data-testid="post-new"
              onClick={() => {
                setForm(EMPTY);
                setEditing(null);
                setOpen(true);
              }}
              className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm text-white hover:bg-[#001F75] transition-colors duration-200"
            >
              <Plus className="w-4 h-4" /> New
            </button>
          )}
        </div>
      </div>

      {open && (
        <form
          onSubmit={submit}
          className="bg-[#0A0A0A] border border-white/10 p-6 mb-8 grid grid-cols-1 md:grid-cols-2 gap-4"
          data-testid="post-form"
        >
          <div className="md:col-span-2 flex items-center justify-between">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">
              / {editing ? "Editing post" : "New post"}
            </div>
            {editing && (
              <span className="text-xs font-mono-tag text-white/40">ID: {editing}</span>
            )}
          </div>

          <In
            label="Title *"
            required
            value={form.title}
            onChange={(v) => setForm({ ...form, title: v })}
            testid="post-title"
          />
          <In
            label="Slug (auto if empty)"
            value={form.slug}
            onChange={(v) => setForm({ ...form, slug: v })}
            testid="post-slug"
          />
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
              Category *
            </label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              data-testid="post-cat"
              className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm text-white"
            >
              {BLOG_CATEGORIES.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
          <In
            label="Cover Image URL"
            value={form.cover_image}
            onChange={(v) => setForm({ ...form, cover_image: v })}
            testid="post-cover"
          />
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
              Excerpt *
            </label>
            <textarea
              required
              rows={2}
              value={form.excerpt}
              onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
              data-testid="post-excerpt"
              className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm text-white"
            />
          </div>
          <div className="md:col-span-2 flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
              Content *
            </label>
            <RichEditor
              value={form.content}
              onChange={(html) => setForm((f) => ({ ...f, content: html }))}
              placeholder="Write your post — use headings, lists, code, images, links…"
              testid="post-content"
            />
          </div>
          <In
            label="Tags (comma separated)"
            value={form.tags}
            onChange={(v) => setForm({ ...form, tags: v })}
            testid="post-tags"
          />
          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
              Visibility
            </label>
            <button
              type="button"
              onClick={() => setForm({ ...form, is_published: !form.is_published })}
              data-testid="post-toggle-publish"
              className={`inline-flex items-center gap-2 border px-3 py-2.5 text-sm transition-colors duration-200 ${
                form.is_published
                  ? "border-[#002FA7] text-[#4FA3FF]"
                  : "border-white/10 text-white/50"
              }`}
            >
              {form.is_published ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              {form.is_published ? "Published" : "Draft"}
            </button>
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              data-testid="post-submit"
              className="bg-[#002FA7] text-white px-5 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200"
            >
              {editing ? "Save changes" : "Publish"}
            </button>
            <button
              type="button"
              onClick={reset}
              data-testid="post-cancel"
              className="border border-white/10 text-white px-5 py-2 text-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div ref={tableRef} className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-white/5">
            <tr>
              <Th className="w-10"><SelectAllCheckbox sel={sel} testid="blog-select-all" /></Th>
              <Th>Title</Th>
              <Th>Category</Th>
              <Th>Slug</Th>
              <Th>Status</Th>
              <Th>Date</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-white/40 font-mono-tag">
                  No posts yet.
                </td>
              </tr>
            )}
            {rows.map((p) => (
              <tr
                key={p.id}
                className={`border-t border-white/10 ${sel.has(p.id) ? "bg-[#FFD43B]/[0.06]" : ""}`}
                data-testid={`post-row-${p.id}`}
              >
                <Td><RowCheckbox sel={sel} id={p.id} testid={`blog-select-${p.id}`} /></Td>
                <Td>{p.title}</Td>
                <Td className="text-xs font-mono-tag text-[#E53935]">{p.category}</Td>
                <Td className="text-xs font-mono-tag">{p.slug}</Td>
                <Td>
                  <span
                    className={`text-xs font-mono-tag px-2 py-0.5 ${
                      p.is_published !== false
                        ? "text-[#4FA3FF]"
                        : "text-white/40"
                    }`}
                  >
                    {p.is_published !== false ? "live" : "draft"}
                  </span>
                </Td>
                <Td className="text-xs">
                  {new Date(p.created_at).toLocaleDateString()}
                </Td>
                <Td>
                  <div className="flex items-center gap-3">
                    <button
                      data-testid={`post-edit-${p.id}`}
                      onClick={() => startEdit(p)}
                      className="text-white/40 hover:text-[#4FA3FF]"
                      title="Edit"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      data-testid={`post-delete-${p.id}`}
                      onClick={() => del(p.id)}
                      className="text-white/40 hover:text-[#E53935]"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const Th = ({ children, className = "" }) => (
  <th className={`text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 ${className}`}>
    {children}
  </th>
);
const Td = ({ children, className = "" }) => (
  <td className={`px-4 py-3 ${className}`}>{children}</td>
);
function In({ label, type = "text", value, onChange, testid, required }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
        {label}
      </label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#002FA7]"
      />
    </div>
  );
}
