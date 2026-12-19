import { describe, expect, it } from "vitest";
import { formatDate, formatPrice, formatPercent, formatNumber } from "./format";

describe("formatPrice", () => {
  it("formats a positive integer as Colombian pesos", () => {
    expect(formatPrice(45000)).toBe("$ 45.000");
  });

  it("returns the 'to be confirmed' label for null", () => {
    expect(formatPrice(null)).toBe("Precio a consultar");
  });

  it("returns the 'to be confirmed' label for undefined", () => {
    expect(formatPrice(undefined)).toBe("Precio a consultar");
  });

  it("formats zero as a valid price", () => {
    expect(formatPrice(0)).toBe("$ 0");
  });
});

describe("formatPercent", () => {
  it("rounds a fraction to a whole percentage", () => {
    expect(formatPercent(0.4444)).toBe("44%");
  });

  it("formats zero", () => {
    expect(formatPercent(0)).toBe("0%");
  });
});

describe("formatDate", () => {
  it("keeps a calendar day on its own day in any time zone", () => {
    expect(formatDate("2026-11-22")).toMatch(/^22 /);
  });

  it("still formats full timestamps", () => {
    expect(formatDate("not a date")).toBe("not a date");
    expect(formatDate(new Date(2026, 10, 3, 12).toISOString())).toMatch(/^03 /);
  });
});

describe("formatNumber", () => {
  it("formats with thousands separators", () => {
    expect(formatNumber(1234)).toBe("1.234");
  });
});
