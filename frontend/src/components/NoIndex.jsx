import { useEffect } from "react";

/**
 * Adds <meta name="robots" content="noindex,nofollow"> to <head>
 * for routes that must NOT appear in search engines.
 */
export default function NoIndex() {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow, noarchive, nosnippet";
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);
  return null;
}
