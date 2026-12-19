import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MapPin, Trash2 } from "lucide-react";
import { useCart, useCheckout, useCouponPreview, useRemoveCartItem, useSetCartItem } from "../lib/cart";
import { useCustomer } from "../lib/customer";
import { formatPrice } from "../lib/format";
import { useSettled, useShippingCities, useShippingQuote, type Coordinates } from "../lib/shipping";
import { CashOnDelivery } from "../components/CashOnDelivery";
import { QuantityStepper } from "../components/QuantityStepper";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { Skeleton } from "../components/Skeleton";
import { ApiError } from "../lib/api";

interface FormState {
  customer_name: string;
  customer_phone: string;
  customer_city: string;
  customer_address: string;
  customer_neighborhood: string;
  notes: string;
}

const EMPTY_FORM: FormState = {
  customer_name: "",
  customer_phone: "",
  customer_city: "",
  customer_address: "",
  customer_neighborhood: "",
  notes: "",
};

export function Cart() {
  const cart = useCart();
  const setCartItem = useSetCartItem();
  const removeCartItem = useRemoveCartItem();
  const checkout = useCheckout();
  const customer = useCustomer();
  const coupon = useCouponPreview(cart.data, !!customer.data);
  const navigate = useNavigate();

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [locationStatus, setLocationStatus] = useState<"idle" | "reading" | "failed">("idle");
  const [stockErrorRefs, setStockErrorRefs] = useState<string[] | null>(null);

  const cities = useShippingCities();
  const typedCity = form.customer_city.trim();
  const city = useSettled(typedCity);
  const quote = useShippingQuote(cart.data, city, location);
  // Until the rate for what is on screen arrives, the total on screen is not the final one.
  const quoting = city !== typedCity || quote.isFetching;

  function readLocation() {
    if (!navigator.geolocation) {
      setLocationStatus("failed");
      return;
    }
    setLocationStatus("reading");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation({ latitude: coords.latitude, longitude: coords.longitude });
        setLocationStatus("idle");
      },
      () => setLocationStatus("failed"),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  // A signed-in customer does not type the name and phone again.
  const account = customer.data;
  useEffect(() => {
    if (!account) return;
    setForm((f) => ({
      ...f,
      customer_name: f.customer_name || account.name,
      customer_phone: f.customer_phone || account.phone,
    }));
  }, [account]);

  function validate(): boolean {
    const nextErrors: Partial<Record<keyof FormState, string>> = {};
    if (!form.customer_name.trim()) nextErrors.customer_name = "Ingresa tu nombre.";
    if (!form.customer_phone.trim()) nextErrors.customer_phone = "Ingresa tu celular.";
    if (!form.customer_city.trim()) nextErrors.customer_city = "Ingresa tu ciudad.";
    if (form.customer_address.trim().length < 5)
      nextErrors.customer_address = "Ingresa la dirección completa de entrega.";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setStockErrorRefs(null);
    if (!validate()) return;

    checkout.mutate(
      {
        customer_name: form.customer_name.trim(),
        customer_phone: form.customer_phone.trim(),
        customer_city: form.customer_city.trim(),
        customer_address: form.customer_address.trim(),
        customer_neighborhood: form.customer_neighborhood.trim() || undefined,
        ...location,
        notes: form.notes.trim() || undefined,
      },
      {
        onSuccess: (response) => {
          sessionStorage.setItem(
            `si_order_${response.order.code}`,
            JSON.stringify(response),
          );
          navigate(`/pedido/${response.order.code}`);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) {
            const data = error.data as { refs?: string[] } | null;
            setStockErrorRefs(Array.isArray(data?.refs) ? data.refs : []);
          }
        },
      },
    );
  }

  if (cart.isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="mt-4 h-24 w-full" />
        <Skeleton className="mt-3 h-24 w-full" />
      </div>
    );
  }

  if (cart.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <ErrorState onRetry={() => cart.refetch()} message="No pudimos cargar tu carrito." />
      </div>
    );
  }

  const data = cart.data;
  if (!data || data.items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
        <EmptyState
          title="Tu carrito está vacío"
          description="Explora el catálogo o pídele una recomendación al asesor."
          showAdvisorButton
        >
          <Link
            to="/catalogo"
            className="rounded-pill border border-forest px-4 py-2 text-body font-medium text-forest hover:bg-forest hover:text-white"
          >
            Ir al catálogo
          </Link>
        </EmptyState>
      </div>
    );
  }

  const preview = account ? coupon.data : undefined;
  const productsTotal = preview ? preview.total : data.subtotal;
  const delivery = quoting ? undefined : quote.data;
  const inPasto = delivery?.zone === "pasto";

  let deliveryLabel = "Escribe tu ciudad";
  if (typedCity.length >= 2) {
    if (quoting) deliveryLabel = "Calculando...";
    else deliveryLabel = delivery?.cost != null ? formatPrice(delivery.cost) : "Por confirmar";
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-h3 font-bold text-ink">Tu carrito</h1>

      <div className="mt-6 space-y-4">
        {data.items.map((line) => (
          <div
            key={line.ref}
            className="flex items-center gap-4 rounded-card border border-line bg-white p-4"
          >
            <img
              src={line.image_url}
              alt={line.name}
              width={72}
              height={72}
              className="h-[72px] w-[72px] shrink-0 rounded-control bg-white object-contain"
            />
            <div className="flex-1 min-w-0">
              <Link
                to={`/producto/${line.slug}`}
                className="line-clamp-1 text-body font-medium text-ink hover:text-leaf"
              >
                {line.name}
              </Link>
              <p className="text-meta text-muted">{formatPrice(line.price)}</p>
              {stockErrorRefs?.includes(line.ref) && (
                <p className="text-meta text-danger">Sin suficiente stock</p>
              )}
            </div>
            <QuantityStepper
              value={line.quantity}
              onChange={(value) =>
                setCartItem.mutate({ ref: line.ref, quantity: value, source: line.source })
              }
              min={0}
            />
            <p className="w-24 shrink-0 text-right text-body font-medium text-ink">
              {line.price === null ? "A consultar" : formatPrice(line.line_total)}
            </p>
            <button
              type="button"
              aria-label={`Quitar ${line.name}`}
              onClick={() => removeCartItem.mutate(line.ref)}
              className="shrink-0 rounded-control p-2 text-muted hover:bg-sage hover:text-danger"
            >
              <Trash2 size={18} strokeWidth={1.75} />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
        <span className="text-body-lg font-semibold text-ink">Subtotal</span>
        <span className="text-h4 font-semibold text-ink">
          {formatPrice(data.subtotal)}
        </span>
      </div>

      {data.has_unpriced && (
        <p className="mt-2 text-meta text-warn">
          Algunos productos tienen precio a consultar; te lo confirmamos por
          WhatsApp.
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-10 space-y-4 rounded-card border border-line bg-white p-6">
        <h2 className="text-body-lg font-semibold text-ink">Datos de entrega</h2>

        <div>
          <label htmlFor="customer_name" className="block text-body font-medium text-ink">
            Nombre completo
          </label>
          <input
            id="customer_name"
            type="text"
            value={form.customer_name}
            onChange={(event) => setForm((f) => ({ ...f, customer_name: event.target.value }))}
            className="mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf"
          />
          {errors.customer_name && (
            <p className="mt-1 text-meta text-danger">{errors.customer_name}</p>
          )}
        </div>

        <div>
          <label htmlFor="customer_phone" className="block text-body font-medium text-ink">
            Celular
          </label>
          <input
            id="customer_phone"
            type="tel"
            value={form.customer_phone}
            onChange={(event) => setForm((f) => ({ ...f, customer_phone: event.target.value }))}
            className="mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf"
          />
          {errors.customer_phone && (
            <p className="mt-1 text-meta text-danger">{errors.customer_phone}</p>
          )}
        </div>

        <div>
          <label htmlFor="customer_city" className="block text-body font-medium text-ink">
            Ciudad
          </label>
          <input
            id="customer_city"
            type="text"
            list="shipping-cities"
            autoComplete="off"
            placeholder="Pasto, Nariño"
            maxLength={60}
            value={form.customer_city}
            onChange={(event) => {
              setForm((f) => ({ ...f, customer_city: event.target.value }));
              // The location was for the previous city.
              setLocation(null);
              setLocationStatus("idle");
            }}
            className="mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf"
          />
          <datalist id="shipping-cities">
            {cities.data?.map((name) => <option key={name} value={name} />)}
          </datalist>
          {delivery?.zone === "por_confirmar" && (
            <p className="mt-1 text-meta text-warn">
              No reconocemos esta ciudad. Elígela de la lista para calcular el domicilio, o te lo
              confirmamos por WhatsApp.
            </p>
          )}
          {(inPasto || location) && (
            <div className="mt-2">
              <button
                type="button"
                onClick={readLocation}
                disabled={locationStatus === "reading"}
                className="inline-flex items-center gap-2 rounded-pill border border-forest px-4 py-2 text-body font-medium text-forest hover:bg-forest hover:text-white disabled:opacity-60"
              >
                <MapPin size={16} strokeWidth={1.75} />
                {locationStatus === "reading"
                  ? "Leyendo ubicación..."
                  : location
                    ? "Actualizar ubicación"
                    : "Usar mi ubicación"}
              </button>
              <p className="mt-1 text-meta text-muted">
                {locationStatus === "failed"
                  ? "No pudimos leer tu ubicación. Calculamos el domicilio con una distancia promedio."
                  : delivery?.exact_location
                    ? "Domicilio calculado con tu ubicación."
                    : location && delivery
                      ? "Tu ubicación no está en Pasto. Calculamos el domicilio con una distancia promedio."
                      : "Si estás donde recibirás el pedido, calculamos el domicilio exacto."}
              </p>
            </div>
          )}
          {errors.customer_city && (
            <p className="mt-1 text-meta text-danger">{errors.customer_city}</p>
          )}
        </div>

        <div>
          <label htmlFor="customer_address" className="block text-body font-medium text-ink">
            Dirección de entrega
          </label>
          <input
            id="customer_address"
            type="text"
            autoComplete="street-address"
            placeholder="Calle 18 # 25-40, apto 301"
            maxLength={160}
            value={form.customer_address}
            onChange={(event) => setForm((f) => ({ ...f, customer_address: event.target.value }))}
            className="mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf"
          />
          {errors.customer_address && (
            <p className="mt-1 text-meta text-danger">{errors.customer_address}</p>
          )}
        </div>

        <div>
          <label htmlFor="customer_neighborhood" className="block text-body font-medium text-ink">
            Barrio (opcional)
          </label>
          <input
            id="customer_neighborhood"
            type="text"
            maxLength={80}
            value={form.customer_neighborhood}
            onChange={(event) => setForm((f) => ({ ...f, customer_neighborhood: event.target.value }))}
            className="mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf"
          />
          {errors.customer_neighborhood && (
            <p className="mt-1 text-meta text-danger">{errors.customer_neighborhood}</p>
          )}
        </div>

        <div>
          <label htmlFor="notes" className="block text-body font-medium text-ink">
            Notas (opcional)
          </label>
          <textarea
            id="notes"
            rows={3}
            value={form.notes}
            onChange={(event) => setForm((f) => ({ ...f, notes: event.target.value }))}
            className="mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf"
          />
        </div>

        {preview && preview.discount > 0 && (
          <p role="status" className="rounded-card border border-leaf px-4 py-3 text-body text-forest">
            Tu cupón de {preview.percent}% se aplica solo: ahorras {formatPrice(preview.discount)}.
          </p>
        )}
        {customer.data === null && (
          <p className="text-body text-muted">
            <Link to="/cuenta" state={{ from: "/carrito" }} className="text-leaf underline">
              Crea tu cuenta
            </Link>{" "}
            y recibe un cupón para tu primera compra.
          </p>
        )}

        <CashOnDelivery />

        <dl className="space-y-2 border-t border-line pt-4 text-body text-ink" aria-live="polite">
          <div className="flex items-center justify-between gap-4">
            <dt>Productos</dt>
            <dd>{formatPrice(data.subtotal)}</dd>
          </div>
          {preview && preview.discount > 0 && (
            <div className="flex items-center justify-between gap-4 text-leaf">
              <dt>Cupón ({preview.percent}%)</dt>
              <dd>-{formatPrice(preview.discount)}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <dt>
              Domicilio
              {delivery?.cost != null && delivery.distance_km !== null && (
                <span className="block text-meta text-muted">
                  {inPasto && !delivery.exact_location
                    ? "Distancia promedio en Pasto"
                    : `${Math.max(1, Math.round(delivery.distance_km))} km aprox.`}
                  {` · ${(delivery.weight_g / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} kg`}
                </span>
              )}
            </dt>
            <dd className={delivery?.cost != null ? "" : "text-muted"}>{deliveryLabel}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-line pt-3">
            <dt className="text-body-lg font-semibold">Pagas al recibir</dt>
            <dd className="text-h4 font-semibold">{formatPrice(productsTotal + (delivery?.cost ?? 0))}</dd>
          </div>
        </dl>

        {checkout.isError && !stockErrorRefs && (
          <p className="text-body text-danger">
            {checkout.error instanceof ApiError
              ? checkout.error.message
              : "No pudimos confirmar el pedido. Intenta de nuevo."}
          </p>
        )}
        {stockErrorRefs && (
          <p className="text-body text-danger">
            Algunos productos no tienen stock suficiente. Ajusta las cantidades
            marcadas arriba.
          </p>
        )}

        <button
          type="submit"
          disabled={checkout.isPending || (typedCity.length >= 2 && quoting)}
          className="w-full rounded-pill bg-forest px-6 py-3 text-body-lg font-medium text-white hover:bg-forest/90 disabled:opacity-60"
        >
          {checkout.isPending ? "Confirmando..." : "Confirmar pedido"}
        </button>
      </form>
    </div>
  );
}
