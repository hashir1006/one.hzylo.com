from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from .auth import hash_password
from .models import (
    Announcement,
    AttendanceRecord,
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


def seed_db(db: Session) -> None:
    if db.query(Organization).first():
        return

    now = datetime.now(timezone.utc)
    today = now.strftime("%Y-%m-%d")

    org = Organization(
        name="Make My Interiors",
        plan="Enterprise",
        phone="+91-9667413741",
        purchased_licenses=12,
        profile_completed=False,
    )
    db.add(org)

    for rname, desc in [
        ("Admin", "Full access to all modules and settings"),
        ("Project Manager", "Execution, projects, tasks, and procurement"),
        ("Sales", "Leads, follow-ups, quotations, and workspace"),
        ("Designer", "Inspirations, virtual tours, quotations, and tasks"),
        ("Accountant", "Petty finance, approvals, invoices, and payments"),
    ]:
        db.add(Role(name=rname, description=desc))

    admin_pw = hash_password("hzylo123")
    users = [
        User(name="BHUSHAN Dehadray", email="admin@one.hzylo.local", phone="+919800000001", dob="1990-05-14", password_hash=admin_pw, role_name="Admin"),
        User(name="Kavita Mehta", email="kavita@one.hzylo.local", phone="+919800000002", dob="1992-08-21", password_hash=admin_pw, role_name="Project Manager", manager_id=1),
        User(name="Rohan Kulkarni", email="rohan@one.hzylo.local", phone="+919800000003", dob="1994-03-11", password_hash=admin_pw, role_name="Sales", manager_id=1),
        User(name="Sneha Joshi", email="sneha@one.hzylo.local", phone="+919800000004", dob="1995-11-02", password_hash=admin_pw, role_name="Designer", manager_id=1),
        User(name="Amit Verma", email="amit@one.hzylo.local", phone="+919800000005", dob="1991-07-19", password_hash=admin_pw, role_name="Accountant", manager_id=1),
        User(name="Priya Nair", email="priya@one.hzylo.local", phone="+919800000006", dob="1996-01-25", password_hash=admin_pw, role_name="Designer", manager_id=2),
        User(name="Vikram Deshmukh", email="vikram@one.hzylo.local", phone="+919800000007", dob="1989-09-30", password_hash=admin_pw, role_name="Project Manager", manager_id=1),
        User(name="Neha Patil", email="neha@one.hzylo.local", phone="+919800000008", dob="1993-12-09", password_hash=admin_pw, role_name="Sales", manager_id=1),
        User(name="Arjun Rao", email="arjun@one.hzylo.local", phone="+919800000009", dob="1994-04-17", password_hash=admin_pw, role_name="Sales", manager_id=3),
        User(name="Pooja Sharma", email="pooja@one.hzylo.local", phone="+919800000010", dob="1997-06-22", password_hash=admin_pw, role_name="Designer", manager_id=4),
        User(name="Siddharth Kapoor", email="siddharth@one.hzylo.local", phone="+919800000011", dob="1992-02-05", password_hash=admin_pw, role_name="Project Manager", manager_id=1),
        User(name="Ananya Iyer", email="ananya@one.hzylo.local", phone="+919800000012", dob="1995-10-14", password_hash=admin_pw, role_name="Sales", manager_id=1),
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
        ("Aarav Deshpande", "+919822011223", "aarav@example.com", "Koregaon Park 4BHK", "Hot", "30-50 L", "Full Turnkey", "Residential", "Website", 3800000, "Pune", "Maharashtra", True, 5, "Looking for modern contemporary interior + wardrobe execution."),
        ("Meera Gokhale", "+919822011224", "meera@example.com", "Baner Skyline Villa", "Estimate Shared", "50L-1Cr", "Full Turnkey", "Residential", "Referral", 5600000, "Pune", "Maharashtra", True, 5, "BOQ shared for kitchen and master suite."),
        ("Karan Malhotra", "+919822011225", "karan@example.com", "Viman Nagar Office HQ", "Meeting Done", "20-30 L", "Planning & Design Only", "Commercial", "Google Ads", 2400000, "Pune", "Maharashtra", False, 4, "Tech office acoustic partitions and workstations."),
        ("Divya Nair", "+919822011226", "divya@example.com", "Hinjewadi Studio 2BHK", "Follow-Up Scheduled", "10-20 L", "Modular Woodwork", "Residential", "Facebook Ads", 1450000, "Pune", "Maharashtra", True, 4, "Callback scheduled for laminate finishes."),
        ("Nikhil Sawant", "+919822011227", "nikhil@example.com", "Bandra Seaface Duplex", "In Negotiation", "50L-1Cr", "Full Turnkey", "Residential", "Architect", 6500000, "Mumbai", "Maharashtra", True, 5, "Finalizing marble flooring and ceiling allowance."),
        ("Tanvi Joshi", "+919822011228", "tanvi@example.com", "Indiranagar Cafe Space", "Qualifying", "10-20 L", "Full Turnkey", "Commercial", "Instagram", 1600000, "Bengaluru", "Karnataka", False, 3, "Boutique coffee bar with brass pendant lighting."),
        ("Rajeshwar Rao", "+919822011229", "rajesh@example.com", "Kothrud Penthouse", "Converted", "30-50 L", "Full Turnkey", "Residential", "Referral", 4200000, "Pune", "Maharashtra", True, 5, "Converted to active execution project."),
        ("Sonal Gupta", "+919822011230", "sonal@example.com", "Wakad Emerald 3BHK", "Visit Planned", "10-20 L", "Design Now - Execution Later", "Residential", "Justdial", 1800000, "Pune", "Maharashtra", False, 4, "Site measurement booked for Tuesday."),
        ("Varun Sethi", "+919822011231", "varun@example.com", "Aundh Clinic Fitout", "Created", "8 - 10 Lac", "Modular Woodwork", "Commercial", "Walk-in", 900000, "Pune", "Maharashtra", False, 3, "Reception counter & consultation cabinetry."),
        ("Isha Chauhan", "+919822011232", "isha@example.com", "Powai Lakeview 3BHK", "Lost", "20-30 L", "Full Turnkey", "Residential", "Website", 0, "Mumbai", "Maharashtra", False, 2, "Client postponed possession by 18 months."),
    ]
    lead_objs = []
    for i, (cn, ph, em, pn, st, bg, sc, pt, src, val, city, state, prosp, rat, rem) in enumerate(lead_samples):
        l = Lead(
            client_name=cn, phone=ph, email=em, project_name=pn, status=st, budget=bg,
            scope=sc, project_type=pt, source=src, lead_value=val, city=city, state=state,
            is_prospect=prosp, rating=rat, latest_remark=rem, description=rem,
            sales_owner_id=1 if i % 2 == 0 else 3, assigned_to_id=1 if i < 6 else 3,
            tentative_start_date=(now + timedelta(days=15 + i * 3)).strftime("%Y-%m-%d"),
            created_at=now - timedelta(days=20 - i),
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

    db.add_all([
        FollowUp(lead_id=lead_objs[0].id, followup_type="Callback", assignee_id=1, title="Discuss Italian marble quotation options", scheduled_date=today, scheduled_time="11:30", priority="High", status="Pending", notes="Client prefers statuario finish."),
        FollowUp(lead_id=lead_objs[2].id, followup_type="Meeting", assignee_id=1, title="Acoustic & lighting walkthrough at Viman Nagar", meet_link="https://meet.google.com/hzylo-demo-01", duration_minutes=45, scheduled_date=today, scheduled_time="16:00", priority="Medium", status="Pending"),
        FollowUp(lead_id=lead_objs[3].id, followup_type="Callback", assignee_id=3, title="Confirm wardrobe laminate samples", scheduled_date=(now - timedelta(days=1)).strftime("%Y-%m-%d"), scheduled_time="14:00", priority="Medium", status="Missed"),
    ])

    db.add_all([
        CallLog(lead_id=lead_objs[0].id, user_id=1, contact_name="Aarav Deshpande", phone="+919822011223", direction="Outbound", duration_sec=412, status="Completed", notes="Discussed kitchen island layout."),
        CallLog(lead_id=lead_objs[3].id, user_id=3, contact_name="Divya Nair", phone="+919822011226", direction="Outbound", duration_sec=0, status="No Answer", notes="Scheduled callback."),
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
    db.add_all([t1, t2, t3, t4])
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

    db.commit()
