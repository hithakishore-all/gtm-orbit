"""
GTM Orbit · Revenue Context Engine seed generator.

Reads context/definitions.json, context/benchmark.json, the offline snapshot and the quota data, and writes:
  orbit/mock/context.json     inputs for offline mode and the browser demo
  postgres/08_context_seed.sql  the same inputs for Postgres

Re-running gives byte-identical files. Everything is fictional.
Run from the project root, after generate_quota.py:  python3 data/generate_context.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = lambda *p: os.path.join(ROOT, *p)

AS_OF, YEAR_AGO = "2026-10-23", "2025-10-23"

# Every opportunity closed in the last 12 months: id, account, name, type, result, amount, close date, duplicate of
CLOSED = [
    ("CD-01", "Quarry & Pine Manufacturing", "Platform", "new", "won", 150000, "2025-11-15", None),
    ("CD-02", "Ridgeway Clinics", "Scheduling", "new", "lost", 180000, "2025-12-12", None),
    ("CD-03", "Harborline Logistics", "FY26 Renewal", "renewal", "won", 480000, "2025-12-31", None),
    ("CD-04", "Sable & Co Retail", "Store Ops", "new", "lost", 130000, "2026-01-29", None),
    ("CD-05", "Brightwater Insurance", "Claims Seats", "expansion", "won", 60000, "2026-02-20", None),
    ("CD-06", "Tolland Freightways", "Dispatch", "new", "won", 110000, "2026-03-18", None),
    ("CD-07", "Corliss Energy", "Crew Planning", "new", "lost", 240000, "2026-03-30", None),
    ("CD-08", "Lumen Arc Media", "Content Workflow", "new", "lost", 95000, "2026-04-10", None),
    ("CD-09", "Cobalt Ledger Systems", "Higher Tier", "expansion", "won", 20000, "2026-05-12", None),
    ("CD-10", "Larkspur Hotels", "FY27 Renewal", "renewal", "lost", 200000, "2026-05-31", None),
    ("CD-11", "Yarrow Biologics", "Lab Ops", "new", "lost", 70000, "2026-06-17", None),
    ("CD-12", "Northstar Field Services", "FY27 Renewal", "renewal", "won", 240000, "2026-06-30", None),
    ("CD-13", "Tinsley Foods", "Shift Planning", "new", "lost", 55000, "2026-07-08", None),
    ("CD-14", "Fenwick Print", "FY27 Renewal", "renewal", "won", 50000, "2026-07-31", None),
    ("CD-15", "Deepwell Utilities", "Field Crews", "new", "lost", 210000, "2026-08-21", None),
    ("CD-16", "Brightwater Insurance", "FY27 Renewal", "renewal", "won", 410000, "2026-08-30", None),
    ("CD-17", "Hobart Transit", "Rostering", "new", "lost", 90000, "2026-09-25", None),
    ("CD-18", "Hobart Transit", "Rostering (copy)", "new", "lost", 90000, "2026-09-25", "CD-17"),
    ("CD-19", "Pemberton Freight", "Dispatch Starter", "new", "won", 75000, "2026-10-09", None),
    ("CD-20", "Alder Point Foods", "Seat Expansion", "expansion", "won", 45000, "2026-10-20", None),
]

# Yearly recurring revenue: account, customer since, 12 months ago, today. None means the amount is missing, which is not zero.
REVENUE = [
    ("Northstar Field Services", "2025-06-30", 240000, 240000),
    ("Cobalt Ledger Systems", "2025-09-30", 90000, 110000),
    ("Harborline Logistics", "2024-12-31", 480000, 480000),
    ("Brightwater Insurance", "2024-08-30", 410000, 470000),
    ("Alder Point Foods", "2024-05-14", 120000, 165000),
    ("Larkspur Hotels", "2024-05-31", 200000, 0),
    ("Fenwick Print", "2024-07-31", 80000, 50000),
    ("Ostrea Marine", "2025-02-11", 60000, None),
    ("Quarry & Pine Manufacturing", "2025-11-15", 0, 150000),
    ("Tolland Freightways", "2026-03-18", 0, 110000),
    ("Pemberton Freight", "2026-10-09", 0, 75000),
]

SOURCES = [   # when each source was last loaded, and how old it may be before its numbers are withheld
    ("quota", "Quota plan", AS_OF, 7),
    ("open_deals", "Salesforce open deals", AS_OF, 2),
    ("closed_deals", "Salesforce closed deals", AS_OF, 2),
    ("customer_revenue", "Billing", "2026-10-21", 7),
    ("contacts", "Salesforce contacts", AS_OF, 7),
]


def load(*p):
    with open(path(*p), encoding="utf-8") as f:
        return json.load(f)


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def check(quota):
    """Stop if the book of business contradicts itself."""
    won = {(c[1], c[3]): c[5] for c in CLOSED if c[4] == "won"}
    for name, since, was, now in REVENUE:
        if since > YEAR_AGO:
            assert was == 0 and won[(name, "new")] == now, name
        elif (name, "expansion") in won:
            assert now - was == won[(name, "expansion")], name
    for c in quota["closed"]:
        assert any(x[1] == c["account"] and x[5] == c["amount"] and x[6] == c["close_date"] for x in CLOSED), c["account"]


def main():
    defs, bench, quota, fx = (load("context", "definitions.json"), load("context", "benchmark.json"),
                              load("orbit", "mock", "quota.json"), load("orbit", "mock", "fixtures.json"))
    check(quota)
    closed = [dict(zip(("id", "account", "name", "type", "result", "amount", "close_date", "duplicate_of"), r)) for r in CLOSED]
    revenue = [dict(zip(("account", "customer_since", "year_ago", "today"), r)) for r in REVENUE]
    sources = [dict(zip(("id", "name", "loaded_on", "max_age_days"), r)) for r in SOURCES]
    data = {"generated_by": "data/generate_context.py", "as_of": AS_OF, "year_ago": YEAR_AGO, "definitions": defs,
            "benchmark": bench, "sources": sources, "closed_deals": closed, "customer_revenue": revenue}
    with open(path("orbit", "mock", "context.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
        f.write("\n")

    def insert(table, cols, rows):
        body = ",\n".join("  (" + ", ".join(q(v) for v in r) + ")" for r in rows)
        return f"INSERT INTO revenue_context.{table} ({', '.join(cols)}) VALUES\n{body};\n"

    dumps = lambda o: json.dumps(o, ensure_ascii=False, sort_keys=True)
    roles = [(r["ACCOUNT_KEY"], r["ROLES_COVERED"], 4) for r in sorted(fx["queue"], key=lambda r: r["ACCOUNT_KEY"])]
    sql = ("-- GENERATED by data/generate_context.py. Do not edit by hand. Fictional data. Safe to re-run.\nBEGIN;\n"
           + "".join(f"DELETE FROM revenue_context.{t};\n" for t in
                     ("config", "definition", "benchmark", "source", "closed_deal", "customer_revenue", "buying_group"))
           + insert("config", ("id", "as_of", "year_ago", "definitions_meta", "benchmark_meta"),
                    [(1, AS_OF, YEAR_AGO, dumps({k: v for k, v in defs.items() if k != "metrics"}), dumps({k: v for k, v in bench.items() if k != "questions"}))])
           + insert("definition", ("ord", "id", "data"), [(i, m["id"], dumps(m)) for i, m in enumerate(defs["metrics"], 1)])
           + insert("benchmark", ("id", "data"), [(b["id"], dumps(b)) for b in bench["questions"]])
           + insert("source", ("ord", "id", "name", "loaded_on", "max_age_days"), [(i, *s) for i, s in enumerate(SOURCES, 1)])
           + insert("closed_deal", ("id", "account", "name", "type", "result", "amount", "close_date", "duplicate_of"), CLOSED)
           + insert("customer_revenue", ("ord", "account", "customer_since", "year_ago", "today"), [(i, *r) for i, r in enumerate(REVENUE, 1)])
           + insert("buying_group", ("account_key", "roles_covered", "roles_total"), roles)
           + "COMMIT;\n")
    with open(path("postgres", "08_context_seed.sql"), "w", encoding="utf-8", newline="\n") as f:
        f.write(sql)
    print(f"wrote {len(defs['metrics'])} definitions, {len(bench['questions'])} benchmark questions, {len(CLOSED)} closed deals, {len(REVENUE)} customers")


if __name__ == "__main__":
    main()
