import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import SEO, { breadcrumbLd } from "../../components/SEO";

/**
 * Public renderer for admin-editable legal documents.
 * Same component handles /terms and /privacy — the slug is passed in.
 */
export default function LegalPage({ slug }) {
  const [doc, setDoc] = useState(null);

  useEffect(() => {
    setDoc(null);
    api
      .get(`/legal/${slug}`)
      .then(({ data }) => setDoc(data))
      .catch(() => setDoc(false));
    window.scrollTo({ top: 0 });
  }, [slug]);

  if (doc === null) {
    return (
      <div
        className="py-32 text-center font-mono-tag text-[#4B5563]"
        data-testid={`legal-${slug}-loading`}
      >
        Loading…
      </div>
    );
  }
  if (doc === false) {
    return (
      <div
        className="py-32 text-center font-mono-tag text-[#4B5563]"
        data-testid={`legal-${slug}-error`}
      >
        Document not found.
      </div>
    );
  }

  const updated = doc.updated_at ? new Date(doc.updated_at) : null;
  // Map slug → public URL (most slugs match URL exactly; internship is an exception)
  const publicPath = slug === "internship" ? "/internship-policy" : `/${slug}`;

  return (
    <article
      data-testid={`legal-${slug}`}
      className="max-w-3xl mx-auto px-6 md:px-10 py-16"
    >
      <SEO
        title={doc.title}
        description={`${doc.title} for Chand Web Technology Private Limited.`}
        path={publicPath}
        jsonLd={breadcrumbLd([
          { name: "Home", url: "/" },
          { name: doc.title, url: publicPath },
        ])}
      />
      <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">
        / Legal
      </div>
      <h1
        data-testid={`legal-${slug}-title`}
        className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight text-[#111827]"
      >
        {doc.title}
      </h1>
      {updated && (
        <p
          data-testid={`legal-${slug}-updated`}
          className="mt-3 text-xs text-[#4B5563] font-mono-tag"
        >
          Last updated: {updated.toLocaleDateString()}
        </p>
      )}
      <div
        data-testid={`legal-${slug}-content`}
        className="legal-content blog-content mt-8 text-[#111827] leading-relaxed"
        dangerouslySetInnerHTML={{ __html: doc.content }}
      />
    </article>
  );
}
