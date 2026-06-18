import { COMPANY } from "../lib/constants";

const PUBLIC_SITE = process.env.REACT_APP_PUBLIC_SITE_URL || COMPANY.website || "https://chandwebtechnology.com";
const DEFAULT_IMG = COMPANY.logo;

/**
 * SEO component for public pages.
 *
 * Uses React 19's native <head> hoisting: putting <title>/<meta>/<link>/<script>
 * directly in the component tree moves them into <head>. No helmet needed.
 *
 * Props:
 *   title        – page title (will be suffixed with the brand name)
 *   description  – meta description
 *   path         – canonical path (e.g. "/about"); auto-prefixed with PUBLIC_SITE
 *   image        – og:image / twitter:image
 *   noindex      – set true to mark robots noindex,nofollow
 *   type         – og:type (default "website", use "article" for blog posts)
 *   jsonLd       – array of JSON-LD objects (or a single object)
 */
export default function SEO({
  title,
  description,
  path = "",
  image,
  noindex = false,
  type = "website",
  jsonLd,
}) {
  const brand = COMPANY.name;
  const fullTitle = title ? `${title} · ${brand}` : `${brand} — ${COMPANY.tagline}`;
  const desc =
    description || COMPANY.description?.slice(0, 220) || COMPANY.tagline;
  const canonical = `${PUBLIC_SITE.replace(/\/$/, "")}${path || ""}`;
  const ogImage = image || DEFAULT_IMG;

  const ldArray = Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : [];

  return (
    <>
      <title>{fullTitle}</title>
      <meta name="description" content={desc} />
      <link rel="canonical" href={canonical} />
      <meta name="robots" content={noindex ? "noindex,nofollow" : "index,follow"} />

      {/* Open Graph */}
      <meta property="og:site_name" content={brand} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={desc} />
      <meta property="og:url" content={canonical} />
      <meta property="og:image" content={ogImage} />
      <meta property="og:locale" content="en_US" />

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={desc} />
      <meta name="twitter:image" content={ogImage} />

      {ldArray.map((obj, idx) => (
        <script
          key={`ld-${idx}`}
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(obj) }}
        />
      ))}
    </>
  );
}

/* ----------------------------- JSON-LD builders ---------------------------- */

export function organizationLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: COMPANY.legal,
    alternateName: COMPANY.name,
    url: PUBLIC_SITE,
    logo: COMPANY.logo,
    description: COMPANY.description,
    foundingDate: "2025-04-24",
    address: {
      "@type": "PostalAddress",
      addressRegion: COMPANY.registeredState,
      addressCountry: "IN",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: COMPANY.officialEmail,
        areaServed: ["US", "IN", "GB", "CA", "AU"],
        availableLanguage: ["en"],
      },
    ],
    sameAs: [PUBLIC_SITE],
  };
}

export function websiteLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: COMPANY.name,
    url: PUBLIC_SITE,
    potentialAction: {
      "@type": "SearchAction",
      target: `${PUBLIC_SITE}/blog?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbLd(items) {
  // items: [{ name, url }]
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url?.startsWith("http") ? it.url : `${PUBLIC_SITE}${it.url || ""}`,
    })),
  };
}

export function serviceLd(name, description) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    serviceType: name,
    provider: {
      "@type": "Organization",
      name: COMPANY.legal,
      url: PUBLIC_SITE,
    },
    name,
    description,
    areaServed: ["United States", "India", "United Kingdom", "Canada", "Australia"],
  };
}

export function blogPostingLd(post) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    image: post.cover_image,
    datePublished: post.created_at,
    dateModified: post.updated_at || post.created_at,
    articleSection: post.category,
    keywords: (post.tags || []).join(", "),
    author: { "@type": "Organization", name: COMPANY.legal },
    publisher: {
      "@type": "Organization",
      name: COMPANY.legal,
      logo: { "@type": "ImageObject", url: COMPANY.logo },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": `${PUBLIC_SITE}/blog/${post.slug}` },
  };
}

export { PUBLIC_SITE };
