from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..db import get_db
from ..models import (
    Announcement,
    AttendanceRecord,
    CallLog,
    ChatMessage,
    ChatThread,
    ConfigOption,
    CustomerRequest,
    DriveItem,
    EmailOutbox,
    FieldVisit,
    FollowUp,
    FormConfig,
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
    RFQ,
    SubOrg,
    Task,
    TaskActivity,
    User,
    WebhookLog,
    utcnow,
)
from ..permissions import get_user_permissions, has_perm, mask_phone, require_perm
from ..services import build_ics_event, dispatch_webhooks, save_upload, send_email

router = APIRouter(prefix="/coreapi", tags=["coreapi"])


def _now_str() -> tuple[str, str]:
    now = datetime.now(timezone.utc)
    return now.strftime("%Y-%m-%d"), now.strftime("%I:%M %p")


def _task_dict(t: Task, users_map: dict[int, str]) -> dict[str, Any]:
    return {
        "id": t.id,
        "code": t.code,
        "title": t.title,
        "assigneeId": t.assignee_id,
        "assigneeName": users_map.get(t.assignee_id or 0, "Unassigned"),
        "reviewerId": t.reviewer_id,
        "reviewerName": users_map.get(t.reviewer_id or 0, ""),
        "status": t.status,
        "reviewStatus": t.review_status,
        "priority": t.priority,
        "rank": t.rank,
        "recurring": t.recurring,
        "reminder": t.reminder,
        "dueDate": t.due_date,
        "dueTime": t.due_time,
        "projectOrLeadType": t.project_or_lead_type,
        "projectOrLeadId": t.project_or_lead_id,
        "projectOrLeadName": t.project_or_lead_name,
        "description": t.description,
        "checklists": json.loads(t.checklists_json or "[]"),
        "attachments": json.loads(t.attachments_json or "[]"),
        "createdById": t.created_by_id,
        "createdByName": users_map.get(t.created_by_id or 0, "System"),
        "createdAt": t.created_at.isoformat() if t.created_at else "",
        "activities": [
            {
                "id": a.id,
                "userName": a.user_name,
                "action": a.action,
                "comment": a.comment,
                "createdAt": a.created_at.isoformat() if a.created_at else "",
            }
            for a in t.activities
        ],
    }


@router.get("/unreadMessages")
@router.get("/unreads")
def get_unread_messages(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    chat_unread = sum(t.unread_count for t in db.query(ChatThread).filter_by(channel="hzylochat").all())
    wa_unread = sum(t.unread_count for t in db.query(ChatThread).filter_by(channel="whatsapp").all())
    notif_unread = db.query(Notification).filter_by(is_read=False).count()
    return {
        "hzyloChat": chat_unread,
        "dzyloChat": chat_unread,
        "whatsappMessages": wa_unread,
        "totalUnreadMessages": chat_unread + wa_unread,
        "unreadNotifications": notif_unread,
    }


@router.get("/crm/notifications")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Notification).order_by(Notification.id.desc()).limit(50).all()
    return [
        {
            "id": n.id,
            "category": n.category,
            "title": n.title,
            "body": n.body,
            "link": n.link,
            "isRead": n.is_read,
            "createdAt": n.created_at.isoformat(),
        }
        for n in rows
    ]


@router.patch("/crm/notifications")
def mark_notifications_read(id: Optional[int] = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if id:
        n = db.get(Notification, id)
        if n:
            n.is_read = True
    else:
        db.query(Notification).update({Notification.is_read: True})
    db.commit()
    return {"ok": True}


@router.get("/announcements")
def list_announcements(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [
        {"id": a.id, "title": a.title, "summary": a.summary, "imageUrl": a.image_url, "publishedAt": a.published_at}
        for a in db.query(Announcement).order_by(Announcement.id.desc()).all()
    ]


@router.get("/hzyloAcademy")
@router.get("/dzyloAcademy")
def list_academy(user: User = Depends(get_current_user)):
    return {
        "dailyQuerySession": {
            "title": "Daily Live Q&A & Onboarding Session",
            "time": "4:00 PM - 5:00 PM IST",
            "meetUrl": "https://meet.google.com/hzylo-daily-query",
        },
        "weeklyTraining": [
            {"module": "Operations", "day": "Monday", "time": "11:00 AM", "host": "Customer Success"},
            {"module": "Sales - Lead Management", "day": "Tuesday", "time": "3:00 PM", "host": "Growth Team"},
            {"module": "Quotation & BOQ", "day": "Wednesday", "time": "3:00 PM", "host": "Solutions Team"},
            {"module": "Project Management", "day": "Thursday", "time": "4:00 PM", "host": "Execution Team"},
        ],
        "videos": [
            {"id": 1, "module": "Sales", "language": "English", "title": "Mastering Lead Funnel & Follow-Ups", "duration": "08:42"},
            {"id": 2, "module": "Quotations", "language": "English", "title": "Creating Modular & Turnkey BOQs", "duration": "12:15"},
            {"id": 3, "module": "Project Management", "language": "Hindi", "title": "Daily Site Tracking & Petty Finance", "duration": "10:05"},
            {"id": 4, "module": "Procurement", "language": "English", "title": "Material Requests, RFQ & Purchase Orders", "duration": "09:30"},
        ],
        "newLaunches": [
            {"title": "Smart Actions by Daizy", "tag": "AI", "summary": "Create leads, projects, and tasks directly via natural language."},
            {"title": "HzyloChat Real-Time Sync", "tag": "Communication", "summary": "Live project channels with WebSocket delivery."},
        ],
    }


@router.get("/organizations")
def list_sub_orgs(includeCounts: bool = True, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).first()
    subs = db.query(SubOrg).all()
    return {
        "organization": {"id": org.id, "name": org.name, "plan": org.plan, "phone": org.phone},
        "branches": [
            {
                "id": s.id,
                "name": s.name,
                "city": s.city,
                "managerName": s.manager_name,
                "usersCount": s.users_count if includeCounts else None,
                "projectsCount": s.projects_count if includeCounts else None,
                "status": s.status,
            }
            for s in subs
        ],
    }


class SubOrgCreate(BaseModel):
    name: str
    city: str = ""
    manager_name: str = ""


@router.post("/organizations")
def create_sub_org(body: SubOrgCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = SubOrg(name=body.name, city=body.city, manager_name=body.manager_name or user.name)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "city": row.city, "managerName": row.manager_name, "usersCount": row.users_count, "projectsCount": row.projects_count, "status": row.status}


@router.delete("/organizations/{sub_id}")
def delete_sub_org(sub_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(SubOrg, sub_id)
    if row:
        db.delete(row)
        db.commit()
    return {"ok": True}


class PlanUpdate(BaseModel):
    plan: str


@router.patch("/organization/plan")
def update_plan(body: PlanUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.plan not in {"Growth", "Professional", "Enterprise"}:
        raise HTTPException(status_code=400, detail="Unsupported plan")
    org = db.query(Organization).first()
    org.plan = body.plan
    db.commit()
    return {"plan": org.plan}


@router.get("/account/leadConfig")
def get_lead_config(type: str = Query(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ConfigOption).filter(ConfigOption.config_type == type).order_by(ConfigOption.sort_order).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "colorCode": r.color_code,
            "readonly": r.readonly,
            "terminateState": r.terminate_state,
            "actionIds": json.loads(r.action_ids_json or "[]"),
        }
        for r in rows
    ]


class ConfigOptionCreate(BaseModel):
    config_type: str
    name: str
    color_code: str = "#E6E6E6"


@router.post("/account/leadConfig")
def add_lead_config(body: ConfigOptionCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cnt = db.query(ConfigOption).filter(ConfigOption.config_type == body.config_type).count()
    opt = ConfigOption(
        id=f"CFG_{uuid.uuid4().hex[:8].upper()}",
        config_type=body.config_type,
        name=body.name.strip(),
        color_code=body.color_code,
        sort_order=cnt,
    )
    db.add(opt)
    db.commit()
    return {"id": opt.id, "name": opt.name, "colorCode": opt.color_code}


@router.delete("/account/leadConfig/{opt_id}")
def delete_lead_config(opt_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    opt = db.get(ConfigOption, opt_id)
    if opt and not opt.readonly:
        db.delete(opt)
        db.commit()
    return {"ok": True}


@router.get("/leadAndVendorForm/{form_type}")
def get_form_config(form_type: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cfg = db.query(FormConfig).filter(FormConfig.form_type == form_type.upper()).first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Form config not found")
    return {
        "formType": cfg.form_type,
        "formId": cfg.form_id,
        "primaryColor": cfg.primary_color,
        "companyMessage": cfg.company_message,
        "submitButtonName": cfg.submit_button_name,
        "thankYouMessage": cfg.thank_you_message,
        "emailField": cfg.email_field,
        "phoneField": cfg.phone_field,
        "commentField": cfg.comment_field,
        "countryISO": cfg.country_iso,
    }


@router.get("/voice/user/integration")
def get_voice_integration(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cfg = db.query(IntegrationConfig).filter_by(key="voice_api").first()
    return {"enabled": bool(cfg and cfg.enabled), "provider": "Exotel"}


def _followup_dict(f: FollowUp, users_map: dict[int, str], leads_map: dict[int, Lead], mask: bool) -> dict[str, Any]:
    lead = leads_map.get(f.lead_id or 0)
    reschedule_history = json.loads(f.reschedule_history_json or "[]")
    return {
        "id": f.id,
        "leadId": f.lead_id,
        "leadName": lead.client_name if lead else "",
        "leadPhone": (mask_phone(lead.phone) if mask else lead.phone) if lead else "",
        "leadStatus": lead.status if lead else "",
        "leadProjectName": lead.project_name if lead else "",
        "projectId": f.project_id,
        "type": f.followup_type,
        "assigneeId": f.assignee_id,
        "assigneeName": users_map.get(f.assignee_id or 0, ""),
        "title": f.title,
        "meetLink": f.meet_link,
        "durationMinutes": f.duration_minutes,
        "scheduledDate": f.scheduled_date,
        "scheduledTime": f.scheduled_time,
        "priority": f.priority,
        "status": f.status,
        "reminderMinutes": f.reminder_minutes,
        "notes": f.notes,
        "rescheduleHistory": reschedule_history,
        "rescheduleCount": len(reschedule_history),
        "comments": json.loads(f.comments_json or "[]"),
        "attachments": json.loads(f.attachments_json or "[]"),
        "completionNote": f.completion_note or "",
    }


def _single_followup_dict(db: Session, f: FollowUp, user: User) -> dict[str, Any]:
    mask = has_perm(get_user_permissions(db, user), "sales.leads.phone_masking")
    users_map = {}
    if f.assignee_id:
        u = db.get(User, f.assignee_id)
        if u:
            users_map[u.id] = u.name
    leads_map = {}
    if f.lead_id:
        l = db.get(Lead, f.lead_id)
        if l:
            leads_map[l.id] = l
    return _followup_dict(f, users_map, leads_map, mask)


@router.get("/follow-ups")
def list_follow_ups(
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = None,
    assignee: Optional[int] = None,
    lead_id: Optional[int] = None,
    status: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    perms = get_user_permissions(db, user)
    mask = has_perm(perms, "sales.leads.phone_masking")
    q = db.query(FollowUp)
    if assignee is not None:
        q = q.filter(FollowUp.assignee_id == assignee)
    if lead_id is not None:
        q = q.filter(FollowUp.lead_id == lead_id)
    if status:
        q = q.filter(FollowUp.status == status)
    if from_:
        q = q.filter(FollowUp.scheduled_date >= from_[:10])
    if to:
        q = q.filter(FollowUp.scheduled_date <= to[:10])
    users_map = {u.id: u.name for u in db.query(User).all()}
    leads_map = {l.id: l for l in db.query(Lead).all()}
    return [
        _followup_dict(f, users_map, leads_map, mask)
        for f in q.order_by(FollowUp.scheduled_date.asc(), FollowUp.scheduled_time.asc()).all()
    ]


@router.get("/follow-ups/summary")
def follow_ups_summary(
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = None,
    assignee: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    perms = get_user_permissions(db, user)
    mask = has_perm(perms, "sales.leads.phone_masking")
    today = _now_str()[0]
    dfrom = from_[:10] if from_ else None
    dto = to[:10] if to else None

    fq = db.query(FollowUp)
    if assignee is not None:
        fq = fq.filter(FollowUp.assignee_id == assignee)
    if dfrom:
        fq = fq.filter(FollowUp.scheduled_date >= dfrom)
    if dto:
        fq = fq.filter(FollowUp.scheduled_date <= dto)
    fups = fq.order_by(FollowUp.scheduled_date.asc(), FollowUp.scheduled_time.asc()).all()

    cq = db.query(CallLog)
    if assignee is not None:
        cq = cq.filter(CallLog.user_id == assignee)
    calls = cq.all()
    if dfrom or dto:
        calls = [
            c for c in calls
            if c.called_at
            and (not dfrom or c.called_at.strftime("%Y-%m-%d") >= dfrom)
            and (not dto or c.called_at.strftime("%Y-%m-%d") <= dto)
        ]

    users = db.query(User).filter_by(is_active=True).all()
    users_map = {u.id: u.name for u in users}
    leads_map = {l.id: l for l in db.query(Lead).all()}

    target_uid = assignee or user.id
    day_items = [
        f for f in db.query(FollowUp).filter(FollowUp.assignee_id == target_uid, FollowUp.scheduled_date == today).order_by(FollowUp.scheduled_time.asc()).all()
    ]
    my_day_plan = {
        "date": today,
        "userId": target_uid,
        "total": len(day_items),
        "pending": sum(1 for f in day_items if f.status == "Pending"),
        "done": sum(1 for f in day_items if f.status == "Done"),
        "missed": sum(1 for f in day_items if f.status == "Missed"),
        "callbacks": sum(1 for f in day_items if f.followup_type == "Callback"),
        "meetings": sum(1 for f in day_items if f.followup_type == "Meeting"),
        "items": [_followup_dict(f, users_map, leads_map, mask) for f in day_items],
    }

    meetings = [f for f in fups if f.followup_type == "Meeting"]
    meeting_summary = {
        "total": len(meetings),
        "pending": sum(1 for f in meetings if f.status == "Pending"),
        "done": sum(1 for f in meetings if f.status == "Done"),
        "missed": sum(1 for f in meetings if f.status == "Missed"),
        "rescheduled": sum(1 for f in meetings if f.status == "Rescheduled"),
        "cancelled": sum(1 for f in meetings if f.status == "Cancelled"),
    }

    callbacks = [f for f in fups if f.followup_type == "Callback"]
    call_summary = {
        "totalCallbacks": len(callbacks),
        "pending": sum(1 for f in callbacks if f.status == "Pending"),
        "done": sum(1 for f in callbacks if f.status == "Done"),
        "missed": sum(1 for f in callbacks if f.status == "Missed"),
        "rescheduled": sum(1 for f in callbacks if f.status == "Rescheduled"),
        "cancelled": sum(1 for f in callbacks if f.status == "Cancelled"),
        "callLogsTotal": len(calls),
        "completedCalls": sum(1 for c in calls if c.status == "Completed"),
        "missedCalls": sum(1 for c in calls if c.status in {"Missed", "No Answer"}),
        "totalDurationSec": sum(int(c.duration_sec or 0) for c in calls),
    }

    is_admin = user.role_name == "Admin" or "all" in perms
    leaderboard = []
    if is_admin:
        all_leads = list(leads_map.values())
        all_fups_for_lb = fups if assignee is None else db.query(FollowUp).all()
        all_calls_for_lb = calls if assignee is None else db.query(CallLog).all()
        for u in users:
            u_fups = [f for f in all_fups_for_lb if f.assignee_id == u.id]
            u_calls = [c for c in all_calls_for_lb if c.user_id == u.id]
            u_conv = sum(1 for l in all_leads if l.status == "Converted" and (l.assigned_to_id == u.id or l.sales_owner_id == u.id))
            if not u_fups and not u_calls and not u_conv and "Sales" not in u.role_name and u.id not in {1, 3}:
                continue
            f_done = sum(1 for f in u_fups if f.status == "Done")
            m_done = sum(1 for f in u_fups if f.followup_type == "Meeting" and f.status == "Done")
            c_done = sum(1 for f in u_fups if f.followup_type == "Callback" and f.status == "Done")
            score = f_done * 10 + len(u_calls) * 5 + u_conv * 25
            leaderboard.append({
                "userId": u.id,
                "userName": u.name,
                "roleName": u.role_name,
                "followUpsTotal": len(u_fups),
                "followUpsDone": f_done,
                "meetingsDone": m_done,
                "callbacksDone": c_done,
                "callsLogged": len(u_calls),
                "leadsConverted": u_conv,
                "score": score,
            })
        leaderboard.sort(key=lambda r: (-r["score"], -r["followUpsDone"], -r["leadsConverted"]))

    return {
        "myDayPlan": my_day_plan,
        "meetingSummary": meeting_summary,
        "callSummary": call_summary,
        "leaderboard": leaderboard,
    }


class FollowUpCreate(BaseModel):
    lead_id: Optional[int] = None
    project_id: Optional[int] = None
    followup_type: str = "Callback"
    assignee_id: Optional[int] = None
    title: str
    meet_link: str = ""
    duration_minutes: int = 30
    scheduled_date: str
    scheduled_time: str = "11:00"
    priority: str = "Medium"
    reminder_minutes: Optional[int] = None
    notes: str = ""


@router.post("/follow-ups")
def create_follow_up(body: FollowUpCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    default_reminder = 60 if body.followup_type == "Meeting" else 10
    reminder_minutes = body.reminder_minutes if body.reminder_minutes is not None else default_reminder
    row = FollowUp(
        lead_id=body.lead_id,
        project_id=body.project_id,
        followup_type=body.followup_type,
        assignee_id=body.assignee_id or user.id,
        title=body.title,
        meet_link=body.meet_link,
        duration_minutes=body.duration_minutes,
        scheduled_date=body.scheduled_date[:10],
        scheduled_time=body.scheduled_time,
        priority=body.priority,
        reminder_minutes=reminder_minutes,
        notes=body.notes,
    )
    db.add(row)
    if row.lead_id:
        db.add(LeadActivity(
            lead_id=row.lead_id,
            user_id=user.id,
            user_name=user.name,
            activity_type="followup",
            content=f"Scheduled {row.followup_type}: {row.title} ({row.scheduled_date} {row.scheduled_time})",
        ))
    db.commit()
    db.refresh(row)
    return _single_followup_dict(db, row, user)


class FollowUpPatch(BaseModel):
    followup_type: Optional[str] = None
    assignee_id: Optional[int] = None
    title: Optional[str] = None
    meet_link: Optional[str] = None
    duration_minutes: Optional[int] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    scheduled_date: Optional[str] = None
    scheduled_time: Optional[str] = None
    reminder_minutes: Optional[int] = None
    notes: Optional[str] = None


@router.patch("/follow-ups/{fid}")
def update_follow_up(fid: int, body: FollowUpPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(FollowUp, fid)
    if not row:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    data = body.model_dump(exclude_none=True)
    if "scheduled_date" in data:
        data["scheduled_date"] = data["scheduled_date"][:10]
    old_status = row.status
    for k, v in data.items():
        setattr(row, k, v)
    if row.lead_id and data:
        msg = (
            f"{row.followup_type} '{row.title}' marked {row.status}"
            if "status" in data and row.status != old_status
            else f"Updated {row.followup_type}: {row.title} ({row.scheduled_date} {row.scheduled_time})"
        )
        db.add(LeadActivity(lead_id=row.lead_id, user_id=user.id, user_name=user.name, activity_type="followup", content=msg))
    db.commit()
    return {"ok": True, "id": row.id, "status": row.status}


@router.delete("/follow-ups/{fid}")
def delete_follow_up(fid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(FollowUp, fid)
    if not row:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    if row.lead_id:
        db.add(LeadActivity(lead_id=row.lead_id, user_id=user.id, user_name=user.name, activity_type="followup", content=f"Deleted {row.followup_type}: {row.title}"))
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/follow-ups/{fid}/ics")
def download_followup_ics(fid: int, db: Session = Depends(get_db)):
    row = db.get(FollowUp, fid)
    if not row:
        raise HTTPException(status_code=404, detail="Not found")
    ics = build_ics_event(row.title, f"{row.followup_type}: {row.notes} {row.meet_link}", row.scheduled_date, row.scheduled_time, row.duration_minutes)
    return Response(content=ics, media_type="text/calendar", headers={"Content-Disposition": f'attachment; filename="followup-{fid}.ics"'})


class FollowUpReschedule(BaseModel):
    scheduled_date: str
    scheduled_time: str
    reason: str
    note: str = ""


@router.post("/follow-ups/{fid}/reschedule")
def reschedule_follow_up(fid: int, body: FollowUpReschedule, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(FollowUp, fid)
    if not row:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    old_date, old_time = row.scheduled_date, row.scheduled_time
    new_date, new_time = body.scheduled_date[:10], body.scheduled_time
    history = json.loads(row.reschedule_history_json or "[]")
    history.append({
        "id": uuid.uuid4().hex[:12],
        "fromDate": old_date,
        "fromTime": old_time,
        "toDate": new_date,
        "toTime": new_time,
        "reason": body.reason,
        "note": body.note,
        "userId": user.id,
        "userName": user.name,
        "createdAt": utcnow().isoformat(),
    })
    row.reschedule_history_json = json.dumps(history)
    row.scheduled_date = new_date
    row.scheduled_time = new_time
    row.status = "Pending"
    if row.lead_id:
        db.add(LeadActivity(
            lead_id=row.lead_id,
            user_id=user.id,
            user_name=user.name,
            activity_type="followup",
            content=f"Rescheduled {row.followup_type} '{row.title}' from {old_date} {old_time} to {new_date} {new_time} ({body.reason})",
        ))
    db.add(Notification(
        category="User",
        title=f"{row.followup_type} Rescheduled",
        body=f"{row.title} rescheduled to {new_date} {new_time} ({body.reason})",
        link=f"/leadConfig/{row.lead_id}?tab=details&subtab=followups" if row.lead_id else f"/followups/list?openFollowUp={row.id}",
    ))
    db.commit()
    db.refresh(row)
    return _single_followup_dict(db, row, user)


class FollowUpComplete(BaseModel):
    summary_note: str = ""
    add_to_lead_remark: bool = True


@router.post("/follow-ups/{fid}/complete")
def complete_follow_up(fid: int, body: FollowUpComplete, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(FollowUp, fid)
    if not row:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    row.status = "Done"
    row.completion_note = body.summary_note
    comments = json.loads(row.comments_json or "[]")
    comments.append({
        "id": uuid.uuid4().hex[:12],
        "userId": user.id,
        "userName": user.name,
        "text": f"Marked Done: {body.summary_note}" if body.summary_note else "Marked Done",
        "createdAt": utcnow().isoformat(),
    })
    row.comments_json = json.dumps(comments)
    if body.add_to_lead_remark and row.lead_id:
        lead = db.get(Lead, row.lead_id)
        if lead:
            if body.summary_note:
                lead.latest_remark = body.summary_note
            lead.updated_at = utcnow()
        db.add(LeadActivity(
            lead_id=row.lead_id,
            user_id=user.id,
            user_name=user.name,
            activity_type="remark",
            content=body.summary_note or f"Completed {row.followup_type}: {row.title}",
        ))
    db.commit()
    db.refresh(row)
    return _single_followup_dict(db, row, user)


class FollowUpCommentCreate(BaseModel):
    text: str


@router.post("/follow-ups/{fid}/comments")
def add_followup_comment(fid: int, body: FollowUpCommentCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(FollowUp, fid)
    if not row:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    comments = json.loads(row.comments_json or "[]")
    comments.append({
        "id": uuid.uuid4().hex[:12],
        "userId": user.id,
        "userName": user.name,
        "text": body.text,
        "createdAt": utcnow().isoformat(),
    })
    row.comments_json = json.dumps(comments)
    db.commit()
    db.refresh(row)
    return _single_followup_dict(db, row, user)


@router.post("/follow-ups/{fid}/attachments")
async def add_followup_attachment(
    fid: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.get(FollowUp, fid)
    if not row:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    url, size = await save_upload(file, "followups")
    fname = file.filename or "attachment"
    attachments = json.loads(row.attachments_json or "[]")
    attachments.append({"name": fname, "url": url})
    row.attachments_json = json.dumps(attachments)
    if row.lead_id:
        db.add(DriveItem(
            scope="My Company",
            parent_path="/",
            item_type="file",
            name=fname,
            description=f"Follow-up attachment: {row.title}",
            file_url=url,
            size_bytes=size,
            lead_id=row.lead_id,
            uploaded_by_name=user.name,
        ))
    db.commit()
    db.refresh(row)
    return _single_followup_dict(db, row, user)


@router.get("/account/taskStatus")
def get_task_statuses(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ConfigOption).filter(ConfigOption.config_type == "TASK_STATUS").order_by(ConfigOption.sort_order).all()
    return [
        {"id": r.id, "name": r.name, "colorCode": r.color_code, "editable": r.editable, "terminalState": r.terminate_state}
        for r in rows
    ]


@router.get("/tasks")
def list_tasks(
    assignedTo: Optional[int] = None,
    reviewerId: Optional[int] = None,
    projectOrLeadType: Optional[str] = None,
    projectOrLeadId: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Task)
    if assignedTo:
        q = q.filter(Task.assignee_id == assignedTo)
    if reviewerId:
        q = q.filter(Task.reviewer_id == reviewerId)
    if projectOrLeadType:
        q = q.filter(Task.project_or_lead_type == projectOrLeadType)
    if projectOrLeadId is not None:
        q = q.filter(Task.project_or_lead_id == projectOrLeadId)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [_task_dict(t, users_map) for t in q.order_by(Task.rank.asc(), Task.id.desc()).all()]


class TaskCreate(BaseModel):
    title: str
    assignee_id: Optional[int] = None
    reviewer_id: Optional[int] = None
    status: str = "Created"
    priority: str = "Medium"
    rank: int = 50
    recurring: str = "Does not repeat"
    reminder: str = ""
    due_date: str = ""
    due_time: str = "5:30 pm"
    project_or_lead_type: str = ""
    project_or_lead_id: Optional[int] = None
    project_or_lead_name: str = ""
    description: str = ""
    checklists: list[dict[str, Any]] = []


@router.post("/tasks")
def create_task(body: TaskCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    num = (db.query(Task).order_by(Task.id.desc()).first().id if db.query(Task).first() else 0) + 65
    while db.query(Task).filter_by(code=f"MMI-{num}").first():
        num += 1
    task = Task(
        code=f"MMI-{num}",
        title=body.title,
        assignee_id=body.assignee_id or user.id,
        reviewer_id=body.reviewer_id,
        status=body.status,
        review_status="Pending" if body.reviewer_id else "None",
        priority=body.priority,
        rank=max(1, min(99, body.rank)),
        recurring=body.recurring,
        reminder=body.reminder,
        due_date=body.due_date,
        due_time=body.due_time,
        project_or_lead_type=body.project_or_lead_type,
        project_or_lead_id=body.project_or_lead_id,
        project_or_lead_name=body.project_or_lead_name,
        description=body.description,
        checklists_json=json.dumps(body.checklists),
        created_by_id=user.id,
    )
    db.add(task)
    db.flush()
    db.add(TaskActivity(task_id=task.id, user_id=user.id, user_name=user.name, action="created", comment=f"Created task {task.code}"))
    db.commit()
    db.refresh(task)
    dispatch_webhooks(db, "task.created", {"id": task.id, "code": task.code, "title": task.title})
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _task_dict(task, users_map)


class TaskPatch(BaseModel):
    title: Optional[str] = None
    assignee_id: Optional[int] = None
    reviewer_id: Optional[int] = None
    status: Optional[str] = None
    review_status: Optional[str] = None
    priority: Optional[str] = None
    rank: Optional[int] = None
    due_date: Optional[str] = None
    due_time: Optional[str] = None
    description: Optional[str] = None
    checklists: Optional[list[dict[str, Any]]] = None


@router.patch("/tasks/{tid}")
def update_task(tid: int, body: TaskPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = db.get(Task, tid)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    data = body.model_dump(exclude_none=True)
    if "checklists" in data:
        task.checklists_json = json.dumps(data.pop("checklists"))
    for k, v in data.items():
        setattr(task, k, v)
    db.add(TaskActivity(task_id=task.id, user_id=user.id, user_name=user.name, action="updated", comment="Updated task fields"))
    db.commit()
    db.refresh(task)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _task_dict(task, users_map)


class TaskCommentCreate(BaseModel):
    comment: str


@router.post("/tasks/{tid}/comments")
def add_task_comment(tid: int, body: TaskCommentCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = db.get(Task, tid)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    db.add(TaskActivity(task_id=task.id, user_id=user.id, user_name=user.name, action="comment", comment=body.comment))
    db.commit()
    db.refresh(task)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _task_dict(task, users_map)


@router.delete("/tasks/{tid}")
def delete_task(tid: int, user: User = Depends(require_perm("tasks.delete")), db: Session = Depends(get_db)):
    task = db.get(Task, tid)
    if task:
        db.delete(task)
        db.commit()
    return {"ok": True}


# --- Presence, Attendance, Field Visits & Leaves ---
@router.get("/presence/lastAttendance")
def last_attendance(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today, _ = _now_str()
    rec = db.query(AttendanceRecord).filter_by(user_id=user.id, work_date=today).first()
    active_visit = db.query(FieldVisit).filter_by(user_id=user.id, status="Active").first()
    return {
        "checkedinState": bool(rec and rec.check_in_time and not rec.check_out_time),
        "checkInTime": rec.check_in_time if rec else "",
        "checkInLocation": rec.check_in_location if rec else "",
        "checkOutTime": rec.check_out_time if rec else "",
        "activeVisit": (
            {"id": active_visit.id, "projectName": active_visit.project_name, "startedAt": active_visit.started_at, "location": active_visit.location}
            if active_visit
            else None
        ),
    }


class CheckInRequest(BaseModel):
    location: str = "Make My Interiors Studio, Pune"
    lat: float = 18.5204
    lng: float = 73.8567


@router.post("/presence/check-in")
def check_in(body: CheckInRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today, t_str = _now_str()
    rec = db.query(AttendanceRecord).filter_by(user_id=user.id, work_date=today).first()
    if not rec:
        rec = AttendanceRecord(user_id=user.id, work_date=today, check_in_time=t_str, check_in_location=body.location, lat=body.lat, lng=body.lng)
        db.add(rec)
    else:
        rec.check_in_time = t_str
        rec.check_in_location = body.location
        rec.check_out_time = ""
    db.commit()
    return last_attendance(user, db)


@router.post("/presence/check-out")
def check_out(body: CheckInRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today, t_str = _now_str()
    rec = db.query(AttendanceRecord).filter_by(user_id=user.id, work_date=today).first()
    if rec:
        rec.check_out_time = t_str
        rec.check_out_location = body.location
        db.commit()
    return last_attendance(user, db)


class FieldVisitCreate(BaseModel):
    project_name: str = "Site Visit"
    location: str = "Pune Site"
    visit_date: Optional[str] = None
    notes: str = ""
    is_past: bool = False


@router.get("/presence/field-visits")
def list_field_visits(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [
        {
            "id": v.id,
            "userId": v.user_id,
            "userName": users_map.get(v.user_id, ""),
            "projectName": v.project_name,
            "location": v.location,
            "visitDate": v.visit_date,
            "startedAt": v.started_at,
            "endedAt": v.ended_at,
            "notes": v.notes,
            "status": v.status,
            "approvalStatus": v.approval_status,
        }
        for v in db.query(FieldVisit).order_by(FieldVisit.id.desc()).all()
    ]


@router.post("/presence/field-visits")
def start_or_log_visit(body: FieldVisitCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today, t_str = _now_str()
    visit = FieldVisit(
        user_id=user.id,
        project_name=body.project_name,
        location=body.location,
        visit_date=body.visit_date or today,
        started_at=t_str,
        ended_at=t_str if body.is_past else "",
        notes=body.notes,
        status="Completed" if body.is_past else "Active",
    )
    db.add(visit)
    db.commit()
    db.refresh(visit)
    return {"id": visit.id, "status": visit.status}


@router.post("/presence/field-visits/{vid}/end")
def end_visit(vid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    visit = db.get(FieldVisit, vid)
    if visit:
        _, t_str = _now_str()
        visit.ended_at = t_str
        visit.status = "Completed"
        db.commit()
    return {"ok": True}


@router.get("/presence/leave/userLeavesWithStatus")
def user_leaves(userId: Optional[int] = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    uid = userId or user.id
    rows = db.query(LeaveRequest).filter_by(user_id=uid).order_by(LeaveRequest.id.desc()).all()
    return [
        {
            "id": l.id,
            "requestType": l.request_type,
            "leaveType": l.leave_type,
            "startDate": l.start_date,
            "endDate": l.end_date,
            "halfDay": l.half_day,
            "daysCount": l.days_count,
            "reason": l.reason,
            "status": l.status,
        }
        for l in rows
    ]


@router.get("/presence/leave/yearLeaveStatistics")
def year_leave_stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(LeaveRequest).filter_by(user_id=user.id).all()
    approved_leaves = sum(r.days_count for r in rows if r.request_type == "Leave Request" and r.status == "Approved")
    pending_leaves = sum(r.days_count for r in rows if r.request_type == "Leave Request" and r.status == "Pending")
    wfh_used = sum(r.days_count for r in rows if r.request_type == "Apply for WFH" and r.status == "Approved")
    return {
        "availablePaidLeaves": max(0.0, 24.0 - approved_leaves),
        "paidLeavesUsed": approved_leaves,
        "unpaidLeaves": 0.0,
        "pendingLeaves": pending_leaves,
        "wfhUsed": wfh_used,
    }


@router.get("/presence/leave/getLeavesAssignedToUser")
@router.get("/presence/leave/companyWithStatus")
def company_leaves(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [
        {
            "id": l.id,
            "userId": l.user_id,
            "userName": users_map.get(l.user_id, ""),
            "requestType": l.request_type,
            "leaveType": l.leave_type,
            "startDate": l.start_date,
            "endDate": l.end_date,
            "halfDay": l.half_day,
            "daysCount": l.days_count,
            "reason": l.reason,
            "status": l.status,
        }
        for l in db.query(LeaveRequest).order_by(LeaveRequest.id.desc()).all()
    ]


class LeaveCreate(BaseModel):
    request_type: str = "Leave Request"
    leave_type: str = "Casual"
    start_date: str
    end_date: str
    half_day: bool = False
    reason: str = ""


@router.post("/presence/leave")
def apply_leave(body: LeaveCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    end = body.start_date if body.half_day else body.end_date
    days = 0.5 if body.half_day else max(1.0, float((datetime.fromisoformat(end[:10]) - datetime.fromisoformat(body.start_date[:10])).days + 1))
    row = LeaveRequest(
        user_id=user.id,
        request_type=body.request_type,
        leave_type="WFH" if body.request_type == "Apply for WFH" else body.leave_type,
        start_date=body.start_date[:10],
        end_date=end[:10],
        half_day=body.half_day,
        days_count=days,
        reason=body.reason[:250],
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "daysCount": row.days_count, "status": row.status}


@router.patch("/presence/leave/{lid}")
def review_leave(lid: int, status: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(LeaveRequest, lid)
    if not row:
        raise HTTPException(status_code=404, detail="Leave request not found")
    row.status = status
    db.commit()
    return {"ok": True}


@router.get("/presence/dashboard-summary")
def presence_dashboard_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today, _ = _now_str()
    total_employees = db.query(User).filter_by(is_active=True).count()
    today_recs = db.query(AttendanceRecord).filter_by(work_date=today).all()
    on_leave = db.query(LeaveRequest).filter(LeaveRequest.start_date <= today, LeaveRequest.end_date >= today, LeaveRequest.status == "Approved", LeaveRequest.request_type == "Leave Request").count()
    wfh = db.query(LeaveRequest).filter(LeaveRequest.start_date <= today, LeaveRequest.end_date >= today, LeaveRequest.status == "Approved", LeaveRequest.request_type == "Apply for WFH").count()
    users_map = {u.id: u for u in db.query(User).all()}
    return {
        "totalEmployees": total_employees,
        "totalCheckin": len(today_recs),
        "onLeave": on_leave,
        "workFromHome": wfh,
        "records": [
            {
                "id": r.id,
                "userId": r.user_id,
                "userName": users_map[r.user_id].name if r.user_id in users_map else "",
                "role": users_map[r.user_id].role_name if r.user_id in users_map else "",
                "workDate": r.work_date,
                "checkInTime": r.check_in_time,
                "checkInLocation": r.check_in_location,
                "checkOutTime": r.check_out_time,
                "status": r.status,
                "lat": r.lat,
                "lng": r.lng,
            }
            for r in db.query(AttendanceRecord).order_by(AttendanceRecord.work_date.desc()).all()
        ],
    }


@router.get("/presence/attendanceVisitsReport")
def attendance_visits_report(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return list_field_visits(user, db)


# --- Petty Finance & Project Payments ---
@router.get("/expense/user/{uid}")
def get_user_expense(uid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    txs = db.query(PettyTransaction).filter_by(user_id=uid).order_by(PettyTransaction.tx_date.desc(), PettyTransaction.id.desc()).all()
    funds = sum(t.amount for t in txs if t.tx_type == "Fund" and t.approval_status != "Rejected")
    expenses = sum(t.amount for t in txs if t.tx_type == "Expense" and t.approval_status != "Rejected")
    return [
        {"accountId": 1, "userId": uid, "amount": funds - expenses, "totalFunds": funds, "totalExpenses": expenses},
        [
            {
                "id": t.id,
                "projectId": t.project_id,
                "projectName": t.project_name,
                "txType": t.tx_type,
                "transactionDate": t.tx_date,
                "amount": t.amount,
                "category": t.category,
                "paymentMode": t.payment_mode,
                "remark": t.remark,
                "approvalStatus": t.approval_status,
            }
            for t in txs
        ],
    ]


@router.get("/pettyUserSummary")
def petty_user_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users = db.query(User).filter_by(is_active=True).all()
    txs = db.query(PettyTransaction).filter(PettyTransaction.approval_status != "Rejected").all()
    summary = []
    for u in users:
        u_txs = [t for t in txs if t.user_id == u.id]
        funds = sum(t.amount for t in u_txs if t.tx_type == "Fund")
        exp = sum(t.amount for t in u_txs if t.tx_type == "Expense")
        summary.append({"userId": u.id, "userName": u.name, "balance": funds - exp, "totalFunds": funds, "totalExpenses": exp})
    return summary


@router.get("/pettyExpense/account")
@router.get("/pendingExpenseApprovals")
def list_petty_transactions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [
        {
            "id": t.id,
            "userId": t.user_id,
            "userName": users_map.get(t.user_id, ""),
            "projectId": t.project_id,
            "projectName": t.project_name,
            "txType": t.tx_type,
            "transactionDate": t.tx_date,
            "amount": t.amount,
            "category": t.category,
            "paymentMode": t.payment_mode,
            "remark": t.remark,
            "approvalStatus": t.approval_status,
            "approvalLevel": t.approval_level,
        }
        for t in db.query(PettyTransaction).order_by(PettyTransaction.id.desc()).all()
    ]


class PettyCreate(BaseModel):
    user_id: Optional[int] = None
    project_id: Optional[int] = None
    project_name: str = ""
    tx_type: str = "Expense"
    tx_date: str
    amount: float
    category: str = "Site Misc"
    payment_mode: str = "UPI"
    remark: str = ""


@router.post("/petty-transactions")
def create_petty_transaction(body: PettyCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")
    row = PettyTransaction(
        user_id=body.user_id or user.id,
        project_id=body.project_id,
        project_name=body.project_name,
        tx_type=body.tx_type,
        tx_date=body.tx_date[:10],
        amount=body.amount,
        category=body.category,
        payment_mode=body.payment_mode,
        remark=body.remark,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.patch("/petty-transactions/{tid}/approve")
def approve_petty_transaction(tid: int, status: str = "Approved", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(PettyTransaction, tid)
    if not row:
        raise HTTPException(status_code=404, detail="Transaction not found")
    row.approval_status = status
    row.approved_by_id = user.id
    db.commit()
    return {"ok": True}


@router.post("/financial/projects-payments")
def project_payments_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    projects = db.query(Project).all()
    txs = db.query(ProjectPayment).all()
    rows = []
    for p in projects:
        ptx = [t for t in txs if t.project_id == p.id]
        funds_rec = sum(t.amount for t in ptx if t.tx_type == "FundReceived")
        total_rec = sum(t.amount for t in ptx if t.tx_type == "Receivable") or p.project_value
        rec_dues = max(0.0, total_rec - funds_rec)
        disbursed = sum(t.amount for t in ptx if t.tx_type == "Disbursed")
        total_pay = sum(t.amount for t in ptx if t.tx_type == "Payable") or p.estimated_expenses
        pay_dues = max(0.0, total_pay - disbursed)
        cash_flow = funds_rec - disbursed
        pnl = p.project_value - p.estimated_expenses
        rows.append(
            {
                "id": p.id,
                "clientName": p.client_name,
                "projectName": p.project_name,
                "projectStage": p.stage,
                "projectType": p.project_type,
                "financialYear": p.financial_year,
                "tags": json.loads(p.tags_json or "[]"),
                "projectValue": p.project_value,
                "fundsReceived": funds_rec,
                "totalReceivables": total_rec,
                "receivableDues": rec_dues,
                "estimatedExpenses": p.estimated_expenses,
                "disbursedAmount": disbursed,
                "totalPayables": total_pay,
                "payableDues": pay_dues,
                "cashFlow": cash_flow,
                "pnl": pnl,
                "cashFlowPercentage": round((cash_flow / total_rec) * 100, 1) if total_rec else 0.0,
                "pnlPercentage": round((pnl / p.project_value) * 100, 1) if p.project_value else 0.0,
            }
        )
    return {"paymentsDataList": rows, "filteredProjectsCount": len(rows)}


@router.get("/financial/transactions")
def list_financial_transactions(tx_type: Optional[str] = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(ProjectPayment)
    if tx_type:
        q = q.filter(ProjectPayment.tx_type == tx_type)
    proj_map = {p.id: p.project_name for p in db.query(Project).all()}
    return [
        {
            "id": t.id,
            "projectId": t.project_id,
            "projectName": proj_map.get(t.project_id, ""),
            "txType": t.tx_type,
            "partyName": t.party_name,
            "amount": t.amount,
            "tdsRate": t.tds_rate,
            "tdsAmount": t.tds_amount,
            "dueDate": t.due_date,
            "txDate": t.tx_date,
            "status": t.status,
            "mode": t.mode,
            "referenceNo": t.reference_no,
            "notes": t.notes,
        }
        for t in q.order_by(ProjectPayment.id.desc()).all()
    ]


class FinancialTxCreate(BaseModel):
    project_id: int
    tx_type: str
    party_name: str = ""
    amount: float
    tds_rate: float = 0.0
    due_date: str = ""
    tx_date: str = ""
    status: str = "Completed"
    mode: str = "Bank Transfer"
    reference_no: str = ""
    notes: str = ""


@router.post("/financial/transactions")
def create_financial_tx(body: FinancialTxCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tds_amt = round(body.amount * (body.tds_rate / 100.0), 2)
    row = ProjectPayment(
        project_id=body.project_id,
        tx_type=body.tx_type,
        party_name=body.party_name,
        amount=body.amount,
        tds_rate=body.tds_rate,
        tds_amount=tds_amt,
        due_date=body.due_date,
        tx_date=body.tx_date or _now_str()[0],
        status=body.status,
        mode=body.mode,
        reference_no=body.reference_no,
        notes=body.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.patch("/financial/transactions/{tx_id}")
def settle_financial_tx(tx_id: int, status: str = "Completed", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(ProjectPayment, tx_id)
    if not row:
        raise HTTPException(status_code=404, detail="Record not found")
    row.status = status
    if not row.tx_date:
        row.tx_date = _now_str()[0]
    db.commit()
    return {"ok": True}


# --- Invoices ---
@router.get("/invoices")
def list_invoices(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [
        {
            "id": i.id,
            "invoiceNumber": i.invoice_number,
            "projectId": i.project_id,
            "clientName": i.client_name,
            "issueDate": i.issue_date,
            "dueDate": i.due_date,
            "items": json.loads(i.items_json or "[]"),
            "subtotal": i.subtotal,
            "taxAmount": i.tax_amount,
            "totalAmount": i.total_amount,
            "paidAmount": i.paid_amount,
            "status": i.status,
            "notes": i.notes,
        }
        for i in db.query(Invoice).order_by(Invoice.id.desc()).all()
    ]


class InvoiceCreate(BaseModel):
    project_id: Optional[int] = None
    client_name: str
    issue_date: str
    due_date: str
    items: list[dict[str, Any]] = []
    tax_rate: float = 18.0
    notes: str = ""


@router.post("/invoices")
def create_invoice(body: InvoiceCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subtotal = sum(float(x.get("qty", 1)) * float(x.get("rate", 0)) for x in body.items)
    tax = round(subtotal * (body.tax_rate / 100.0), 2)
    num = f"INV-MMI-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{db.query(Invoice).count() + 1:03d}"
    row = Invoice(
        invoice_number=num,
        project_id=body.project_id,
        client_name=body.client_name,
        issue_date=body.issue_date,
        due_date=body.due_date,
        items_json=json.dumps(body.items),
        subtotal=subtotal,
        tax_amount=tax,
        total_amount=subtotal + tax,
        status="Sent",
        notes=body.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "invoiceNumber": row.invoice_number}


@router.patch("/invoices/{iid}")
def mark_invoice_paid(iid: int, status: str = "Paid", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(Invoice, iid)
    if row:
        row.status = status
        if status == "Paid":
            row.paid_amount = row.total_amount
        db.commit()
    return {"ok": True}


# --- Procurement, Acceptance, Inventory, MB Sheets, Customer Requests ---
@router.get("/procurement/overview")
def procurement_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {
        "requests": [
            {
                "id": r.id, "requestCode": r.request_code, "projectId": r.project_id, "projectName": r.project_name,
                "itemName": r.item_name, "quantity": r.quantity, "unit": r.unit, "requiredDate": r.required_date, "status": r.status,
            }
            for r in db.query(ProcurementRequest).order_by(ProcurementRequest.id.desc()).all()
        ],
        "rfqs": [
            {
                "id": r.id, "rfqCode": r.rfq_code, "requestId": r.request_id, "vendorId": r.vendor_id,
                "vendorName": r.vendor_name, "itemSummary": r.item_summary, "quotedAmount": r.quoted_amount,
                "deliveryDays": r.delivery_days, "status": r.status, "notes": r.notes,
            }
            for r in db.query(RFQ).order_by(RFQ.id.desc()).all()
        ],
        "orders": [
            {
                "id": o.id, "poNumber": o.po_number, "projectId": o.project_id, "projectName": o.project_name,
                "vendorName": o.vendor_name, "totalAmount": o.total_amount, "status": o.status,
                "expectedDelivery": o.expected_delivery, "acceptedQty": o.accepted_qty, "acceptanceNotes": o.acceptance_notes,
            }
            for o in db.query(PurchaseOrder).order_by(PurchaseOrder.id.desc()).all()
        ],
    }


class MaterialRequestCreate(BaseModel):
    project_id: Optional[int] = None
    project_name: str = ""
    item_name: str
    quantity: float = 1.0
    unit: str = "Nos"
    required_date: str = ""


@router.post("/procurement/requests")
def create_material_request(body: MaterialRequestCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = ProcurementRequest(
        request_code=f"MR-2026-{db.query(ProcurementRequest).count() + 15:03d}",
        project_id=body.project_id,
        project_name=body.project_name,
        item_name=body.item_name,
        quantity=body.quantity,
        unit=body.unit,
        required_date=body.required_date or _now_str()[0],
        requested_by_id=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "requestCode": row.request_code}


class RfqCreate(BaseModel):
    request_id: Optional[int] = None
    vendor_id: Optional[int] = None
    vendor_name: str
    item_summary: str
    quoted_amount: float = 0.0
    delivery_days: int = 7


@router.post("/procurement/rfqs")
def create_rfq(body: RfqCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = RFQ(
        rfq_code=f"RFQ-2026-{db.query(RFQ).count() + 10:03d}",
        request_id=body.request_id,
        vendor_id=body.vendor_id,
        vendor_name=body.vendor_name,
        item_summary=body.item_summary,
        quoted_amount=body.quoted_amount,
        delivery_days=body.delivery_days,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "rfqCode": row.rfq_code}


class PoCreate(BaseModel):
    project_id: Optional[int] = None
    project_name: str = ""
    vendor_id: Optional[int] = None
    vendor_name: str
    total_amount: float
    expected_delivery: str = ""


@router.post("/procurement/orders")
def create_po(body: PoCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = PurchaseOrder(
        po_number=f"PO-2026-{db.query(PurchaseOrder).count() + 22:03d}",
        project_id=body.project_id,
        project_name=body.project_name,
        vendor_id=body.vendor_id,
        vendor_name=body.vendor_name,
        total_amount=body.total_amount,
        expected_delivery=body.expected_delivery or _now_str()[0],
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "poNumber": row.po_number}


@router.patch("/procurement/orders/{oid}/accept")
def accept_delivery(oid: int, accepted_qty: float = 1.0, notes: str = "Verified at site", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(PurchaseOrder, oid)
    if not row:
        raise HTTPException(status_code=404, detail="PO not found")
    row.status = "Accepted"
    row.accepted_qty = accepted_qty
    row.acceptance_notes = notes
    db.commit()
    return {"ok": True}


@router.get("/inventory")
def list_inventory(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [
        {
            "id": i.id, "sku": i.sku, "name": i.name, "category": i.category, "unit": i.unit,
            "stockQty": i.stock_qty, "reorderLevel": i.reorder_level, "unitCost": i.unit_cost, "warehouse": i.warehouse,
        }
        for i in db.query(InventoryItem).order_by(InventoryItem.id.desc()).all()
    ]


class InventoryCreate(BaseModel):
    sku: str
    name: str
    category: str = "Hardware"
    unit: str = "Pcs"
    stock_qty: float = 0.0
    reorder_level: float = 10.0
    unit_cost: float = 0.0
    warehouse: str = "Main Store"


@router.post("/inventory")
def add_inventory(body: InventoryCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = InventoryItem(**body.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.patch("/inventory/{iid}")
def adjust_inventory(iid: int, delta: float, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(InventoryItem, iid)
    if not row:
        raise HTTPException(status_code=404, detail="Item not found")
    row.stock_qty = max(0.0, row.stock_qty + delta)
    db.commit()
    return {"stockQty": row.stock_qty}


@router.get("/mb-sheets")
def list_mb_sheets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [
        {
            "id": m.id, "projectId": m.project_id, "projectName": m.project_name, "title": m.title,
            "roomName": m.room_name, "items": json.loads(m.items_json or "[]"), "totalArea": m.total_area, "totalAmount": m.total_amount,
        }
        for m in db.query(MeasurementSheet).order_by(MeasurementSheet.id.desc()).all()
    ]


class MbSheetCreate(BaseModel):
    project_id: Optional[int] = None
    project_name: str = ""
    title: str
    room_name: str = "Living Room"
    items: list[dict[str, Any]] = []


@router.post("/mb-sheets")
def create_mb_sheet(body: MbSheetCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    total_area = sum(float(x.get("length", 0)) * float(x.get("width", 0)) * float(x.get("qty", 1)) for x in body.items)
    total_amount = sum(float(x.get("length", 0)) * float(x.get("width", 0)) * float(x.get("qty", 1)) * float(x.get("rate", 0)) for x in body.items)
    row = MeasurementSheet(
        project_id=body.project_id,
        project_name=body.project_name,
        title=body.title,
        room_name=body.room_name,
        items_json=json.dumps(body.items),
        total_area=round(total_area, 2),
        total_amount=round(total_amount, 2),
        created_by_id=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.get("/customer-requests")
def list_customer_requests(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [
        {
            "id": c.id, "ticketCode": c.ticket_code, "clientName": c.client_name, "projectName": c.project_name,
            "subject": c.subject, "category": c.category, "priority": c.priority, "status": c.status,
            "assignedTo": users_map.get(c.assigned_to_id or 0, ""), "description": c.description,
        }
        for c in db.query(CustomerRequest).order_by(CustomerRequest.id.desc()).all()
    ]


class CustomerRequestCreate(BaseModel):
    client_name: str
    project_name: str = ""
    subject: str
    category: str = "Snag / Warranty"
    priority: str = "Medium"
    description: str = ""


@router.post("/customer-requests")
def create_customer_request(body: CustomerRequestCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = CustomerRequest(
        ticket_code=f"CR-{db.query(CustomerRequest).count() + 105}",
        client_name=body.client_name,
        project_name=body.project_name,
        subject=body.subject,
        category=body.category,
        priority=body.priority,
        description=body.description,
        assigned_to_id=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "ticketCode": row.ticket_code}


@router.patch("/customer-requests/{cid}")
def update_customer_request(cid: int, status: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(CustomerRequest, cid)
    if row:
        row.status = status
        db.commit()
    return {"ok": True}


# --- Drive / Resources ---
@router.get("/resources")
def list_drive_resources(
    path: str = "/",
    global_: bool = Query(False, alias="global"),
    scope: Optional[str] = None,
    lead_id: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if lead_id is not None:
        items = (
            db.query(DriveItem)
            .filter((DriveItem.lead_id == lead_id) | (DriveItem.scope == f"Lead:{lead_id}"))
            .order_by(DriveItem.item_type.desc(), DriveItem.id.desc())
            .all()
        )
    else:
        target_scope = scope or ("Global Data" if global_ else "My Company")
        items = db.query(DriveItem).filter_by(scope=target_scope, parent_path=path).order_by(DriveItem.item_type.desc(), DriveItem.id.desc()).all()
    return [
        {
            "id": i.id,
            "scope": i.scope,
            "parentPath": i.parent_path,
            "itemType": i.item_type,
            "name": i.name,
            "description": i.description,
            "fileUrl": i.file_url,
            "sizeBytes": i.size_bytes,
            "tags": json.loads(i.tags_json or "[]"),
            "leadId": i.lead_id,
            "uploadedBy": i.uploaded_by_name,
            "uploadedAt": i.uploaded_at.strftime("%Y-%m-%d") if i.uploaded_at else "",
        }
        for i in items
    ]


@router.post("/resources/folder")
def create_drive_folder(name: str, scope: str = "My Company", parent_path: str = "/", description: str = "", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = DriveItem(scope=scope, parent_path=parent_path, item_type="folder", name=name, description=description, uploaded_by_name=user.name)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.post("/resources/upload")
async def upload_drive_file(
    file: UploadFile = File(...),
    scope: str = Form("My Company"),
    parent_path: str = Form("/"),
    description: str = Form(""),
    tags: str = Form(""),
    lead_id: Optional[int] = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    url, size = await save_upload(file, "drive")
    tag_list = [t.strip() for t in tags.split(",") if t.strip()]
    row = DriveItem(
        scope=scope,
        parent_path=parent_path,
        item_type="file",
        name=file.filename or "upload",
        description=description,
        file_url=url,
        size_bytes=size,
        tags_json=json.dumps(tag_list),
        lead_id=lead_id,
        uploaded_by_name=user.name,
    )
    db.add(row)
    if lead_id is not None:
        db.add(LeadActivity(lead_id=lead_id, user_id=user.id, user_name=user.name, activity_type="note", content=f"Uploaded document: {row.name}"))
    db.commit()
    db.refresh(row)
    return {"id": row.id, "fileUrl": url, "leadId": row.lead_id}


@router.delete("/resources/{item_id}")
def delete_drive_item(item_id: int, user: User = Depends(require_perm("drive.delete")), db: Session = Depends(get_db)):
    row = db.get(DriveItem, item_id)
    if row:
        db.delete(row)
        db.commit()
    return {"ok": True}


# --- Chat ---
@router.get("/chat/threads")
def list_chat_threads(channel: str = "hzylochat", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ChatThread).filter_by(channel=channel).order_by(ChatThread.updated_at.desc()).all()
    return [
        {"id": t.id, "channel": t.channel, "projectId": t.project_id, "title": t.title, "stage": t.stage, "unreadCount": t.unread_count, "participantPhone": t.participant_phone}
        for t in rows
    ]


@router.get("/chat/threads/{tid}/messages")
def get_chat_messages(tid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(ChatThread, tid)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    thread.unread_count = 0
    db.commit()
    msgs = db.query(ChatMessage).filter_by(thread_id=tid).order_by(ChatMessage.id.asc()).all()
    return [
        {"id": m.id, "threadId": m.thread_id, "senderName": m.sender_name, "senderType": m.sender_type, "body": m.body, "createdAt": m.created_at.isoformat()}
        for m in msgs
    ]


class ChatSend(BaseModel):
    body: str


@router.post("/chat/threads/{tid}/messages")
def send_chat_message(tid: int, body: ChatSend, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.get(ChatThread, tid)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    msg = ChatMessage(thread_id=tid, sender_id=user.id, sender_name=user.name, sender_type="team", body=body.body)
    thread.updated_at = datetime.now(timezone.utc)
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return {"id": msg.id, "threadId": tid, "senderName": msg.sender_name, "senderType": msg.sender_type, "body": msg.body, "createdAt": msg.created_at.isoformat()}


# --- Integrations, Webhooks, Email Outbox ---
@router.get("/integrations")
def list_integrations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [
        {
            "key": c.key,
            "category": c.category,
            "name": c.name,
            "description": c.description,
            "enabled": c.enabled,
            "config": json.loads(c.config_json or "{}"),
        }
        for c in db.query(IntegrationConfig).order_by(IntegrationConfig.id.asc()).all()
    ]


class IntegrationPatch(BaseModel):
    enabled: Optional[bool] = None
    config: Optional[dict[str, Any]] = None


@router.patch("/integrations/{key}")
def update_integration(key: str, body: IntegrationPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(IntegrationConfig).filter_by(key=key).first()
    if not row:
        raise HTTPException(status_code=404, detail="Integration not found")
    if body.enabled is not None:
        row.enabled = body.enabled
    if body.config is not None:
        row.config_json = json.dumps(body.config)
    db.commit()
    return {"ok": True}


class EmailSendRequest(BaseModel):
    to_email: str
    subject: str
    body: str


@router.post("/integrations/send-email")
def trigger_email(body: EmailSendRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return send_email(db, body.to_email, body.subject, body.body)


@router.post("/integrations/test-webhook")
def test_webhook(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    dispatch_webhooks(db, "hzylo.test", {"triggeredBy": user.email})
    return {"ok": True}


@router.get("/integrations/logs")
def integration_logs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {
        "webhooks": [
            {"id": w.id, "eventName": w.event_name, "targetUrl": w.target_url, "statusCode": w.status_code, "responseBody": w.response_body, "createdAt": w.created_at.isoformat()}
            for w in db.query(WebhookLog).order_by(WebhookLog.id.desc()).limit(20).all()
        ],
        "emails": [
            {"id": e.id, "toEmail": e.to_email, "subject": e.subject, "status": e.status, "createdAt": e.created_at.isoformat()}
            for e in db.query(EmailOutbox).order_by(EmailOutbox.id.desc()).limit(20).all()
        ],
    }
