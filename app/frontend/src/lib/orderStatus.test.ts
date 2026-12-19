import { describe, expect, it } from "vitest";
import { customerWhatsappUrl, isFinal, STATUS_LABELS, STATUS_STEPS } from "./orderStatus";

describe("order status", () => {
  it("goes from received to delivered in five steps", () => {
    expect(STATUS_STEPS.map((s) => STATUS_LABELS[s])).toEqual([
      "Recibido", "Confirmado", "En preparación", "En camino", "Entregado",
    ]);
  });

  it("only delivered and cancelled are final", () => {
    expect(STATUS_STEPS.filter(isFinal)).toEqual(["delivered"]);
    expect(isFinal("cancelled")).toBe(true);
  });

  it("adds the country code to a local phone only", () => {
    expect(customerWhatsappUrl("3001112222", "Hola")).toBe("https://wa.me/573001112222?text=Hola");
    expect(customerWhatsappUrl("573001112222", "Hola")).toBe("https://wa.me/573001112222?text=Hola");
  });
});
