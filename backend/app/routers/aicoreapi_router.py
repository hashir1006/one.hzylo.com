from __future__ import annotations

import json
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..db import get_db
from ..models import Organization, Quotation, SalesOrder, User, Vendor, VirtualTour
from ..services import dispatch_webhooks, run_daizy_smart_action

router = APIRouter(prefix="/aicoreapi", tags=["aicoreapi"])


def _quotation_dict(q: Quotation, users_map: dict[int, str]) -> dict[str, Any]:
    return {
        "id": q.id,
        "referenceNumber": q.reference_number,
        "name": q.name,
        "quotationType": q.quotation_type,
        "sourceType": q.source_type,
        "sourceId": q.source_id,
        "sourceName": q.source_name,
        "status": q.status,
        "authorId": q.author_id,
        "authorName": users_map.get(q.author_id or 0, ""),
        "reviewerId": q.reviewer_id,
        "reviewerName": users_map.get(q.reviewer_id or 0, ""),
        "items": json.loads(q.items_json or "[]"),
        "subtotal": q.subtotal,
        "discountAmount": q.discount_amount,
        "taxAmount": q.tax_amount,
        "totalAmount": q.total_amount,
        "validUntil": q.valid_until,
        "notes": q.notes,
        "createdAt": q.created_at.strftime("%Y-%m-%d") if q.created_at else "",
    }


@router.get("/quotation/approval-settings/getAllUsers")
def quotation_users(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [{"id": u.id, "name": u.name, "roleName": u.role_name} for u in db.query(User).filter_by(is_active=True).all()]


@router.get("/quotation/approval-settings/isReviewer")
def is_reviewer(user: User = Depends(get_current_user)):
    return {"isReviewer": user.role_name in {"Admin", "Project Manager"}}


@router.get("/quotation/summary/{period}")
def quotation_summary(period: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    quotes = db.query(Quotation).all()
    total = len(quotes)
    converted = sum(1 for q in quotes if q.status in {"Accepted By Client", "Contract Created"})
    discarded = sum(1 for q in quotes if q.status in {"Discarded", "Rejected By Client"})
    yet = max(0, total - converted - discarded)
    by_stage = Counter(q.status for q in quotes)
    small = sum(1 for q in quotes if q.total_amount < 500000)
    med = sum(1 for q in quotes if 500000 <= q.total_amount < 1500000)
    large = sum(1 for q in quotes if q.total_amount >= 1500000)
    pipeline = [
        {"stage": st, "count": by_stage.get(st, 0), "avgDays": 3 + i}
        for i, st in enumerate(["Created", "In Review", "Internally Approved", "Under Negotiation", "Accepted By Client"])
    ]
    return {
        "quotationPerformanceSummary": {
            "totalCreated": total,
            "quotesConverted": converted,
            "yetToConvert": yet,
            "discarded": discarded,
            "totalValue": sum(q.total_amount for q in quotes),
        },
        "quotationPipelineSummary": pipeline,
        "quotationValueDistribution": [
            {"bucket": "Small (<5L)", "count": small},
            {"bucket": "Medium (5L-15L)", "count": med},
            {"bucket": "Large (15L+)", "count": large},
        ],
        "revenueAnalysis": [
            {"stage": p["stage"], "onTrack": p["count"], "needAttention": 0, "atRisk": 0}
            for p in pipeline
        ],
    }


@router.get("/quotations")
def list_quotations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [_quotation_dict(q, users_map) for q in db.query(Quotation).order_by(Quotation.id.desc()).all()]


class QuotationCreate(BaseModel):
    name: str
    quotation_type: str = "Regular"
    source_type: str = "Leads"
    source_id: Optional[int] = None
    source_name: str = ""
    reference_number: str
    items: list[dict[str, Any]] = []
    discount_amount: float = 0.0
    notes: str = ""


@router.post("/quotations")
def create_quotation(body: QuotationCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = body.items or [
        {"room": "Living Room", "item": "TV Unit & Veneer Wall Panelling", "unit": "Sq.Ft", "qty": 45, "rate": 1800, "amount": 81000},
    ]
    subtotal = sum(float(i.get("qty", 1)) * float(i.get("rate", 0)) for i in items)
    tax = round(max(0.0, subtotal - body.discount_amount) * 0.18, 2)
    q = Quotation(
        reference_number=body.reference_number,
        name=body.name,
        quotation_type=body.quotation_type,
        source_type=body.source_type,
        source_id=body.source_id,
        source_name=body.source_name,
        author_id=user.id,
        reviewer_id=1,
        items_json=json.dumps(items),
        subtotal=subtotal,
        discount_amount=body.discount_amount,
        tax_amount=tax,
        total_amount=max(0.0, subtotal - body.discount_amount) + tax,
        notes=body.notes,
    )
    db.add(q)
    db.commit()
    db.refresh(q)
    dispatch_webhooks(db, "quotation.created", {"id": q.id, "referenceNumber": q.reference_number, "totalAmount": q.total_amount})
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _quotation_dict(q, users_map)


class QuotationPatch(BaseModel):
    status: Optional[str] = None
    items: Optional[list[dict[str, Any]]] = None
    discount_amount: Optional[float] = None
    notes: Optional[str] = None


@router.patch("/quotations/{qid}")
def update_quotation(qid: int, body: QuotationPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if body.items is not None:
        for item in body.items:
            item["amount"] = round(float(item.get("qty", 1)) * float(item.get("rate", 0)), 2)
        q.items_json = json.dumps(body.items)
        q.subtotal = sum(item["amount"] for item in body.items)
    if body.discount_amount is not None:
        q.discount_amount = body.discount_amount
    if body.items is not None or body.discount_amount is not None:
        net = max(0.0, q.subtotal - q.discount_amount)
        q.tax_amount = round(net * 0.18, 2)
        q.total_amount = net + q.tax_amount
    if body.status:
        q.status = body.status
    if body.notes is not None:
        q.notes = body.notes
    db.commit()
    db.refresh(q)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _quotation_dict(q, users_map)


@router.delete("/quotations/{qid}")
def delete_quotation(qid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if q:
        db.delete(q)
        db.commit()
    return {"ok": True}


# --- B2B Global Suppliers & Business Profile ---
@router.post("/global-vendors")
@router.get("/global-vendors")
def list_global_vendors(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Vendor).filter_by(is_deleted=False, is_global_supplier=True).all()
    return [
        {
            "id": v.id,
            "profileName": v.business_name,
            "phone": v.phone,
            "email": v.email,
            "yearsOfExperience": v.years_of_experience,
            "projectsCompleted": v.projects_completed,
            "categories": json.loads(v.categories_json or "[]"),
            "city": v.city,
            "state": v.state,
            "description": v.description,
        }
        for v in rows
    ]


@router.get("/global-vendors/category-config")
def global_vendor_categories(user: User = Depends(get_current_user)):
    return [
        {"group": "Design & Consulting", "subCategories": ["Interior Designer", "3D Visualizer", "MEP Consultant", "Acoustic Consultant"]},
        {"group": "Material & Product Suppliers", "subCategories": ["Plywood & Laminates", "Tiles & Marble", "Lighting Fixtures", "Hardware"]},
        {"group": "Contracting & Execution", "subCategories": ["Turnkey Contractor", "False Ceiling POP Work", "HVAC & Electrical", "Painting"]},
        {"group": "Skilled Technicians & Craftsmen", "subCategories": ["Carpentry Woodwork", "Glass & Aluminium", "Modular Installers"]},
    ]


@router.get("/global-vendors/profile")
def get_business_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).first()
    return {
        "profileCompleted": org.profile_completed,
        "profileName": org.profile_name or org.name,
        "phone": org.profile_phone or org.phone,
        "email": org.profile_email or user.email,
        "yearsOfExperience": org.years_of_experience,
        "projectsCompleted": org.projects_completed,
        "categories": json.loads(org.categories_json or "[]"),
        "subCategories": json.loads(org.sub_categories_json or "[]"),
        "city": org.city,
        "state": org.state,
        "country": org.country,
        "gstNumber": org.gst_number,
        "aboutText": org.about_text,
    }


class BusinessProfileUpdate(BaseModel):
    profile_name: str
    phone: str
    email: str
    years_of_experience: int = 5
    projects_completed: int = 25
    categories: list[str] = []
    sub_categories: list[str] = []
    city: str = "Pune"
    state: str = "Maharashtra"
    country: str = "India"
    gst_number: str = ""
    about_text: str = ""


@router.put("/global-vendors/profile")
def save_business_profile(body: BusinessProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).first()
    org.profile_completed = True
    org.profile_name = body.profile_name
    org.profile_phone = body.phone
    org.profile_email = body.email
    org.years_of_experience = body.years_of_experience
    org.projects_completed = body.projects_completed
    org.categories_json = json.dumps(body.categories)
    org.sub_categories_json = json.dumps(body.sub_categories)
    org.city = body.city
    org.state = body.state
    org.country = body.country
    org.gst_number = body.gst_number
    org.about_text = body.about_text
    db.commit()
    return get_business_profile(user, db)


# --- Order Management ---
@router.get("/sales-orders")
def list_sales_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [
        {
            "id": o.id, "orderNumber": o.order_number, "quotationId": o.quotation_id,
            "clientName": o.client_name, "projectName": o.project_name, "amount": o.amount,
            "status": o.status, "notes": o.notes, "createdAt": o.created_at.strftime("%Y-%m-%d"),
        }
        for o in db.query(SalesOrder).order_by(SalesOrder.id.desc()).all()
    ]


class SalesOrderCreate(BaseModel):
    client_name: str
    project_name: str = ""
    amount: float
    status: str = "Pending Response"
    notes: str = ""


@router.post("/sales-orders")
def create_sales_order(body: SalesOrderCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = SalesOrder(
        order_number=f"SO-2026-{db.query(SalesOrder).count() + 5:03d}",
        client_name=body.client_name,
        project_name=body.project_name,
        amount=body.amount,
        status=body.status,
        notes=body.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "orderNumber": row.order_number}


@router.patch("/sales-orders/{oid}")
def update_sales_order(oid: int, status: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(SalesOrder, oid)
    if row:
        row.status = status
        db.commit()
    return {"ok": True}


# --- Daizy AI Smart Actions ---
class SmartActionRequest(BaseModel):
    prompt: str


@router.post("/smart-actions")
def smart_actions(body: SmartActionRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return run_daizy_smart_action(db, body.prompt, user.id)


# --- Virtual Tours ---
@router.get("/virtual-tours")
def list_virtual_tours(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [
        {
            "id": v.id, "title": v.title, "projectName": v.project_name, "tourType": v.tour_type,
            "thumbnailUrl": v.thumbnail_url, "scenes": json.loads(v.scenes_json or "[]"),
        }
        for v in db.query(VirtualTour).order_by(VirtualTour.id.desc()).all()
    ]


class VirtualTourCreate(BaseModel):
    title: str
    project_name: str = ""
    tour_type: str = "Virtual Tours"
    thumbnail_url: str = "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800"


@router.post("/virtual-tours")
def create_virtual_tour(body: VirtualTourCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = VirtualTour(
        title=body.title,
        project_name=body.project_name,
        tour_type=body.tour_type,
        thumbnail_url=body.thumbnail_url,
        scenes_json=json.dumps([{"name": "Main Panorama", "image": body.thumbnail_url}]),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}
