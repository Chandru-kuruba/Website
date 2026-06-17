import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { BLOG_CATEGORIES } from "../../lib/constants";
import { ArrowUpRight } from "lucide-react";
import SEO, { breadcrumbLd } from "../../components/SEO";

export default function Blog() {
  const [posts, setPosts] = useState([]);
  const [cat, setCat] = useState("All");

  useEffect(() => {
    api.get("/blog").then(({ data }) => setPosts(data)).catch(() => {});
  }, []);

  const visible = cat === "All" ? posts : posts.filter((p) => p.category === cat);

  return (
    <div data-testid="blog-page">
      <SEO
        title="Blog — Practical SMB technology playbooks"
        description="Articles on web technology, SEO, automation and AI written for small business owners. No fluff, no buzzwords."
        path="/blog"
        jsonLd={breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Blog", url: "/blog" },
        ])}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Field notes</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            What we're learning.<br />Out loud.
          </h1>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">
        <div className="flex gap-2 mb-8 flex-wrap" data-testid="blog-filters">
          {["All", ...BLOG_CATEGORIES].map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              data-testid={`blog-cat-${c.toLowerCase().replace(/\s/g, "-")}`}
              className={`px-4 py-2 text-sm font-mono-tag border transition-colors duration-200 ${
                cat === c
                  ? "bg-[#002FA7] text-white border-[#002FA7]"
                  : "bg-white border-border hover:border-[#002FA7]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="py-20 text-center text-[#9CA3AF] font-mono-tag" data-testid="blog-empty">
            No posts in this category yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {visible.map((p) => (
              <Link
                key={p.id}
                to={`/blog/${p.slug}`}
                data-testid={`blog-card-${p.slug}`}
                className="block bg-white border border-border hover:border-[#002FA7] group transition-colors duration-200"
              >
                {p.cover_image && (
                  <div className="aspect-[16/10] overflow-hidden">
                    <img src={p.cover_image} alt={p.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                  </div>
                )}
                <div className="p-6">
                  <div className="font-mono-tag text-xs uppercase tracking-widest text-[#002FA7]">{p.category}</div>
                  <div className="font-display font-bold text-xl mt-3">{p.title}</div>
                  <p className="text-sm text-[#4B5563] mt-2 line-clamp-2">{p.excerpt}</p>
                  <div className="mt-4 inline-flex items-center gap-1 text-sm font-medium">Read <ArrowUpRight className="w-3 h-3" /></div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
