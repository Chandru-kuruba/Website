export default function AdminHeader({ title, tag, subtitle }) {
  return (
    <div className="mb-8">
      <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-2">/ {tag}</div>
      <h1 className="font-display text-4xl font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="text-white/60 mt-2">{subtitle}</p>}
    </div>
  );
}
