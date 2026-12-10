/** How paying on delivery works. Shown before and after confirming an order. */
export function CashOnDelivery({ className = "" }: { className?: string }) {
  return (
    <section className={`rounded-card bg-sage/60 p-5 ${className}`}>
      <h2 className="text-body-lg font-semibold text-ink">Pagas contra entrega</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-body text-ink">
        <li>Te contactamos para confirmar tu pedido. Hoy no pagas nada.</li>
        <li>Nosotros gestionamos la compra de tus productos.</li>
        <li>
          Un día específico de la semana te avisamos que está listo y lo llevamos a tu dirección.
        </li>
        <li>Pagas cuando lo recibes.</li>
      </ol>
    </section>
  );
}
