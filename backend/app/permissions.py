from __future__ import annotations

import json
from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from .auth import get_current_user
from .db import get_db
from .models import Role, User

PERMISSION_CATALOG: list[dict] = [
    {
        "module": "dashboard",
        "label": "Dashboard",
        "permissions": [
            {"key": "dashboard.view", "label": "View Dashboard"},
        ],
    },
    {
        "module": "sales",
        "label": "Sales & Leads",
        "permissions": [
            {"key": "sales.leads.all", "label": "View All Leads"},
            {"key": "sales.leads.add_edit", "label": "Add / Edit Leads"},
            {"key": "sales.leads.delete", "label": "Delete Leads"},
            {"key": "sales.leads.promote", "label": "Promote Lead to Project"},
            {"key": "sales.leads.export", "label": "Export Leads"},
            {"key": "sales.leads.phone_masking", "label": "Mask Lead Phone Numbers"},
            {"key": "sales.followups.view", "label": "View Follow-ups"},
            {"key": "sales.insights.view", "label": "View Lead Insights"},
        ],
    },
    {
        "module": "organizations",
        "label": "Organizations",
        "permissions": [
            {"key": "organizations.view", "label": "View Organizations"},
            {"key": "organizations.manage", "label": "Manage Organizations"},
        ],
    },
    {
        "module": "execution",
        "label": "Execution & Projects",
        "permissions": [
            {"key": "execution.projects.all", "label": "View All Projects"},
            {"key": "execution.projects.add_edit", "label": "Add / Edit Projects"},
            {"key": "execution.projects.delete", "label": "Delete Projects"},
            {"key": "execution.timeline.view", "label": "View Project Timeline"},
        ],
    },
    {
        "module": "tasks",
        "label": "Tasks",
        "permissions": [
            {"key": "tasks.my", "label": "View My Tasks"},
            {"key": "tasks.all", "label": "View All Tasks"},
            {"key": "tasks.add_edit", "label": "Add / Edit Tasks"},
            {"key": "tasks.delete", "label": "Delete Tasks"},
        ],
    },
    {
        "module": "quotations",
        "label": "Quotations",
        "permissions": [
            {"key": "quotations.my", "label": "View My Quotations"},
            {"key": "quotations.all", "label": "View All Quotations"},
            {"key": "quotations.add_edit", "label": "Add / Edit Quotations"},
            {"key": "quotations.delete", "label": "Delete Quotations"},
            {"key": "quotations.approve", "label": "Approve Quotations"},
        ],
    },
    {
        "module": "communication",
        "label": "Communication",
        "permissions": [
            {"key": "communication.hzylochat", "label": "HzyloChat"},
            {"key": "communication.whatsapp", "label": "WhatsApp"},
            {"key": "communication.calls", "label": "Call Logs & Dialer"},
        ],
    },
    {
        "module": "style_quiz",
        "label": "Style Quiz",
        "permissions": [
            {"key": "style_quiz.view", "label": "View Style Quiz"},
        ],
    },
    {
        "module": "invoice",
        "label": "Invoices",
        "permissions": [
            {"key": "invoice.view", "label": "View Invoices"},
            {"key": "invoice.add_edit", "label": "Add / Edit Invoices"},
        ],
    },
    {
        "module": "finance",
        "label": "Finance & Petty Cash",
        "permissions": [
            {"key": "finance.petty.view", "label": "View Petty Cash"},
            {"key": "finance.petty.approve", "label": "Approve Petty Cash"},
            {"key": "finance.payments.view", "label": "View Project Payments"},
            {"key": "finance.payments.add_edit", "label": "Add / Edit Payments"},
        ],
    },
    {
        "module": "inventory",
        "label": "Inventory",
        "permissions": [
            {"key": "inventory.view", "label": "View Inventory"},
            {"key": "inventory.add_edit", "label": "Add / Edit Inventory"},
        ],
    },
    {
        "module": "procurement",
        "label": "Procurement",
        "permissions": [
            {"key": "procurement.view", "label": "View Procurement"},
            {"key": "procurement.add_edit", "label": "Add / Edit Procurement"},
            {"key": "procurement.approve", "label": "Approve Purchase Orders"},
        ],
    },
    {
        "module": "order_management",
        "label": "Order Management",
        "permissions": [
            {"key": "order_management.view", "label": "View Sales Orders"},
            {"key": "order_management.add_edit", "label": "Add / Edit Sales Orders"},
        ],
    },
    {
        "module": "vendors",
        "label": "Vendors",
        "permissions": [
            {"key": "vendors.view", "label": "View Vendors"},
            {"key": "vendors.add_edit", "label": "Add / Edit Vendors"},
            {"key": "vendors.delete", "label": "Delete Vendors"},
        ],
    },
    {
        "module": "customer_requests",
        "label": "Customer Requests",
        "permissions": [
            {"key": "customer_requests.view", "label": "View Customer Requests"},
            {"key": "customer_requests.add_edit", "label": "Add / Edit Customer Requests"},
        ],
    },
    {
        "module": "inspirations",
        "label": "Inspirations",
        "permissions": [
            {"key": "inspirations.view", "label": "View Inspirations"},
            {"key": "inspirations.upload", "label": "Upload Inspirations"},
            {"key": "inspirations.delete", "label": "Delete Inspirations"},
        ],
    },
    {
        "module": "virtual_tour",
        "label": "Virtual Tour",
        "permissions": [
            {"key": "virtual_tour.view", "label": "View Virtual Tours"},
            {"key": "virtual_tour.add_edit", "label": "Add / Edit Virtual Tours"},
        ],
    },
    {
        "module": "attendance",
        "label": "Attendance & Leaves",
        "permissions": [
            {"key": "attendance.my", "label": "My Attendance & Leaves"},
            {"key": "attendance.all", "label": "View All Attendance"},
            {"key": "attendance.approve_leave", "label": "Approve Leaves"},
        ],
    },
    {
        "module": "settings",
        "label": "Settings",
        "permissions": [
            {"key": "settings.view", "label": "View Settings"},
            {"key": "settings.manage", "label": "Manage Settings & Integrations"},
        ],
    },
    {
        "module": "users",
        "label": "Users & Roles",
        "permissions": [
            {"key": "users.view", "label": "View Users"},
            {"key": "users.add_edit", "label": "Add / Edit / Deactivate Users"},
            {"key": "users.role_management", "label": "Manage Roles & Permissions"},
            {"key": "users.profile", "label": "View / Edit Own Profile"},
        ],
    },
    {
        "module": "reports",
        "label": "Reports",
        "permissions": [
            {"key": "reports.sales", "label": "Sales Reports"},
            {"key": "reports.projects", "label": "Project Reports"},
            {"key": "reports.finance", "label": "Finance Reports"},
            {"key": "reports.attendance", "label": "Attendance Reports"},
        ],
    },
    {
        "module": "drive",
        "label": "Drive & Resources",
        "permissions": [
            {"key": "drive.view", "label": "View Drive"},
            {"key": "drive.upload", "label": "Upload Files & Folders"},
            {"key": "drive.delete", "label": "Delete Drive Items"},
        ],
    },
    {
        "module": "profile",
        "label": "Profile",
        "permissions": [
            {"key": "profile.view", "label": "Access Profile"},
        ],
    },
    {
        "module": "support",
        "label": "Support",
        "permissions": [
            {"key": "support.view", "label": "Access Support"},
        ],
    },
    {
        "module": "logout",
        "label": "Logout",
        "permissions": [
            {"key": "logout.view", "label": "Logout"},
        ],
    },
]

ALL_PERMISSION_KEYS: list[str] = [
    p["key"] for mod in PERMISSION_CATALOG for p in mod["permissions"]
]


def get_user_permissions(db: Session, user: User) -> list[str]:
    role = db.query(Role).filter(Role.name == user.role_name).first()
    if not role:
        return []
    try:
        perms = json.loads(role.permissions_json or "[]")
        return perms if isinstance(perms, list) else []
    except Exception:
        return []


def has_perm(perms: list[str], key: str) -> bool:
    # Phone masking is an explicit restriction, never implied by "all"
    if key == "sales.leads.phone_masking":
        return "sales.leads.phone_masking" in perms
    if "all" in perms or key in perms:
        return True
    prefix = key.split(".", 1)[0] + ".*"
    return prefix in perms


def require_perm(key: str):
    def _dep(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
        perms = get_user_permissions(db, user)
        if not has_perm(perms, key):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing permission: {key}",
            )
        return user

    return _dep


def mask_phone(phone: str) -> str:
    if not phone:
        return ""
    s = phone.strip()
    if len(s) <= 4:
        return "*" * len(s)
    keep_head = 5 if s.startswith("+") and len(s) >= 9 else 2
    masked_len = max(2, len(s) - keep_head - 2)
    return f"{s[:keep_head]}{'*' * masked_len}{s[-2:]}"
