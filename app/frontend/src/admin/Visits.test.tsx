import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { VisitAnalytics } from "../types";
import { Visits } from "./Visits";
import { duration, pageLabel } from "./visitLabels";

// Recharts needs a measured container; jsdom has none.
vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) => (
      <div style={{ width: 800, height: 300 }}>{children}</div>
    ),
  };
});

function sample(days: number, orders: number | null = 6): VisitAnalytics {
  return {
    days,
    visits: 120,
    pageviews: 300,
    avg_visit_seconds: 95,
    total_seconds: 11400,
    bounce_rate: 0.25,
    daily: Array.from({ length: days }, (_, i) => ({ date: `2026-10-${String((i % 28) + 1).padStart(2, "0")}`, visits: i % 4, pageviews: i })),
    top_pages: [
      { path: "/", views: 200, avg_seconds: 40 },
      { path: "/producto/kefir-de-agua", views: 100, avg_seconds: 75 },
    ],
    landing_pages: [{ path: "/catalogo", visits: 80 }],
    devices: { mobile: 90, desktop: 30 },
    referrers: [{ host: "instagram.com", visits: 50 }],
    events: [
      { name: "whatsapp_contact", label: "/nosotros", count: 7 },
      { name: "cart_add", label: "kefir-de-agua", count: 3 },
    ],
    contact_messages: 2,
    orders,
    order_rate: orders === null ? null : 0.05,
    errors: orders === null ? ["orders"] : [],
  };
}

function renderPage(fetchImpl: (url: string) => VisitAnalytics) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify(fetchImpl(url)), { status: 200 });
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Visits />
    </QueryClientProvider>,
  );
  return urls;
}

describe("admin visits", () => {
  it("shows metrics, results and rankings, and reloads for another period", async () => {
    const urls = renderPage((url) => sample(Number(new URL(url, "http://x").searchParams.get("days"))));

    expect(await screen.findByText("1 min 35 s")).toBeInTheDocument();
    expect(screen.getByText("90 desde celular, 30 desde computador")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getByText("Producto: kefir de agua")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp desde Nosotros")).toBeInTheDocument();
    expect(screen.getByText("Agregó al carrito: kefir de agua")).toBeInTheDocument();
    expect(screen.getByText("Catálogo")).toBeInTheDocument();
    expect(screen.getByText("instagram.com")).toBeInTheDocument();
    expect(screen.getByText("5%")).toBeInTheDocument();
    expect(urls[0]).toBe("/api/admin/analytics?days=30");

    fireEvent.click(screen.getByRole("button", { name: "7 días" }));
    await waitFor(() => expect(urls[urls.length - 1]).toBe("/api/admin/analytics?days=7"));
    expect(screen.getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
    vi.unstubAllGlobals();
  });

  it("keeps the visits when the orders service is down", async () => {
    renderPage(() => sample(30, null));
    expect(await screen.findByText("No disponible")).toBeInTheDocument();
    expect(screen.queryByText(/terminaron en pedido/)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("formats labels and durations", () => {
    expect(pageLabel("/pedido/:codigo")).toBe("Seguimiento de pedido");
    expect(pageLabel("/raro")).toBe("/raro");
    expect(duration(0)).toBe("0 s");
    expect(duration(120)).toBe("2 min");
    expect(duration(3725)).toBe("1 h 2 min");
  });
});
