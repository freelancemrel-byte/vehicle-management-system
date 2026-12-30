#!/usr/bin/env python3
"""Full feature test for Vehicle Management System. Usage: python3 scripts/test-all-features.py [base_url]
Needs a FRESH database (delete data/ and restart server first)."""
import json, sys, urllib.request, urllib.error
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
passed = failed = 0
def check(name, cond, extra=""):
    global passed, failed
    if cond: passed += 1; print(f"  PASS {name}")
    else: failed += 1; print(f"  FAIL {name} {extra}")
class Client:
    def __init__(self): self.cookie = ""
    def call(self, method, path, body=None):
        req = urllib.request.Request(BASE + path, method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"Content-Type": "application/json", **({"Cookie": self.cookie} if self.cookie else {})})
        try:
            with urllib.request.urlopen(req) as r:
                sc = r.headers.get("Set-Cookie", "")
                if "vms_session=" in sc: self.cookie = sc.split(";")[0]
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")
    def login(self, email):
        s, _ = self.call("POST", "/api/auth/login", {"email": email, "password": "ChangeMe@123"})
        assert s == 200, (email, s)
        s, _ = self.call("POST", "/api/auth/change-password",
                         {"currentPassword": "ChangeMe@123", "newPassword": "TestPass@12345"})
        assert s == 200, (email, s)
    def data(self):
        s, j = self.call("GET", "/api/bootstrap"); assert s == 200; return j["data"]

admin, sec, drv, mgr, maint, ceo = [Client() for _ in range(6)]
print("== Auth ==")
s, _ = Client().call("GET", "/api/bootstrap"); check("no login -> 401", s == 401)
s, _ = Client().call("POST", "/api/auth/login", {"email": "admin@example.com", "password": "wrong"})
check("wrong password -> 401", s == 401)
for c, e in [(admin,"admin@example.com"),(sec,"sara@example.com"),(drv,"ahmed@example.com"),
             (mgr,"omar@example.com"),(maint,"khalid@example.com"),(ceo,"ceo.office@example.com")]:
    c.login(e)
check("all 6 roles login + forced password change", True)
d = admin.data()
check("seed: 3 vehicles, 7 products, 6 services", len(d["vehicles"])==3 and len(d["products"])==7 and len(d["services"])==6)
check("driver sees only own dept vehicles", len(drv.data()["vehicles"]) == 2)
check("driver gets no POS sales", drv.data()["posSales"] == [])

print("== Masters ==")
s, _ = admin.call("POST", "/api/departments", {"name": "Logistics", "code": "LOG"})
check("create department", s in (200, 201))
s, _ = admin.call("POST", "/api/drivers", {"name": "Test Driver", "phone": "+965 111", "licenseNumber": "LIC-9",
    "licenseExpiry": "2028-01-01", "departmentId": "dept-ops"})
check("create driver", s in (200, 201))
s, _ = admin.call("POST", "/api/garages", {"name": "Test Garage", "type": "External Garage",
    "contactPerson": "Ali", "phone": "+965 222", "address": "Shuwaikh", "specialties": "AC"})
check("create garage", s in (200, 201))
s, _ = admin.call("POST", "/api/vehicles", {"plateNumber": "11-11111", "make": "Ford", "model": "Transit",
    "year": 2023, "type": "Van", "departmentId": "dept-ops", "driverId": None, "status": "Available",
    "odometer": 5000, "fuelType": "Diesel", "insuranceExpiry": "2027-06-01",
    "registrationExpiry": "2027-06-01", "lastServiceDate": "2026-12-01", "lastServiceOdometer": 0,
    "serviceIntervalKm": 5000, "serviceIntervalMonths": 6})
check("create vehicle", s in (200, 201))
s, _ = admin.call("POST", "/api/users", {"name": "New Sec", "email": "newsec@example.com",
    "password": "Welcome@123", "role": "Secretary", "departmentId": "dept-ops"})
check("create user", s in (200, 201))
s, _ = drv.call("POST", "/api/vehicles", {"plateNumber": "x"})
check("driver cannot create vehicle -> 403", s == 403)

print("== Organization ==")
org = dict(admin.data()["organization"]); org["name"] = "Test Transport Co"; org["primaryColor"] = "#0b5cad"
s, _ = admin.call("PUT", "/api/organization", org); check("admin saves org profile", s in (200, 201))
check("org name in UI data", admin.data()["organization"]["name"] == "Test Transport Co")
s, _ = sec.call("PUT", "/api/organization", org); check("secretary cannot edit org -> 403", s == 403)

print("== Inventory & Services ==")
s, j = admin.call("POST", "/api/products", {"name": "Test Part", "sku": "TP-1", "category": "Parts",
    "unit": "Piece", "purchasePrice": 2, "salePrice": 5, "stockQty": 20, "minStock": 3,
    "supplier": "Supplier A", "store": "Main Store"})
check("create product (auto barcode)", s in (200, 201))
prod = [p for p in admin.data()["products"] if p["name"] == "Test Part"][0]
check("EAN-13 barcode generated", len(prod["barcode"]) == 13 and prod["barcode"].isdigit())
s, _ = admin.call("PATCH", "/api/products", {"id": prod["id"], "stockDelta": 10, "reason": "Purchase"})
check("stock in", s == 200 and [p for p in admin.data()["products"] if p["id"]==prod["id"]][0]["stockQty"] == 30)
s, _ = admin.call("POST", "/api/services", {"name": "Test Service", "code": "TS-1", "category": "General",
    "price": 8, "duration": "1 hour", "description": "test"})
check("create service", s in (200, 201))

print("== Service Request full flow ==")
s, j = sec.call("POST", "/api/requests", {"vehicleId": "veh2", "title": "Full flow test",
    "description": "test", "category": "Periodic Maintenance", "priority": "Normal",
    "items": [{"itemType": "Product", "refId": prod["id"], "qty": 2},
              {"itemType": "Service", "refId": "svc-oil", "qty": 1}]})
check("raise request with items (2x5 + 10 = 20)", s in (200, 201))
req = [r for r in admin.data()["requests"] if r["title"] == "Full flow test"][0]
check("estimated cost from catalog = 20", req["estimatedCost"] == 20)
s, _ = mgr.call("POST", "/api/requests/action", {"id": req["id"], "action": "approve"})
check("wrong-dept manager blocked", s == 403)
lina = Client(); lina.login("lina@example.com")
s, _ = lina.call("POST", "/api/requests/action", {"id": req["id"], "action": "approve"})
check("dept manager approves", s in (200, 201))
s, _ = maint.call("POST", "/api/requests/action", {"id": req["id"], "action": "approve", "garageId": "gar-inhouse"})
check("maintenance selects garage + approves", s in (200, 201))
s, _ = ceo.call("POST", "/api/requests/action", {"id": req["id"], "action": "approve"})
check("CEO final approval", s in (200, 201))
s, _ = maint.call("POST", "/api/requests/action", {"id": req["id"], "action": "start"})
check("start work", s in (200, 201))
s, _ = maint.call("POST", "/api/requests/action", {"id": req["id"], "action": "complete", "actualCost": 20})
check("complete work", s in (200, 201))
d = admin.data()
check("stock deducted 30 -> 28", [p for p in d["products"] if p["id"]==prod["id"]][0]["stockQty"] == 28)
check("expense auto-recorded", any(e["amount"] == 20 and e["vehicleId"] == "veh2" for e in d["expenses"]))

print("== Billing ==")
s, j = sec.call("POST", "/api/invoices", {"requestId": req["id"], "discount": 2, "taxPercent": 5})
check("generate invoice", s in (200, 201))
inv = [i for i in admin.data()["invoices"] if i["requestId"] == req["id"]][0]
check("invoice math 20-2+5% = 18.90", abs(inv["total"] - 18.9) < 0.01, str(inv["total"]))
s, _ = sec.call("PATCH", "/api/invoices", {"id": inv["id"], "status": "Paid"})
check("mark paid", s in (200, 201))

print("== Expenses ==")
s, _ = sec.call("POST", "/api/expenses", {"vehicleId": "veh2", "date": "2026-12-27",
    "category": "Fuel", "description": "Petrol", "amount": 12.5, "vendor": "Station"})
check("add fuel expense", s in (200, 201))
s, _ = sec.call("POST", "/api/expenses", {"vehicleId": "veh2", "date": "2026-12-27",
    "category": "Fuel", "description": "bad", "amount": -5})
check("negative expense rejected", s == 400)

print("== POS Store ==")
s, j = sec.call("POST", "/api/pos/sales", {"items": [{"barcode": prod["barcode"], "qty": 3}],
    "customerName": "Walk-in", "amountPaid": 20, "idempotencyKey": "full-test-1"})
check("barcode sale 3x5=15, change 5", s in (200,201) and j["total"] == 15 and j["changeAmount"] == 5)
s, j2 = sec.call("POST", "/api/pos/sales", {"items": [{"barcode": prod["barcode"], "qty": 3}],
    "amountPaid": 20, "idempotencyKey": "full-test-1"})
check("duplicate checkout returns same sale", j2.get("duplicate") is True)
check("stock after POS 28 -> 25", [p for p in admin.data()["products"] if p["id"]==prod["id"]][0]["stockQty"] == 25)
s, _ = drv.call("POST", "/api/pos/sales", {"items": [{"barcode": prod["barcode"], "qty": 1}]})
check("driver POS blocked -> 403", s == 403)
s, _ = sec.call("POST", "/api/pos/sales", {"items": [{"barcode": prod["barcode"], "qty": 1}],
    "discount": 5, "amountPaid": 0})
check("secretary 100% discount blocked", s == 403)
sale = admin.data()["posSales"][0]
s, _ = lina.call("POST", "/api/pos/void", {"saleId": sale["id"], "reason": "test void"})
check("manager voids sale", s in (200, 201))
check("stock restored 25 -> 28", [p for p in admin.data()["products"] if p["id"]==prod["id"]][0]["stockQty"] == 28)

print("== Security spot checks ==")
s, _ = Client().call("POST", "/api/auth/login", {"email": "' OR 1=1 --", "password": "x"})
check("SQL injection login fails", s == 401)
req2 = urllib.request.Request(BASE + "/api/expenses", method="POST",
    data=json.dumps({"vehicleId": "veh2", "amount": 1}).encode(),
    headers={"Content-Type": "application/json", "Cookie": sec.cookie, "Origin": "https://evil.example.com"})
try:
    urllib.request.urlopen(req2); s = 200
except urllib.error.HTTPError as e: s = e.code
check("cross-origin CSRF blocked -> 403", s == 403)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
