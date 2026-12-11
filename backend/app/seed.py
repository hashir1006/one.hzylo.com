from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from .auth import hash_password
from .permissions import ALL_PERMISSION_KEYS


def load_boq_seed_data():
    """Load app.boq_seed_data, tolerating JSON 'null' literals if present."""
    import sys
    import types
    from pathlib import Path

    if "app.boq_seed_data" in sys.modules:
        return sys.modules["app.boq_seed_data"]
    try:
        from . import boq_seed_data as mod
        return mod
    except NameError:
        path = Path(__file__).with_name("boq_seed_data.py")
        ns: dict = {"null": None, "__name__": "app.boq_seed_data"}
        exec(compile(path.read_text(encoding="utf-8"), str(path), "exec"), ns)
        mod = types.ModuleType("app.boq_seed_data")
        mod.__dict__.update(ns)
        sys.modules["app.boq_seed_data"] = mod
        return mod


_boq_seed = load_boq_seed_data()
MASTER_DATA_BOQ = _boq_seed.MASTER_DATA_BOQ
DEFAULT_MATERIAL_SPECS = _boq_seed.DEFAULT_MATERIAL_SPECS
DEFAULT_PAYMENT_SLABS = _boq_seed.DEFAULT_PAYMENT_SLABS
DEFAULT_TERMS_TEXT = _boq_seed.DEFAULT_TERMS_TEXT
DEFAULT_COMPANY_DETAILS = _boq_seed.DEFAULT_COMPANY_DETAILS
CANONICAL_ROOM_ORDER = _boq_seed.CANONICAL_ROOM_ORDER
STANDARD_2BHK_TEMPLATE_ITEMS = _boq_seed.STANDARD_2BHK_TEMPLATE_ITEMS
STANDARD_3BHK_TEMPLATE_ITEMS = _boq_seed.STANDARD_3BHK_TEMPLATE_ITEMS
from .models import (
    Announcement,
    AttendanceRecord,
    BoqMasterItem,
    BoqMasterRequest,
    CallLog,
    ChatMessage,
    ChatThread,
    ConfigOption,
    CustomerRequest,
    DriveItem,
    FieldVisit,
    FollowUp,
    FormConfig,
    Inspiration,
    IntegrationConfig,
    InventoryItem,
    Invoice,
    Lead,
    LeadActivity,
    LeaveRequest,
    MeasurementSheet,
    Notification,
    Organization,
    PettyTransaction,
    ProcurementRequest,
    Project,
    ProjectPayment,
    PurchaseOrder,
    Quotation,
    RFQ,
    Role,
    SalesOrder,
    SubOrg,
    Task,
    TaskActivity,
    User,
    UserGroup,
    Vendor,
    VirtualTour,
)

LEAD_STATUSES = [
    ("Created", "#E6E6E6", False, False),
    ("Assigned", "#E6CFF2", False, False),
    ("Contact Only/No Action", "#E6E6E6", False, False),
    ("Call Not Received", "#FFE5A0", False, False),
    ("Follow-Up Scheduled", "#BFE1F6", False, False),
    ("Qualifying", "#D4EDBC", False, False),
    ("Hot", "#FFBCBC", False, False),
    ("Low Budget", "#FFE5A0", False, False),
    ("Out of City", "#E6E6E6", False, True),
    ("Junk", "#FFCFC9", False, True),
    ("Requirement Gathered", "#BFE1F6", False, False),
    ("Visit Planned", "#D4EDBC", False, False),
    ("Meeting Done", "#ADFFDA", False, False),
    ("Estimate Shared", "#BFE1F6", False, False),
    ("In Negotiation", "#FFE5A0", False, False),
    ("Pending on Client Decision", "#E6CFF2", False, False),
    ("Converted", "#ADFFDA", True, True),
    ("Late Possession", "#FFE5A0", False, False),
    ("On Hold", "#E6E6E6", False, False),
    ("Lost", "#FFCFC9", False, True),
    ("MMI NOT INTERESTED", "#FFCFC9", False, True),
]

PROJECT_STAGES = [
    ("Planning", "#BFE1F6"),
    ("Designing", "#E6CFF2"),
    ("Production", "#FFE5A0"),
    ("Installation", "#D4EDBC"),
    ("Execution", "#ADFFDA"),
    ("Delivered", "#D4EDBC"),
    ("Settlement Pending", "#FFE5A0"),
    ("Settled and Closed", "#ADFFDA"),
    ("On Hold", "#E6E6E6"),
    ("Cancelled", "#FFCFC9"),
]

LEAD_SOURCES = [
    "Website",
    "Facebook Ads",
    "Google Ads",
    "Instagram",
    "Referral",
    "Walk-in",
    "Justdial",
    "Sulekha",
    "Houzz",
    "Channel Partner",
    "Architect",
    "Builder Tie-up",
    "Cold Call",
    "WhatsApp",
    "Lead Form",
    "Exhibition",
    "Other",
]

SCOPES = [
    "Planning & Design Only",
    "Full Turnkey",
    "Remote Designing",
    "Design Now - Execution Later",
    "Modular Woodwork",
]

BUDGETS = [
    "3-5 Lac",
    "5-10 L",
    "10-20 L",
    "20-30 L",
    "30-50 L",
    "50L-1Cr",
    "11 - 13 Lac",
    "8 - 10 Lac",
]

VENDOR_CATEGORIES = [
    "Carpentry Woodwork",
    "Loose Furniture",
    "Civil Masonry Work",
    "False Ceiling POP Work",
    "Electrical Work",
    "Plumbing Work",
    "MS & Fabrication Works",
    "AC Conduiting & HVAC Works",
    "Paint Works",
    "Marble & Tile Works",
    "Wallpaper & ReadyMade Panels",
    "Decorative Bought-out Items",
    "Demolition",
    "Cleaning",
    "Transportation",
    "Misc.",
    "Hardware supplier",
    "Piped Gas Work",
    "Stickering",
    "Home Automation",
    "Light Works",
    "Glass Works",
]

WORKING_MODELS = [
    ("1", "Labour only"),
    ("2", "Material only"),
    ("3", "Labour + Material only"),
    ("4", "Professional Services"),
]


_BAH_PERMS = [
    k for k in ALL_PERMISSION_KEYS
    if k not in {
        "sales.leads.phone_masking",
        "sales.leads.delete",
        "execution.projects.delete",
        "tasks.delete",
        "quotations.delete",
        "drive.delete",
        "users.role_management",
    }
]

ROLE_DEFINITIONS: list[tuple[str, str, bool, list[str]]] = [
    # 4 Custom Roles (is_global=False)
    (
        "Designer Pro",
        "Senior design role with full quotations, virtual tours, inspirations, and project collaboration",
        False,
        [
            "dashboard.view", "execution.projects.all", "execution.timeline.view",
            "tasks.all", "tasks.add_edit", "quotations.all", "quotations.add_edit",
            "inspirations.view", "inspirations.upload", "virtual_tour.view", "virtual_tour.add_edit",
            "style_quiz.view", "drive.view", "drive.upload", "communication.*",
            "attendance.my", "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Project Head",
        "Heads execution, procurement, inventory, and team task management across all projects",
        False,
        [
            "dashboard.view", "execution.projects.all", "execution.projects.add_edit", "execution.timeline.view",
            "tasks.all", "tasks.add_edit", "tasks.delete", "procurement.*", "inventory.*",
            "vendors.view", "vendors.add_edit", "drive.view", "drive.upload", "drive.delete",
            "communication.*", "attendance.all", "attendance.approve_leave", "reports.projects",
            "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Project Manager",
        "Execution, projects, tasks, and procurement",
        False,
        [
            "dashboard.view", "execution.projects.all", "execution.projects.add_edit", "execution.timeline.view",
            "tasks.all", "tasks.add_edit", "procurement.view", "procurement.add_edit",
            "inventory.view", "vendors.view", "drive.view", "drive.upload",
            "communication.*", "attendance.my", "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Sales Manager",
        "Manages all leads, sales team pipeline, quotations, and sales reports",
        False,
        [
            "dashboard.view", "sales.leads.all", "sales.leads.add_edit", "sales.leads.promote",
            "sales.leads.export", "sales.followups.view", "sales.insights.view",
            "quotations.all", "quotations.add_edit", "quotations.approve",
            "communication.*", "tasks.my", "tasks.all", "tasks.add_edit",
            "attendance.all", "reports.sales", "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    # 9 Global Roles (is_global=True)
    (
        "Admin",
        "Full access to all modules, settings, and user management",
        True,
        ["all"],
    ),
    (
        "Business Automation Head",
        "Head of Business Automation have all rights like Admin but can not remove Admin or delete funds or documents etc.",
        True,
        _BAH_PERMS,
    ),
    (
        "Telecalling Executive",
        "Outbound & inbound telecalling with masked lead phone numbers and follow-ups",
        True,
        [
            "dashboard.view", "sales.leads.add_edit", "sales.leads.phone_masking", "sales.followups.view",
            "communication.*", "tasks.my", "attendance.my", "users.profile",
            "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Sales Executive",
        "Handles assigned leads with masked phone numbers, follow-ups, and personal tasks",
        True,
        [
            "dashboard.view", "sales.leads.phone_masking", "sales.leads.add_edit", "sales.leads.promote",
            "sales.followups.view", "tasks.my", "attendance.my", "communication.*",
            "inspirations.view", "inspirations.upload", "quotations.my", "quotations.add_edit",
            "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Procurement Manager",
        "Manages material requests, RFQs, purchase orders, inventory, and vendors",
        True,
        [
            "dashboard.view", "procurement.*", "inventory.*", "vendors.*",
            "execution.projects.all", "tasks.my", "drive.view", "communication.*",
            "attendance.my", "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Finance Manager",
        "Manages petty cash approvals, project payments, invoices, and finance reports",
        True,
        [
            "dashboard.view", "finance.*", "invoice.*", "order_management.*", "reports.finance",
            "tasks.my", "drive.view", "communication.*", "attendance.my",
            "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Supervisor",
        "Site supervision, project timeline tracking, and assigned site tasks",
        True,
        [
            "dashboard.view", "execution.projects.all", "execution.timeline.view",
            "tasks.my", "tasks.add_edit", "attendance.my", "communication.*",
            "drive.view", "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Designer",
        "Inspirations, virtual tours, style quiz, quotations, and design tasks",
        True,
        [
            "dashboard.view", "inspirations.*", "virtual_tour.*", "style_quiz.view",
            "quotations.my", "quotations.add_edit", "tasks.my", "tasks.add_edit",
            "drive.view", "drive.upload", "communication.*", "attendance.my",
            "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
    (
        "Manager",
        "Cross-functional manager with team visibility, leave approvals, and reports",
        True,
        [
            "dashboard.view", "sales.leads.all", "execution.projects.all",
            "tasks.all", "tasks.add_edit", "attendance.all", "attendance.approve_leave",
            "communication.*", "reports.*", "users.profile", "profile.view", "support.view", "logout.view",
        ],
    ),
]


def _sync_roles(db: Session) -> None:
    existing = {r.name: r for r in db.query(Role).all()}
    for rname, desc, is_glob, perms in ROLE_DEFINITIONS:
        r = existing.get(rname)
        if not r:
            db.add(Role(name=rname, description=desc, is_global=is_glob, permissions_json=json.dumps(perms)))
        else:
            r.description = desc
            r.is_global = is_glob
            r.permissions_json = json.dumps(perms)
    db.flush()


def seed_db(db: Session) -> None:
    now = datetime.now(timezone.utc)
    if db.query(Organization).first():
        if db.query(Role).count() < len(ROLE_DEFINITIONS):
            _sync_roles(db)
            # Upgrade legacy 12 seeded users to match the 13-role structure if still on old roles
            legacy_updates = {
                "admin@one.hzylo.local": ("Admin", None, now),
                "kavita@one.hzylo.local": ("Admin", None, now),
                "rohan@one.hzylo.local": ("Admin", 1, now - timedelta(days=1)),
                "sneha@one.hzylo.local": ("Admin", None, now - timedelta(days=3)),
                "amit@one.hzylo.local": ("Sales Executive", 2, now),
                "priya@one.hzylo.local": ("Sales Executive", 2, now - timedelta(days=1)),
                "vikram@one.hzylo.local": ("Sales Executive", 2, now - timedelta(days=3)),
                "neha@one.hzylo.local": ("Sales Executive", 2, now - timedelta(days=60)),
                "arjun@one.hzylo.local": ("Sales Executive", 3, now),
                "pooja@one.hzylo.local": ("Sales Executive", 4, now - timedelta(days=1)),
                "siddharth@one.hzylo.local": ("Designer Pro", 4, now - timedelta(days=3)),
                "ananya@one.hzylo.local": ("Sales Manager", 3, now),
            }
            for em, (rname, mid, active_at) in legacy_updates.items():
                u = db.query(User).filter(User.email == em).first()
                if u:
                    u.role_name = rname
                    u.manager_id = mid
                    u.last_active_at = active_at
            for old_role in ("Sales", "Accountant"):
                if db.query(User).filter(User.role_name == old_role).count() == 0:
                    db.query(Role).filter(Role.name == old_role).delete()
            db.commit()
        _backfill_sales_data(db, now)
        _backfill_quotation_data(db, now)
        return

    today = now.strftime("%Y-%m-%d")

    org = Organization(
        name="Make My Interiors",
        plan="Enterprise",
        phone="+91-9667413741",
        purchased_licenses=12,
        profile_completed=False,
    )
    db.add(org)

    _sync_roles(db)

    admin_pw = hash_password("hzylo123")
    users = [
        User(name="BHUSHAN Dehadray", email="admin@one.hzylo.local", phone="+919800000001", dob="1990-05-14", password_hash=admin_pw, role_name="Admin", manager_id=None, last_active_at=now),
        User(name="Kavita Mehta", email="kavita@one.hzylo.local", phone="+919800000002", dob="1992-08-21", password_hash=admin_pw, role_name="Admin", manager_id=None, last_active_at=now),
        User(name="Rohan Kulkarni", email="rohan@one.hzylo.local", phone="+919800000003", dob="1994-03-11", password_hash=admin_pw, role_name="Admin", manager_id=1, last_active_at=now - timedelta(days=1)),
        User(name="Sneha Joshi", email="sneha@one.hzylo.local", phone="+919800000004", dob="1995-11-02", password_hash=admin_pw, role_name="Admin", manager_id=None, last_active_at=now - timedelta(days=3)),
        User(name="Amit Verma", email="amit@one.hzylo.local", phone="+919800000005", dob="1991-07-19", password_hash=admin_pw, role_name="Sales Executive", manager_id=2, last_active_at=now),
        User(name="Priya Nair", email="priya@one.hzylo.local", phone="+919800000006", dob="1996-01-25", password_hash=admin_pw, role_name="Sales Executive", manager_id=2, last_active_at=now - timedelta(days=1)),
        User(name="Vikram Deshmukh", email="vikram@one.hzylo.local", phone="+919800000007", dob="1989-09-30", password_hash=admin_pw, role_name="Sales Executive", manager_id=2, last_active_at=now - timedelta(days=3)),
        User(name="Neha Patil", email="neha@one.hzylo.local", phone="+919800000008", dob="1993-12-09", password_hash=admin_pw, role_name="Sales Executive", manager_id=2, last_active_at=now - timedelta(days=60)),
        User(name="Arjun Rao", email="arjun@one.hzylo.local", phone="+919800000009", dob="1994-04-17", password_hash=admin_pw, role_name="Sales Executive", manager_id=3, last_active_at=now),
        User(name="Pooja Sharma", email="pooja@one.hzylo.local", phone="+919800000010", dob="1997-06-22", password_hash=admin_pw, role_name="Sales Executive", manager_id=4, last_active_at=now - timedelta(days=1)),
        User(name="Siddharth Kapoor", email="siddharth@one.hzylo.local", phone="+919800000011", dob="1992-02-05", password_hash=admin_pw, role_name="Designer Pro", manager_id=4, last_active_at=now - timedelta(days=3)),
        User(name="Ananya Iyer", email="ananya@one.hzylo.local", phone="+919800000012", dob="1995-10-14", password_hash=admin_pw, role_name="Sales Manager", manager_id=3, last_active_at=now),
    ]
    db.add_all(users)
    db.flush()

    db.add_all([
        UserGroup(name="Pune Sales Team", member_ids_json=json.dumps([1, 3, 8, 9, 12])),
        UserGroup(name="Design & Execution Studio", member_ids_json=json.dumps([2, 4, 6, 7, 10, 11])),
    ])

    for idx, (name, color, ro, term) in enumerate(LEAD_STATUSES):
        db.add(ConfigOption(id=f"LS_{idx:02d}", config_type="LEAD_STATUS", name=name, color_code=color, sort_order=idx, readonly=ro, terminate_state=term))
    for idx, (name, color) in enumerate(PROJECT_STAGES):
        db.add(ConfigOption(id=f"PS_{idx:02d}", config_type="PROJECT_STATUS", name=name, color_code=color, sort_order=idx))
    for idx, name in enumerate(LEAD_SOURCES):
        db.add(ConfigOption(id=f"SRC_{idx:02d}", config_type="SOURCE", name=name, sort_order=idx, readonly=(idx == 0)))
    for cid, name in [("COMMERCIAL_01", "Commercial"), ("RESIDENTIAL_01", "Residential"), ("INTERNAL_01", "Internal")]:
        db.add(ConfigOption(id=cid, config_type="PROJECT_TYPE", name=name))
    for idx, name in enumerate(SCOPES):
        db.add(ConfigOption(id=f"SCP_{idx:02d}", config_type="SCOPE", name=name, sort_order=idx))
    for idx, name in enumerate(BUDGETS):
        db.add(ConfigOption(id=f"BDG_{idx:02d}", config_type="BUDGET", name=name, sort_order=idx))
    for idx, (name, color, ed, term) in enumerate([
        ("Created", "#E6E6E6", False, False),
        ("In-Progress", "#BFE1F6", True, False),
        ("Done", "#D4EDBC", False, True),
    ]):
        db.add(ConfigOption(id=f"TS_{idx:02d}", config_type="TASK_STATUS", name=name, color_code=color, sort_order=idx, editable=ed, terminate_state=term))
    for idx, name in enumerate(VENDOR_CATEGORIES):
        db.add(ConfigOption(id=f"VC_{idx:02d}", config_type="VENDOR_CATEGORY", name=name, sort_order=idx))
    for mid, name in WORKING_MODELS:
        db.add(ConfigOption(id=f"CM_{mid}", config_type="CONTRACTOR_MODEL", name=name, sort_order=int(mid)))

    lead_samples = [
        ("Aarav Deshpande", "+919822011223", "aarav@example.com", "Koregaon Park 4BHK", "Hot", "30-50 L", "Full Turnkey", "Residential", "Website", 3800000, "Pune", "Maharashtra", True, 5, "Looking for modern contemporary interior + wardrobe execution.", 1, 1, 4),
        ("Meera Gokhale", "+919822011224", "meera@example.com", "Baner Skyline Villa", "Estimate Shared", "50L-1Cr", "Full Turnkey", "Residential", "Referral", 5600000, "Pune", "Maharashtra", True, 5, "BOQ shared for kitchen and master suite.", 12, 5, 9),
        ("Karan Malhotra", "+919822011225", "karan@example.com", "Viman Nagar Office HQ", "Meeting Done", "20-30 L", "Planning & Design Only", "Commercial", "Google Ads", 2400000, "Pune", "Maharashtra", False, 4, "Tech office acoustic partitions and workstations.", 3, 3, 14),
        ("Divya Nair", "+919822011226", "divya@example.com", "Hinjewadi Studio 2BHK", "Follow-Up Scheduled", "10-20 L", "Modular Woodwork", "Residential", "Facebook Ads", 1450000, "Pune", "Maharashtra", True, 4, "Callback scheduled for laminate finishes.", 3, 6, 18),
        ("Nikhil Sawant", "+919822011227", "nikhil@example.com", "Bandra Seaface Duplex", "In Negotiation", "50L-1Cr", "Full Turnkey", "Residential", "Architect", 6500000, "Mumbai", "Maharashtra", True, 5, "Finalizing marble flooring and ceiling allowance.", 12, 7, 25),
        ("Tanvi Joshi", "+919822011228", "tanvi@example.com", "Indiranagar Cafe Space", "Qualifying", "10-20 L", "Full Turnkey", "Commercial", "Instagram", 1600000, "Bengaluru", "Karnataka", False, 3, "Boutique coffee bar with brass pendant lighting.", 6, 6, 31),
        ("Rajeshwar Rao", "+919822011229", "rajesh@example.com", "Kothrud Penthouse", "Converted", "30-50 L", "Full Turnkey", "Residential", "Referral", 4200000, "Pune", "Maharashtra", True, 5, "Converted to active execution project.", 1, 1, 38),
        ("Sonal Gupta", "+919822011230", "sonal@example.com", "Wakad Emerald 3BHK", "Visit Planned", "10-20 L", "Design Now - Execution Later", "Residential", "Justdial", 1800000, "Pune", "Maharashtra", False, 4, "Site measurement booked for Tuesday.", 5, 5, 42),
        ("Varun Sethi", "+919822011231", "varun@example.com", "Aundh Clinic Fitout", "Created", "8 - 10 Lac", "Modular Woodwork", "Commercial", "Walk-in", 900000, "Pune", "Maharashtra", False, 3, "Reception counter & consultation cabinetry.", 8, 8, 2),
        ("Isha Chauhan", "+919822011232", "isha@example.com", "Powai Lakeview 3BHK", "Lost", "20-30 L", "Full Turnkey", "Residential", "Website", 0, "Mumbai", "Maharashtra", False, 2, "Client postponed possession by 18 months.", 9, 9, 55),
        ("Rohan Verma", "+919822011233", "rohan.v@example.com", "Jubilee Hills Residence", "Converted", "50L-1Cr", "Full Turnkey", "Residential", "Channel Partner", 5200000, "Hyderabad", "Telangana", True, 5, "Advance cheque received and design signed off.", 12, 5, 48),
        ("Anjali Deshmukh", "+919822011234", "anjali.d@example.com", "Nagpur Civil Lines Villa", "Requirement Gathered", "20-30 L", "Full Turnkey", "Residential", "WhatsApp", 2600000, "Nagpur", "Maharashtra", True, 4, "Floor plan shared on WhatsApp; wants teak accents.", 7, 7, 12),
        ("Siddhant Mehta", "+919822011235", "siddhant.m@example.com", "SG Highway Showroom", "Converted", "30-50 L", "Planning & Design Only", "Commercial", "Builder Tie-up", 3100000, "Ahmedabad", "Gujarat", True, 5, "Converted after design pitch presentation.", 12, 12, 63),
        ("Kavya Krishnan", "+919822011236", "kavya.k@example.com", "Whitefield Courtyard 3BHK", "Pending on Client Decision", "20-30 L", "Modular Woodwork", "Residential", "Houzz", 2150000, "Bengaluru", "Karnataka", True, 4, "Comparing Hettich vs Blum hardware quote.", 9, 9, 22),
        ("Pranav Kapoor", "+919822011237", "pranav.k@example.com", "DLF Phase 4 Duplex", "Hot", "50L-1Cr", "Full Turnkey", "Residential", "Google Ads", 6200000, "Gurugram", "Haryana", True, 5, "Ready to start civil & false ceiling next month.", 8, 8, 6),
        ("Shruti Kulkarni", "+919822011238", "shruti.k@example.com", "Kalyani Nagar Loft", "Converted", "10-20 L", "Remote Designing", "Residential", "Instagram", 1350000, "Pune", "Maharashtra", True, 4, "Remote design package confirmed.", 6, 6, 74),
    ]
    lead_objs = []
    for i, (cn, ph, em, pn, st, bg, sc, pt, src, val, city, state, prosp, rat, rem, so_id, as_id, age_days) in enumerate(lead_samples):
        created_dt = now - timedelta(days=age_days)
        l = Lead(
            client_name=cn, phone=ph, email=em, project_name=pn, status=st, budget=bg,
            scope=sc, project_type=pt, source=src, lead_value=val, city=city, state=state,
            is_prospect=prosp, rating=rat, latest_remark=rem, description=rem,
            sales_owner_id=so_id, assigned_to_id=as_id,
            tentative_start_date=(now + timedelta(days=15 + i * 3)).strftime("%Y-%m-%d"),
            created_at=created_dt,
            updated_at=created_dt + timedelta(days=min(age_days, 2)),
        )
        db.add(l)
        lead_objs.append(l)
    db.flush()

    proj_samples = [
        (lead_objs[6].id, "Rajeshwar Rao", "+919822011229", "Kothrud Penthouse", "Planning", 0.0, "Full Turnkey", "Residential", 4200000, 2950000, False, "Kickoff floorplan sign-off complete"),
        (lead_objs[0].id, "Aarav Deshpande", "+919822011223", "Koregaon Park 4BHK", "Designing", 28.5, "Full Turnkey", "Residential", 3800000, 2650000, False, "3D renders under review"),
        (None, "Vikram & Aditi Bhosale", "+919822011900", "Pashan Courtyard Villa", "Production", 55.0, "Full Turnkey", "Residential", 4850000, 3400000, False, "Factory wardrobe carcass ready"),
        (None, "Nova Dental Studio", "+919822011901", "FC Road Dental Clinic", "Installation", 72.0, "Modular Woodwork", "Commercial", 2100000, 1450000, True, "False ceiling & HVAC ducting in progress"),
        (None, "Sameer Gokhale", "+919822011902", "Shivajinagar Heritage Apt", "Execution", 84.0, "Full Turnkey", "Residential", 2900000, 2050000, False, "Final polish & electrical fixtures"),
        (None, "Rituja Kulkarni", "+919822011903", "Magarpatta Cyber Loft", "Delivered", 100.0, "Planning & Design Only", "Commercial", 1400000, 920000, False, "Handed over on schedule"),
    ]
    proj_objs = []
    for i, (lid, cn, ph, pn, stg, prog, sc, pt, pval, est, delayed, rem) in enumerate(proj_samples):
        p = Project(
            lead_id=lid, client_name=cn, phone=ph, email=f"client{i+1}@example.com",
            project_name=pn, stage=stg, progress=prog, scope=sc, project_type=pt,
            project_owner_id=1 if i < 2 else 2, assigned_to_ids_json=json.dumps([1, 2, 4]),
            sales_owner_id=1, budget=BUDGETS[min(i + 2, len(BUDGETS) - 1)],
            project_value=pval, estimated_expenses=est, is_delayed=delayed,
            latest_remark=rem, description=rem,
            tentative_start_date=(now - timedelta(days=30 - i * 5)).strftime("%Y-%m-%d"),
            handover_date=(now + timedelta(days=45 + i * 10)).strftime("%Y-%m-%d"),
            promotion_date=(now - timedelta(days=18 - i * 2)).strftime("%Y-%m-%d"),
        )
        db.add(p)
        proj_objs.append(p)
    db.flush()

    yesterday = (now - timedelta(days=1)).strftime("%Y-%m-%d")
    tomorrow = (now + timedelta(days=1)).strftime("%Y-%m-%d")
    in_2_days = (now + timedelta(days=2)).strftime("%Y-%m-%d")
    in_4_days = (now + timedelta(days=4)).strftime("%Y-%m-%d")
    ago_2_days = (now - timedelta(days=2)).strftime("%Y-%m-%d")
    ago_4_days = (now - timedelta(days=4)).strftime("%Y-%m-%d")

    db.add_all([
        FollowUp(lead_id=lead_objs[0].id, followup_type="Callback", assignee_id=1, title="Discuss Italian marble quotation options", scheduled_date=today, scheduled_time="11:30", priority="High", status="Pending", notes="Client prefers statuario finish."),
        FollowUp(lead_id=lead_objs[2].id, followup_type="Meeting", assignee_id=3, title="Acoustic & lighting walkthrough at Viman Nagar", meet_link="https://meet.google.com/hzylo-demo-01", duration_minutes=45, scheduled_date=today, scheduled_time="16:00", priority="Medium", status="Pending"),
        FollowUp(lead_id=lead_objs[3].id, followup_type="Callback", assignee_id=6, title="Confirm wardrobe laminate samples", scheduled_date=yesterday, scheduled_time="14:00", priority="Medium", status="Missed"),
        FollowUp(lead_id=lead_objs[1].id, followup_type="Meeting", assignee_id=5, title="Review modular kitchen BOQ revisions", meet_link="https://meet.google.com/hzylo-boq-02", duration_minutes=45, scheduled_date=today, scheduled_time="15:00", priority="High", status="Pending", notes="Walk through BWP ply vs HDHMR pricing."),
        FollowUp(lead_id=lead_objs[7].id, followup_type="Callback", assignee_id=5, title="Confirm site measurement access pass", scheduled_date=yesterday, scheduled_time="11:00", priority="High", status="Done", notes="Society permission confirmed."),
        FollowUp(lead_id=lead_objs[4].id, followup_type="Meeting", assignee_id=7, title="Bandra Duplex marble selection meeting", meet_link="https://meet.google.com/hzylo-bandra-03", duration_minutes=60, scheduled_date=tomorrow, scheduled_time="12:00", priority="High", status="Pending"),
        FollowUp(lead_id=lead_objs[11].id, followup_type="Callback", assignee_id=7, title="Share Nagpur villa teakwood finish deck", scheduled_date=ago_2_days, scheduled_time="17:00", priority="Medium", status="Done"),
        FollowUp(lead_id=lead_objs[8].id, followup_type="Callback", assignee_id=8, title="Introductory discovery call for Aundh Clinic", scheduled_date=today, scheduled_time="12:30", priority="Medium", status="Pending"),
        FollowUp(lead_id=lead_objs[14].id, followup_type="Meeting", assignee_id=8, title="DLF Phase 4 Duplex false ceiling walkthrough", meet_link="https://meet.google.com/hzylo-dlf-04", duration_minutes=45, scheduled_date=in_2_days, scheduled_time="11:00", priority="High", status="Pending"),
        FollowUp(lead_id=lead_objs[13].id, followup_type="Callback", assignee_id=9, title="Follow up on hardware brand choice", scheduled_date=tomorrow, scheduled_time="16:30", priority="Medium", status="Rescheduled", notes="Moved by 1 day at client request."),
        FollowUp(lead_id=lead_objs[9].id, followup_type="Callback", assignee_id=9, title="Check revised possession timeline", scheduled_date=ago_4_days, scheduled_time="10:30", priority="Low", status="Cancelled", notes="Lead marked Lost."),
        FollowUp(lead_id=lead_objs[12].id, followup_type="Meeting", assignee_id=12, title="Ahmedabad showroom kickoff alignment", meet_link="https://meet.google.com/hzylo-ahd-05", duration_minutes=30, scheduled_date=in_4_days, scheduled_time="15:30", priority="Medium", status="Done"),
    ])

    db.add_all([
        CallLog(lead_id=lead_objs[0].id, user_id=1, contact_name="Aarav Deshpande", phone="+919822011223", direction="Outbound", duration_sec=412, status="Completed", notes="Discussed kitchen island layout.", called_at=now - timedelta(hours=5)),
        CallLog(lead_id=lead_objs[3].id, user_id=6, contact_name="Divya Nair", phone="+919822011226", direction="Outbound", duration_sec=0, status="No Answer", notes="Scheduled callback.", called_at=now - timedelta(days=1)),
        CallLog(lead_id=lead_objs[1].id, user_id=5, contact_name="Meera Gokhale", phone="+919822011224", direction="Outbound", duration_sec=530, status="Completed", notes="Reviewed kitchen tall unit pricing and stone countertop.", called_at=now - timedelta(hours=3)),
        CallLog(lead_id=lead_objs[7].id, user_id=5, contact_name="Sonal Gupta", phone="+919822011230", direction="Inbound", duration_sec=245, status="Completed", notes="Client confirmed Tuesday 11 AM site visit.", called_at=now - timedelta(days=1, hours=2)),
        CallLog(lead_id=lead_objs[4].id, user_id=7, contact_name="Nikhil Sawant", phone="+919822011227", direction="Outbound", duration_sec=615, status="Completed", notes="Negotiating 5% package discount on full turnkey scope.", called_at=now - timedelta(days=2)),
        CallLog(lead_id=lead_objs[14].id, user_id=8, contact_name="Pranav Kapoor", phone="+919822011237", direction="Outbound", duration_sec=380, status="Completed", notes="Collected floor plan PDF; preparing initial budget.", called_at=now - timedelta(hours=8)),
        CallLog(lead_id=lead_objs[13].id, user_id=9, contact_name="Kavya Krishnan", phone="+919822011236", direction="Outbound", duration_sec=0, status="Missed", notes="Line busy, will retry tomorrow.", called_at=now - timedelta(days=1, hours=5)),
        CallLog(lead_id=lead_objs[10].id, user_id=12, contact_name="Rohan Verma", phone="+919822011233", direction="Inbound", duration_sec=490, status="Completed", notes="Confirmed booking amount transfer.", called_at=now - timedelta(days=3)),
    ])

    db.add_all([
        LeadActivity(lead_id=lead_objs[0].id, user_id=1, user_name="BHUSHAN Dehadray", activity_type="status", content="Status changed from Qualifying to Hot", created_at=now - timedelta(days=2)),
        LeadActivity(lead_id=lead_objs[0].id, user_id=1, user_name="BHUSHAN Dehadray", activity_type="call", content="Outbound call (Completed, 412s): Discussed kitchen island layout.", created_at=now - timedelta(hours=5)),
        LeadActivity(lead_id=lead_objs[0].id, user_id=1, user_name="BHUSHAN Dehadray", activity_type="remark", content="Looking for modern contemporary interior + wardrobe execution.", created_at=now - timedelta(hours=4)),
        LeadActivity(lead_id=lead_objs[1].id, user_id=5, user_name="Amit Verma", activity_type="status", content="Status changed from Meeting Done to Estimate Shared", created_at=now - timedelta(days=1)),
        LeadActivity(lead_id=lead_objs[1].id, user_id=12, user_name="Ananya Iyer", activity_type="note", content="Shared modular kitchen BOQ v1 with client over email.", created_at=now - timedelta(hours=10)),
        LeadActivity(lead_id=lead_objs[4].id, user_id=7, user_name="Vikram Deshmukh", activity_type="remark", content="Finalizing marble flooring and ceiling allowance.", created_at=now - timedelta(days=2)),
        LeadActivity(lead_id=lead_objs[6].id, user_id=1, user_name="BHUSHAN Dehadray", activity_type="promotion", content="Promoted lead to Project: Kothrud Penthouse", created_at=now - timedelta(days=18)),
        LeadActivity(lead_id=lead_objs[10].id, user_id=12, user_name="Ananya Iyer", activity_type="promotion", content="Confirmed conversion and handover to design team.", created_at=now - timedelta(days=3)),
        LeadActivity(lead_id=lead_objs[14].id, user_id=8, user_name="Neha Patil", activity_type="welcome", content="Sent welcome brochure to Pranav Kapoor", created_at=now - timedelta(days=4)),
    ])

    t1 = Task(
        code="MMI-65", title="Finalize kitchen elevation & electrical drawing for Kothrud Penthouse",
        assignee_id=1, reviewer_id=1, status="Created", review_status="Pending", priority="Medium", rank=12,
        due_date=(now + timedelta(days=39)).strftime("%Y-%m-%d"), due_time="5:30 pm",
        project_or_lead_type="Project", project_or_lead_id=proj_objs[0].id, project_or_lead_name=proj_objs[0].project_name,
        description="Verify hob point, chimney ducting height, and concealed microwave socket.",
        checklists_json=json.dumps([{"text": "Confirm sink plumbing height", "done": True}, {"text": "Sign off electrical load chart", "done": False}]),
        created_by_id=2,
    )
    t2 = Task(
        code="MMI-64", title="Submit revised 3D render set for Koregaon Park 4BHK",
        assignee_id=1, reviewer_id=2, status="Created", review_status="Pending", priority="High", rank=5,
        due_date=(now - timedelta(days=2)).strftime("%Y-%m-%d"), due_time="6:00 pm",
        project_or_lead_type="Project", project_or_lead_id=proj_objs[1].id, project_or_lead_name=proj_objs[1].project_name,
        description="Update warm oak veneer tone in living room ceiling.",
        checklists_json=json.dumps([{"text": "Living room cove render", "done": True}]),
        created_by_id=1,
    )
    t3 = Task(
        code="MMI-63", title="Approve hardware BOQ for Pashan Courtyard Villa",
        assignee_id=1, reviewer_id=1, status="Created", review_status="Pending", priority="Critical", rank=2,
        due_date=(now - timedelta(days=5)).strftime("%Y-%m-%d"), due_time="4:00 pm",
        project_or_lead_type="Project", project_or_lead_id=proj_objs[2].id, project_or_lead_name=proj_objs[2].project_name,
        description="Hettich soft-close hinges & drawer channels list.",
        created_by_id=2,
    )
    t4 = Task(
        code="MMI-62", title="Coordinate site electrical testing at FC Road Dental Clinic",
        assignee_id=2, reviewer_id=1, status="In-Progress", review_status="Pending", priority="High", rank=8,
        due_date=(now + timedelta(days=4)).strftime("%Y-%m-%d"), due_time="1:00 pm",
        project_or_lead_type="Project", project_or_lead_id=proj_objs[3].id, project_or_lead_name=proj_objs[3].project_name,
        created_by_id=1,
    )
    t5 = Task(
        code="MMI-61", title="Prepare preliminary laminate moodboard for Baner Skyline Villa",
        assignee_id=5, reviewer_id=12, status="In-Progress", review_status="Pending", priority="High", rank=15,
        due_date=(now + timedelta(days=2)).strftime("%Y-%m-%d"), due_time="4:00 pm",
        project_or_lead_type="Lead", project_or_lead_id=lead_objs[1].id, project_or_lead_name=f"{lead_objs[1].client_name} ({lead_objs[1].project_name})",
        description="Curate warm walnut + champagne fluted glass options before client call.",
        created_by_id=12,
    )
    t6 = Task(
        code="MMI-60", title="Verify site laser dimensions for Wakad Emerald 3BHK",
        assignee_id=5, reviewer_id=1, status="Created", review_status="None", priority="Medium", rank=20,
        due_date=(now + timedelta(days=3)).strftime("%Y-%m-%d"), due_time="11:30 am",
        project_or_lead_type="Lead", project_or_lead_id=lead_objs[7].id, project_or_lead_name=f"{lead_objs[7].client_name} ({lead_objs[7].project_name})",
        description="Capture kitchen utility shaft and beam drops.",
        created_by_id=5,
    )
    t7 = Task(
        code="MMI-59", title="Share Italian marble slab options with Bandra Seaface Duplex",
        assignee_id=7, reviewer_id=12, status="Created", review_status="Pending", priority="High", rank=18,
        due_date=(now + timedelta(days=1)).strftime("%Y-%m-%d"), due_time="5:00 pm",
        project_or_lead_type="Lead", project_or_lead_id=lead_objs[4].id, project_or_lead_name=f"{lead_objs[4].client_name} ({lead_objs[4].project_name})",
        created_by_id=12,
    )
    db.add_all([t1, t2, t3, t4, t5, t6, t7])
    db.flush()
    db.add(TaskActivity(task_id=t1.id, user_id=2, user_name="Kavita Mehta", action="created", comment="Assigned drawing verification to BHUSHAN Dehadray."))

    boq_items = [
        {"room": "Kitchen", "item": "L-Shape Modular Base & Wall Units (BWP Marine Ply)", "unit": "Sq.Ft", "qty": 145, "rate": 2150, "amount": 311750},
        {"room": "Master Bedroom", "item": "Floor-to-Ceiling Sliding Wardrobe with Profile Glass", "unit": "Sq.Ft", "qty": 96, "rate": 2450, "amount": 235200},
        {"room": "Living Room", "item": "TV Console & Fluted Wood Wall Panelling", "unit": "Sq.Ft", "qty": 82, "rate": 1850, "amount": 151700},
    ]
    q1 = Quotation(
        reference_number="MAK1-20261206-101500", name="Koregaon Park 4BHK — Turnkey Estimate v2",
        quotation_type="Modular", source_type="Leads", source_id=lead_objs[0].id, source_name=lead_objs[0].client_name,
        status="Under Negotiation", author_id=1, reviewer_id=2, items_json=json.dumps(boq_items),
        subtotal=698650, discount_amount=18650, tax_amount=122400, total_amount=802400,
        valid_until=(now + timedelta(days=20)).strftime("%Y-%m-%d"), notes="Includes 18% GST and 10-year hardware warranty.",
    )
    boq_items_q2 = [
        *boq_items,
        {"room": "All Rooms", "item": "Italian Marble Flooring & Cove False Ceiling Package", "unit": "Sq.Ft", "qty": 1102.7, "rate": 500, "amount": 551350},
    ]
    q2 = Quotation(
        reference_number="MAK1-20261124-093000", name="Kothrud Penthouse — Contract BOQ",
        quotation_type="Regular", source_type="Projects", source_id=proj_objs[0].id, source_name=proj_objs[0].project_name,
        status="Accepted By Client", author_id=4, reviewer_id=1, items_json=json.dumps(boq_items_q2),
        subtotal=1250000, discount_amount=50000, tax_amount=216000, total_amount=1416000,
        valid_until=(now + timedelta(days=30)).strftime("%Y-%m-%d"),
    )
    db.add_all([q1, q2])
    db.flush()

    db.add(MeasurementSheet(
        project_id=proj_objs[0].id, project_name=proj_objs[0].project_name,
        title="Penthouse Wall & Ceiling Measurement Sheet", room_name="Living & Dining",
        items_json=json.dumps([
            {"description": "POP False Ceiling Cove", "length": 24, "width": 16, "qty": 1, "rate": 145, "area": 384, "amount": 55680},
            {"description": "Texture Accent Wall", "length": 18, "width": 10, "qty": 1, "rate": 210, "area": 180, "amount": 37800},
        ]),
        total_area=564, total_amount=93480, created_by_id=1,
    ))

    # Chat threads summing to 9 unread messages matching screenshot badge
    threads = [
        ChatThread(channel="hzylochat", project_id=proj_objs[0].id, title="Kothrud Penthouse — Rajeshwar Rao", stage="Planning", unread_count=3),
        ChatThread(channel="hzylochat", project_id=proj_objs[1].id, title="Koregaon Park 4BHK — Aarav Deshpande", stage="Designing", unread_count=2),
        ChatThread(channel="hzylochat", project_id=proj_objs[2].id, title="Pashan Courtyard Villa — Site Group", stage="Production", unread_count=2),
        ChatThread(channel="hzylochat", project_id=proj_objs[3].id, title="FC Road Dental Clinic — Execution", stage="Installation", unread_count=2),
        ChatThread(channel="whatsapp", project_id=proj_objs[0].id, title="Aarav Deshpande (+919822011223)", participant_phone="+919822011223", stage="Hot", unread_count=0),
    ]
    db.add_all(threads)
    db.flush()
    db.add_all([
        ChatMessage(thread_id=threads[0].id, sender_id=None, sender_name="Rajeshwar Rao", sender_type="client", body="Hi team, please confirm when the kitchen plumbing markings happen."),
        ChatMessage(thread_id=threads[0].id, sender_id=1, sender_name="BHUSHAN Dehadray", sender_type="team", body="Site supervisor is visiting tomorrow at 10:30 AM with the final drawing."),
        ChatMessage(thread_id=threads[1].id, sender_id=4, sender_name="Sneha Joshi", sender_type="team", body="Uploaded the updated bedroom veneer options for client review."),
        ChatMessage(thread_id=threads[4].id, sender_id=None, sender_name="Aarav Deshpande", sender_type="client", body="Received the BOQ PDF, reviewing tonight!"),
    ])

    # Petty finance: Balance 10000 (Fund 15000 - Expense 5000 = 10000!)
    db.add_all([
        PettyTransaction(user_id=1, project_id=proj_objs[0].id, project_name=proj_objs[0].project_name, tx_type="Fund", tx_date=today, amount=15000, category="Site Advance", payment_mode="Bank Transfer", remark="Monthly site petty cash float", approval_status="Approved", approved_by_id=5),
        PettyTransaction(user_id=1, project_id=proj_objs[0].id, project_name=proj_objs[0].project_name, tx_type="Expense", tx_date=today, amount=3200, category="Hardware & Fasteners", payment_mode="UPI", remark="Temporary site lighting & locks", approval_status="Approved", approved_by_id=5),
        PettyTransaction(user_id=1, project_id=proj_objs[2].id, project_name=proj_objs[2].project_name, tx_type="Expense", tx_date=(now - timedelta(days=2)).strftime("%Y-%m-%d"), amount=1800, category="Conveyance", payment_mode="Cash", remark="Transport for laminate samples", approval_status="Pending"),
    ])

    db.add_all([
        ProjectPayment(project_id=proj_objs[0].id, tx_type="Receivable", party_name="Rajeshwar Rao", amount=2500000, due_date=today, status="Pending"),
        ProjectPayment(project_id=proj_objs[0].id, tx_type="FundReceived", party_name="Rajeshwar Rao", amount=1500000, tx_date=(now - timedelta(days=5)).strftime("%Y-%m-%d"), status="Completed", mode="RTGS", reference_no="HDFC992817"),
        ProjectPayment(project_id=proj_objs[2].id, tx_type="Receivable", party_name="Vikram Bhosale", amount=3200000, due_date=today, status="Pending"),
        ProjectPayment(project_id=proj_objs[2].id, tx_type="FundReceived", party_name="Vikram Bhosale", amount=2400000, tx_date=(now - timedelta(days=8)).strftime("%Y-%m-%d"), status="Completed", mode="NEFT", reference_no="ICIC443122"),
        ProjectPayment(project_id=proj_objs[2].id, tx_type="Payable", party_name="Deccan Woodcraft", amount=850000, tds_rate=2.0, tds_amount=17000, due_date=(now + timedelta(days=7)).strftime("%Y-%m-%d"), status="Pending"),
        ProjectPayment(project_id=proj_objs[2].id, tx_type="Disbursed", party_name="Deccan Woodcraft", amount=500000, tds_rate=2.0, tds_amount=10000, tx_date=(now - timedelta(days=3)).strftime("%Y-%m-%d"), status="Completed", mode="Bank Transfer", reference_no="UTIB88321"),
    ])

    db.add(Invoice(
        invoice_number="INV-MMI-2026-001", project_id=proj_objs[0].id, client_name="Rajeshwar Rao",
        issue_date=(now - timedelta(days=10)).strftime("%Y-%m-%d"), due_date=(now + timedelta(days=5)).strftime("%Y-%m-%d"),
        items_json=json.dumps([{"description": "Design & Mobilization Milestone (35%)", "qty": 1, "rate": 1271186, "amount": 1271186}]),
        subtotal=1271186, tax_amount=228814, total_amount=1500000, paid_amount=1500000, status="Paid",
    ))

    v1 = Vendor(business_name="Deccan Woodcraft", phone="+919823001122", email="deccan@example.com", contact_person="Prakash Shinde", categories_json=json.dumps(["Carpentry Woodwork", "Loose Furniture"]), working_model="Labour + Material only", city="Pune", state="Maharashtra", is_global_supplier=True, years_of_experience=12, projects_completed=85, description="Precision modular carpentry & veneer finishing specialists.")
    v2 = Vendor(business_name="Aura Ceilings & Gypsum", phone="+919823001133", email="aura@example.com", contact_person="Imran Shaikh", categories_json=json.dumps(["False Ceiling POP Work", "Paint Works"]), working_model="Labour only", city="Pune", state="Maharashtra", is_global_supplier=True, years_of_experience=8, projects_completed=62, description="Saint-Gobain certified false ceiling & acoustic partition contractors.")
    v3 = Vendor(business_name="Luminex Electrical & Automation", phone="+919823001144", email="luminex@example.com", contact_person="Suresh Iyer", categories_json=json.dumps(["Electrical Work", "Home Automation", "Light Works"]), working_model="Labour + Material only", city="Mumbai", state="Maharashtra", is_global_supplier=True, years_of_experience=10, projects_completed=110, description="KNX/DALI lighting automation and commercial wiring.")
    db.add_all([v1, v2, v3])
    db.flush()

    pr = ProcurementRequest(request_code="MR-2026-014", project_id=proj_objs[2].id, project_name=proj_objs[2].project_name, item_name="19mm BWP Marine Plywood (8x4)", quantity=45, unit="Sheets", required_date=(now + timedelta(days=5)).strftime("%Y-%m-%d"), status="RFQ Sent", requested_by_id=2)
    db.add(pr)
    db.flush()
    db.add(RFQ(rfq_code="RFQ-2026-009", request_id=pr.id, vendor_id=v1.id, vendor_name=v1.business_name, item_summary="19mm BWP Marine Plywood (45 Sheets)", quoted_amount=144000, delivery_days=4, status="Quoted"))
    db.add(PurchaseOrder(po_number="PO-2026-021", project_id=proj_objs[2].id, project_name=proj_objs[2].project_name, vendor_id=v1.id, vendor_name=v1.business_name, items_json=json.dumps([{"item": "19mm BWP Marine Plywood", "qty": 45, "rate": 3200, "amount": 144000}]), total_amount=144000, status="Issued", expected_delivery=(now + timedelta(days=4)).strftime("%Y-%m-%d")))

    db.add_all([
        InventoryItem(sku="PLY-BWP-19", name="19mm BWP Marine Plywood 8x4", category="Plywood & Boards", unit="Sheets", stock_qty=32, reorder_level=15, unit_cost=3200, warehouse="Pune Central"),
        InventoryItem(sku="HW-HET-SC", name="Hettich Soft-Close Concealed Hinge", category="Hardware", unit="Pairs", stock_qty=140, reorder_level=50, unit_cost=420, warehouse="Pune Central"),
        InventoryItem(sku="LED-STR-24V", name="Warm White 3000K COB Profile Strip (5m)", category="Lighting", unit="Rolls", stock_qty=8, reorder_level=12, unit_cost=1450, warehouse="Site Store 1"),
    ])

    db.add(SalesOrder(order_number="SO-2026-004", quotation_id=q2.id, client_name="Rajeshwar Rao", project_name=proj_objs[0].project_name, amount=1416000, status="Accepted", notes="Contract signed for Phase 1 execution."))
    db.add(CustomerRequest(ticket_code="CR-104", client_name="Rituja Kulkarni", project_name=proj_objs[5].project_name, subject="Adjust soft-close alignment on pantry pull-out", category="Snag / Warranty", priority="Medium", status="Open", assigned_to_id=2))

    db.add_all([
        Inspiration(scope="Global", title="Warm Minimalist Living with Fluted Oak", style="Minimilastic", room_type="Living Room", image_url="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=900", tags_json=json.dumps(["Oak", "Neutral", "Cove Light"])),
        Inspiration(scope="Global", title="Contemporary Brass & Marble Kitchen Island", style="Contemporary", room_type="Kitchen", image_url="https://images.unsplash.com/photo-1556911220-bff31c812dba?w=900", tags_json=json.dumps(["Marble", "Brass", "Island"])),
        Inspiration(scope="Custom", title="Koregaon Park Master Suite Concept", style="Luxury Glam", room_type="Bedroom", image_url="https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=900", tags_json=json.dumps(["Velvet", "Veneer"])),
    ])

    db.add_all([
        VirtualTour(title="Koregaon Park 4BHK Walkthrough", project_name="Koregaon Park 4BHK", tour_type="Virtual Tours", thumbnail_url="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800", scenes_json=json.dumps([{"name": "Foyer & Living", "image": "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200"}, {"name": "Modular Kitchen", "image": "https://images.unsplash.com/photo-1556911220-bff31c812dba?w=1200"}])),
        VirtualTour(title="Pashan Villa Material Concept Board", project_name="Pashan Courtyard Villa", tour_type="Concept board", thumbnail_url="https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=800", scenes_json=json.dumps([{"name": "Walnut & Linen Palette", "image": "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=1200"}])),
    ])

    for uid in [2, 3, 4, 5, 6, 7]:
        db.add(AttendanceRecord(user_id=uid, work_date=today, check_in_time="09:45 AM", check_in_location="Make My Interiors Studio, Pune", status="Present"))

    db.add_all([
        DriveItem(scope="My Company", parent_path="/", item_type="folder", name="Catalogues", description="2026 Laminate, Veneer & Hardware Catalogues"),
        DriveItem(scope="My Company", parent_path="/", item_type="folder", name="Templates", description="Standard BOQ, Contracts & Site Checklist Templates"),
        DriveItem(scope="My Company", parent_path="/", item_type="file", name="Turnkey_Contract_Standard_2026.pdf", description="Standard client execution agreement", size_bytes=245120, tags_json=json.dumps(["Legal", "Contract"])),
        DriveItem(scope="My Company", parent_path="/", item_type="file", name="Electrical_Load_Checklist.xlsx", description="Site electrical verification sheet", size_bytes=84210, tags_json=json.dumps(["Site", "MEP"])),
        DriveItem(scope="My Company", parent_path="/", item_type="file", name="Hettich_Hardware_Spec_Guide.pdf", description="Channel & hinge cutout specs", size_bytes=512000, tags_json=json.dumps(["Hardware"])),
        DriveItem(scope="My Company", parent_path="/", item_type="file", name="Client_Handover_Protocol.docx", description="Final snagging & warranty checklist", size_bytes=62400, tags_json=json.dumps(["Handover"])),
        DriveItem(scope="My Company", parent_path="/", item_type="file", name="Lighting_Kelvin_Reference.png", description="2700K-4000K architectural lighting guide", size_bytes=194000, tags_json=json.dumps(["Lighting"])),
        DriveItem(scope="My Company", parent_path="/", item_type="file", name="Modular_Carcass_Standards.pdf", description="18mm/19mm ply fabrication tolerances", size_bytes=318000, tags_json=json.dumps(["Factory"])),
        DriveItem(scope="My Company", parent_path="/", item_type="file", name="Site_Safety_Guidelines.pdf", description="Contractor PPE & fire safety rules", size_bytes=128900, tags_json=json.dumps(["Safety"])),
    ])

    db.add_all([
        Notification(category="User", title="New Lead Assigned", body="Aarav Deshpande (Koregaon Park 4BHK) assigned to you.", link="/leadListing", is_read=False),
        Notification(category="Tasks", title="Task Due Soon: MMI-65", body="Finalize kitchen elevation & electrical drawing for Kothrud Penthouse.", link="/tasks/my-works/board", is_read=False),
        Notification(category="Client", title="Quotation Viewed", body="Koregaon Park 4BHK — Turnkey Estimate v2 opened by client.", link="/quotations", is_read=True),
    ])

    db.add_all([
        Announcement(title="Hzylo One Local Suite Active", summary="Full SQL-backed CRM, Quotations, Procurement, Finance, and HzyloChat running locally.", published_at=today),
        Announcement(title="Smart Actions by Daizy", summary="Create tasks, leads, or projects directly from natural language in the top bar.", published_at=today),
    ])

    integrations = [
        ("integrate_leads", "Integrations", "Integrate Leads", "Connect Facebook Lead Ads & Google Ads webhooks", True, {"facebook_page": "Make My Interiors", "google_ads": True}),
        ("voice_api", "Integrations", "Voice API Integration", "Click-to-call via Exotel / Knowlarity", False, {"provider": "Exotel"}),
        ("custom_sender_email", "Integrations", "Custom Sender Email", "Send quotations & reminders via SMTP / Mailpit", True, {"smtp_host": "", "smtp_port": 1025, "from_email": "noreply@one.hzylo.local"}),
        ("whatsapp_api", "Integrations", "WhatsApp API & Templates", "Interactive WhatsApp Business messaging simulator", True, {"phone_number": "+919667413741"}),
        ("webhooks", "Integrations", "Webhooks", "Fire HTTP POST events on Lead/Project/Task changes", False, {"webhook_url": ""}),
        ("automations", "Integrations", "Automations", "Auto-assign leads and trigger follow-up reminders", True, {"auto_assign_round_robin": True}),
        ("hzylo_dialer", "Integrations", "Hzylo Dialer", "Mobile call-log sync for sales team", True, {"sync_enabled": True}),
        ("zoho_books", "Integrations", "Zoho Books", "Sync invoices, payments, and TDS ledgers", False, {"org_id": ""}),
        ("ai_chat_agent", "Integrations", "AI Chat Agent", "Automated first-response greeting on HzyloChat", True, {"greeting": "Welcome to Make My Interiors!"}),
        ("cal_com", "Integrations", "Cal.com", "Client meeting scheduling link (Coming Soon)", False, {}),
        ("anthropic_ai", "Integrations", "Anthropic Integration", "BYOK Claude API key for Smart Actions by Daizy", False, {"api_key": ""}),
        ("whatsapp_lead_agent", "AI Agents", "WhatsApp Lead Agent", "Qualifies incoming WhatsApp leads automatically", True, {"auto_qualify": True}),
        ("whatsapp_task_agent", "AI Agents", "WhatsApp Task Agent", "Create and update site tasks from WhatsApp", False, {}),
        ("whatsapp_quotation_agent", "AI Agents", "WhatsApp Quotation Agent", "Send BOQ summaries on client inquiry", False, {}),
    ]
    for key, cat, name, desc, enabled, cfg in integrations:
        db.add(IntegrationConfig(key=key, category=cat, name=name, description=desc, enabled=enabled, config_json=json.dumps(cfg)))

    db.add_all([
        FormConfig(form_type="LEAD", form_id="makemyinteriors71", company_message="Share your interior project requirements with Make My Interiors", submit_button_name="Request Consultation"),
        FormConfig(form_type="VENDOR", form_id="makemyinteriors-vendors", company_message="Partner with Make My Interiors as an approved supplier or contractor", submit_button_name="Register Vendor"),
    ])

    db.add(SubOrg(name="Make My Interiors — Pune Flagship", city="Pune", manager_name="BHUSHAN Dehadray", users_count=8, projects_count=4))
    db.add(SubOrg(name="Make My Interiors — Mumbai Studio", city="Mumbai", manager_name="Vikram Deshmukh", users_count=4, projects_count=2))

    db.flush()
    _backfill_quotation_data(db, now)
    db.commit()


def _backfill_sales_data(db: Session, now: datetime) -> None:
    """Idempotently enrich an existing DB with Sales Executive leads, activities, follow-ups, call logs, and lead tasks."""
    changed = False
    sales_ids = [5, 6, 7, 8, 9, 12]
    if db.query(Lead).filter(Lead.assigned_to_id.in_(sales_ids)).count() == 0:
        existing_phones = {r[0] for r in db.query(Lead.phone).all()}
        extra_leads = [
            ("Rohan Verma", "+919822011233", "rohan.v@example.com", "Jubilee Hills Residence", "Converted", "50L-1Cr", "Full Turnkey", "Residential", "Channel Partner", 5200000, "Hyderabad", "Telangana", True, 5, "Advance cheque received and design signed off.", 12, 5, 48),
            ("Anjali Deshmukh", "+919822011234", "anjali.d@example.com", "Nagpur Civil Lines Villa", "Requirement Gathered", "20-30 L", "Full Turnkey", "Residential", "WhatsApp", 2600000, "Nagpur", "Maharashtra", True, 4, "Floor plan shared on WhatsApp; wants teak accents.", 7, 7, 12),
            ("Siddhant Mehta", "+919822011235", "siddhant.m@example.com", "SG Highway Showroom", "Converted", "30-50 L", "Planning & Design Only", "Commercial", "Builder Tie-up", 3100000, "Ahmedabad", "Gujarat", True, 5, "Converted after design pitch presentation.", 12, 12, 63),
            ("Kavya Krishnan", "+919822011236", "kavya.k@example.com", "Whitefield Courtyard 3BHK", "Pending on Client Decision", "20-30 L", "Modular Woodwork", "Residential", "Houzz", 2150000, "Bengaluru", "Karnataka", True, 4, "Comparing Hettich vs Blum hardware quote.", 9, 9, 22),
            ("Pranav Kapoor", "+919822011237", "pranav.k@example.com", "DLF Phase 4 Duplex", "Hot", "50L-1Cr", "Full Turnkey", "Residential", "Google Ads", 6200000, "Gurugram", "Haryana", True, 5, "Ready to start civil & false ceiling next month.", 8, 8, 6),
            ("Shruti Kulkarni", "+919822011238", "shruti.k@example.com", "Kalyani Nagar Loft", "Converted", "10-20 L", "Remote Designing", "Residential", "Instagram", 1350000, "Pune", "Maharashtra", True, 4, "Remote design package confirmed.", 6, 6, 74),
        ]
        for i, (cn, ph, em, pn, st, bg, sc, pt, src, val, city, state, prosp, rat, rem, so_id, as_id, age_days) in enumerate(extra_leads):
            if ph in existing_phones:
                continue
            created_dt = now - timedelta(days=age_days)
            db.add(Lead(
                client_name=cn, phone=ph, email=em, project_name=pn, status=st, budget=bg,
                scope=sc, project_type=pt, source=src, lead_value=val, city=city, state=state,
                is_prospect=prosp, rating=rat, latest_remark=rem, description=rem,
                sales_owner_id=so_id, assigned_to_id=as_id,
                tentative_start_date=(now + timedelta(days=15 + i * 3)).strftime("%Y-%m-%d"),
                created_at=created_dt, updated_at=created_dt + timedelta(days=1),
            ))
            changed = True
        db.flush()

    leads = db.query(Lead).order_by(Lead.id.asc()).all()
    if leads and db.query(LeadActivity).count() == 0:
        users_map = {u.id: u.name for u in db.query(User).all()}
        for idx, l in enumerate(leads[:10]):
            uid = l.assigned_to_id or 1
            uname = users_map.get(uid, "BHUSHAN Dehadray")
            db.add(LeadActivity(
                lead_id=l.id, user_id=uid, user_name=uname,
                activity_type="promotion" if l.status == "Converted" else "remark",
                content=l.latest_remark or f"Lead status: {l.status}",
                created_at=now - timedelta(days=max(0, 10 - idx)),
            ))
        changed = True

    if leads and db.query(Task).filter(Task.project_or_lead_type == "Lead").count() == 0:
        existing_codes = {r[0] for r in db.query(Task.code).all()}
        for idx, (uid, title) in enumerate([
            (5, f"Prepare preliminary laminate moodboard for {leads[0].project_name or leads[0].client_name}"),
            (6, f"Verify site laser dimensions for {leads[min(1, len(leads)-1)].project_name or leads[min(1, len(leads)-1)].client_name}"),
        ]):
            target_lead = leads[min(idx, len(leads) - 1)]
            code_num = 90 + idx
            while f"MMI-{code_num}" in existing_codes:
                code_num += 1
            code = f"MMI-{code_num}"
            existing_codes.add(code)
            db.add(Task(
                code=code, title=title, assignee_id=uid, reviewer_id=12, status="Created",
                review_status="Pending", priority="High", rank=15 + idx,
                due_date=(now + timedelta(days=2 + idx)).strftime("%Y-%m-%d"), due_time="4:00 pm",
                project_or_lead_type="Lead", project_or_lead_id=target_lead.id,
                project_or_lead_name=f"{target_lead.client_name} ({target_lead.project_name or 'Lead'})",
                created_by_id=1,
            ))
        changed = True

    if leads and db.query(FollowUp).count() < 6:
        today = now.strftime("%Y-%m-%d")
        tomorrow = (now + timedelta(days=1)).strftime("%Y-%m-%d")
        yesterday = (now - timedelta(days=1)).strftime("%Y-%m-%d")
        db.add_all([
            FollowUp(lead_id=leads[0].id, followup_type="Meeting", assignee_id=5, title="Review modular kitchen BOQ revisions", scheduled_date=today, scheduled_time="15:00", priority="High", status="Pending"),
            FollowUp(lead_id=leads[min(1, len(leads)-1)].id, followup_type="Callback", assignee_id=5, title="Confirm site measurement access pass", scheduled_date=yesterday, scheduled_time="11:00", priority="High", status="Done"),
            FollowUp(lead_id=leads[min(2, len(leads)-1)].id, followup_type="Meeting", assignee_id=7, title="Material & finish selection walkthrough", scheduled_date=tomorrow, scheduled_time="12:00", priority="Medium", status="Pending"),
            FollowUp(lead_id=leads[min(3, len(leads)-1)].id, followup_type="Callback", assignee_id=12, title="Follow up on client approval", scheduled_date=tomorrow, scheduled_time="16:30", priority="Medium", status="Rescheduled"),
        ])
        changed = True

    if leads and db.query(CallLog).count() < 4:
        db.add_all([
            CallLog(lead_id=leads[0].id, user_id=5, contact_name=leads[0].client_name, phone=leads[0].phone, direction="Outbound", duration_sec=360, status="Completed", notes="Discussed kitchen layout & timelines.", called_at=now - timedelta(hours=3)),
            CallLog(lead_id=leads[min(1, len(leads)-1)].id, user_id=7, contact_name=leads[min(1, len(leads)-1)].client_name, phone=leads[min(1, len(leads)-1)].phone, direction="Inbound", duration_sec=240, status="Completed", notes="Confirmed next meeting.", called_at=now - timedelta(days=1)),
        ])
        changed = True

    if changed:
        db.commit()


def _backfill_quotation_data(db: Session, now: datetime) -> None:
    """Idempotently seed BOQ MasterData, Quotation status options, Estimate sample quote, and custom item request."""
    changed = False

    if db.query(BoqMasterItem).count() == 0:
        db.add_all([
            BoqMasterItem(
                item_name=row["item_name"],
                item_type=row.get("item_type") or "",
                specification=row.get("specification") or "",
                default_qty=row.get("default_qty"),
                pricing_type=row.get("pricing_type") or "Rate",
                rate=float(row.get("rate") or 0.0),
                fixed_amount=float(row.get("fixed_amount") or 0.0),
                is_active=True,
                created_by_id=1,
            )
            for row in MASTER_DATA_BOQ
        ])
        changed = True

    if db.query(ConfigOption).filter_by(config_type="QUOTATION_STATUS").count() == 0:
        q_statuses = [
            ("Created", "#E6E6E6", False, False),
            ("In Review", "#FFE5A0", False, False),
            ("Internally Approved", "#D4EDBC", False, False),
            ("Under Negotiation", "#BFE1F6", False, False),
            ("Accepted By Client", "#ADFFDA", True, False),
            ("Rejected By Client", "#FFCFC9", False, True),
            ("Contract Created", "#ADFFDA", True, True),
            ("Discarded", "#E6E6E6", False, True),
        ]
        for idx, (name, color, ro, term) in enumerate(q_statuses):
            db.add(ConfigOption(
                id=f"QS_{idx:02d}",
                config_type="QUOTATION_STATUS",
                name=name,
                color_code=color,
                sort_order=idx,
                readonly=ro,
                terminate_state=term,
            ))
        changed = True

    # Backfill existing seeded quotations (keep q1/q2 math untouched)
    for q in db.query(Quotation).all():
        if q.stage_changed_at is None:
            q.stage_changed_at = q.created_at or now
            changed = True
        if q.reference_number == "MAK1-20261206-101500" and not q.is_starred:
            q.version = 2
            q.is_starred = True
            changed = True
        if q.reference_number == "MAK1-20261124-093000" and q.contract_project_id is None and q.source_type == "Projects" and q.source_id:
            q.contract_project_id = q.source_id
            changed = True

    if db.query(Quotation).filter(Quotation.pricing_mode == "estimate").count() == 0:
        meera_lead = db.query(Lead).filter(Lead.client_name.ilike("%Meera Gokhale%")).first() or db.query(Lead).first()
        est_items = [
            {
                "room": "LIVING AREA",
                "item": "TV UNIT",
                "item_type": "LAMINATE FINISHED",
                "specification": "Plywood and laminate finished TV unit with 3 drawers and fluted back panel",
                "pricing_type": "Rate",
                "width": 8.0,
                "height": 7.0,
                "qty": 56.0,
                "unit": "Sq.Ft",
                "rate": 1100.0,
                "fixed_amount": 0.0,
                "amount": 61600.0,
            },
            {
                "room": "KITCHEN",
                "item": "MODULAR KITCHEN",
                "item_type": "TANDEM KITCHEN",
                "specification": "18mm BWP plywood carcass, Onyx tandem channels, 1mm laminate",
                "pricing_type": "Rate",
                "width": 12.0,
                "height": 8.0,
                "qty": 96.0,
                "unit": "Sq.Ft",
                "rate": 1750.0,
                "fixed_amount": 0.0,
                "amount": 168000.0,
            },
            {
                "room": "KITCHEN",
                "item": "DEEP CLEANING",
                "item_type": "FULL FLAT",
                "specification": "Post-execution full flat deep cleaning",
                "pricing_type": "Fixed",
                "width": 0.0,
                "height": 0.0,
                "qty": 1.0,
                "unit": "Fixed",
                "rate": 0.0,
                "fixed_amount": 12000.0,
                "amount": 12000.0,
            },
            {
                "room": "ENTRANCE",
                "item": "NAME PLATE",
                "item_type": "NAME PLATE",
                "specification": "At Actual",
                "pricing_type": "At Actual",
                "width": 0.0,
                "height": 0.0,
                "qty": 0.0,
                "unit": "At Actual",
                "rate": 0.0,
                "fixed_amount": 0.0,
                "amount": 0.0,
            },
        ]
        subtotal = 241600.0
        design_fee = round(subtotal * 0.05, 2)
        other_charges = round(subtotal * 0.09, 2)
        total_amt = round(subtotal + design_fee + other_charges, 2)
        slabs = [
            {**s, "amount": round(total_amt * float(s["pct"]) / 100.0, 2)}
            for s in DEFAULT_PAYMENT_SLABS
        ]
        client_details = {
            "name": meera_lead.client_name if meera_lead else "Meera Gokhale",
            "address": f"{meera_lead.city}, {meera_lead.state}" if meera_lead else "Baner, Pune",
            "phone": meera_lead.phone if meera_lead else "+919822011224",
            "propertyType": meera_lead.project_type if meera_lead else "Residential",
            "estimateDate": now.strftime("%Y-%m-%d"),
            "estimateBy": "Amit Verma",
        }
        est_q = Quotation(
            reference_number="MAK1-20261208-140000",
            name=f"{meera_lead.project_name if meera_lead and meera_lead.project_name else 'Baner Skyline Villa'} — Detailed Estimate v1",
            quotation_type="Modular",
            source_type="Leads" if meera_lead else "Projects",
            source_id=meera_lead.id if meera_lead else None,
            source_name=meera_lead.client_name if meera_lead else "Meera Gokhale",
            status="In Review",
            author_id=5,
            reviewer_id=12,
            version=1,
            is_starred=False,
            pricing_mode="estimate",
            prices_locked=False,
            items_json=json.dumps(est_items),
            subtotal=subtotal,
            designing_fee_pct=5.0,
            designing_fee_amount=design_fee,
            other_charges_pct=9.0,
            other_charges_amount=other_charges,
            discount_pct=0.0,
            discount_amount=0.0,
            tax_pct=0.0,
            tax_amount=0.0,
            total_amount=total_amt,
            client_details_json=json.dumps(client_details),
            material_specs_json=json.dumps(DEFAULT_MATERIAL_SPECS),
            payment_slabs_json=json.dumps(slabs),
            terms_text=DEFAULT_TERMS_TEXT,
            stage_changed_at=now - timedelta(days=2),
            valid_until=(now + timedelta(days=30)).strftime("%Y-%m-%d"),
            notes="Standard Estimate sheet with 5% designing fee & 9% other charges.",
        )
        db.add(est_q)
        db.flush()
        changed = True

    if db.query(BoqMasterRequest).count() == 0:
        sample_q = db.query(Quotation).filter(Quotation.pricing_mode == "estimate").first()
        db.add(BoqMasterRequest(
            quotation_id=sample_q.id if sample_q else None,
            item_name="CURVED FLUTED GLASS PARTITION",
            item_type="MS FRAME WITH FLUTED GLASS",
            specification="Powder-coated MS slim profile frame with 8mm fluted toughened glass",
            default_qty=None,
            pricing_type="Rate",
            rate=1650.0,
            fixed_amount=0.0,
            reason="Requested for foyer privacy screen in Baner Skyline Villa",
            requested_by_id=5,
            requested_by_name="Amit Verma",
            status="Pending",
        ))
        changed = True

    if changed:
        db.commit()
