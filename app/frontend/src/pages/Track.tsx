import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { formatPrice } from "../lib/format";
import { OrderTimeline } from "../components/OrderTimeline";
import { ReviewLinks } from "../components/ReviewLinks";
import type { TrackedOrder } from "../types";

const INPUT =
  "mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf";

/** "si 12", "12" and "SI-000012" all mean the same order. */
function normalizeCode(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits ? `SI-${digits.padStart(6, "0")}` : "";
}

export function Track() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get("codigo") ?? "");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    document.title = "Sigue tu pedido - Salud Inteligente";
    return () => {
      document.title = "Salud Inteligente - Suplementos naturales";
    };
  }, []);

  const track = useMutation({
    mutationFn: () =>
      api.get<TrackedOrder>(
        `/v1/orders/track/${normalizeCode(code)}?phone=${encodeURIComponent(phone.replace(/\D/g, ""))}`,
      ),
  });

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (normalizeCode(code) && phone.trim()) track.mutate();
  }

  const order = track.data;
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-h3 font-bold text-forest">Sigue tu pedido</h1>
      <p className="mt-2 text-body-lg text-muted">
        Escribe el código que recibiste al confirmar y el celular con el que pediste.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 rounded-card border border-line bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="track-code" className="block text-body font-medium text-ink">
              Código del pedido
            </label>
            <input
              id="track-code"
              type="text"
              required
              autoComplete="off"
              placeholder="SI-000123"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="track-phone" className="block text-body font-medium text-ink">
              Celular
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
          </div>
        </div>
        {track.isError && (
          <p role="alert" className="mt-4 text-body text-danger">
            {track.error instanceof ApiError && track.error.status === 404
              ? "No encontramos un pedido con ese código y ese celular."
              : track.error.message}
          </p>
        )}
        <button
          type="submit"
          disabled={track.isPending}
          className="mt-5 w-full rounded-pill bg-forest px-6 py-3 text-body-lg font-medium text-white hover:bg-forest/90 disabled:opacity-60"
        >
          {track.isPending ? "Buscando..." : "Ver estado"}
        </button>
      </form>

      {order && (
        <div className="mt-8" aria-live="polite">
          <h2 className="font-display text-h4 font-bold lining-nums text-forest">{order.code}</h2>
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
