import type { Vehicle } from "./types";

export function fmtDate(d?: string) {
  if (!d) return "-";
  const date = new Date(d + (d.length === 10 ? "T00:00:00" : ""));
  return Number.isNaN(date.getTime()) ? d
    : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
export function money(n: number, currency: string) {
  return `${currency} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function addMonths(dateStr: string, months: number) {
  const d = new Date(dateStr); d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}
export function serviceDue(v: Vehicle) {
  const byKm = v.lastServiceOdometer + v.serviceIntervalKm;
  const byDate = addMonths(v.lastServiceDate, v.serviceIntervalMonths);
  const kmLeft = byKm - v.odometer;
  const daysLeft = Math.ceil((new Date(byDate).getTime() - Date.now()) / 86400000);
  return { byKm, byDate, kmLeft, daysLeft, due: kmLeft <= 500 || daysLeft <= 30, overdue: kmLeft <= 0 || daysLeft < 0 };
}
export function badgeClass(status: string) {
  if (["Approved", "Completed", "Available"].includes(status)) return "badge green";
  if (status.startsWith("Pending") || status === "Assigned" || status === "In Progress") return "badge amber";
  if (["Rejected", "Out of Service", "Cancelled"].includes(status)) return "badge red";
  return "badge blue";
}

