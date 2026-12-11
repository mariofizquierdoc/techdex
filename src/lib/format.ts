import { format } from "date-fns";
import { es } from "date-fns/locale";

/** "1234.5" -> 123450. Returns undefined for empty input. */
export function toCents(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value.replace(",", "."));
  if (!Number.isFinite(n) || n < 0) throw new Error("Monto no válido");
  return Math.round(n * 100);
}

// Fixed locale so money reads "$1,234.56" on every server and browser.
const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatCents(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "—";
  return USD.format(cents / 100);
}

/** Parse an <input type="date"> value at local noon so it never shifts a day across timezones. */
export function parseDateInput(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

/** Format a Date for an <input type="date"> default value. */
export function toDateInput(date: Date | string | null | undefined): string {
  if (!date) return "";
  return format(new Date(date), "yyyy-MM-dd");
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  return format(new Date(date), "d MMM yyyy", { locale: es });
}

/** "11 de diciembre de 2026", for documents. */
export function formatLongDate(date: Date | string): string {
  return format(new Date(date), "d 'de' MMMM 'de' yyyy", { locale: es });
}
