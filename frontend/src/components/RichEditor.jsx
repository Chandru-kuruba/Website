import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { useEffect } from "react";
import {
  Bold, Italic, Strikethrough, Heading1, Heading2, Heading3,
  List, ListOrdered, Quote, Code, Link as LinkIcon, Image as ImageIcon,
  Undo2, Redo2, Minus,
} from "lucide-react";

const BTN = "p-2 hover:bg-white/10 transition-colors duration-150 disabled:opacity-30";
const ACTIVE = "bg-[#002FA7] text-white";

export default function RichEditor({ value, onChange, placeholder = "Write your post…", testid = "rich-editor" }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Link.configure({ openOnClick: false, HTMLAttributes: { class: "text-[#002FA7] underline" } }),
      Image.configure({ HTMLAttributes: { class: "max-w-full border border-white/10 my-3" } }),
      Placeholder.configure({ placeholder }),
    ],
    content: value || "",
    onUpdate: ({ editor: ed }) => onChange?.(ed.getHTML()),
  });

  // Sync external value changes (e.g. when opening edit form)
  useEffect(() => {
    if (!editor) return;
    if (value !== editor.getHTML()) editor.commands.setContent(value || "", false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  if (!editor) return null;

  const promptLink = () => {
    const prev = editor.getAttributes("link").href;
    const url = window.prompt("URL", prev || "https://");
    if (url === null) return;
    if (url === "") return editor.chain().focus().unsetLink().run();
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  const promptImage = () => {
    const url = window.prompt("Image URL");
    if (url) editor.chain().focus().setImage({ src: url }).run();
  };

  return (
    <div className="border border-white/10 bg-[#0A0A0A]" data-testid={testid}>
      <div className="flex flex-wrap items-center gap-1 border-b border-white/10 p-1.5">
        <Tool active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} testid="rt-bold"><Bold className="w-4 h-4" /></Tool>
        <Tool active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} testid="rt-italic"><Italic className="w-4 h-4" /></Tool>
        <Tool active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()} testid="rt-strike"><Strikethrough className="w-4 h-4" /></Tool>
        <Sep />
        <Tool active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} testid="rt-h1"><Heading1 className="w-4 h-4" /></Tool>
        <Tool active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} testid="rt-h2"><Heading2 className="w-4 h-4" /></Tool>
        <Tool active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} testid="rt-h3"><Heading3 className="w-4 h-4" /></Tool>
        <Sep />
        <Tool active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()} testid="rt-ul"><List className="w-4 h-4" /></Tool>
        <Tool active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()} testid="rt-ol"><ListOrdered className="w-4 h-4" /></Tool>
        <Tool active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()} testid="rt-quote"><Quote className="w-4 h-4" /></Tool>
        <Tool active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()} testid="rt-code"><Code className="w-4 h-4" /></Tool>
        <Sep />
        <Tool active={editor.isActive("link")} onClick={promptLink} testid="rt-link"><LinkIcon className="w-4 h-4" /></Tool>
        <Tool onClick={promptImage} testid="rt-image"><ImageIcon className="w-4 h-4" /></Tool>
        <Tool onClick={() => editor.chain().focus().setHorizontalRule().run()} testid="rt-hr"><Minus className="w-4 h-4" /></Tool>
        <Sep />
        <Tool onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} testid="rt-undo"><Undo2 className="w-4 h-4" /></Tool>
        <Tool onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} testid="rt-redo"><Redo2 className="w-4 h-4" /></Tool>
      </div>
      <EditorContent
        editor={editor}
        className="tiptap-content px-3 py-3 min-h-[260px] text-sm text-white/90 focus:outline-none"
      />
    </div>
  );
}

function Tool({ active, onClick, disabled, children, testid }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testid}
      className={`${BTN} ${active ? ACTIVE : "text-white/70"}`}
    >
      {children}
    </button>
  );
}
const Sep = () => <span className="w-px h-5 bg-white/10 mx-1" />;
