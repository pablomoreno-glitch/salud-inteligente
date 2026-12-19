import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useVisitAnalytics } from "./queries";
import { formatDate, formatNumber, formatPercent } from "../lib/format";
import { ErrorState } from "../components/ErrorState";
import { Skeleton } from "../components/Skeleton";
import { duration, eventLabel, pageLabel } from "./visitLabels";

const RANGES = [7, 30, 90];

function KpiTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <p className="text-meta text-muted">{label}</p>
      <p className="mt-1 text-h4 font-semibold text-ink">{value}</p>
      {hint && <p className="mt-1 text-meta text-muted">{hint}</p>}
    </div>
  );
}

function Card({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-card border border-line bg-white p-4 ${className}`} aria-label={title}>
      <h2 className="text-body-lg font-semibold text-ink">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function RankBars({ rows, empty }: { rows: Array<{ label: string; value: number }>; empty: string }) {
  if (rows.length === 0) return <p className="text-body text-muted">{empty}</p>;
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.label} className="text-body">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-ink" title={row.label}>{row.label}</span>
            <span className="shrink-0 text-meta text-muted">{formatNumber(row.value)}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-pill bg-sage" aria-hidden>
            <div
              className="h-full rounded-pill bg-leaf"
              style={{ width: `${Math.max(2, Math.round((row.value / max) * 100))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Visits() {
  const [days, setDays] = useState(30);
  const analytics = useVisitAnalytics(days);
  const data = analytics.data;

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="font-display text-h3 font-bold text-ink">Visitas</h1>
        <p className="mt-1 max-w-2xl text-body text-muted">
          Visitas anónimas a la tienda, sin cookies: cuántas personas entran, cuánto tiempo se
          quedan, qué productos miran y cómo los contactan.
        </p>
      </div>
      <div className="flex gap-2" role="group" aria-label="Período">
        {RANGES.map((range) => (
          <button
            key={range}
            type="button"
            aria-pressed={days === range}
            onClick={() => setDays(range)}
            className={`rounded-pill border px-4 py-1.5 text-body ${
              days === range
                ? "border-forest bg-forest text-white"
                : "border-line bg-white text-ink hover:border-leaf"
            }`}
          >
            {range} días
          </button>
        ))}
      </div>
    </div>
  );

  if (analytics.isLoading) {
    return (
      <div className="space-y-4">
        {header}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (analytics.isError || !data) {
    return (
      <div className="space-y-4">
        {header}
        <ErrorState onRetry={() => analytics.refetch()} message="No pudimos cargar las visitas." />
      </div>
    );
  }

  return (
    <div className={analytics.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>
      {header}

      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiTile
          label="Visitas"
          value={formatNumber(data.visits)}
          hint={`${formatNumber(data.devices.mobile)} desde celular, ${formatNumber(data.devices.desktop)} desde computador`}
        />
        <KpiTile
          label="Páginas vistas"
          value={formatNumber(data.pageviews)}
          hint={
            data.visits
              ? `${(data.pageviews / data.visits).toLocaleString("es-CO", { maximumFractionDigits: 1 })} por visita`
              : undefined
          }
        />
        <KpiTile
          label="Tiempo promedio"
          value={duration(data.avg_visit_seconds)}
          hint={`${duration(data.total_seconds)} en total`}
        />
        <KpiTile label="Se van sin ver otra página" value={formatPercent(data.bounce_rate)} />
      </div>

      <Card title="Visitas por día" className="mt-8">
        {data.visits > 0 ? (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily}>
                <CartesianGrid stroke="#DCE5DD" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(value: string) => formatDate(value)}
                  stroke="#5E6F63"
                  fontSize={12}
                  minTickGap={24}
                />
                <YAxis stroke="#5E6F63" fontSize={12} allowDecimals={false} width={32} />
                <Tooltip
                  labelFormatter={(value: string) => formatDate(value)}
                  formatter={(value: number) => [formatNumber(value), "Visitas"]}
                  cursor={{ fill: "#EEF3EE" }}
                />
                <Bar dataKey="visits" name="Visitas" fill="#3F7D58" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-40 items-center justify-center text-body text-muted">
            Aún no hay visitas en este período
          </div>
        )}
      </Card>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card title="Resultados">
          <dl className="space-y-2 text-body">
            <div className="flex items-baseline justify-between">
              <dt className="text-muted">Pedidos</dt>
              <dd className="text-h4 font-semibold text-ink">
                {data.orders === null ? "No disponible" : formatNumber(data.orders)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-muted">Mensajes de contacto</dt>
              <dd className="text-h4 font-semibold text-ink">{formatNumber(data.contact_messages)}</dd>
            </div>
          </dl>
          {data.order_rate !== null && (
            <p className="mt-4 border-t border-line pt-3 text-body text-muted">
              <span className="font-semibold text-forest">{formatPercent(data.order_rate)}</span> de las
              visitas terminaron en pedido.
            </p>
          )}
        </Card>
        <Card title="Cómo los contactan">
          <RankBars
            empty="Todavía no hay interacciones."
            rows={data.events.slice(0, 10).map((e) => ({ label: eventLabel(e.name, e.label), value: e.count }))}
          />
        </Card>
      </div>

      <Card title="Páginas más vistas" className="mt-8">
        {data.top_pages.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-body">
              <thead>
                <tr className="text-left text-meta text-muted">
                  <th className="pb-2 font-normal">Página</th>
                  <th className="pb-2 text-right font-normal">Vistas</th>
                  <th className="pb-2 text-right font-normal">Tiempo promedio</th>
                </tr>
              </thead>
              <tbody>
                {data.top_pages.map((page) => (
                  <tr key={page.path} className="border-t border-line">
                    <td className="py-2 text-ink">{pageLabel(page.path)}</td>
                    <td className="py-2 text-right">{formatNumber(page.views)}</td>
                    <td className="py-2 text-right text-muted">{duration(page.avg_seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-body text-muted">Aún no hay visitas en este período.</p>
        )}
      </Card>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card title="Por dónde entran">
          <RankBars
            empty="Aún no hay visitas."
            rows={data.landing_pages.map((l) => ({ label: pageLabel(l.path), value: l.visits }))}
          />
        </Card>
        <Card title="De dónde llegan">
          <RankBars
            empty="Todas las visitas llegaron directo, sin sitio de origen."
            rows={data.referrers.map((r) => ({ label: r.host, value: r.visits }))}
          />
        </Card>
      </div>
    </div>
  );
}
