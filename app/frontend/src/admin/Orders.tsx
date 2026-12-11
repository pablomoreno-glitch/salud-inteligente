import { routeUrl, shippingLabel } from "../lib/shipping";
import { useState } from "react";
import { Check, MessageCircle, X } from "lucide-react";
import { useAdminOrder, useAdminOrders, useUpdateOrderStatus } from "./queries";
import { formatDate, formatDateTime, formatPrice } from "../lib/format";
import { customerWhatsappUrl, isFinal, STATUS_DETAILS, STATUS_LABELS, STATUS_STEPS, trackingUrl } from "../lib/orderStatus";
import type { Order, OrderStatus } from "../types";
import { ErrorState } from "../components/ErrorState";
import { Skeleton } from "../components/Skeleton";

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: "bg-warn/10 text-warn",
  confirmed: "bg-leaf/10 text-leaf",
  preparing: "bg-leaf/10 text-leaf",
  shipped: "bg-leaf/10 text-leaf",
  delivered: "bg-forest/10 text-forest",
  cancelled: "bg-danger/10 text-danger",
};

const TABS: { value: string; label: string }[] = [
  { value: "", label: "Todos" },
  ...[...STATUS_STEPS, "cancelled" as const].map((value) => ({ value, label: STATUS_LABELS[value] })),
];

function StatusPill({ status }: { status: OrderStatus }) {
  return (
    <span className={`rounded-pill px-3 py-1 text-meta font-medium ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

/** Moves an order through its life: click a status to set it. */
function StatusStepper({ order }: { order: Order }) {
  const updateStatus = useUpdateOrderStatus();
  // Delivering or cancelling cannot be undone, so those ask for a second click.
  const [confirming, setConfirming] = useState<OrderStatus | null>(null);
  const current = STATUS_STEPS.indexOf(order.status);
  const closed = isFinal(order.status);

  function choose(status: OrderStatus) {
    if (isFinal(status) && confirming !== status) {
      setConfirming(status);
      return;
    }
    setConfirming(null);
    updateStatus.mutate({ id: order.id, status });
  }

  return (
    <div className="rounded-card border border-line bg-white p-4">
      <p className="text-body font-semibold text-ink">Estado del pedido</p>
      <p className="text-meta text-muted">
        {closed ? "Este pedido ya está cerrado." : "Toca un estado para actualizarlo. El cliente lo ve con su código."}
      </p>
      <div className="mt-3 space-y-1">
        {STATUS_STEPS.map((step, index) => {
          const isCurrent = index === current;
          const done = current >= index;
          return (
            <button
              key={step}
              type="button"
              onClick={() => choose(step)}
              disabled={closed || isCurrent || updateStatus.isPending}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex w-full items-center gap-3 rounded-control px-3 py-2 text-left text-body ${
                isCurrent ? "bg-sage font-semibold text-forest" : "text-ink enabled:hover:bg-sage/50"
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-meta ${
                  done ? "border-leaf bg-leaf text-white" : "border-line bg-white text-muted"
                }`}
              >
                {done ? <Check size={14} strokeWidth={2.5} aria-hidden="true" /> : index + 1}
              </span>
              {confirming === step
                ? `Toca otra vez para marcar como ${STATUS_LABELS[step].toLowerCase()}`
                : STATUS_LABELS[step]}
            </button>
          );
        })}
      </div>
      {updateStatus.isError && (
        <p role="alert" className="mt-2 text-meta text-danger">{updateStatus.error.message}</p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={customerWhatsappUrl(
            order.customer_phone,
            `Hola ${order.customer_name}, te escribimos de Salud Inteligente sobre tu pedido ${order.code}. ` +
              `Estado: ${STATUS_LABELS[order.status]}. ${STATUS_DETAILS[order.status]} ` +
              `Síguelo aquí: ${trackingUrl(order.tracking_code)}`,
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-pill bg-leaf px-4 py-2 text-body font-medium text-white hover:bg-leaf/90"
        >
          <MessageCircle size={16} strokeWidth={1.75} /> Avisar al cliente
        </a>
        {!closed && (
          <button
            type="button"
            onClick={() => choose("cancelled")}
            disabled={updateStatus.isPending}
            className="rounded-pill border border-danger px-4 py-2 text-body font-medium text-danger hover:bg-danger hover:text-white"
          >
            {confirming === "cancelled" ? "Confirmar cancelación" : "Cancelar pedido"}
          </button>
        )}
      </div>
    </div>
  );
}

/** The customer's live tracking link, ready to send. */
function TrackingLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(trackingUrl(code));
      setCopied(true);
    } catch {
      // Clipboard blocked: the link next to the button still works.
    }
  }

  return (
    <div className="flex items-center justify-between gap-4 rounded-card border border-line bg-white p-4">
      <div className="min-w-0">
        <p className="text-body font-semibold text-ink">Código de seguimiento</p>
        <a href={trackingUrl(code)} target="_blank" rel="noopener noreferrer" className="text-body text-leaf underline">
          {code}
        </a>
      </div>
      <button
        type="button"
        onClick={copy}
        className="shrink-0 rounded-pill border border-forest px-4 py-2 text-body font-medium text-forest hover:bg-forest hover:text-white"
      >
        {copied ? "Copiado" : "Copiar enlace"}
      </button>
    </div>
  );
}

function OrderDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const order = useAdminOrder(id);

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div className="absolute inset-y-0 right-0 w-full max-w-lg overflow-y-auto bg-paper p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-body-lg font-semibold text-ink">Detalle del pedido</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose}>
            <X size={20} strokeWidth={1.75} />
          </button>
        </div>

        {order.isLoading && <Skeleton className="mt-4 h-40 w-full" />}
        {order.isError && (
          <ErrorState onRetry={() => order.refetch()} message="No pudimos cargar el pedido." />
        )}

        {order.data && (
          <div className="mt-4 space-y-4">
            <div>
              <p className="font-display text-h4 font-bold lining-nums text-forest">{order.data.code}</p>
              <StatusPill status={order.data.status} />
            </div>

            <StatusStepper order={order.data} />
            <TrackingLink code={order.data.tracking_code} />

            <div className="rounded-card border border-line bg-white p-4 text-body">
              <p><span className="text-muted">Cliente: </span>{order.data.customer_name}</p>
              <p><span className="text-muted">Celular: </span>{order.data.customer_phone}</p>
              <p><span className="text-muted">Ciudad: </span>{order.data.customer_city}</p>
              <p>
                <span className="text-muted">Dirección: </span>
                {[order.data.customer_address, order.data.customer_neighborhood].filter(Boolean).join(", ") ||
                  "No registrada"}
                {order.data.customer_address && (
                  <>
                    {" "}
                    <a
                      href={routeUrl(order.data)}
                      target="_blank"
                      rel="noreferrer"
                      className="whitespace-nowrap font-medium text-leaf underline"
                    >
                      Ver ruta
                    </a>
                  </>
                )}
              </p>
              {order.data.weight_g != null && (
                <p>
                  <span className="text-muted">Envío: </span>
                  {order.data.distance_km != null && `${order.data.distance_km.toLocaleString("es-CO")} km aprox., `}
                  {(order.data.weight_g / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} kg
                </p>
              )}
              {order.data.notes && (
                <p><span className="text-muted">Notas: </span>{order.data.notes}</p>
              )}
            </div>

            <div className="rounded-card border border-line bg-white p-4">
              <p className="text-body font-semibold text-ink">Productos</p>
              <div className="mt-2 space-y-2">
                {order.data.items.map((item) => (
                  <div key={item.ref} className="flex justify-between text-body">
                    <span>{item.quantity} x {item.name}</span>
                    <span>
                      {item.unit_price === null ? "A consultar" : formatPrice(item.line_total)}
                    </span>
                  </div>
                ))}
              </div>
              {order.data.discount > 0 && (
                <div className="mt-2 flex justify-between text-body text-leaf">
                  <span>Cupón {order.data.coupon_code}</span>
                  <span>-{formatPrice(order.data.discount)}</span>
                </div>
              )}
              {shippingLabel(order.data) && (
                <div className="mt-2 flex justify-between text-body">
                  <span>Domicilio</span>
                  <span>{shippingLabel(order.data)}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t border-line pt-2 text-body-lg font-semibold">
                <span>Total</span>
                <span>{formatPrice(order.data.total)}</span>
              </div>
            </div>

            <div className="rounded-card border border-line bg-white p-4">
              <p className="text-body font-semibold text-ink">Historial</p>
              <ul className="mt-2 space-y-1 text-meta text-muted">
                {order.data.history.map((entry, index) => (
                  <li key={index}>
                    {entry.from_status ? `${STATUS_LABELS[entry.from_status]} -> ` : ""}
                    {STATUS_LABELS[entry.to_status]} · {formatDateTime(entry.at)}
                  </li>
                ))}
              </ul>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}

export function Orders() {
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const orders = useAdminOrders({ status: status || undefined, q: q || undefined });

  return (
    <div>
      <h1 className="font-display text-h3 font-bold text-ink">Pedidos</h1>

      <div className="mt-4 flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setStatus(tab.value)}
            className={`rounded-pill border px-4 py-1.5 text-body ${
              status === tab.value
                ? "border-forest bg-forest text-white"
                : "border-line bg-white text-ink hover:border-leaf"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <input
        type="search"
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="Buscar por código o cliente..."
        aria-label="Buscar pedidos"
        className="mt-4 w-full max-w-sm rounded-pill border border-line bg-white px-4 py-2 text-body outline-none focus-visible:border-leaf"
      />

      <div className="mt-4 overflow-x-auto rounded-card border border-line bg-white">
        {orders.isLoading && <Skeleton className="h-40 w-full" />}
        {orders.isError && (
          <div className="p-4">
            <ErrorState onRetry={() => orders.refetch()} message="No pudimos cargar los pedidos." />
          </div>
        )}
        {orders.data && (
          <table className="w-full text-body">
            <thead>
              <tr className="border-b border-line text-left text-meta text-muted">
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Ciudad</th>
                <th className="px-4 py-3">Unidades</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Estado</th>
              </tr>
            </thead>
            <tbody>
              {orders.data.items.map((order) => (
                <tr
                  key={order.id}
                  onClick={() => setSelectedId(order.id)}
                  className="cursor-pointer border-b border-line last:border-0 hover:bg-sage/40"
                >
                  <td className="px-4 py-3 font-medium">{order.code}</td>
                  <td className="px-4 py-3">{formatDate(order.created_at)}</td>
                  <td className="px-4 py-3">{order.customer_name}</td>
                  <td className="px-4 py-3">{order.customer_city}</td>
                  <td className="px-4 py-3">{order.items.reduce((units, item) => units + item.quantity, 0)}</td>
                  <td className="px-4 py-3">{formatPrice(order.total)}</td>
                  <td className="px-4 py-3">
                    <StatusPill status={order.status} />
                  </td>
                </tr>
              ))}
              {orders.data.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    No hay pedidos con este filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {selectedId !== null && (
        <OrderDetail id={selectedId} onClose={() => setSelectedId(null)} />
      )}
    </div>
  );
}
