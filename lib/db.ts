import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import fs from "fs";
import path from "path";
import { seedData } from "./seed";

const DB_PATH = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "vms.db");
let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  seedIfEmpty(db);
  seedCatalogIfEmpty(db);
  return db;
}

function migrate(db: Database.Database) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS organization (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL, logoDataUrl TEXT NOT NULL DEFAULT '', primaryColor TEXT NOT NULL DEFAULT '#0b5cad',
    licenseNumber TEXT NOT NULL DEFAULT '', registrationNumber TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'KWD', tagline TEXT NOT NULL DEFAULT '',
    taxNumber TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '',
    invoiceFooter TEXT NOT NULL DEFAULT '', bankDetails TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL, managerId TEXT
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, passwordHash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('Admin','Driver','Secretary','Department Manager','Maintenance Incharge','CEO Office')),
    departmentId TEXT REFERENCES departments(id), phone TEXT, active INTEGER NOT NULL DEFAULT 1,
    createdAt TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS drivers (
    id TEXT PRIMARY KEY, userId TEXT REFERENCES users(id), name TEXT NOT NULL,
    licenseNumber TEXT NOT NULL, licenseExpiry TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
    departmentId TEXT NOT NULL REFERENCES departments(id)
  );
  CREATE TABLE IF NOT EXISTS garages (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('In-House Workshop','External Garage')),
    address TEXT NOT NULL DEFAULT '', contactPerson TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
    email TEXT, specialties TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS vehicles (
    id TEXT PRIMARY KEY, plateNumber TEXT NOT NULL UNIQUE, make TEXT NOT NULL, model TEXT NOT NULL,
    year INTEGER NOT NULL, type TEXT NOT NULL, departmentId TEXT NOT NULL REFERENCES departments(id),
    driverId TEXT REFERENCES drivers(id),
    status TEXT NOT NULL CHECK (status IN ('Available','Assigned','In Maintenance','Out of Service')),
    odometer INTEGER NOT NULL DEFAULT 0, fuelType TEXT NOT NULL DEFAULT 'Petrol',
    insuranceExpiry TEXT NOT NULL, registrationExpiry TEXT NOT NULL,
    lastServiceDate TEXT NOT NULL, lastServiceOdometer INTEGER NOT NULL DEFAULT 0,
    serviceIntervalKm INTEGER NOT NULL DEFAULT 5000, serviceIntervalMonths INTEGER NOT NULL DEFAULT 6
  );
  CREATE TABLE IF NOT EXISTS service_requests (
    id TEXT PRIMARY KEY, requestNumber TEXT NOT NULL UNIQUE,
    vehicleId TEXT NOT NULL REFERENCES vehicles(id), departmentId TEXT NOT NULL REFERENCES departments(id),
    raisedById TEXT NOT NULL REFERENCES users(id), raisedByName TEXT NOT NULL,
    title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'Normal', estimatedCost REAL NOT NULL DEFAULT 0, actualCost REAL,
    odometer INTEGER NOT NULL DEFAULT 0, garageId TEXT REFERENCES garages(id),
    status TEXT NOT NULL, createdAt TEXT NOT NULL, history TEXT NOT NULL DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY, vehicleId TEXT NOT NULL REFERENCES vehicles(id),
    departmentId TEXT NOT NULL REFERENCES departments(id), date TEXT NOT NULL,
    category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', amount REAL NOT NULL,
    vendor TEXT, garageId TEXT REFERENCES garages(id), odometer INTEGER,
    recordedBy TEXT NOT NULL, serviceRequestId TEXT REFERENCES service_requests(id)
  );
  CREATE INDEX IF NOT EXISTS idx_vehicles_dept ON vehicles(departmentId);
  CREATE INDEX IF NOT EXISTS idx_requests_status ON service_requests(status);
  CREATE INDEX IF NOT EXISTS idx_requests_dept ON service_requests(departmentId);
  CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
  CREATE INDEX IF NOT EXISTS idx_expenses_vehicle ON expenses(vehicleId);
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, barcode TEXT UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'Piece', purchasePrice REAL NOT NULL DEFAULT 0, salePrice REAL NOT NULL DEFAULT 0,
    stockQty REAL NOT NULL DEFAULT 0, minStock REAL NOT NULL DEFAULT 0,
    supplier TEXT, garageId TEXT REFERENCES garages(id), active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS services_catalog (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0, durationMinutes INTEGER NOT NULL DEFAULT 60,
    description TEXT, active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS request_items (
    id TEXT PRIMARY KEY, requestId TEXT NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
    itemType TEXT NOT NULL CHECK (itemType IN ('Product','Service')), refId TEXT NOT NULL,
    name TEXT NOT NULL, qty REAL NOT NULL, unitPrice REAL NOT NULL, total REAL NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY, productId TEXT NOT NULL REFERENCES products(id),
    type TEXT NOT NULL CHECK (type IN ('IN','OUT','ADJUST')), qty REAL NOT NULL,
    reason TEXT NOT NULL, refId TEXT, createdBy TEXT NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY, invoiceNumber TEXT NOT NULL UNIQUE,
    requestId TEXT NOT NULL REFERENCES service_requests(id), departmentId TEXT NOT NULL,
    subtotal REAL NOT NULL, discount REAL NOT NULL DEFAULT 0, taxPercent REAL NOT NULL DEFAULT 0,
    taxAmount REAL NOT NULL DEFAULT 0, total REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'Issued', issuedAt TEXT NOT NULL, createdBy TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_request_items_req ON request_items(requestId);
  CREATE INDEX IF NOT EXISTS idx_stock_product ON stock_movements(productId);
  CREATE INDEX IF NOT EXISTS idx_invoices_request ON invoices(requestId);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_one_active ON invoices(requestId) WHERE status != 'Cancelled';
  CREATE TABLE IF NOT EXISTS pos_sales (
    id TEXT PRIMARY KEY, saleNumber TEXT NOT NULL UNIQUE,
    customerName TEXT NOT NULL DEFAULT 'Walk-in Customer', customerPhone TEXT,
    subtotal REAL NOT NULL, discount REAL NOT NULL DEFAULT 0, taxPercent REAL NOT NULL DEFAULT 0,
    taxAmount REAL NOT NULL DEFAULT 0, total REAL NOT NULL,
    paymentMethod TEXT NOT NULL DEFAULT 'Cash', amountPaid REAL NOT NULL DEFAULT 0,
    changeAmount REAL NOT NULL DEFAULT 0, soldBy TEXT NOT NULL, soldById TEXT NOT NULL,
    departmentId TEXT, createdAt TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Completed', voidReason TEXT, voidedBy TEXT,
    idempotencyKey TEXT UNIQUE
  );
  CREATE TABLE IF NOT EXISTS pos_sale_items (
    id TEXT PRIMARY KEY, saleId TEXT NOT NULL REFERENCES pos_sales(id) ON DELETE CASCADE,
    productId TEXT NOT NULL REFERENCES products(id), name TEXT NOT NULL, barcode TEXT NOT NULL DEFAULT '',
    qty REAL NOT NULL, unitPrice REAL NOT NULL, total REAL NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_pos_items_sale ON pos_sale_items(saleId);`);
  // Column migrations for existing databases
  const userCols = (db.prepare("PRAGMA table_info(users)").all() as any[]).map((c) => c.name);
  if (!userCols.includes("tokenVersion")) db.exec("ALTER TABLE users ADD COLUMN tokenVersion INTEGER NOT NULL DEFAULT 0");
  if (!userCols.includes("mustChangePassword")) db.exec("ALTER TABLE users ADD COLUMN mustChangePassword INTEGER NOT NULL DEFAULT 0");
  const orgCols = (db.prepare("PRAGMA table_info(organization)").all() as any[]).map((c) => c.name);
  const saleCols = (db.prepare("PRAGMA table_info(pos_sales)").all() as any[]).map((c) => c.name);
  if (saleCols.length && !saleCols.includes("status")) {
    db.exec("ALTER TABLE pos_sales ADD COLUMN status TEXT NOT NULL DEFAULT 'Completed'");
    db.exec("ALTER TABLE pos_sales ADD COLUMN voidReason TEXT");
    db.exec("ALTER TABLE pos_sales ADD COLUMN voidedBy TEXT");
    db.exec("ALTER TABLE pos_sales ADD COLUMN idempotencyKey TEXT");
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_idempotency ON pos_sales(idempotencyKey) WHERE idempotencyKey IS NOT NULL");
  }
  const prodCols = (db.prepare("PRAGMA table_info(products)").all() as any[]).map((c) => c.name);
  if (!prodCols.includes("barcode")) {
    db.exec("ALTER TABLE products ADD COLUMN barcode TEXT");
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode) WHERE barcode IS NOT NULL");
  }
  for (const col of ["tagline","taxNumber","website","city","country","invoiceFooter","bankDetails"])
    if (!orgCols.includes(col)) db.exec(`ALTER TABLE organization ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
  db.exec(`
  `);
}

export const DEMO_PASSWORD = process.env.SEED_PASSWORD || "ChangeMe@123";

function seedIfEmpty(db: Database.Database) {
  const count = (db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number }).c;
  if (count > 0) return;
  const s = seedData;
  const tx = db.transaction(() => {
    const o = s.organization;
    db.prepare(`INSERT INTO organization (id,name,logoDataUrl,primaryColor,licenseNumber,registrationNumber,address,phone,email,currency,tagline,taxNumber,website,city,country,invoiceFooter,bankDetails)
      VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(o.name, o.logoDataUrl, o.primaryColor, o.licenseNumber, o.registrationNumber, o.address, o.phone, o.email, o.currency, o.tagline, o.taxNumber, o.website, o.city, o.country, o.invoiceFooter, o.bankDetails);
    for (const d of s.departments)
      db.prepare("INSERT INTO departments (id,name,code,managerId) VALUES (?,?,?,?)").run(d.id, d.name, d.code, d.managerId || null);
    const hash = bcrypt.hashSync(DEMO_PASSWORD, 12);
    for (const u of s.users)
      db.prepare("INSERT INTO users (id,name,email,passwordHash,role,departmentId,phone,active,mustChangePassword) VALUES (?,?,?,?,?,?,?,?,1)")
        .run(u.id, u.name, u.email, hash, u.role, u.departmentId || null, u.phone || null, u.active ? 1 : 0);
    for (const d of s.drivers)
      db.prepare("INSERT INTO drivers (id,userId,name,licenseNumber,licenseExpiry,phone,departmentId) VALUES (?,?,?,?,?,?,?)")
        .run(d.id, d.userId || null, d.name, d.licenseNumber, d.licenseExpiry, d.phone, d.departmentId);
    for (const g of s.garages)
      db.prepare("INSERT INTO garages (id,name,type,address,contactPerson,phone,email,specialties,active) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(g.id, g.name, g.type, g.address, g.contactPerson, g.phone, g.email || null, g.specialties, g.active ? 1 : 0);
    for (const v of s.vehicles)
      db.prepare(`INSERT INTO vehicles (id,plateNumber,make,model,year,type,departmentId,driverId,status,odometer,fuelType,
        insuranceExpiry,registrationExpiry,lastServiceDate,lastServiceOdometer,serviceIntervalKm,serviceIntervalMonths)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(v.id, v.plateNumber, v.make, v.model, v.year, v.type, v.departmentId, v.driverId || null, v.status, v.odometer,
          v.fuelType, v.insuranceExpiry, v.registrationExpiry, v.lastServiceDate, v.lastServiceOdometer, v.serviceIntervalKm, v.serviceIntervalMonths);
    for (const r of s.requests)
      db.prepare(`INSERT INTO service_requests (id,requestNumber,vehicleId,departmentId,raisedById,raisedByName,title,description,
        category,priority,estimatedCost,actualCost,odometer,garageId,status,createdAt,history) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(r.id, r.requestNumber, r.vehicleId, r.departmentId, r.raisedById, r.raisedByName, r.title, r.description, r.category,
          r.priority, r.estimatedCost, r.actualCost ?? null, r.odometer, r.garageId || null, r.status, r.createdAt, JSON.stringify(r.history));
    for (const e of s.expenses)
      db.prepare(`INSERT INTO expenses (id,vehicleId,departmentId,date,category,description,amount,vendor,garageId,odometer,recordedBy,serviceRequestId)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(e.id, e.vehicleId, e.departmentId, e.date, e.category, e.description, e.amount, e.vendor || null,
          e.garageId || null, e.odometer ?? null, e.recordedBy, e.serviceRequestId || null);
  });
  tx();
}


function seedCatalogIfEmpty(db: Database.Database) {
  // Backfill barcodes for products created before barcode support
  const missing = db.prepare("SELECT id, sku FROM products WHERE barcode IS NULL OR barcode = ''").all() as any[];
  missing.forEach((row, i) => {
    const baseNum = String(890100200000 + i * 7 + row.sku.length).padEnd(12, "0").slice(0, 12);
    let sum = 0;
    for (let k = 0; k < 12; k++) sum += Number(baseNum[k]) * (k % 2 ? 3 : 1);
    const check = (10 - (sum % 10)) % 10;
    try { db.prepare("UPDATE products SET barcode = ? WHERE id = ?").run(baseNum + check, row.id); } catch { /* duplicate, skip */ }
  });
  const count = (db.prepare("SELECT COUNT(*) AS c FROM products").get() as { c: number }).c;
  if (count > 0) return;
  const s = seedData;
  const tx = db.transaction(() => {
    for (const p of s.products)
      db.prepare(`INSERT OR IGNORE INTO products (id,sku,barcode,name,category,unit,purchasePrice,salePrice,stockQty,minStock,supplier,garageId,active)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(p.id, p.sku, p.barcode, p.name, p.category, p.unit, p.purchasePrice, p.salePrice, p.stockQty, p.minStock, p.supplier || null, p.garageId || null, 1);
    for (const sv of s.services)
      db.prepare(`INSERT OR IGNORE INTO services_catalog (id,code,name,category,price,durationMinutes,description,active)
        VALUES (?,?,?,?,?,?,?,1)`)
        .run(sv.id, sv.code, sv.name, sv.category, sv.price, sv.durationMinutes, sv.description || null);
    for (const r of s.requests)
      for (const it of r.items || [])
        db.prepare(`INSERT OR IGNORE INTO request_items (id,requestId,itemType,refId,name,qty,unitPrice,total)
          VALUES (?,?,?,?,?,?,?,?)`)
          .run(it.id, it.requestId, it.itemType, it.refId, it.name, it.qty, it.unitPrice, it.total);
  });
  tx();
}
