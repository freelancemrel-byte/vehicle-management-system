import { getDb } from "./db";
import { canSeeAllDepartments, type SessionUser } from "./auth";
import type { AppData } from "./types";

/** Load app data scoped to the user's role/department (server-side authorization). */
export function loadDataForUser(me: SessionUser): AppData {
  const db = getDb();
  const all = canSeeAllDepartments(me);
  const deptFilter = all ? "" : "WHERE departmentId = ?";
  const deptArgs = all ? [] : [me.departmentId || "__none__"];

  const organization = db.prepare("SELECT * FROM organization WHERE id = 1").get() as any;
  const departments = db.prepare("SELECT * FROM departments ORDER BY name").all() as any[];
  // Privacy: only Admin sees the full user directory; others see only themselves
  const users = ((me.role === "Admin"
    ? db.prepare("SELECT id,name,email,role,departmentId,phone,active FROM users ORDER BY name").all()
    : db.prepare("SELECT id,name,email,role,departmentId,phone,active FROM users WHERE id = ?").all(me.id)) as any[])
    .map((u) => ({ ...u, departmentId: u.departmentId || undefined, phone: u.phone || undefined, active: !!u.active }));
  const drivers = (db.prepare(`SELECT * FROM drivers ${deptFilter} ORDER BY name`).all(...deptArgs) as any[])
    .map((d) => ({ ...d, userId: d.userId || undefined }));
  const garages = (db.prepare("SELECT * FROM garages ORDER BY type, name").all() as any[])
    .map((g) => ({ ...g, email: g.email || undefined, active: !!g.active }));
  const vehicles = (db.prepare(`SELECT * FROM vehicles ${deptFilter} ORDER BY plateNumber`).all(...deptArgs) as any[])
    .map((v) => ({ ...v, driverId: v.driverId || undefined }));
  const requests = (db.prepare(
    `SELECT * FROM service_requests ${deptFilter} ORDER BY createdAt DESC, requestNumber DESC`).all(...deptArgs) as any[])
    .map((r) => ({ ...r, garageId: r.garageId || undefined, actualCost: r.actualCost ?? undefined, history: JSON.parse(r.history) }));
  const expenses = (db.prepare(
    `SELECT * FROM expenses ${deptFilter} ORDER BY date DESC`).all(...deptArgs) as any[])
    .map((e) => ({ ...e, vendor: e.vendor || undefined, garageId: e.garageId || undefined,
      odometer: e.odometer ?? undefined, serviceRequestId: e.serviceRequestId || undefined }));

  const products = (db.prepare("SELECT * FROM products ORDER BY category, name").all() as any[])
    .map((x) => ({ ...x, supplier: x.supplier || undefined, garageId: x.garageId || undefined, active: !!x.active }));
  const services = (db.prepare("SELECT * FROM services_catalog ORDER BY category, name").all() as any[])
    .map((x) => ({ ...x, description: x.description || undefined, active: !!x.active }));
  const requestItems = db.prepare("SELECT * FROM request_items").all() as any[];
  for (const r of requests) r.items = requestItems.filter((i: any) => i.requestId === r.id);
  const stockMovements = (db.prepare("SELECT * FROM stock_movements ORDER BY createdAt DESC LIMIT 200").all() as any[])
    .map((x) => ({ ...x, refId: x.refId || undefined }));
  const invoices = db.prepare(
    all ? "SELECT * FROM invoices ORDER BY issuedAt DESC"
        : "SELECT * FROM invoices WHERE departmentId = ? ORDER BY issuedAt DESC"
  ).all(...deptArgs) as any[];

  // Privacy scoping: Secretary sees own sales, Department Manager own department,
  // Admin / Maintenance / CEO see all. Driver sees none.
  const posSales = (me.role === "Driver" ? []
    : me.role === "Secretary"
      ? db.prepare("SELECT * FROM pos_sales WHERE soldById = ? ORDER BY createdAt DESC LIMIT 200").all(me.id)
      : me.role === "Department Manager"
        ? db.prepare("SELECT * FROM pos_sales WHERE departmentId = ? ORDER BY createdAt DESC LIMIT 200").all(me.departmentId || "__none__")
        : db.prepare("SELECT * FROM pos_sales ORDER BY createdAt DESC LIMIT 200").all()) as any[];
  for (const s of posSales) {
    s.customerPhone = s.customerPhone || undefined;
    s.departmentId = s.departmentId || undefined;
    s.voidReason = s.voidReason || undefined;
    s.voidedBy = s.voidedBy || undefined;
    s.items = [];
  }
  if (posSales.length) {
    const saleItems = db.prepare("SELECT * FROM pos_sale_items").all() as any[];
    for (const s of posSales) s.items = saleItems.filter((i: any) => i.saleId === s.id);
  }

  return { organization, departments, users, drivers, garages, vehicles, requests, expenses,
    products, services, requestItems, stockMovements, invoices, posSales };
}
