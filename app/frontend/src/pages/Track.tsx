import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { formatPrice } from "../lib/format";
import { shippingLabel } from "../lib/shipping";
import { isFinal, parseTrackingCode, STATUS_LABELS } from "../lib/orderStatus";
import { OrderTimeline } from "../components/OrderTimeline";
import { ReviewLinks } from "../components/ReviewLinks";
import type { TrackedOrder } from "../types";

const INPUT =
  "mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf";

const POLL_MS = 10_000;

const timeFormatter = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", second: "2-digit" });

export function Track() {
  const [params, setParams] = useSearchParams();
  const linked = parseTrackingCode(params.get("codigo") ?? "");
  const [input, setInput] = useState(linked?.code ?? "");
  const [phone, setPhone] = useState("");
  const [wrongFormat, setWrongFormat] = useState(false);
  // What is being followed. A link with the complete code opens the order right away.
  const [lookup, setLookup] = useState(linked?.complete ? { code: linked.code, phone: "" } : null);

  const typed = parseTrackingCode(input);
  const needsPhone = typed !== null && !typed.complete;

  useEffect(() => {
    document.title = "Sigue tu pedido - Salud Inteligente";
    return () => {
      document.title = "Salud Inteligente - Suplementos naturales";
    };
  }, []);

  const track = useQuery({
    queryKey: ["track", lookup?.code, lookup?.phone],
    queryFn: ({ signal }) =>
      api.get<TrackedOrder>(
        `/v1/orders/track/${lookup!.code}${lookup!.phone ? `?phone=${encodeURIComponent(lookup!.phone)}` : ""}`,
        false,
        signal,
      ),
    enabled: lookup !== null,
    // Live: ask again while the order can still change. Hidden tabs wait until they are back.
    refetchInterval: ({ state }) => (state.data && !isFinal(state.data.status) ? POLL_MS : false),
    refetchOnWindowFocus: ({ state }) => state.data !== undefined && !isFinal(state.data.status),
    retry: (failures, error) => failures < 1 && !(error instanceof ApiError && error.status < 500),
  });

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setWrongFormat(typed === null);
    if (typed === null) return;
    const next = { code: typed.code, phone: typed.complete ? "" : phone.replace(/\D/g, "") };
    if (typed.complete) setParams({ codigo: typed.code }, { replace: true });
    if (lookup?.code === next.code && lookup.phone === next.phone) {
      void track.refetch();
    } else {
      setLookup(next);
    }
  }

  const order = track.data;
  const live = order !== undefined && !isFinal(order.status);
  const errorMessage = wrongFormat
    ? "Revisa el código. Se ve así: SI-000123-K7QF9M."
    : track.isError && !order
      ? track.error instanceof ApiError && track.error.status === 404
        ? "No encontramos ese pedido. Revisa los datos e intenta de nuevo."
        : track.error.message
      : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-h3 font-bold text-forest">Sigue tu pedido</h1>
      <p className="mt-2 text-body-lg text-muted">
        Escribe el código que recibiste al confirmar y mira en tiempo real en qué va.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 rounded-card border border-line bg-white p-6">
        <div className={needsPhone ? "grid gap-4 sm:grid-cols-2" : ""}>
          <div>
            <label htmlFor="track-code" className="block text-body font-medium text-ink">
              Código del pedido
            </label>
            <input
              id="track-code"
              type="text"
              required
              autoComplete="off"
              placeholder="SI-000123-K7QF9M"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setWrongFormat(false);
              }}
              className={INPUT}
            />
          </div>
          {needsPhone && <div>
            <label htmlFor="track-phone" className="block text-body font-medium text-ink">
              Celular con el que pediste
            </label>
            <input
              id="track-phone"
              type="tel"
              required
              autoComplete="tel"
              placeholder="300 123 4567"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className={INPUT}
            />
          </div>}
        </div>
        {errorMessage && (
          <p role="alert" className="mt-4 text-body text-danger">
            {errorMessage}
          </p>
        )}
        <button
          type="submit"
          disabled={track.isLoading}
          className="mt-5 w-full rounded-pill bg-forest px-6 py-3 text-body-lg font-medium text-white hover:bg-forest/90 disabled:opacity-60"
        >
          {track.isLoading ? "Buscando..." : "Ver estado"}
        </button>
      </form>

      {order && (
        <div className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 className="font-display text-h4 font-bold lining-nums text-forest">{order.code}</h2>
            {live && (
              <p className="flex items-center gap-2 text-meta text-muted">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${track.isError ? "bg-warn" : "bg-leaf motion-safe:animate-pulse"}`}
                />
                {track.isError
                  ? "Sin conexión, reintentando..."
                  : `En vivo · Actualizado ${timeFormatter.format(track.dataUpdatedAt)}`}
              </p>
            )}
          </div>
          <p role="status" className="sr-only">Estado: {STATUS_LABELS[order.status]}</p>
          <div className="mt-4">
            <OrderTimeline status={order.status} history={order.history} />
          </div>

          <div className="mt-8 rounded-card border border-line bg-white p-5">
            {order.items.map((item) => (
              <div key={item.ref} className="flex justify-between gap-4 py-1 text-body text-ink">
                <span>{item.quantity} x {item.name}</span>
                <span className="shrink-0">
                  {item.unit_price === null ? "A consultar" : formatPrice(item.line_total)}
                </span>
              </div>
            ))}
            {order.discount > 0 && (
              <div className="flex justify-between gap-4 py-1 text-body text-leaf">
                <span>Descuento</span>
                <span>-{formatPrice(order.discount)}</span>
              </div>
            )}
            {shippingLabel(order) && (
              <div className="flex justify-between gap-4 py-1 text-body text-ink">
                <span>Domicilio</span>
                <span>{shippingLabel(order)}</span>
              </div>
            )}
            <div className="mt-2 flex justify-between border-t border-line pt-3 text-body-lg font-semibold text-ink">
              <span>Pagas al recibir</span>
              <span>{formatPrice(order.total)}</span>
            </div>
          </div>

          {order.status === "delivered" && <ReviewLinks className="mt-6" />}
        </div>
      )}
    </div>
  );
}
