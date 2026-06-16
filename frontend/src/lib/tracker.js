import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { api } from "./api";
import { hasCookieConsent } from "../components/CookieBanner";

function getSessionId() {
  let sid = localStorage.getItem("cwt_sid");
  if (!sid) {
    sid = (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem("cwt_sid", sid);
  }
  return sid;
}

function detect() {
  const ua = navigator.userAgent;
  const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);
  const browser = /Edg/i.test(ua)
    ? "Edge"
    : /Chrome/i.test(ua)
    ? "Chrome"
    : /Safari/i.test(ua)
    ? "Safari"
    : /Firefox/i.test(ua)
    ? "Firefox"
    : "Other";
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Mac/i.test(ua)
    ? "macOS"
    : /Android/i.test(ua)
    ? "Android"
    : /iOS|iPhone|iPad/i.test(ua)
    ? "iOS"
    : /Linux/i.test(ua)
    ? "Linux"
    : "Other";
  return {
    device: isMobile ? "mobile" : "desktop",
    browser,
    os,
    screen: `${window.screen.width}x${window.screen.height}`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    language: navigator.language,
  };
}

export function useVisitorTracker(projectId) {
  const loc = useLocation();
  const lastTracked = useRef("");
  useEffect(() => {
    if (!hasCookieConsent()) return; // respect consent
    const key = `${loc.pathname}${projectId || ""}`;
    if (lastTracked.current === key) return;
    lastTracked.current = key;
    const params = new URLSearchParams(loc.search);
    const payload = {
      session_id: getSessionId(),
      page: loc.pathname,
      project_id: projectId || null,
      referrer: document.referrer || null,
      utm_source: params.get("utm_source"),
      utm_medium: params.get("utm_medium"),
      utm_campaign: params.get("utm_campaign"),
      ...detect(),
    };
    api.post("/visitors/track", payload).catch(() => {});
  }, [loc.pathname, loc.search, projectId]);
}
