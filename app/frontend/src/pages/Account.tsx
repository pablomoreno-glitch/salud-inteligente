import { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Eye, EyeOff, Gift } from "lucide-react";
import { useCustomer, useLogin, useLogout, useMyOrders, useRegister, useResendCoupon } from "../lib/customer";
import { formatPrice } from "../lib/format";
import { STATUS_LABELS } from "../lib/orderStatus";
import { ErrorState } from "../components/ErrorState";
import { Skeleton } from "../components/Skeleton";
import type { CustomerAccount } from "../types";

const INPUT =
  "mt-1 w-full rounded-control border border-line px-3 py-2 text-body outline-none focus-visible:border-leaf";
const BUTTON =
  "w-full rounded-pill bg-forest px-6 py-3 text-body-lg font-medium text-white hover:bg-forest/90 disabled:opacity-60";
const FORM = "mt-6 space-y-4 rounded-card border border-line bg-white p-6";
const MIN_PASSWORD = 10;

function Field({ id, label, ...input }: { id: string; label: string } & React.ComponentProps<"input">) {
  return (
    <div>
      <label htmlFor={id} className="block text-body font-medium text-ink">{label}</label>
      <input id={id} required className={INPUT} {...input} />
    </div>
  );
}

function PasswordField({ id, hint, ...input }: { id: string; hint?: string } & React.ComponentProps<"input">) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div>
      <label htmlFor={id} className="block text-body font-medium text-ink">Contraseña</label>
      <div className="relative">
        <input
          id={id}
          required
          type={visible ? "text" : "password"}
          maxLength={72}
          aria-describedby={hint ? `${id}-hint` : undefined}
          {...input}
          className={`${INPUT} pr-11`}
        />
        <button
          type="button"
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          onClick={() => setVisible((v) => !v)}
          className="absolute right-1 top-1.5 rounded-control p-2 text-muted hover:text-ink"
        >
          <Icon size={18} strokeWidth={1.75} />
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-meta text-muted">{hint}</p>}
    </div>
  );
}

function LoginForm() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const login = useLogin();

  return (
    <form
      className={FORM}
      onSubmit={(event) => {
        event.preventDefault();
        login.mutate({ identifier: identifier.trim(), password });
      }}
    >
      <Field
        id="login-id"
        label="Correo o celular"
        type="text"
        autoComplete="username"
        value={identifier}
        onChange={(event) => setIdentifier(event.target.value)}
      />
      <PasswordField
        id="login-password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {login.isError && <p role="alert" className="text-body text-danger">{login.error.message}</p>}
      <button type="submit" disabled={login.isPending} className={BUTTON}>
        {login.isPending ? "Entrando..." : "Iniciar sesión"}
      </button>
    </form>
  );
}

function RegisterForm() {
  const [form, setForm] = useState({ name: "", phone: "", email: "", password: "" });
  const [consent, setConsent] = useState(false);
  const register = useRegister();
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: event.target.value }));

  return (
    <form
      className={FORM}
      onSubmit={(event) => {
        event.preventDefault();
        register.mutate({ ...form, name: form.name.trim(), email: form.email.trim(), consent });
      }}
    >
      <Field id="register-name" label="Nombre" type="text" minLength={2} maxLength={80} autoComplete="name" value={form.name} onChange={set("name")} />
      <Field id="register-phone" label="Celular" type="tel" maxLength={20} placeholder="300 123 4567" autoComplete="tel" value={form.phone} onChange={set("phone")} />
      <Field id="register-email" label="Correo electrónico" type="email" maxLength={254} autoComplete="email" value={form.email} onChange={set("email")} />
      <PasswordField
        id="register-password"
        minLength={MIN_PASSWORD}
        autoComplete="new-password"
        hint={`Mínimo ${MIN_PASSWORD} caracteres. Una frase fácil de recordar es más segura que una clave corta.`}
        value={form.password}
        onChange={set("password")}
      />
      <label className="flex items-start gap-3 text-meta text-muted">
        <input
          type="checkbox"
          required
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-leaf"
        />
        <span>
          Autorizo a Salud Inteligente a guardar mis datos para crear mi cuenta y enviarme el cupón.{" "}
          <Link to="/cookies" className="text-leaf underline">Cómo usamos tus datos</Link>
        </span>
      </label>
      {register.isError && <p role="alert" className="text-body text-danger">{register.error.message}</p>}
      <button type="submit" disabled={register.isPending} className={BUTTON}>
        {register.isPending ? "Creando tu cuenta..." : "Crear cuenta"}
      </button>
    </form>
  );
}

function CouponCard({ coupon, email }: { coupon: CustomerAccount["coupon"]; email: string }) {
  const resend = useResendCoupon();
  if (coupon.status !== "active") {
    const reason = {
      used: "Ya usaste tu cupón de bienvenida.",
      expired: "Tu cupón de bienvenida ya venció.",
      not_first: "El cupón de bienvenida es solo para la primera compra.",
    }[coupon.status];
    return <p className="mt-6 rounded-card border border-line bg-white p-5 text-body text-muted">{reason}</p>;
  }
  const expires = new Date(`${coupon.expires_on}T12:00:00`).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return (
    <section className="mt-6 rounded-card bg-sage p-6">
      <div className="flex items-center gap-3">
        <Gift size={24} strokeWidth={1.75} className="shrink-0 text-leaf" aria-hidden="true" />
        <h2 className="font-display text-h4 font-bold lining-nums text-forest">
          {coupon.percent}% en tu primera compra
        </h2>
      </div>
      <p className="mt-2 text-body text-ink">
        Se aplica solo cuando pides con tu cuenta. Vence el {expires} y no aplica a algunos productos.
      </p>
      <p className="mt-4 inline-block rounded-control border-2 border-dashed border-leaf bg-white px-4 py-2 text-body-lg font-semibold tracking-wide text-forest">
        {coupon.code}
      </p>
      <p className="mt-3 text-meta text-muted">
        {coupon.email_sent ? `También lo enviamos a ${email}.` : `Aún no pudimos enviarlo a ${email}.`}{" "}
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={resend.isPending}
          className="text-leaf underline disabled:opacity-60"
        >
          {resend.isPending ? "Enviando..." : "Enviar de nuevo"}
        </button>
      </p>
      {resend.isError && <p role="alert" className="mt-1 text-meta text-danger">{resend.error.message}</p>}
      {resend.isSuccess && <p role="status" className="mt-1 text-meta text-leaf">Listo, revisa tu correo.</p>}
    </section>
  );
}

function Profile({ customer }: { customer: CustomerAccount }) {
  const orders = useMyOrders();
  const logout = useLogout();

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-h3 font-bold text-forest">Hola, {customer.name.split(" ")[0]}</h1>
          <p className="mt-1 break-words text-body text-muted">{customer.phone} · {customer.email}</p>
        </div>
        <button
          type="button"
          onClick={() => logout.mutate()}
          className="shrink-0 rounded-pill border border-forest px-4 py-2 text-body font-medium text-forest hover:bg-forest hover:text-white"
        >
          Cerrar sesión
        </button>
      </div>

      <CouponCard coupon={customer.coupon} email={customer.email} />

      <h2 className="mt-10 font-display text-h4 font-bold text-forest">Mis pedidos</h2>
      {orders.isLoading && <Skeleton className="mt-4 h-20 w-full" />}
      {orders.isError && <ErrorState onRetry={() => orders.refetch()} message="No pudimos cargar tus pedidos." />}
      {orders.data?.length === 0 && (
        <p className="mt-3 text-body text-muted">
          Todavía no tienes pedidos.{" "}
          <Link to="/catalogo" className="text-leaf underline">Ir al catálogo</Link>
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {orders.data?.map((order) => (
          <li key={order.code}>
            <Link
              to={`/seguimiento?codigo=${order.tracking_code}`}
              className="flex items-center justify-between gap-4 rounded-card border border-line bg-white p-4 hover:border-leaf"
            >
              <span>
                <span className="block text-body font-semibold text-ink">{order.code}</span>
                <span className="block text-meta text-muted">{STATUS_LABELS[order.status]}</span>
              </span>
              <span className="text-body font-medium text-ink">
                {order.total === null ? "A consultar" : formatPrice(order.total)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Account() {
  const customer = useCustomer();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [mode, setMode] = useState<"register" | "login">("register");

  useEffect(() => {
    document.title = "Mi cuenta - Salud Inteligente";
    return () => {
      document.title = "Salud Inteligente - Suplementos naturales";
    };
  }, []);

  if (customer.isLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (customer.isError) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <ErrorState onRetry={() => customer.refetch()} message="No pudimos cargar tu cuenta." />
      </div>
    );
  }
  // Whoever came from the cart goes back to it.
  if (customer.data) return from ? <Navigate to={from} replace /> : <Profile customer={customer.data} />;

  const tabs = [
    { id: "register", label: "Crear cuenta" },
    { id: "login", label: "Iniciar sesión" },
  ] as const;

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <h1 className="font-display text-h3 font-bold text-forest">
        {mode === "register" ? "Crea tu cuenta y recibe un cupón" : "Mi cuenta"}
      </h1>
      <p className="mt-2 text-body-lg text-muted">
        {mode === "register"
          ? "Te llega al correo y se aplica solo en tu primera compra."
          : "Revisa tu cupón y tus pedidos."}
      </p>
      <div className="mt-6 grid grid-cols-2 gap-1 rounded-pill bg-sage p-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={mode === tab.id}
            onClick={() => setMode(tab.id)}
            className={`rounded-pill px-3 py-2 text-body font-medium ${
              mode === tab.id ? "bg-white text-forest shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {mode === "register" ? <RegisterForm /> : <LoginForm />}
    </div>
  );
}
