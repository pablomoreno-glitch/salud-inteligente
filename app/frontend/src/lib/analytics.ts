/**
 * Anonymous, first-party visit analytics.
 *
 * The visit id lives only in this page's memory: no cookie, no storage and no fingerprint, and
 * the server never stores the IP. A reload starts a new visit. The admin panel sees views, time
 * on site and which contact options people use; nobody can be identified, so it needs no consent.
 */

const ENDPOINT = "/api/v1/analytics/collect";
const PING_EVERY_MS = 15_000;

export type AnalyticsEventName =
  | "whatsapp_contact"
  | "phone_contact"
  | "email_contact"
  | "social_link"
  | "cart_add"
  | "advisor_open";

function newVisitId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const visitId =
  typeof crypto !== "undefined" && "getRandomValues" in crypto
    ? newVisitId()
    : `v${Date.now()}${Math.random().toString(16).slice(2, 12)}`;
let currentPath = "/";
let visibleSince: number | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
let started = false;

function isPrivate(path: string): boolean {
  return path === "/admin" || path.startsWith("/admin/");
}

function device(): "mobile" | "desktop" {
  return window.matchMedia?.("(max-width: 719px)").matches ? "mobile" : "desktop";
}

function send(body: Record<string, unknown>, beacon = false): void {
  const payload = JSON.stringify({ visit_id: visitId, device: device(), ...body });
  try {
    if (beacon && navigator.sendBeacon) {
      navigator.sendBeacon(ENDPOINT, new Blob([payload], { type: "application/json" }));
      return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // analytics never breaks the page
  }
}

/** Seconds visible since the last flush, then restart the clock. */
function flush(beacon = false): void {
  if (visibleSince === null) return;
  const seconds = Math.round((Date.now() - visibleSince) / 1000);
  visibleSince = document.visibilityState === "visible" ? Date.now() : null;
  if (seconds > 0 && !isPrivate(currentPath)) send({ type: "ping", path: currentPath, seconds }, beacon);
}

/** Which contact option a link is, if any. */
export function classifyLink(href: string): { name: AnalyticsEventName; label: string } | null {
  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return null;
  }
  if (url.protocol === "mailto:") return { name: "email_contact", label: currentPath };
  if (url.protocol === "tel:") return { name: "phone_contact", label: currentPath };
  if (url.hostname === "wa.me" || url.hostname.endsWith("whatsapp.com")) {
    return { name: "whatsapp_contact", label: currentPath };
  }
  if (url.origin !== window.location.origin && /^https?:$/.test(url.protocol)) {
    return { name: "social_link", label: url.hostname.replace(/^www\./, "") };
  }
  return null;
}

function onClick(event: MouseEvent): void {
  if (isPrivate(currentPath)) return;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!link) return;
  const hit = classifyLink(link.getAttribute("href") ?? "");
  // A beacon survives the navigation a contact link usually starts.
  if (hit) send({ type: "event", path: currentPath, name: hit.name, label: hit.label }, true);
}

function onVisibility(): void {
  if (document.visibilityState === "hidden") flush(true);
  else visibleSince = Date.now();
}

function onPageHide(): void {
  flush(true);
}

function start(): void {
  if (started) return;
  started = true;
  visibleSince = document.visibilityState === "visible" ? Date.now() : null;
  timer = setInterval(() => flush(), PING_EVERY_MS);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("click", onClick, true);
}

/** Call on every route change. The admin panel is never tracked. */
export function trackPageview(path: string): void {
  // Route effects only re-run on a new path, so a repeat is React StrictMode replaying one.
  if (started && path === currentPath) return;
  const first = !started;
  start();
  flush();
  currentPath = path;
  if (isPrivate(path)) return;
  // Where the visit came from only matters for its first page.
  send({ type: "pageview", path, referrer: first && document.referrer ? document.referrer : null });
}

export function trackEvent(name: AnalyticsEventName, label?: string): void {
  if (isPrivate(currentPath)) return;
  send({ type: "event", path: currentPath, name, label: label ?? null });
}

/** For tests. */
export function stopTracking(): void {
  if (timer) clearInterval(timer);
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("pagehide", onPageHide);
  document.removeEventListener("click", onClick, true);
  started = false;
}
