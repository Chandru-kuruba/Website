import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../../lib/api";

export default function BlogPost() {
  const { slug } = useParams();
  const [post, setPost] = useState(null);

  useEffect(() => {
    api.get(`/blog/${slug}`).then(({ data }) => setPost(data)).catch(() => setPost(false));
  }, [slug]);

  if (post === null) return <div className="py-32 text-center font-mono-tag">Loading…</div>;
  if (post === false) return <div className="py-32 text-center font-mono-tag">Post not found.</div>;

  return (
    <article data-testid="blog-post" className="max-w-3xl mx-auto px-6 py-16">
      <Link to="/blog" className="text-sm text-[#4B5563] hover:text-[#002FA7] font-mono-tag" data-testid="back-to-blog">← All posts</Link>
      <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mt-6 mb-3">{post.category}</div>
      <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">{post.title}</h1>
      <p className="mt-4 text-lg text-[#4B5563]">{post.excerpt}</p>
      {post.cover_image && <img src={post.cover_image} alt={post.title} className="w-full mt-8 border border-border" />}
      <div className="prose max-w-none mt-8 text-[#111827] leading-relaxed" dangerouslySetInnerHTML={{ __html: post.content }} />
      <div className="mt-12 flex flex-wrap gap-2">
        {(post.tags || []).map((t) => (
          <span key={t} className="text-xs font-mono-tag bg-[#FAFAFA] border border-border px-2 py-1">#{t}</span>
        ))}
      </div>
    </article>
  );
}
