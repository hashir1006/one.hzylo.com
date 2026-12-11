from __future__ import annotations

import io
import json
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, Response
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..db import get_db
from ..models import (
    BoqMasterItem,
    BoqMasterRequest,
    Lead,
    LeadActivity,
    Notification,
    Organization,
    Project,
    ProjectPayment,
    Quotation,
    SalesOrder,
    User,
    Vendor,
    VirtualTour,
)
from ..permissions import get_user_permissions, has_perm, require_perm
from ..seed import (
    CANONICAL_ROOM_ORDER,
    DEFAULT_COMPANY_DETAILS,
    DEFAULT_MATERIAL_SPECS,
    DEFAULT_PAYMENT_SLABS,
    DEFAULT_TERMS_TEXT,
    STANDARD_2BHK_TEMPLATE_ITEMS,
    STANDARD_3BHK_TEMPLATE_ITEMS,
)
from ..services import dispatch_webhooks, run_daizy_smart_action

router = APIRouter(prefix="/aicoreapi", tags=["aicoreapi"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _is_admin(user: User) -> bool:
    return (user.role_name or "").strip().lower() == "admin"


def _require_admin(user: User) -> None:
    if not _is_admin(user):
        raise HTTPException(status_code=403, detail="Only Admin can manage BOQ Master Data")


def _can_view_all_quotations(user: User, perms: list[str]) -> bool:
    return _is_admin(user) or "all" in perms or has_perm(perms, "quotations.all")


def _can_access_quotation(q: Quotation, user: User, perms: list[str]) -> bool:
    if _can_view_all_quotations(user, perms):
        return True
    return q.author_id == user.id or q.reviewer_id == user.id


def _log_lead_activity(db: Session, lead_id: int, user: User, activity_type: str, content: str) -> None:
    db.add(LeadActivity(
        lead_id=lead_id,
        user_id=user.id,
        user_name=user.name,
        activity_type=activity_type,
        content=content,
    ))


_CANONICAL_ROOM_RANK = {r.upper(): idx for idx, r in enumerate(CANONICAL_ROOM_ORDER)}


def _ordered_rooms(rooms: list[str], saved_order: Optional[list[str]] = None) -> list[str]:
    unique: list[str] = []
    seen_upper: set[str] = set()
    for rm in rooms:
        clean = str(rm or "GENERAL").strip() or "GENERAL"
        up = clean.upper()
        if up not in seen_upper:
            seen_upper.add(up)
            unique.append(clean)

    saved_rank: dict[str, int] = {}
    if saved_order:
        for idx, rm in enumerate(saved_order):
            up = str(rm or "").strip().upper()
            if up and up not in saved_rank:
                saved_rank[up] = idx

    other_rank = _CANONICAL_ROOM_RANK.get("OTHER ITEMS", len(CANONICAL_ROOM_ORDER))

    def _sort_key(rm: str) -> tuple[int, int, str]:
        up = rm.upper()
        if up in saved_rank:
            return (0, saved_rank[up], up)
        if up == "OTHER ITEMS":
            return (2, other_rank, up)
        if up in _CANONICAL_ROOM_RANK:
            return (1, _CANONICAL_ROOM_RANK[up], up)
        return (1, other_rank - 1, up)

    return sorted(unique, key=_sort_key)


def _lock_unlocked_items(items_list: list[dict[str, Any]], user: User, locked_ts: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for raw in items_list:
        it = dict(raw)
        if not str(it.get("uid") or "").strip():
            it["uid"] = uuid4().hex[:12]
        if not it.get("rate_locked"):
            rate_val = float(it.get("rate") or 0)
            fixed_val = float(
                it.get("fixed_amount")
                if it.get("fixed_amount") is not None
                else (it.get("fixedAmount") or 0)
            )
            it["rate_locked"] = True
            it["rate_locked_at"] = locked_ts
            it["rate_locked_by_id"] = user.id
            it["rate_locked_by_name"] = user.name
            it["locked_rate"] = rate_val
            it["locked_fixed_amount"] = fixed_val
        out.append(it)
    return out


def _apply_live_master_rate(it: dict[str, Any], masters_by_id: dict[int, BoqMasterItem]) -> None:
    if it.get("is_custom") or it.get("isCustom"):
        return
    mid = it.get("master_item_id") if it.get("master_item_id") is not None else it.get("masterItemId")
    if not mid:
        return
    try:
        master = masters_by_id.get(int(mid))
    except (TypeError, ValueError):
        return
    if not master:
        return
    it["master_item_id"] = master.id
    ptype = str(it.get("pricing_type") or it.get("pricingType") or master.pricing_type or "Rate").strip()
    if ptype != "At Actual":
        it["rate"] = float(master.rate or 0.0)
        it["fixed_amount"] = float(master.fixed_amount or 0.0)
        it.pop("fixedAmount", None)


def _hydrate_template_items(template_items: list[dict[str, Any]], db: Session) -> list[dict[str, Any]]:
    masters = db.query(BoqMasterItem).filter(BoqMasterItem.is_active.is_(True)).all()
    by_key = {
        (m.item_name.strip().upper(), (m.item_type or "").strip().upper()): m
        for m in masters
    }
    hydrated: list[dict[str, Any]] = []
    for raw in template_items:
        it = dict(raw)
        it["uid"] = uuid4().hex[:12]
        key = (
            str(it.get("item") or "").strip().upper(),
            str(it.get("item_type") or it.get("itemType") or "").strip().upper(),
        )
        m = by_key.get(key)
        if m:
            it["master_item_id"] = m.id
            if (it.get("pricing_type") or m.pricing_type) != "At Actual":
                it["rate"] = float(m.rate or 0.0)
                it["fixed_amount"] = float(m.fixed_amount or 0.0)
        hydrated.append(it)
    room_seq = _ordered_rooms([str(x.get("room") or "GENERAL") for x in hydrated])
    room_idx = {r: i for i, r in enumerate(room_seq)}
    return sorted(hydrated, key=lambda x: room_idx.get(str(x.get("room") or "GENERAL").strip() or "GENERAL", 999))


def _recalculate_quotation(q: Quotation, items: Optional[list[dict[str, Any]]] = None) -> None:
    if items is not None:
        normalized: list[dict[str, Any]] = []
        for raw in items:
            it = dict(raw)
            it["uid"] = str(it.get("uid") or "").strip() or uuid4().hex[:12]
            ptype = str(it.get("pricing_type") or it.get("pricingType") or "Rate").strip() or "Rate"
            width = float(it.get("width") or 0)
            height = float(it.get("height") or 0)
            qty = float(it.get("qty") if it.get("qty") is not None else 1)
            rate = float(it.get("rate") or 0)
            fixed_amt = float(
                it.get("fixed_amount")
                if it.get("fixed_amount") is not None
                else (it.get("fixedAmount") or 0)
            )
            if ptype == "Fixed":
                if it.get("fixed_amount") is not None or it.get("fixedAmount") is not None:
                    amt = round(fixed_amt, 2)
                else:
                    amt = round(float(it.get("amount") or it.get("rate") or 0), 2)
                    if fixed_amt == 0 and amt > 0:
                        fixed_amt = amt
            elif ptype == "At Actual":
                amt = round(float(it.get("amount") or 0), 2)
            else:
                if width > 0 and height > 0:
                    qty = round(width * height, 2)
                amt = round(qty * rate, 2)
            it["pricing_type"] = ptype
            it["width"] = width
            it["height"] = height
            it["qty"] = qty
            it["rate"] = rate
            it["fixed_amount"] = fixed_amt
            it["amount"] = amt
            normalized.append(it)
        q.items_json = json.dumps(normalized)
        items_list = normalized
    else:
        items_list = json.loads(q.items_json or "[]")

    subtotal = round(sum(float(it.get("amount") or 0) for it in items_list), 2)
    designing_fee_pct = float(q.designing_fee_pct or 0.0)
    other_charges_pct = float(q.other_charges_pct or 0.0)
    designing_fee_amount = round(subtotal * designing_fee_pct / 100.0, 2)
    other_charges_amount = round(subtotal * other_charges_pct / 100.0, 2)
    final_before_discount = round(subtotal + designing_fee_amount + other_charges_amount, 2)

    discount_pct = float(q.discount_pct or 0.0)
    if discount_pct > 0:
        discount_val = round(final_before_discount * (discount_pct / 100.0), 2)
    else:
        discount_val = round(max(0.0, float(q.discount_amount or 0.0)), 2)
    q.discount_amount = discount_val

    taxable = max(0.0, round(final_before_discount - discount_val, 2))
    tax_pct = float(q.tax_pct if q.tax_pct is not None else 18.0)
    tax_amount = round(taxable * tax_pct / 100.0, 2)
    total_amount = round(taxable + tax_amount, 2)

    q.subtotal = subtotal
    q.designing_fee_amount = designing_fee_amount
    q.other_charges_amount = other_charges_amount
    q.tax_amount = tax_amount
    q.total_amount = total_amount

    slabs = json.loads(q.payment_slabs_json or "[]")
    if q.pricing_mode == "estimate" and not slabs:
        slabs = [dict(s) for s in DEFAULT_PAYMENT_SLABS]
    if slabs:
        for s in slabs:
            s["amount"] = round(total_amount * float(s.get("pct") or 0) / 100.0, 2)
        q.payment_slabs_json = json.dumps(slabs)


def _quotation_dict(q: Quotation, users_map: dict[int, str]) -> dict[str, Any]:
    subtotal = float(q.subtotal or 0.0)
    df_amt = float(q.designing_fee_amount or 0.0)
    oc_amt = float(q.other_charges_amount or 0.0)
    items_list = json.loads(q.items_json or "[]")
    saved_order = json.loads(q.room_order_json or "[]")
    if not isinstance(saved_order, list):
        saved_order = []
    if saved_order:
        room_order = [str(r).strip() for r in saved_order if str(r).strip()]
    else:
        room_order = _ordered_rooms([str(it.get("room") or "GENERAL").strip() or "GENERAL" for it in items_list])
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
        "version": q.version or 1,
        "parentQuotationId": q.parent_quotation_id,
        "isStarred": bool(q.is_starred),
        "pricingMode": q.pricing_mode or "legacy",
        "pricesLocked": True if q.prices_locked is None else bool(q.prices_locked),
        "pricesLockedAt": q.prices_locked_at or "",
        "pricesLockedById": q.prices_locked_by_id,
        "pricesLockedByName": q.prices_locked_by_name or "",
        "roomOrder": room_order,
        "items": items_list,
        "subtotal": subtotal,
        "designingFeePct": float(q.designing_fee_pct or 0.0),
        "designingFeeAmount": df_amt,
        "otherChargesPct": float(q.other_charges_pct or 0.0),
        "otherChargesAmount": oc_amt,
        "finalBeforeDiscount": round(subtotal + df_amt + oc_amt, 2),
        "discountPct": float(q.discount_pct or 0.0),
        "discountAmount": float(q.discount_amount or 0.0),
        "taxPct": float(q.tax_pct if q.tax_pct is not None else 18.0),
        "taxAmount": float(q.tax_amount or 0.0),
        "totalAmount": float(q.total_amount or 0.0),
        "clientDetails": json.loads(q.client_details_json or "{}"),
        "companyDetails": DEFAULT_COMPANY_DETAILS,
        "materialSpecs": json.loads(q.material_specs_json or "[]"),
        "paymentSlabs": json.loads(q.payment_slabs_json or "[]"),
        "termsText": q.terms_text or "",
        "contractProjectId": q.contract_project_id,
        "stageChangedAt": q.stage_changed_at.isoformat() if q.stage_changed_at else "",
        "validUntil": q.valid_until or "",
        "notes": q.notes or "",
        "createdAt": q.created_at.strftime("%Y-%m-%d") if q.created_at else "",
        "updatedAt": q.updated_at.strftime("%Y-%m-%d") if q.updated_at else "",
    }


def _boq_master_dict(item: BoqMasterItem) -> dict[str, Any]:
    return {
        "id": item.id,
        "itemName": item.item_name,
        "itemType": item.item_type,
        "specification": item.specification,
        "defaultQty": item.default_qty,
        "pricingType": item.pricing_type,
        "rate": item.rate,
        "fixedAmount": item.fixed_amount,
        "isActive": bool(item.is_active),
        "createdById": item.created_by_id,
        "createdAt": item.created_at.strftime("%Y-%m-%d") if item.created_at else "",
    }


def _boq_request_dict(req: BoqMasterRequest) -> dict[str, Any]:
    return {
        "id": req.id,
        "quotationId": req.quotation_id,
        "itemName": req.item_name,
        "itemType": req.item_type,
        "specification": req.specification,
        "defaultQty": req.default_qty,
        "pricingType": req.pricing_type,
        "rate": req.rate,
        "fixedAmount": req.fixed_amount,
        "reason": req.reason,
        "requestedById": req.requested_by_id,
        "requestedByName": req.requested_by_name,
        "status": req.status,
        "reviewedById": req.reviewed_by_id,
        "reviewedByName": req.reviewed_by_name,
        "reviewNote": req.review_note,
        "createdAt": req.created_at.strftime("%Y-%m-%d") if req.created_at else "",
        "reviewedAt": req.reviewed_at.strftime("%Y-%m-%d") if req.reviewed_at else "",
    }


@router.get("/quotation/approval-settings/getAllUsers")
def quotation_users(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [{"id": u.id, "name": u.name, "roleName": u.role_name} for u in db.query(User).filter_by(is_active=True).all()]


@router.get("/quotation/approval-settings/isReviewer")
def is_reviewer(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    perms = get_user_permissions(db, user)
    return {"isReviewer": _is_admin(user) or has_perm(perms, "quotations.approve")}


@router.get("/quotation/summary/{period}")
def quotation_summary(
    period: str,
    author_id: Optional[int] = None,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = _utcnow()
    p_upper = (period or "THREE_MONTHS").strip().upper()
    if p_upper == "THIS_MONTH":
        start_dt = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    elif p_upper in {"ONE_MONTH", "1M"}:
        start_dt = now - timedelta(days=30)
    elif p_upper in {"SIX_MONTHS", "6M"}:
        start_dt = now - timedelta(days=180)
    else:
        start_dt = now - timedelta(days=90)
    end_dt = now

    if from_date:
        try:
            start_dt = datetime.fromisoformat(from_date[:10]).replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    if to_date:
        try:
            end_dt = datetime.fromisoformat(to_date[:10]).replace(hour=23, minute=59, second=59, tzinfo=timezone.utc)
        except ValueError:
            pass

    perms = get_user_permissions(db, user)
    query = db.query(Quotation)
    if not _can_view_all_quotations(user, perms):
        query = query.filter((Quotation.author_id == user.id) | (Quotation.reviewer_id == user.id))
    if author_id is not None:
        query = query.filter(Quotation.author_id == author_id)

    all_visible = query.all()
    quotes = [
        q for q in all_visible
        if (dt := _as_utc(q.created_at) or now) >= start_dt and dt <= end_dt
    ]

    total = len(quotes)
    converted = sum(1 for q in quotes if q.status in {"Accepted By Client", "Contract Created"})
    discarded = sum(1 for q in quotes if q.status in {"Discarded", "Rejected By Client"})
    yet = max(0, total - converted - discarded)

    stage_defs = [
        ("Draft Quotation", {"Created", "Draft Quote"}),
        ("Internal Approval", {"In Review", "Internally Approved", "Approved Internally"}),
        ("Under Negotiation", {"Under Negotiation", "Sent", "Shared"}),
        ("Client", {"Accepted By Client", "Rejected By Client"}),
        ("Finance Contract Creation", {"Contract Created"}),
    ]
    pipeline = []
    for stage_label, status_set in stage_defs:
        matched = [q for q in quotes if q.status in status_set]
        days_list = []
        for q in matched:
            c_dt = _as_utc(q.created_at) or now
            s_dt = _as_utc(q.stage_changed_at or q.updated_at or q.created_at) or now
            days_list.append(max(0.0, (s_dt - c_dt).total_seconds() / 86400.0))
        avg_days = round(sum(days_list) / len(days_list), 1) if days_list else 0.0
        accepted_cnt = sum(1 for q in matched if q.status == "Accepted By Client")
        rejected_cnt = sum(1 for q in matched if q.status == "Rejected By Client")
        pipeline.append({
            "stage": stage_label,
            "count": len(matched),
            "avgDays": avg_days,
            "totalValue": round(sum(float(q.total_amount or 0) for q in matched), 2),
            "acceptedCount": accepted_cnt,
            "rejectedCount": rejected_cnt,
        })

    small_qs = [q for q in quotes if float(q.total_amount or 0) < 500000]
    med_qs = [q for q in quotes if 500000 <= float(q.total_amount or 0) <= 1500000]
    large_qs = [q for q in quotes if float(q.total_amount or 0) > 1500000]

    def _age_bucket(q: Quotation) -> str:
        ref_dt = _as_utc(q.stage_changed_at or q.created_at) or now
        days = max(0, (now - ref_dt).days)
        if days < 30:
            return "onTrack"
        if days <= 90:
            return "needAttention"
        return "atRisk"

    rev_groups = [
        ("Created Quotations", {"Created", "Draft Quote"}),
        ("Internal Approval", {"In Review", "Internally Approved", "Approved Internally"}),
        ("Under Negotiation", {"Under Negotiation", "Sent", "Shared"}),
    ]
    rev_rows = []
    bucket_totals = {"onTrack": 0, "needAttention": 0, "atRisk": 0}
    bucket_values = {"onTrack": 0.0, "needAttention": 0.0, "atRisk": 0.0}
    for label, st_set in rev_groups:
        row_counts = {"onTrack": 0, "needAttention": 0, "atRisk": 0}
        row_vals = {"onTrack": 0.0, "needAttention": 0.0, "atRisk": 0.0}
        for q in quotes:
            if q.status in st_set:
                b = _age_bucket(q)
                val = float(q.total_amount or 0)
                row_counts[b] += 1
                row_vals[b] = round(row_vals[b] + val, 2)
                bucket_totals[b] += 1
                bucket_values[b] = round(bucket_values[b] + val, 2)
        rev_rows.append({
            "stage": label,
            "onTrack": row_counts["onTrack"],
            "needAttention": row_counts["needAttention"],
            "atRisk": row_counts["atRisk"],
            "onTrackValue": row_vals["onTrack"],
            "needAttentionValue": row_vals["needAttention"],
            "atRiskValue": row_vals["atRisk"],
        })

    users_list = db.query(User).filter_by(is_active=True).order_by(User.name.asc()).all()
    return {
        "dateRange": {
            "from": start_dt.strftime("%Y-%m-%d"),
            "to": end_dt.strftime("%Y-%m-%d"),
            "period": p_upper,
        },
        "authors": [{"id": u.id, "name": u.name, "roleName": u.role_name} for u in users_list],
        "quotationPerformanceSummary": {
            "totalCreated": total,
            "quotesConverted": converted,
            "yetToConvert": yet,
            "discarded": discarded,
            "totalValue": round(sum(float(q.total_amount or 0) for q in quotes), 2),
        },
        "quotationPipelineSummary": pipeline,
        "quotationValueDistribution": {
            "small": len(small_qs),
            "medium": len(med_qs),
            "large": len(large_qs),
            "totalCount": total,
            "buckets": [
                {"bucket": "Small (<5L)", "label": "Small", "count": len(small_qs), "value": round(sum(float(q.total_amount or 0) for q in small_qs), 2)},
                {"bucket": "Medium (5L-15L)", "label": "Medium", "count": len(med_qs), "value": round(sum(float(q.total_amount or 0) for q in med_qs), 2)},
                {"bucket": "Large (>15L)", "label": "Large", "count": len(large_qs), "value": round(sum(float(q.total_amount or 0) for q in large_qs), 2)},
            ],
        },
        "revenueAnalysis": {
            "buckets": {
                "onTrack": {"label": "On Track (<1m)", "count": bucket_totals["onTrack"], "value": bucket_values["onTrack"]},
                "needAttention": {"label": "Need Attention (1-3m)", "count": bucket_totals["needAttention"], "value": bucket_values["needAttention"]},
                "atRisk": {"label": "At Risk (>3m)", "count": bucket_totals["atRisk"], "value": bucket_values["atRisk"]},
            },
            "rows": rev_rows,
        },
    }


@router.get("/quotations")
def list_quotations(
    source_type: Optional[str] = None,
    source_id: Optional[int] = None,
    status: Optional[str] = None,
    author_id: Optional[int] = None,
    starred: Optional[bool] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    perms = get_user_permissions(db, user)
    q = db.query(Quotation)
    if not _can_view_all_quotations(user, perms):
        q = q.filter((Quotation.author_id == user.id) | (Quotation.reviewer_id == user.id))
    if source_type:
        q = q.filter(Quotation.source_type == source_type)
    if source_id is not None:
        q = q.filter(Quotation.source_id == source_id)
    if status:
        q = q.filter(Quotation.status == status)
    if author_id is not None:
        q = q.filter(Quotation.author_id == author_id)
    if starred is not None:
        q = q.filter(Quotation.is_starred == starred)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [_quotation_dict(item, users_map) for item in q.order_by(Quotation.id.desc()).all()]


@router.get("/quotations/{qid}")
def get_quotation(qid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    perms = get_user_permissions(db, user)
    if not _can_access_quotation(q, user, perms):
        raise HTTPException(status_code=403, detail="Not permitted to view this quotation")
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _quotation_dict(q, users_map)


class QuotationCreate(BaseModel):
    name: str
    quotation_type: str = "Regular"
    source_type: str = "Leads"
    source_id: Optional[int] = None
    source_name: str = ""
    reference_number: Optional[str] = None
    pricing_mode: str = "legacy"
    prices_locked: Optional[bool] = None
    is_starred: bool = False
    items: list[dict[str, Any]] = []
    room_order: Optional[list[str]] = None
    template: Optional[str] = None
    designing_fee_pct: Optional[float] = None
    other_charges_pct: Optional[float] = None
    discount_pct: float = 0.0
    discount_amount: float = 0.0
    tax_pct: Optional[float] = None
    client_details: Optional[dict[str, Any]] = None
    material_specs: Optional[list[str]] = None
    payment_slabs: Optional[list[dict[str, Any]]] = None
    terms_text: Optional[str] = None
    reviewer_id: Optional[int] = 1
    valid_until: str = ""
    notes: str = ""


@router.post("/quotations")
def create_quotation(body: QuotationCreate, user: User = Depends(require_perm("quotations.add_edit")), db: Session = Depends(get_db)):
    ref = (body.reference_number or "").strip() or f"MAK1-{_utcnow().strftime('%Y%m%d-%H%M%S')}"
    if db.query(Quotation).filter(Quotation.reference_number == ref).first():
        raise HTTPException(status_code=409, detail="Quotation reference number already exists")

    mode = (body.pricing_mode or "legacy").strip().lower()
    is_estimate = mode == "estimate"

    tpl_key = (body.template or "").strip().upper()
    used_template = not body.items and tpl_key in {"2BHK", "3BHK"}
    if used_template:
        raw_tpl = STANDARD_2BHK_TEMPLATE_ITEMS if tpl_key == "2BHK" else STANDARD_3BHK_TEMPLATE_ITEMS
        items = _hydrate_template_items(raw_tpl, db)
    else:
        items = body.items or (
            [] if is_estimate else [{"room": "Living Room", "item": "TV Unit & Veneer Wall Panelling", "unit": "Sq.Ft", "qty": 45, "rate": 1800, "amount": 81000}]
        )
    if body.room_order:
        room_order_list = [str(r).strip() for r in body.room_order if str(r).strip()]
    elif used_template:
        room_order_list = _ordered_rooms([str(it.get("room") or "GENERAL") for it in items])
    else:
        room_order_list = []
    designing_fee_pct = (5.0 if is_estimate else 0.0) if body.designing_fee_pct is None else float(body.designing_fee_pct)
    other_charges_pct = (9.0 if is_estimate else 0.0) if body.other_charges_pct is None else float(body.other_charges_pct)
    tax_pct = (0.0 if is_estimate else 18.0) if body.tax_pct is None else float(body.tax_pct)
    prices_locked = (not is_estimate) if body.prices_locked is None else bool(body.prices_locked)

    source_name = body.source_name
    client_details = dict(body.client_details or {})
    lead_obj = None
    if body.source_type == "Leads" and body.source_id:
        lead_obj = db.get(Lead, body.source_id)
        if lead_obj:
            if not source_name:
                source_name = lead_obj.client_name
            if is_estimate and not client_details:
                client_details = {
                    "name": lead_obj.client_name,
                    "address": ", ".join(filter(None, [lead_obj.city, lead_obj.state])),
                    "phone": lead_obj.phone,
                    "propertyType": lead_obj.project_type,
                    "estimateDate": _utcnow().strftime("%Y-%m-%d"),
                    "estimateBy": user.name,
                }

    specs = body.material_specs if body.material_specs is not None else (list(DEFAULT_MATERIAL_SPECS) if is_estimate else [])
    slabs = body.payment_slabs if body.payment_slabs is not None else ([dict(s) for s in DEFAULT_PAYMENT_SLABS] if is_estimate else [])
    terms = body.terms_text if body.terms_text is not None else (DEFAULT_TERMS_TEXT if is_estimate else "")

    q = Quotation(
        reference_number=ref,
        name=body.name,
        quotation_type=body.quotation_type,
        source_type=body.source_type,
        source_id=body.source_id,
        source_name=source_name,
        author_id=user.id,
        reviewer_id=body.reviewer_id or 1,
        version=1,
        is_starred=body.is_starred,
        pricing_mode="estimate" if is_estimate else "legacy",
        prices_locked=prices_locked,
        room_order_json=json.dumps(room_order_list),
        designing_fee_pct=designing_fee_pct,
        other_charges_pct=other_charges_pct,
        discount_pct=float(body.discount_pct or 0.0),
        discount_amount=float(body.discount_amount or 0.0),
        tax_pct=tax_pct,
        client_details_json=json.dumps(client_details),
        material_specs_json=json.dumps(specs),
        payment_slabs_json=json.dumps(slabs),
        terms_text=terms,
        stage_changed_at=_utcnow(),
        valid_until=body.valid_until,
        notes=body.notes,
    )
    _recalculate_quotation(q, items)
    if prices_locked:
        locked_ts = _utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
        q.prices_locked_at = locked_ts
        q.prices_locked_by_id = user.id
        q.prices_locked_by_name = user.name
        q.items_json = json.dumps(_lock_unlocked_items(json.loads(q.items_json or "[]"), user, locked_ts))
    db.add(q)
    db.flush()
    if lead_obj:
        _log_lead_activity(db, lead_obj.id, user, "quotation", f"Created quotation {q.reference_number}: {q.name}")
    db.commit()
    db.refresh(q)
    dispatch_webhooks(db, "quotation.created", {"id": q.id, "referenceNumber": q.reference_number, "totalAmount": q.total_amount})
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _quotation_dict(q, users_map)


class QuotationPatch(BaseModel):
    name: Optional[str] = None
    quotation_type: Optional[str] = None
    status: Optional[str] = None
    is_starred: Optional[bool] = None
    prices_locked: Optional[bool] = None
    pricing_mode: Optional[str] = None
    items: Optional[list[dict[str, Any]]] = None
    room_order: Optional[list[str]] = None
    designing_fee_pct: Optional[float] = None
    other_charges_pct: Optional[float] = None
    discount_pct: Optional[float] = None
    discount_amount: Optional[float] = None
    tax_pct: Optional[float] = None
    client_details: Optional[dict[str, Any]] = None
    material_specs: Optional[list[str]] = None
    payment_slabs: Optional[list[dict[str, Any]]] = None
    terms_text: Optional[str] = None
    reviewer_id: Optional[int] = None
    valid_until: Optional[str] = None
    notes: Optional[str] = None


@router.patch("/quotations/{qid}")
def update_quotation(qid: int, body: QuotationPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")

    perms = get_user_permissions(db, user)
    if not (_is_admin(user) or has_perm(perms, "quotations.add_edit") or has_perm(perms, "quotations.approve")):
        raise HTTPException(status_code=403, detail="Missing permission: quotations.add_edit")
    if not _can_access_quotation(q, user, perms):
        raise HTTPException(status_code=403, detail="Not permitted to update this quotation")

    if body.status in {"Internally Approved", "Approved Internally"} and not (_is_admin(user) or has_perm(perms, "quotations.approve")):
        raise HTTPException(status_code=403, detail="Missing permission: quotations.approve")

    if body.name is not None:
        q.name = body.name
    if body.quotation_type is not None:
        q.quotation_type = body.quotation_type
    if body.is_starred is not None:
        q.is_starred = body.is_starred
    if body.room_order is not None:
        q.room_order_json = json.dumps([str(r).strip() for r in body.room_order if str(r).strip()])
    if body.pricing_mode is not None:
        q.pricing_mode = "estimate" if body.pricing_mode.strip().lower() == "estimate" else "legacy"
    if body.designing_fee_pct is not None:
        q.designing_fee_pct = float(body.designing_fee_pct)
    if body.other_charges_pct is not None:
        q.other_charges_pct = float(body.other_charges_pct)
    if body.discount_pct is not None:
        q.discount_pct = float(body.discount_pct)
        if q.discount_pct == 0 and body.discount_amount is None:
            q.discount_amount = 0.0
    if body.discount_amount is not None:
        q.discount_amount = float(body.discount_amount)
    if body.tax_pct is not None:
        q.tax_pct = float(body.tax_pct)
    if body.client_details is not None:
        q.client_details_json = json.dumps(body.client_details)
    if body.material_specs is not None:
        q.material_specs_json = json.dumps(body.material_specs)
    if body.payment_slabs is not None:
        q.payment_slabs_json = json.dumps(body.payment_slabs)
    if body.terms_text is not None:
        q.terms_text = body.terms_text
    if body.reviewer_id is not None:
        q.reviewer_id = body.reviewer_id
    if body.valid_until is not None:
        q.valid_until = body.valid_until
    if body.notes is not None:
        q.notes = body.notes

    processed_items: Optional[list[dict[str, Any]]] = None
    if body.items is not None:
        prev_items = json.loads(q.items_json or "[]")
        prev_by_uid = {str(it.get("uid")).strip(): it for it in prev_items if str(it.get("uid") or "").strip()}
        legacy_locked_queues: dict[tuple[Any, str, str], list[dict[str, Any]]] = {}
        for pit in prev_items:
            if not str(pit.get("uid") or "").strip() and pit.get("rate_locked"):
                k = (
                    pit.get("master_item_id") if pit.get("master_item_id") is not None else pit.get("masterItemId"),
                    str(pit.get("item") or "").strip().upper(),
                    str(pit.get("item_type") or pit.get("itemType") or "").strip().upper(),
                )
                legacy_locked_queues.setdefault(k, []).append(pit)

        masters_by_id = {m.id: m for m in db.query(BoqMasterItem).all()}
        processed_items = []
        for raw in body.items:
            it = dict(raw)
            uid = str(it.get("uid") or "").strip()
            prev = prev_by_uid.get(uid) if uid else None
            if prev is None:
                mid_val = it.get("master_item_id") if it.get("master_item_id") is not None else it.get("masterItemId")
                k = (
                    mid_val,
                    str(it.get("item") or "").strip().upper(),
                    str(it.get("item_type") or it.get("itemType") or "").strip().upper(),
                )
                queue = legacy_locked_queues.get(k)
                if queue:
                    prev = queue.pop(0)
            if not uid:
                uid = str(prev.get("uid") or "").strip() if prev and prev.get("uid") else uuid4().hex[:12]
            it["uid"] = uid

            if prev is not None and prev.get("rate_locked"):
                locked_rate = float(prev.get("locked_rate") if prev.get("locked_rate") is not None else (prev.get("rate") or 0))
                locked_fixed = float(prev.get("locked_fixed_amount") if prev.get("locked_fixed_amount") is not None else (prev.get("fixed_amount") or 0))
                it["rate"] = locked_rate
                it["fixed_amount"] = locked_fixed
                it.pop("fixedAmount", None)
                if str(it.get("pricing_type") or it.get("pricingType") or "Rate").strip() == "Fixed":
                    it["amount"] = locked_fixed
                it["rate_locked"] = True
                it["rate_locked_at"] = prev.get("rate_locked_at") or q.prices_locked_at or ""
                it["rate_locked_by_id"] = prev.get("rate_locked_by_id") if prev.get("rate_locked_by_id") is not None else q.prices_locked_by_id
                it["rate_locked_by_name"] = prev.get("rate_locked_by_name") or q.prices_locked_by_name or ""
                it["locked_rate"] = locked_rate
                it["locked_fixed_amount"] = locked_fixed
            else:
                it["rate_locked"] = False
                for lk in ("rate_locked_at", "rate_locked_by_id", "rate_locked_by_name", "locked_rate", "locked_fixed_amount"):
                    it.pop(lk, None)
                if prev is None:
                    _apply_live_master_rate(it, masters_by_id)
            processed_items.append(it)

    recalc_fields = (
        body.items is not None
        or body.pricing_mode is not None
        or body.designing_fee_pct is not None
        or body.other_charges_pct is not None
        or body.discount_pct is not None
        or body.discount_amount is not None
        or body.tax_pct is not None
        or body.payment_slabs is not None
    )
    if recalc_fields:
        _recalculate_quotation(q, processed_items)

    if body.prices_locked is True:
        now_iso = _utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
        q.prices_locked = True
        if not q.prices_locked_at:
            q.prices_locked_at = now_iso
            q.prices_locked_by_id = user.id
            q.prices_locked_by_name = user.name
        q.items_json = json.dumps(_lock_unlocked_items(json.loads(q.items_json or "[]"), user, now_iso))
    elif body.prices_locked is False:
        # Unlock quote metadata only; previously rate_locked items remain permanently locked
        q.prices_locked = False

    if body.status is not None and body.status != q.status:
        old_status = q.status
        q.status = body.status
        q.stage_changed_at = _utcnow()
        if body.status == "In Review" and q.reviewer_id:
            db.add(Notification(
                category="User",
                title="Quotation Review Requested",
                body=f"{user.name} submitted {q.reference_number} ({q.name}) for internal approval.",
                link=f"/quotations/{q.id}",
                is_read=False,
            ))
        if q.source_type == "Leads" and q.source_id:
            lead = db.get(Lead, q.source_id)
            if lead:
                _log_lead_activity(
                    db, lead.id, user, "quotation",
                    f"Quotation {q.reference_number} status changed from {old_status} to {q.status}",
                )
                if q.status in {"Accepted By Client", "Contract Created"} and (not lead.lead_value or lead.lead_value < q.total_amount):
                    lead.lead_value = q.total_amount

    db.commit()
    db.refresh(q)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _quotation_dict(q, users_map)


@router.post("/quotations/{qid}/clone-version")
def clone_quotation_version(qid: int, user: User = Depends(require_perm("quotations.add_edit")), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    perms = get_user_permissions(db, user)
    if not _can_access_quotation(q, user, perms):
        raise HTTPException(status_code=403, detail="Not permitted to clone this quotation")

    root_id = q.parent_quotation_id or q.id
    siblings = db.query(Quotation).filter((Quotation.id == root_id) | (Quotation.parent_quotation_id == root_id)).all()
    next_ver = max((s.version or 1) for s in siblings) + 1
    base_ref = re.sub(r"-V\d+$", "", q.reference_number)
    new_ref = f"{base_ref}-V{next_ver}"
    suffix = 1
    while db.query(Quotation).filter(Quotation.reference_number == new_ref).first():
        new_ref = f"{base_ref}-V{next_ver}-{suffix}"
        suffix += 1

    cloned = Quotation(
        reference_number=new_ref,
        name=re.sub(r"\s+v\d+$", "", q.name, flags=re.I) + f" v{next_ver}",
        quotation_type=q.quotation_type,
        source_type=q.source_type,
        source_id=q.source_id,
        source_name=q.source_name,
        status="Created",
        author_id=user.id,
        reviewer_id=q.reviewer_id,
        version=next_ver,
        parent_quotation_id=root_id,
        is_starred=False,
        pricing_mode=q.pricing_mode,
        prices_locked=False if q.pricing_mode == "estimate" else bool(q.prices_locked),
        prices_locked_at=q.prices_locked_at or "",
        prices_locked_by_id=q.prices_locked_by_id,
        prices_locked_by_name=q.prices_locked_by_name or "",
        room_order_json=q.room_order_json or "[]",
        items_json=q.items_json,
        subtotal=q.subtotal,
        designing_fee_pct=q.designing_fee_pct,
        designing_fee_amount=q.designing_fee_amount,
        other_charges_pct=q.other_charges_pct,
        other_charges_amount=q.other_charges_amount,
        discount_pct=q.discount_pct,
        discount_amount=q.discount_amount,
        tax_pct=q.tax_pct,
        tax_amount=q.tax_amount,
        total_amount=q.total_amount,
        client_details_json=q.client_details_json,
        material_specs_json=q.material_specs_json,
        payment_slabs_json=q.payment_slabs_json,
        terms_text=q.terms_text,
        contract_project_id=None,
        stage_changed_at=_utcnow(),
        valid_until=q.valid_until,
        notes=q.notes,
    )
    db.add(cloned)
    db.flush()
    if cloned.source_type == "Leads" and cloned.source_id:
        _log_lead_activity(db, cloned.source_id, user, "quotation", f"Cloned quotation {q.reference_number} as {cloned.reference_number} (v{next_ver})")
    db.commit()
    db.refresh(cloned)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _quotation_dict(cloned, users_map)


@router.post("/quotations/{qid}/share")
def share_quotation(qid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    perms = get_user_permissions(db, user)
    if not (_is_admin(user) or has_perm(perms, "quotations.add_edit") or has_perm(perms, "quotations.approve")):
        raise HTTPException(status_code=403, detail="Missing permission to share quotation")
    if not _can_access_quotation(q, user, perms):
        raise HTTPException(status_code=403, detail="Not permitted to share this quotation")

    now_iso = _utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    q.prices_locked = True
    if not q.prices_locked_at:
        q.prices_locked_at = now_iso
        q.prices_locked_by_id = user.id
        q.prices_locked_by_name = user.name
    q.items_json = json.dumps(_lock_unlocked_items(json.loads(q.items_json or "[]"), user, now_iso))
    if q.status in {"Created", "Draft Quote", "Internally Approved", "Approved Internally"}:
        q.status = "Under Negotiation"
        q.stage_changed_at = _utcnow()
    if q.source_type == "Leads" and q.source_id:
        _log_lead_activity(db, q.source_id, user, "quotation", f"Shared quotation {q.reference_number} with client (prices locked)")
    db.add(Notification(
        category="Client",
        title="Quotation Shared with Client",
        body=f"{q.reference_number} ({q.name}) marked Under Negotiation.",
        link=f"/quotations/{q.id}",
        is_read=False,
    ))
    db.commit()
    db.refresh(q)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _quotation_dict(q, users_map)


@router.post("/quotations/{qid}/create-contract")
def create_contract_from_quotation(qid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    perms = get_user_permissions(db, user)
    if not (_is_admin(user) or has_perm(perms, "quotations.add_edit") or has_perm(perms, "quotations.approve")):
        raise HTTPException(status_code=403, detail="Missing permission to create contract")

    now = _utcnow()
    today = now.strftime("%Y-%m-%d")
    client_details = json.loads(q.client_details_json or "{}")

    proj: Optional[Project] = None
    if q.contract_project_id:
        proj = db.get(Project, q.contract_project_id)
    if not proj and q.source_type == "Projects" and q.source_id:
        proj = db.get(Project, q.source_id)

    lead_obj: Optional[Lead] = None
    if q.source_type == "Leads" and q.source_id:
        lead_obj = db.get(Lead, q.source_id)
        if lead_obj and not proj:
            proj = db.query(Project).filter_by(lead_id=lead_obj.id).first()
            if not proj:
                proj = Project(
                    lead_id=lead_obj.id,
                    client_name=lead_obj.client_name,
                    phone=lead_obj.phone,
                    email=lead_obj.email,
                    role=lead_obj.role,
                    project_name=lead_obj.project_name or q.name,
                    stage="Planning",
                    project_owner_id=lead_obj.assigned_to_id or q.author_id or user.id,
                    assigned_to_ids_json=json.dumps([lead_obj.assigned_to_id or q.author_id or user.id]),
                    sales_owner_id=lead_obj.sales_owner_id or q.author_id or user.id,
                    budget=str(int(round(q.total_amount or 0))),
                    scope=lead_obj.scope,
                    project_type=lead_obj.project_type,
                    tentative_start_date=lead_obj.tentative_start_date,
                    promotion_date=today,
                    financial_year=lead_obj.financial_year,
                    description=lead_obj.description,
                    source=lead_obj.source,
                    tags_json=lead_obj.tags_json,
                    project_value=float(q.total_amount or 0),
                    city=lead_obj.city,
                    state=lead_obj.state,
                    latest_remark=f"Contract created from Quotation {q.reference_number}",
                )
                db.add(proj)
                db.flush()
            else:
                if not proj.project_value or proj.project_value < q.total_amount:
                    proj.project_value = float(q.total_amount or 0)
                    proj.budget = str(int(round(q.total_amount or 0)))

        if lead_obj:
            old_lead_status = lead_obj.status
            lead_obj.status = "Converted"
            lead_obj.is_prospect = True
            if not lead_obj.lead_value or lead_obj.lead_value < q.total_amount:
                lead_obj.lead_value = float(q.total_amount or 0)
            if old_lead_status != "Converted":
                _log_lead_activity(db, lead_obj.id, user, "status", f"Status changed from {old_lead_status} to Converted")
            _log_lead_activity(db, lead_obj.id, user, "promotion", f"Contract created from Quotation {q.reference_number} -> Project: {proj.project_name}")

    if not proj:
        proj = Project(
            client_name=client_details.get("name") or q.source_name or q.name,
            phone=client_details.get("phone") or "",
            project_name=q.name,
            stage="Planning",
            project_owner_id=q.author_id or user.id,
            assigned_to_ids_json=json.dumps([q.author_id or user.id]),
            sales_owner_id=q.author_id or user.id,
            budget=str(int(round(q.total_amount or 0))),
            project_type=client_details.get("propertyType") or "Residential",
            promotion_date=today,
            project_value=float(q.total_amount or 0),
            latest_remark=f"Contract created from Quotation {q.reference_number}",
        )
        db.add(proj)
        db.flush()

    slabs = json.loads(q.payment_slabs_json or "[]")
    if not slabs:
        slabs = [
            {**s, "amount": round(float(q.total_amount or 0) * float(s["pct"]) / 100.0, 2)}
            for s in DEFAULT_PAYMENT_SLABS
        ]

    # Replace previous pending quotation-generated slabs for idempotency
    db.query(ProjectPayment).filter(
        ProjectPayment.project_id == proj.id,
        ProjectPayment.tx_type == "Receivable",
        ProjectPayment.status == "Pending",
        ProjectPayment.reference_no == q.reference_number,
    ).delete(synchronize_session=False)

    created_count = 0
    for idx, slab in enumerate(slabs):
        pct = float(slab.get("pct") or 0)
        amt = float(slab.get("amount") if slab.get("amount") is not None else round(float(q.total_amount or 0) * pct / 100.0, 2))
        label = slab.get("label") or f"Slab {idx + 1}"
        desc = slab.get("description") or ""
        db.add(ProjectPayment(
            project_id=proj.id,
            tx_type="Receivable",
            party_name=proj.client_name,
            amount=round(amt, 2),
            due_date=(now + timedelta(days=idx * 15)).strftime("%Y-%m-%d"),
            status="Pending",
            mode="Bank Transfer",
            reference_no=q.reference_number,
            notes=f"{label} ({pct}%) — Quotation {q.reference_number}: {desc}".strip(),
        ))
        created_count += 1

    q.status = "Contract Created"
    q.contract_project_id = proj.id
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    q.prices_locked = True
    if not q.prices_locked_at:
        q.prices_locked_at = now_iso
        q.prices_locked_by_id = user.id
        q.prices_locked_by_name = user.name
    q.items_json = json.dumps(_lock_unlocked_items(json.loads(q.items_json or "[]"), user, q.prices_locked_at or now_iso))
    q.stage_changed_at = now
    db.add(Notification(
        category="Client",
        title="Contract Created",
        body=f"Quotation {q.reference_number} converted to Project '{proj.project_name}' with {created_count} payment slabs.",
        link=f"/projects/{proj.id}",
        is_read=False,
    ))
    db.commit()
    db.refresh(q)
    dispatch_webhooks(db, "quotation.contract_created", {"quotationId": q.id, "projectId": proj.id, "createdPaymentsCount": created_count})
    users_map = {u.id: u.name for u in db.query(User).all()}
    return {
        "quotation": _quotation_dict(q, users_map),
        "projectId": proj.id,
        "createdPaymentsCount": created_count,
    }


@router.get("/quotations/{qid}/export")
def export_quotation_xlsx(qid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    perms = get_user_permissions(db, user)
    if not _can_access_quotation(q, user, perms):
        raise HTTPException(status_code=403, detail="Not permitted to export this quotation")

    wb = Workbook()
    ws = wb.active
    ws.title = "Estimate"

    title_font = Font(bold=True, size=13, color="1E293B")
    header_font = Font(bold=True, size=10, color="FFFFFF")
    section_font = Font(bold=True, size=10, color="1E293B")
    bold_font = Font(bold=True, size=10)
    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    room_fill = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
    total_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")

    # Company Details
    ws.append([DEFAULT_COMPANY_DETAILS["companyName"], "", "", "", "", "", "Ref:", q.reference_number])
    ws["A1"].font = title_font
    ws.append([DEFAULT_COMPANY_DETAILS["address"], "", "", "", "", "", "Version:", f"v{q.version or 1}"])
    ws.append([f"Contact: {DEFAULT_COMPANY_DETAILS['contact']} | Email: {DEFAULT_COMPANY_DETAILS['email']}", "", "", "", "", "", "Status:", q.status])
    ws.append([f"Website: {DEFAULT_COMPANY_DETAILS['website']} | GSTIN: {DEFAULT_COMPANY_DETAILS['gstin']}"])
    ws.append([])

    # Client Details
    cd = json.loads(q.client_details_json or "{}")
    ws.append(["CLIENT DETAILS", "", "", "", "ESTIMATE DETAILS"])
    ws.cell(row=ws.max_row, column=1).font = section_font
    ws.cell(row=ws.max_row, column=5).font = section_font
    ws.append(["Client Name", cd.get("name") or q.source_name or "", "", "", "Quotation Name", q.name])
    ws.append(["Address", cd.get("address") or "", "", "", "Estimate Date", cd.get("estimateDate") or (q.created_at.strftime("%Y-%m-%d") if q.created_at else "")])
    ws.append(["Phone", cd.get("phone") or "", "", "", "Estimate By", cd.get("estimateBy") or ""])
    ws.append(["Property Type", cd.get("propertyType") or q.quotation_type, "", "", "Valid Until", q.valid_until or ""])
    ws.append([])

    # BOQ Table Header
    boq_headers = ["ITEM", "TYPE", "SPECIFICATION", "Width", "Height", "Total sq. ft", "RATE", "AMOUNT"]
    ws.append(boq_headers)
    hdr_row = ws.max_row
    for col_idx in range(1, 9):
        cell = ws.cell(row=hdr_row, column=col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center" if col_idx >= 4 else "left", vertical="center")

    items = json.loads(q.items_json or "[]")
    by_room: dict[str, list[dict[str, Any]]] = {}
    for it in items:
        rm = str(it.get("room") or "GENERAL").strip() or "GENERAL"
        by_room.setdefault(rm, []).append(it)
    saved_order = json.loads(q.room_order_json or "[]")
    rooms_order = _ordered_rooms(list(by_room.keys()), saved_order if isinstance(saved_order, list) else None)

    for rm in rooms_order:
        ws.append([rm, "", "", "", "", "", "", ""])
        r_idx = ws.max_row
        for col_idx in range(1, 9):
            c = ws.cell(row=r_idx, column=col_idx)
            c.font = section_font
            c.fill = room_fill
        for it in by_room[rm]:
            ws.append([
                it.get("item") or "",
                it.get("item_type") or it.get("itemType") or it.get("unit") or "",
                it.get("specification") or "",
                float(it.get("width") or 0) or "",
                float(it.get("height") or 0) or "",
                float(it.get("qty") or 0),
                float(it.get("rate") or 0),
                float(it.get("amount") or 0),
            ])
            ws.cell(row=ws.max_row, column=8).number_format = "#,##0.00"

    ws.append([])
    final_before_disc = round(float(q.subtotal or 0) + float(q.designing_fee_amount or 0) + float(q.other_charges_amount or 0), 2)
    summary_rows = [
        ("Gross Total", float(q.subtotal or 0)),
        (f"Designing Fees ({float(q.designing_fee_pct or 0)}%)", float(q.designing_fee_amount or 0)),
        (f"Other Charges ({float(q.other_charges_pct or 0)}%)", float(q.other_charges_amount or 0)),
        ("Final Amount", final_before_disc),
        ("Discount", float(q.discount_amount or 0)),
        (f"GST ({float(q.tax_pct if q.tax_pct is not None else 18.0)}%)", float(q.tax_amount or 0)),
        ("Finalised Amount", float(q.total_amount or 0)),
    ]
    for label, val in summary_rows:
        ws.append(["", "", "", "", "", "", label, val])
        r_idx = ws.max_row
        ws.cell(row=r_idx, column=7).font = bold_font
        ws.cell(row=r_idx, column=8).font = bold_font
        ws.cell(row=r_idx, column=8).number_format = "#,##0.00"
        if label == "Finalised Amount":
            ws.cell(row=r_idx, column=7).fill = total_fill
            ws.cell(row=r_idx, column=8).fill = total_fill

    specs = json.loads(q.material_specs_json or "[]")
    if specs:
        ws.append([])
        ws.append(["MATERIAL SPECIFICATION"])
        ws.cell(row=ws.max_row, column=1).font = section_font
        for idx, sp in enumerate(specs, 1):
            ws.append([f"{idx}.", sp])

    slabs = json.loads(q.payment_slabs_json or "[]")
    if slabs:
        ws.append([])
        ws.append(["PAYMENT SLAB", "%", "Amount", "Description"])
        for col_idx in range(1, 5):
            ws.cell(row=ws.max_row, column=col_idx).font = section_font
        for sl in slabs:
            ws.append([sl.get("label") or "", f"{sl.get('pct', 0)}%", float(sl.get("amount") or 0), sl.get("description") or ""])
            ws.cell(row=ws.max_row, column=3).number_format = "#,##0.00"

    if q.terms_text or q.notes:
        ws.append([])
        ws.append(["Terms & Note"])
        ws.cell(row=ws.max_row, column=1).font = section_font
        for line in (q.terms_text or "").splitlines():
            if line.strip():
                ws.append([line])
        if q.notes:
            ws.append([f"Note: {q.notes}"])

    col_widths = [24, 24, 42, 10, 10, 14, 14, 16]
    for idx, w in enumerate(col_widths, 1):
        ws.column_dimensions[chr(64 + idx)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    safe_ref = re.sub(r"[^a-zA-Z0-9_-]", "_", q.reference_number or f"quote_{q.id}")
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{safe_ref}_Estimate.xlsx"'},
    )


@router.delete("/quotations/{qid}")
def delete_quotation(qid: int, user: User = Depends(require_perm("quotations.delete")), db: Session = Depends(get_db)):
    q = db.get(Quotation, qid)
    if q:
        db.delete(q)
        db.commit()
    return {"ok": True}


# --- BOQ MasterData & Custom Item Requests ---
@router.get("/boq-templates")
def get_boq_templates(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {
        "canonicalRoomOrder": CANONICAL_ROOM_ORDER,
        "templates": {
            "2BHK": _hydrate_template_items(STANDARD_2BHK_TEMPLATE_ITEMS, db),
            "3BHK": _hydrate_template_items(STANDARD_3BHK_TEMPLATE_ITEMS, db),
        },
    }


@router.get("/boq-master")
def list_boq_master(
    q: Optional[str] = None,
    category: Optional[str] = None,
    pricing_type: Optional[str] = None,
    include_inactive: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(BoqMasterItem)
    if not (include_inactive and _is_admin(user)):
        query = query.filter(BoqMasterItem.is_active.is_(True))

    all_active = db.query(BoqMasterItem).filter(BoqMasterItem.is_active.is_(True)).all()
    categories = sorted({r.item_name for r in all_active if r.item_name})
    pricing_types = sorted({r.pricing_type for r in all_active if r.pricing_type})

    if category:
        query = query.filter(BoqMasterItem.item_name == category)
    if pricing_type:
        query = query.filter(BoqMasterItem.pricing_type == pricing_type)
    if q and q.strip():
        needle = f"%{q.strip()}%"
        query = query.filter(
            BoqMasterItem.item_name.ilike(needle)
            | BoqMasterItem.item_type.ilike(needle)
            | BoqMasterItem.specification.ilike(needle)
        )

    rows = query.order_by(BoqMasterItem.item_name.asc(), BoqMasterItem.id.asc()).all()
    return {
        "items": [_boq_master_dict(r) for r in rows],
        "categories": categories,
        "pricingTypes": pricing_types,
    }


class BoqMasterItemBody(BaseModel):
    item_name: str
    item_type: str = ""
    specification: str = ""
    default_qty: Optional[float] = None
    pricing_type: str = "Rate"
    rate: float = 0.0
    fixed_amount: float = 0.0
    is_active: bool = True


class BoqMasterItemPatch(BaseModel):
    item_name: Optional[str] = None
    item_type: Optional[str] = None
    specification: Optional[str] = None
    default_qty: Optional[float] = None
    pricing_type: Optional[str] = None
    rate: Optional[float] = None
    fixed_amount: Optional[float] = None
    is_active: Optional[bool] = None


@router.post("/boq-master")
def create_boq_master_item(body: BoqMasterItemBody, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    row = BoqMasterItem(
        item_name=body.item_name.strip(),
        item_type=body.item_type.strip(),
        specification=body.specification.strip(),
        default_qty=body.default_qty,
        pricing_type=body.pricing_type.strip() or "Rate",
        rate=float(body.rate or 0.0),
        fixed_amount=float(body.fixed_amount or 0.0),
        is_active=body.is_active,
        created_by_id=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _boq_master_dict(row)


@router.patch("/boq-master/{item_id}")
def update_boq_master_item(item_id: int, body: BoqMasterItemPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    row = db.get(BoqMasterItem, item_id)
    if not row:
        raise HTTPException(status_code=404, detail="BOQ Master item not found")
    for field in ("item_name", "item_type", "specification", "default_qty", "pricing_type", "rate", "fixed_amount", "is_active"):
        val = getattr(body, field)
        if val is not None:
            setattr(row, field, val)
    db.commit()
    db.refresh(row)
    return _boq_master_dict(row)


@router.delete("/boq-master/{item_id}")
def delete_boq_master_item(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    row = db.get(BoqMasterItem, item_id)
    if not row:
        raise HTTPException(status_code=404, detail="BOQ Master item not found")
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/boq-master/requests")
def list_boq_master_requests(
    status: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(BoqMasterRequest)
    if not _is_admin(user):
        query = query.filter(BoqMasterRequest.requested_by_id == user.id)
    if status:
        query = query.filter(BoqMasterRequest.status == status)
    return [_boq_request_dict(r) for r in query.order_by(BoqMasterRequest.id.desc()).all()]


class BoqMasterRequestCreate(BaseModel):
    quotation_id: Optional[int] = None
    item_name: str
    item_type: str = ""
    specification: str = ""
    default_qty: Optional[float] = None
    pricing_type: str = "Rate"
    rate: float = 0.0
    fixed_amount: float = 0.0
    reason: str = ""


@router.post("/boq-master/requests")
def create_boq_master_request(body: BoqMasterRequestCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    perms = get_user_permissions(db, user)
    if not (_is_admin(user) or has_perm(perms, "quotations.add_edit") or has_perm(perms, "quotations.my") or has_perm(perms, "quotations.all")):
        raise HTTPException(status_code=403, detail="Missing permission to request BOQ master item")
    row = BoqMasterRequest(
        quotation_id=body.quotation_id,
        item_name=body.item_name.strip(),
        item_type=body.item_type.strip(),
        specification=body.specification.strip(),
        default_qty=body.default_qty,
        pricing_type=body.pricing_type.strip() or "Rate",
        rate=float(body.rate or 0.0),
        fixed_amount=float(body.fixed_amount or 0.0),
        reason=body.reason.strip(),
        requested_by_id=user.id,
        requested_by_name=user.name,
        status="Pending",
    )
    db.add(row)
    db.add(Notification(
        category="User",
        title="New BOQ Master Data Request",
        body=f"{user.name} requested '{row.item_name} — {row.item_type}' to be added to BOQ MasterData.",
        link="/quotations?tab=master-data",
        is_read=False,
    ))
    db.commit()
    db.refresh(row)
    return _boq_request_dict(row)


class BoqMasterRequestReviewBody(BaseModel):
    review_note: str = ""
    item_name: Optional[str] = None
    item_type: Optional[str] = None
    specification: Optional[str] = None
    pricing_type: Optional[str] = None
    rate: Optional[float] = None
    fixed_amount: Optional[float] = None


@router.post("/boq-master/requests/{req_id}/approve")
def approve_boq_master_request(
    req_id: int,
    body: Optional[BoqMasterRequestReviewBody] = Body(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_admin(user)
    req = db.get(BoqMasterRequest, req_id)
    if not req:
        raise HTTPException(status_code=404, detail="BOQ Master request not found")

    b = body or BoqMasterRequestReviewBody()
    item_name = (b.item_name or req.item_name).strip()
    item_type = (b.item_type if b.item_type is not None else req.item_type).strip()
    specification = (b.specification if b.specification is not None else req.specification).strip()
    pricing_type = (b.pricing_type or req.pricing_type or "Rate").strip()
    rate = float(b.rate if b.rate is not None else (req.rate or 0.0))
    fixed_amount = float(b.fixed_amount if b.fixed_amount is not None else (req.fixed_amount or 0.0))

    master = (
        db.query(BoqMasterItem)
        .filter(BoqMasterItem.item_name == item_name, BoqMasterItem.item_type == item_type)
        .first()
    )
    if master:
        master.specification = specification
        master.pricing_type = pricing_type
        master.rate = rate
        master.fixed_amount = fixed_amount
        master.is_active = True
    else:
        master = BoqMasterItem(
            item_name=item_name,
            item_type=item_type,
            specification=specification,
            default_qty=req.default_qty,
            pricing_type=pricing_type,
            rate=rate,
            fixed_amount=fixed_amount,
            is_active=True,
            created_by_id=user.id,
        )
        db.add(master)
        db.flush()

    req.status = "Approved"
    req.reviewed_by_id = user.id
    req.reviewed_by_name = user.name
    req.review_note = b.review_note
    req.reviewed_at = _utcnow()
    db.add(Notification(
        category="User",
        title="BOQ Master Item Request Approved",
        body=f"Your request for '{item_name} — {item_type}' was approved by {user.name}.",
        link="/quotations?tab=master-data",
        is_read=False,
    ))
    db.commit()
    db.refresh(req)
    db.refresh(master)
    return {"request": _boq_request_dict(req), "masterItem": _boq_master_dict(master)}


@router.post("/boq-master/requests/{req_id}/reject")
def reject_boq_master_request(
    req_id: int,
    body: Optional[BoqMasterRequestReviewBody] = Body(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_admin(user)
    req = db.get(BoqMasterRequest, req_id)
    if not req:
        raise HTTPException(status_code=404, detail="BOQ Master request not found")

    b = body or BoqMasterRequestReviewBody()
    req.status = "Rejected"
    req.reviewed_by_id = user.id
    req.reviewed_by_name = user.name
    req.review_note = b.review_note
    req.reviewed_at = _utcnow()
    db.add(Notification(
        category="User",
        title="BOQ Master Item Request Rejected",
        body=f"Your request for '{req.item_name} — {req.item_type}' was rejected{': ' + b.review_note if b.review_note else '.'}",
        link="/quotations?tab=master-data",
        is_read=False,
    ))
    db.commit()
    db.refresh(req)
    return {"request": _boq_request_dict(req)}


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
