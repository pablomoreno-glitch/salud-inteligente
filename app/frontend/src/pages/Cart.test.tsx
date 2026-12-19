import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cart } from "./Cart";

const CART = {
  token: "t",
  items: [
    { ref: "A", slug: "a", name: "Magnesio", image_url: "/a.webp", price: 40000, quantity: 1, line_total: 40000, source: "catalog" },
  ],
  item_count: 1,
  subtotal: 40000,
  has_unpriced: false,
};

let bodies: Record<string, unknown>[];

function quoteFor(body: Record<string, unknown>) {
  if (body.customer_city !== "Pasto") {
    return { city: null, zone: "por_confirmar", distance_km: null, weight_g: 230, cost: null, exact_location: false };
  }
  const exact = body.latitude !== undefined;
  return { city: "Pasto, Nariño", zone: "pasto", distance_km: exact ? 1.2 : 4, weight_g: 230, cost: exact ? 5500 : 6500, exact_location: exact };
}

beforeEach(() => {
  bodies = [];
  localStorage.setItem("si_cart_token", "t");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.includes("/shipping/quote")) {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      return new Response(JSON.stringify(quoteFor(body)));
    }
    if (url.includes("/shipping/cities")) return new Response(JSON.stringify({ items: ["Pasto, Nariño"] }));
    if (url.includes("/v1/cart")) return new Response(JSON.stringify(CART));
    return new Response(JSON.stringify({ error: "x" }), { status: 401 });
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Cart />
      </MemoryRouter>
    </QueryClientProvider>,
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function typeCity(city: string) {
  fireEvent.change(await screen.findByLabelText("Ciudad"), { target: { value: city } });
}

const total = () => screen.getByText("Pagas al recibir").nextElementSibling?.textContent?.replace(/\D/g, "");

describe("delivery in the cart", () => {
  it("adds the delivery to the total once there is a city", async () => {
    await typeCity("Pasto");
    expect(screen.getByRole("button", { name: "Confirmar pedido" })).toBeDisabled();
    await screen.findByText(/Distancia promedio en Pasto/);
    expect(total()).toBe("46500");
    expect(screen.getByRole("button", { name: "Confirmar pedido" })).toBeEnabled();
  });

  it("uses the customer's location when they share it", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: 1.22, longitude: -77.28 } } as GeolocationPosition),
      },
    });
    await typeCity("Pasto");
    fireEvent.click(await screen.findByRole("button", { name: "Usar mi ubicación" }));
    await screen.findByText("Domicilio calculado con tu ubicación.");
    expect(bodies[bodies.length - 1]).toMatchObject({ latitude: 1.22, longitude: -77.28 });
    expect(total()).toBe("45500");
  });

  it("leaves the delivery to confirm in a city it does not know", async () => {
    await typeCity("Narnia");
    await screen.findByText(/No reconocemos esta ciudad/);
    expect(total()).toBe("40000");
    expect(screen.getByRole("button", { name: "Confirmar pedido" })).toBeEnabled();
  });
});
