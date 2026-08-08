#!/usr/bin/env python3
"""
Seeds India-based demo data (employees, projects, tasks) for the ArgoFacade
tenant, using the real tenant portal REST API (same effect as clicking
through the UI).

Usage:
    export TENANT_ADMIN_EMAIL=admin@argofacade.com
    export TENANT_ADMIN_PASSWORD=<the real password>
    python seed_argofacade_demo.py

Optional env vars:
    API_BASE   - default http://localhost:3001
    EMP_PASSWORD - password set for newly created employees (default Demo@2024!)

Safe to re-run:
  - Employees: skipped if the email already exists (looked up instead of recreated).
  - Projects: skipped if a project with the same name already exists.
  - Tasks: NOT deduplicated - re-running will add duplicate tasks to existing projects.
"""

import os
import sys

import requests

# Windows consoles default to a legacy codepage that can't encode the emoji
# below; force UTF-8 so this script prints cleanly on any platform.
sys.stdout.reconfigure(encoding="utf-8")

API_BASE = os.environ.get("API_BASE", "http://localhost:3001").rstrip("/")
ADMIN_EMAIL = os.environ.get("TENANT_ADMIN_EMAIL")
ADMIN_PASSWORD = os.environ.get("TENANT_ADMIN_PASSWORD")
EMP_PASSWORD = os.environ.get("EMP_PASSWORD", "Demo@2024!")

if not ADMIN_EMAIL or not ADMIN_PASSWORD:
    sys.exit(
        "Set TENANT_ADMIN_EMAIL and TENANT_ADMIN_PASSWORD env vars first "
        "(the ArgoFacade tenant admin's real login)."
    )

session = requests.Session()


def api(method, path, **kwargs):
    resp = session.request(method, f"{API_BASE}/api/tenant{path}", **kwargs)
    if resp.status_code >= 400:
        raise RuntimeError(f"{method} {path} -> {resp.status_code}: {resp.text}")
    return resp.json()["data"]


# ── Auth ──────────────────────────────────────────────────────────────────────

login = api("POST", "/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
session.headers["Authorization"] = f"Bearer {login['token']}"
print(f"✅ Logged in as {ADMIN_EMAIL} (tenant: {login['tenant']['slug']})")

# ── Role lookup (role IDs are generated per-environment, never hardcode them) ──

roles_list = api("GET", "/roles")
ROLE = {r["name"]: r["id"] for r in roles_list}
required_roles = ["Project Manager", "Senior Architect", "Finance Manager", "Engineer", "Architect", "Consultant"]
missing = [r for r in required_roles if r not in ROLE]
if missing:
    sys.exit(f"Missing expected platform roles: {missing}")

# ── Employees ─────────────────────────────────────────────────────────────────

EMPLOYEES = [
    {"name": "Priya Nair", "email": "priya.nair@argofacade.com", "role": "Project Manager"},
    {"name": "Arjun Mehta", "email": "arjun.mehta@argofacade.com", "role": "Engineer"},
    {"name": "Kavita Rao", "email": "kavita.rao@argofacade.com", "role": "Finance Manager"},
    {"name": "Rohan Deshmukh", "email": "rohan.deshmukh@argofacade.com", "role": "Architect"},
    {"name": "Sameer Khan", "email": "sameer.khan@argofacade.com", "role": "Consultant"},
]

existing_employees = {e["email"]: e for e in api("GET", "/employees")}
emp_id = {}

for emp in EMPLOYEES:
    if emp["email"] in existing_employees:
        emp_id[emp["email"]] = existing_employees[emp["email"]]["id"]
        print(f"↷ Employee already exists: {emp['name']} ({emp['email']})")
        continue

    created = api(
        "POST",
        "/employees",
        json={
            "name": emp["name"],
            "email": emp["email"],
            "password": EMP_PASSWORD,
            "roleId": ROLE[emp["role"]],
        },
    )
    emp_id[emp["email"]] = created["id"]
    print(f"✅ Employee created: {emp['name']} ({emp['role']})")

PRIYA = emp_id["priya.nair@argofacade.com"]
ARJUN = emp_id["arjun.mehta@argofacade.com"]
KAVITA = emp_id["kavita.rao@argofacade.com"]
ROHAN = emp_id["rohan.deshmukh@argofacade.com"]
SAMEER = emp_id["sameer.khan@argofacade.com"]

# Existing users created earlier via the UI (adjust emails if different in your DB)
users_by_email = {u["email"]: u["id"] for u in api("GET", "/users")}
ADMIN_ID = users_by_email.get(ADMIN_EMAIL)
BHUVAN = users_by_email.get("bhuvan@argofacade.com")

# ── Projects + tasks ──────────────────────────────────────────────────────────

PROJECTS = [
    {
        "name": "Skyline Residences",
        "location": "Mumbai, Maharashtra",
        "budget": 450000000,
        "handoverDate": "2027-03-31",
        "clientName": "Lodha Developers",
        "clientEmail": "projects@lodhagroup.com",
        "clientMobile": "+91 98200 11223",
        "description": "45-storey premium residential tower with podium amenities in Lower Parel.",
        "assignedPmId": PRIYA,
        "assignedSaId": BHUVAN,
        "assignedFmId": KAVITA,
        "consultantId": SAMEER,
        "consultantEmail": "sameer.khan@argofacade.com",
        "tasks": [
            {"title": "Complete structural drawings for Tower A", "assignedToId": ARJUN, "status": "IN_PROGRESS", "priority": "HIGH", "dueDate": "2026-09-15"},
            {"title": "Soil investigation report review", "assignedToId": ROHAN, "status": "DONE", "priority": "MEDIUM", "dueDate": "2026-07-01"},
            {"title": "Finalize facade material specifications", "assignedToId": BHUVAN, "status": "IN_PROGRESS", "priority": "HIGH", "dueDate": "2026-09-30"},
            {"title": "Vendor quotation comparison for glazing", "assignedToId": KAVITA, "status": "TODO", "priority": "MEDIUM", "dueDate": "2026-10-10"},
            {"title": "Client design approval sign-off", "assignedToId": PRIYA, "status": "BLOCKED", "priority": "HIGH", "dueDate": "2026-08-20"},
        ],
    },
    {
        "name": "Emerald IT Park",
        "location": "Bengaluru, Karnataka",
        "budget": 780000000,
        "handoverDate": "2026-12-15",
        "clientName": "Prestige Group",
        "clientEmail": "developments@prestigeconstructions.com",
        "clientMobile": "+91 98450 33221",
        "description": "Grade-A commercial office park, 3 towers, near Outer Ring Road.",
        "assignedPmId": PRIYA,
        "assignedSaId": BHUVAN,
        "assignedFmId": KAVITA,
        "consultantId": SAMEER,
        "consultantEmail": "sameer.khan@argofacade.com",
        "tasks": [
            {"title": "MEP coordination drawings", "assignedToId": ARJUN, "status": "IN_PROGRESS", "priority": "HIGH", "dueDate": "2026-09-05"},
            {"title": "Fire safety NOC application", "assignedToId": PRIYA, "status": "TODO", "priority": "HIGH", "dueDate": "2026-10-01"},
            {"title": "Landscape design concept", "assignedToId": ROHAN, "status": "DONE", "priority": "LOW", "dueDate": "2026-06-15"},
            {"title": "Budget variance analysis Q3", "assignedToId": KAVITA, "status": "IN_PROGRESS", "priority": "MEDIUM", "dueDate": "2026-09-20"},
            {"title": "Structural peer review with consultant", "assignedToId": SAMEER, "status": "TODO", "priority": "MEDIUM", "dueDate": "2026-10-15"},
        ],
    },
    {
        "name": "Ganga Riverfront Villas",
        "location": "Rishikesh, Uttarakhand",
        "budget": 220000000,
        "handoverDate": "2027-06-30",
        "clientName": "Uttarakhand Tourism Board",
        "clientEmail": "projects@uttarakhandtourism.gov.in",
        "clientMobile": "+91 94120 55667",
        "description": "Eco-sensitive riverside villa community with wellness retreat zone.",
        "assignedPmId": PRIYA,
        "assignedSaId": BHUVAN,
        "assignedFmId": KAVITA,
        "consultantId": None,
        "consultantEmail": None,
        "tasks": [
            {"title": "Environmental clearance documentation", "assignedToId": PRIYA, "status": "IN_PROGRESS", "priority": "HIGH", "dueDate": "2026-08-25"},
            {"title": "Flood zone survey", "assignedToId": ARJUN, "status": "DONE", "priority": "HIGH", "dueDate": "2026-06-30"},
            {"title": "Villa layout revisions per client feedback", "assignedToId": BHUVAN, "status": "TODO", "priority": "MEDIUM", "dueDate": "2026-09-10"},
            {"title": "Cost estimate for riverside retaining wall", "assignedToId": KAVITA, "status": "BLOCKED", "priority": "HIGH", "dueDate": "2026-08-15"},
        ],
    },
    {
        "name": "Chennai Metro Business Hub",
        "location": "Chennai, Tamil Nadu",
        "budget": 560000000,
        "handoverDate": "2026-09-30",
        "clientName": "DLF Chennai",
        "clientEmail": "projects@dlf.in",
        "clientMobile": "+91 44 4567 8899",
        "description": "Mixed-use commercial hub adjacent to Chennai Metro Anna Nagar station.",
        "assignedPmId": PRIYA,
        "assignedSaId": None,
        "assignedFmId": KAVITA,
        "consultantId": SAMEER,
        "consultantEmail": "sameer.khan@argofacade.com",
        "tasks": [
            {"title": "Parking layout optimization", "assignedToId": ROHAN, "status": "IN_PROGRESS", "priority": "MEDIUM", "dueDate": "2026-08-30"},
            {"title": "Structural safety audit", "assignedToId": SAMEER, "status": "TODO", "priority": "HIGH", "dueDate": "2026-09-25"},
            {"title": "Tender document preparation", "assignedToId": KAVITA, "status": "IN_PROGRESS", "priority": "HIGH", "dueDate": "2026-09-05"},
            {"title": "Site progress review meeting minutes", "assignedToId": PRIYA, "status": "DONE", "priority": "LOW", "dueDate": "2026-07-10"},
        ],
    },
    {
        "name": "Jaipur Heritage Mall Retrofit",
        "location": "Jaipur, Rajasthan",
        "budget": 180000000,
        "handoverDate": "2026-11-30",
        "clientName": "Rajasthan Housing Board",
        "clientEmail": "projects@rhb.rajasthan.gov.in",
        "clientMobile": "+91 98290 77443",
        "description": "Structural retrofit and facade restoration of a heritage-listed shopping arcade.",
        "assignedPmId": PRIYA,
        "assignedSaId": BHUVAN,
        "assignedFmId": KAVITA,
        "consultantId": None,
        "consultantEmail": None,
        "tasks": [
            {"title": "Heritage conservation compliance check", "assignedToId": BHUVAN, "status": "IN_PROGRESS", "priority": "HIGH", "dueDate": "2026-09-12"},
            {"title": "Retrofit structural assessment", "assignedToId": ARJUN, "status": "TODO", "priority": "HIGH", "dueDate": "2026-09-28"},
            {"title": "Retail tenant coordination", "assignedToId": PRIYA, "status": "IN_PROGRESS", "priority": "MEDIUM", "dueDate": "2026-08-18"},
            {"title": "Renovation cost-benefit report", "assignedToId": KAVITA, "status": "DONE", "priority": "MEDIUM", "dueDate": "2026-07-05"},
        ],
    },
]

existing_projects = {p["name"]: p for p in api("GET", "/projects", params={"limit": 100})["projects"]}

for proj_def in PROJECTS:
    if proj_def["name"] in existing_projects:
        print(f"↷ Project already exists, skipping: {proj_def['name']}")
        continue

    body = {k: v for k, v in proj_def.items() if k != "tasks"}
    project = api("POST", "/projects", json=body)
    print(f"✅ Project created: {proj_def['name']} ({project['id']})")

    for user_id, role_name in [
        (proj_def["assignedPmId"], "Project Manager"),
        (proj_def["assignedSaId"], "Senior Architect"),
        (proj_def["assignedFmId"], "Finance Manager"),
        (proj_def["consultantId"], "Consultant"),
    ]:
        if not user_id:
            continue
        try:
            api("POST", f"/projects/{project['id']}/members", json={"userId": user_id, "roleId": ROLE[role_name]})
        except RuntimeError as e:
            print(f"  member add skipped: {e}")

    for t in proj_def["tasks"]:
        api(
            "POST",
            "/tasks",
            json={
                "projectId": project["id"],
                "title": t["title"],
                "status": t["status"],
                "priority": t["priority"],
                "assignedToId": t["assignedToId"],
                "dueDate": t["dueDate"],
            },
        )
    print(f"  ↳ {len(proj_def['tasks'])} tasks created")

print("🎉 ArgoFacade demo data seed complete.")
