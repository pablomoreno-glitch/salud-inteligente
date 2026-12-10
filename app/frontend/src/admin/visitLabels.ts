// Human labels for the anonymous visit analytics shown in /admin/visitas.

const PAGE_LABELS: Record<string, string> = {
  "/": "Inicio",
  "/catalogo": "Catálogo",
  "/carrito": "Carrito",
  "/nosotros": "Nosotros",
  "/api": "API",
  "/cookies": "Cookies",
  "/pedido/:codigo": "Seguimiento de pedido",
};

const EVENT_LABELS: Record<string, string> = {
  whatsapp_contact: "WhatsApp",
  phone_contact: "Llamada",
  email_contact: "Correo",
  social_link: "Enlace externo",
  cart_add: "Agregó al carrito",
  advisor_open: "Abrió el asesor IA",
};

export function pageLabel(path: string): string {
  if (PAGE_LABELS[path]) return PAGE_LABELS[path];
  const product = /^\/producto\/(.+)$/.exec(path);
  if (product) return `Producto: ${decodeURIComponent(product[1]).replace(/-/g, " ")}`;
  return path;
}

export function eventLabel(name: string, label: string | null): string {
  const base = EVENT_LABELS[name] ?? name;
  if (!label) return base;
  if (name === "cart_add") return `${base}: ${label.replace(/-/g, " ")}`;
  if (name === "social_link") return `${base}: ${label}`;
  return `${base} desde ${pageLabel(label)}`;
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    const rest = seconds % 60;
    return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes ? `${hours} h ${restMinutes} min` : `${hours} h`;
}
