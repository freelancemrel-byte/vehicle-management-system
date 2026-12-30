#!/usr/bin/env python3
"""Approval-flow security tests. Run against a fresh dev/prod server:
   JWT_SECRET=... npm start -- -p 3100   (fresh data/ dir)
   python3 scripts/test-approval-flow.py http://localhost:3100
"""
import json, sys, urllib.request, http.cookiejar, concurrent.futures

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3100"
passed = failed = 0

def client(email):
    cookie = {"value": ""}
    def call(method, path, body=None):
        headers = {"Content-Type": "application/json"}
        if cookie["value"]: headers["Cookie"] = cookie["value"]
        req = urllib.request.Request(BASE + path, method=method,
            data=json.dumps(body).encode() if body is not None else None, headers=headers)
        try:
            with urllib.request.urlopen(req) as r:
                sc = r.headers.get("Set-Cookie")
                if sc: cookie["value"] = sc.split(";")[0]
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")
    s, _ = call("POST", "/api/auth/login", {"email": email, "password": "ChangeMe@123"})
    assert s == 200, (email, s)
    s, _ = call("POST", "/api/auth/change-password",
                {"currentPassword": "ChangeMe@123", "newPassword": "TestPass@12345"})
    assert s == 200, (email, s)
    return call

def check(name, cond, detail=""):
    global passed, failed
    if cond: passed += 1; print(f"  PASS  {name}")
    else: failed += 1; print(f"  FAIL  {name}  {detail}")

drv = client("ahmed@example.com")       # Driver, Operations, veh1
sec = client("sara@example.com")        # Secretary, Administration
mgr_ops = client("omar@example.com")    # Dept Manager, Operations
mgr_adm = client("lina@example.com")    # Dept Manager, Administration
maint = client("khalid@example.com")    # Maintenance Incharge
ceo = client("ceo.office@example.com")  # CEO Office
admin = client("admin@example.com")

print("== Raise request ==")
s, r = drv("POST", "/api/requests", {"vehicleId": "veh1", "title": "Brake job", "category": "Repair",
    "items": [{"itemType": "Product", "refId": "prod-brakepad", "qty": 1},
              {"itemType": "Service", "refId": "svc-brake", "qty": 1}]})
check("driver raises with items", s == 201, r)
_, boot = admin("GET", "/api/bootstrap")
req = [x for x in boot["data"]["requests"] if x["title"] == "Brake job"][0]
rid = req["id"]
check("server-side pricing (18+15=33)", req["estimatedCost"] == 33, req["estimatedCost"])
stock_before = [p["stockQty"] for p in boot["data"]["products"] if p["id"] == "prod-brakepad"][0]

def act(call, action, **kw):
    return call("POST", "/api/requests/action", {"id": rid, "action": action, **kw})

print("== Stage 1: Department Manager ==")
check("driver cannot approve", act(drv, "approve")[0] == 403)
check("secretary cannot approve", act(sec, "approve")[0] == 403)
check("wrong-dept manager cannot approve", act(mgr_adm, "approve")[0] == 403)
check("maintenance cannot skip stage 1", act(maint, "approve", garageId="gar-inhouse")[0] == 403)
check("CEO cannot skip to final", act(ceo, "approve")[0] == 403)
check("start before approval blocked", act(maint, "start")[0] == 400)
check("complete before approval blocked", act(maint, "complete")[0] == 400)
check("reject without reason blocked", act(mgr_ops, "reject")[0] == 400)
check("correct manager approves", act(mgr_ops, "approve")[0] == 200)
check("double approve by manager blocked", act(mgr_ops, "approve")[0] == 403)

print("== Stage 2: Maintenance Incharge + garage ==")
check("manager cannot approve stage 2", act(mgr_ops, "approve")[0] == 403)
check("CEO cannot approve stage 2", act(ceo, "approve")[0] == 403)
check("approve without garage blocked", act(maint, "approve")[0] == 400)
check("fake garage blocked", act(maint, "approve", garageId="gar-fake")[0] == 400)
check("maintenance selects garage + approves", act(maint, "approve", garageId="gar-inhouse")[0] == 200)

print("== Stage 3: CEO Office final ==")
check("maintenance cannot give final approval", act(maint, "approve")[0] == 403)
check("manager cannot give final approval", act(mgr_ops, "approve")[0] == 403)
check("CEO final approval", act(ceo, "approve")[0] == 200)
check("approve after final blocked", act(ceo, "approve")[0] == 400)
check("reject after approval blocked", act(ceo, "reject", note="late")[0] == 403)

print("== Start / Complete ==")
check("driver cannot start", act(drv, "start")[0] == 403)
check("complete before start blocked", act(maint, "complete")[0] == 400)
check("maintenance starts", act(maint, "start")[0] == 200)
check("cost change without note blocked", act(maint, "complete", actualCost=1)[0] == 400)
check("negative cost blocked", act(maint, "complete", actualCost=-5)[0] == 400)

print("== Concurrency: parallel completes ==")
with concurrent.futures.ThreadPoolExecutor(8) as ex:
    results = list(ex.map(lambda _: act(maint, "complete"), range(8)))
oks = sum(1 for s, _ in results if s == 200)
check("exactly one parallel complete succeeds", oks == 1, results)
_, boot = admin("GET", "/api/bootstrap")
stock_after = [p["stockQty"] for p in boot["data"]["products"] if p["id"] == "prod-brakepad"][0]
check("stock deducted exactly once", stock_after == stock_before - 1, (stock_before, stock_after))
exps = [e for e in boot["data"]["expenses"] if e.get("serviceRequestId") == rid]
check("expense recorded exactly once", len(exps) == 1, exps)
check("complete again blocked", act(maint, "complete")[0] == 400)

print("== Segregation of duties ==")
s, r = mgr_ops("POST", "/api/requests", {"vehicleId": "veh1", "title": "Manager own request"})
_, boot = admin("GET", "/api/bootstrap")
own = [x for x in boot["data"]["requests"] if x["title"] == "Manager own request"][0]
s, r = mgr_ops("POST", "/api/requests/action", {"id": own["id"], "action": "approve"})
check("raiser cannot approve own request", s == 403, r)

print("== Rejection path ==")
s, r = drv("POST", "/api/requests", {"vehicleId": "veh1", "title": "Reject me"})
_, boot = admin("GET", "/api/bootstrap")
rej = [x for x in boot["data"]["requests"] if x["title"] == "Reject me"][0]
s, _ = mgr_ops("POST", "/api/requests/action", {"id": rej["id"], "action": "reject", "note": "Not needed"})
check("manager rejects with reason", s == 200)
s, _ = mgr_ops("POST", "/api/requests/action", {"id": rej["id"], "action": "approve"})
check("approve after reject blocked", s == 400)

print("== Invoice double-generation race ==")
with concurrent.futures.ThreadPoolExecutor(6) as ex:
    results = list(ex.map(lambda _: maint("POST", "/api/invoices", {"requestId": rid}), range(6)))
oks = sum(1 for s, _ in results if s == 201)
check("exactly one invoice created", oks == 1, results)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
