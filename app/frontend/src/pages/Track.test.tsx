import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseTrackingCode } from "../lib/orderStatus";
import type { OrderStatus } from "../types";
import { Track } from "./Track";

let status: OrderStatus;
let failing: number | null;
let urls: string[];

function openPage(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Track />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  status = "pending";
  failing = null;
  urls = [];
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    if (failing) return new Response(JSON.stringify({ error: "x" }), { status: failing });
    return new Response(
      JSON.stringify({
        code: "SI-000003", tracking_code: "SI-000003-K7QF9M", status, items: [], subtotal: 0, discount: 0, total: 0,
        has_unpriced: false, created_at: "2026-12-10T15:00:00Z", updated_at: "2026-12-10T15:00:00Z", history: [],
      }),
    );
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("order tracking", () => {
  it("opens from a link and follows the status live until it is delivered", async () => {
    openPage("/seguimiento?codigo=SI-000003-K7QF9M");
    await wait(50);
    expect(urls).toEqual(["/api/v1/orders/track/SI-000003-K7QF9M"]);
    expect(screen.getByRole("status")).toHaveTextContent("Recibido");
    expect(screen.getByText(/En vivo/)).toBeInTheDocument();

    status = "shipped";
    await wait(10_100);
    expect(screen.getByRole("status")).toHaveTextContent("En camino");

    status = "delivered";
    await wait(10_100);
    expect(screen.getByRole("status")).toHaveTextContent("Entregado");
    expect(screen.queryByText(/En vivo/)).not.toBeInTheDocument();
    const asked = urls.length;
    await wait(60_000);
    expect(urls).toHaveLength(asked);
  });

  it("keeps the order on screen while the connection is down", async () => {
    openPage("/seguimiento?codigo=SI-000003-K7QF9M");
    await wait(50);
    failing = 503;
    await wait(10_200);
    expect(screen.getByRole("status")).toHaveTextContent("Recibido");
    expect(screen.getByText(/Sin conexión/)).toBeInTheDocument();
    failing = null;
    await wait(10_200);
    expect(screen.getByText(/En vivo/)).toBeInTheDocument();
  });

  it("asks for the phone only with a short code", async () => {
    openPage("/seguimiento");
    const code = screen.getByLabelText("Código del pedido");
    expect(screen.queryByLabelText(/Celular/)).not.toBeInTheDocument();
    fireEvent.change(code, { target: { value: "si 3" } });
    fireEvent.change(screen.getByLabelText(/Celular/), { target: { value: "300 123 4567" } });
    fireEvent.click(screen.getByRole("button"));
    await wait(50);
    expect(urls).toEqual(["/api/v1/orders/track/SI-000003?phone=3001234567"]);
  });

  it("explains a wrong code and does not keep asking", async () => {
    failing = 404;
    openPage("/seguimiento?codigo=SI-000003-222222");
    await wait(60_000);
    expect(screen.getByRole("alert")).toHaveTextContent("No encontramos ese pedido");
    expect(urls).toHaveLength(1);
  });

  it("reads codes however they are typed", () => {
    expect(parseTrackingCode(" si-000003-k7qf9m ")).toEqual({ code: "SI-000003-K7QF9M", complete: true });
    expect(parseTrackingCode("SI000003K7QF9M")).toEqual({ code: "SI-000003-K7QF9M", complete: true });
    expect(parseTrackingCode("SI-000003-234567")).toEqual({ code: "SI-000003-234567", complete: true });
    expect(parseTrackingCode("12")).toEqual({ code: "SI-000012", complete: false });
    expect(parseTrackingCode("hola")).toBeNull();
  });
});
