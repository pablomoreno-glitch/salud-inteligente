import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("anonymous analytics", () => {
  let calls: Array<Record<string, unknown>>;

  beforeEach(() => {
    vi.resetModules();
    calls = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }),
    );
    // jsdom has no sendBeacon: link clicks fall back to fetch.
    Object.defineProperty(navigator, "sendBeacon", { value: undefined, configurable: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("sends page views with one in-memory visit id and the referrer only once", async () => {
    const { trackPageview, trackEvent, stopTracking } = await import("./analytics");
    trackPageview("/");
    trackPageview("/");
    trackPageview("/catalogo");
    trackEvent("cart_add", "kefir-de-agua");
    stopTracking();

    const views = calls.filter((c) => c.type === "pageview");
    expect(views.map((v) => v.path)).toEqual(["/", "/catalogo"]);
    expect(new Set(calls.map((c) => c.visit_id)).size).toBe(1);
    expect(String(calls[0].visit_id)).toMatch(/^[0-9a-f]{32}$/);
    expect(views[1].referrer).toBeNull();
    expect(calls[calls.length - 1]).toMatchObject({ type: "event", path: "/catalogo", name: "cart_add", label: "kefir-de-agua" });
  });

  it("never tracks the admin panel", async () => {
    const { trackPageview, trackEvent, stopTracking } = await import("./analytics");
    trackPageview("/admin");
    trackPageview("/admin/visitas");
    trackEvent("advisor_open");
    stopTracking();
    expect(calls).toHaveLength(0);
  });

  it("stores nothing in the browser", async () => {
    const { trackPageview, stopTracking } = await import("./analytics");
    localStorage.clear();
    sessionStorage.clear();
    trackPageview("/");
    stopTracking();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });

  it("records clicks on contact links", async () => {
    const { trackPageview, stopTracking } = await import("./analytics");
    trackPageview("/nosotros");
    document.body.innerHTML = `
      <a id="wa" href="https://wa.me/573000000000"><span id="wa-inner">WhatsApp</span></a>
      <a id="tel" href="tel:+573000000000">Llamar</a>
      <a id="mail" href="mailto:hola@example.com">Correo</a>
      <a id="ig" href="https://www.instagram.com/salud">Instagram</a>
      <a id="in" href="/catalogo">Interno</a>`;
    document.addEventListener("click", (e) => e.preventDefault());
    for (const id of ["wa-inner", "tel", "mail", "ig", "in"]) {
      document.getElementById(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
    stopTracking();

    expect(calls.filter((c) => c.type === "event").map((c) => [c.name, c.label])).toEqual([
      ["whatsapp_contact", "/nosotros"],
      ["phone_contact", "/nosotros"],
      ["email_contact", "/nosotros"],
      ["social_link", "instagram.com"],
    ]);
  });
});
