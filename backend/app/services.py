from __future__ import annotations

import csv
import io
import json
import re
import smtplib
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any

import httpx
from fastapi import UploadFile
from openpyxl import Workbook, load_workbook
from sqlalchemy.orm import Session

from .config import ANTHROPIC_API_KEY, SMTP_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_USER, UPLOAD_DIR
from .models import EmailOutbox, IntegrationConfig, Lead, Project, Task, WebhookLog


async def save_upload(file: UploadFile, subdir: str = "general") -> tuple[str, int]:
    """Save uploaded file to local storage (S3-equivalent) and return URL path + size."""
    safe_dir = UPLOAD_DIR / re.sub(r"[^a-zA-Z0-9_-]", "_", subdir)
    safe_dir.mkdir(parents=True, exist_ok=True)
    ext = Path(file.filename or "file.bin").suffix
    name = f"{uuid.uuid4().hex[:12]}{ext}"
    content = await file.read()
    (safe_dir / name).write_bytes(content)
    return f"/uploads/{safe_dir.name}/{name}", len(content)


def send_email(db: Session, to_email: str, subject: str, body: str) -> dict[str, Any]:
    """Send email via configured SMTP (e.g., Mailpit) and record in SQL EmailOutbox."""
    status_text = "Logged (Localhost)"
    host = SMTP_HOST
    port = SMTP_PORT
    cfg = db.query(IntegrationConfig).filter_by(key="custom_sender_email").first()
    if cfg and cfg.enabled:
        data = json.loads(cfg.config_json or "{}")
        host = data.get("smtp_host") or host
        port = int(data.get("smtp_port") or port or 1025)
    if host:
        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = SMTP_FROM
            msg["To"] = to_email
            msg.set_content(body)
            with smtplib.SMTP(host, port, timeout=5) as server:
                if SMTP_USER:
                    server.starttls()
                    server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
            status_text = f"Sent via {host}:{port}"
        except Exception as exc:
            status_text = f"SMTP fallback logged ({type(exc).__name__})"
    row = EmailOutbox(to_email=to_email, subject=subject, body=body, status=status_text)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "to_email": row.to_email, "subject": row.subject, "status": row.status}


def dispatch_webhooks(db: Session, event_name: str, payload: dict[str, Any]) -> None:
    """Fire configured webhook URLs for CRM lifecycle events and persist delivery logs."""
    cfg = db.query(IntegrationConfig).filter_by(key="webhooks").first()
    if not cfg or not cfg.enabled:
        return
    data = json.loads(cfg.config_json or "{}")
    url = (data.get("webhook_url") or "").strip()
    if not url:
        return
    body = {"event": event_name, "timestamp": datetime.now(timezone.utc).isoformat(), "data": payload}
    code = 0
    resp_text = ""
    try:
        with httpx.Client(timeout=4.0) as client:
            res = client.post(url, json=body)
            code = res.status_code
            resp_text = res.text[:500]
    except Exception as exc:
        resp_text = str(exc)[:300]
    db.add(
        WebhookLog(
            event_name=event_name,
            target_url=url,
            status_code=code,
            response_body=resp_text,
            payload_json=json.dumps(body, default=str),
        )
    )
    db.commit()


def export_xlsx_bytes(sheet_name: str, headers: list[str], rows: list[list[Any]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_name[:31]
    ws.append(headers)
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def parse_tabular_upload(filename: str, content: bytes) -> list[dict[str, str]]:
    """Parse CSV or XLSX bulk upload into normalized lowercased row dicts."""
    if filename.lower().endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(content), read_only=True)
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            return []
        headers = [str(h or "").strip().lower() for h in rows[0]]
        return [{headers[i]: str(val or "").strip() for i, val in enumerate(row) if i < len(headers)} for row in rows[1:]]
    text = content.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    return [{(k or "").strip().lower(): (v or "").strip() for k, v in row.items()} for row in reader]


def build_ics_event(title: str, description: str, date_str: str, time_str: str = "10:00", duration_min: int = 30) -> str:
    clean_date = date_str.replace("-", "")[:8] or datetime.now(timezone.utc).strftime("%Y%m%d")
    hhmm = re.sub(r"[^0-9]", "", time_str or "1000").ljust(4, "0")[:4]
    dtstart = f"{clean_date}T{hhmm}00"
    end_h = (int(hhmm[:2]) + (int(hhmm[2:]) + duration_min) // 60) % 24
    end_m = (int(hhmm[2:]) + duration_min) % 60
    dtend = f"{clean_date}T{end_h:02d}{end_m:02d}00"
    return (
        "BEGIN:VCALENDAR\r\n"
        "VERSION:2.0\r\n"
        "PRODID:-//Hzylo One//one.hzylo//EN\r\n"
        "BEGIN:VEVENT\r\n"
        f"UID:{uuid.uuid4()}@one.hzylo.local\r\n"
        f"DTSTART:{dtstart}\r\n"
        f"DTEND:{dtend}\r\n"
        f"SUMMARY:{title}\r\n"
        f"DESCRIPTION:{description}\r\n"
        "END:VEVENT\r\n"
        "END:VCALENDAR\r\n"
    )


def run_daizy_smart_action(db: Session, prompt: str, user_id: int) -> dict[str, Any]:
    """Execute Smart Actions by Daizy via Anthropic BYOK if configured, else local CRM parser."""
    text = prompt.strip()
    lower = text.lower()
    cfg = db.query(IntegrationConfig).filter_by(key="anthropic_ai").first()
    api_key = ANTHROPIC_API_KEY
    if cfg and cfg.enabled:
        api_key = json.loads(cfg.config_json or "{}").get("api_key") or api_key

    # Deterministic local actions so localhost always creates real records without paid API keys
    if lower.startswith(("create task", "add task", "new task", "remind me")):
        title = re.sub(r"^(create task|add task|new task|remind me to|remind me)\s*:?\s*", "", text, flags=re.I) or "Follow up client"
        next_num = (db.query(Task).count() or 0) + 66
        task = Task(
            code=f"MMI-{next_num}",
            title=title[:200],
            assignee_id=user_id,
            created_by_id=user_id,
            status="Created",
            priority="High" if "urgent" in lower or "high" in lower else "Medium",
            due_date=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        )
        db.add(task)
        db.commit()
        db.refresh(task)
        return {"action": "task_created", "reply": f"Created task {task.code}: {task.title}", "navigate": "/tasks/my-works/board", "entity": {"id": task.id, "code": task.code}}

    if lower.startswith(("create lead", "add lead", "new lead")):
        rest = re.sub(r"^(create lead|add lead|new lead)\s*:?\s*", "", text, flags=re.I)
        phone_match = re.search(r"(\+?\d[\d\s-]{7,14})", rest)
        phone = re.sub(r"\s+", "", phone_match.group(1)) if phone_match else "+919800000000"
        name = re.sub(r"(\+?\d[\d\s-]{7,14})", "", rest).strip(" -:,") or "Walk-in Client"
        lead = Lead(client_name=name[:120], phone=phone, project_name=f"{name[:40]} Residence", assigned_to_id=user_id, sales_owner_id=user_id)
        db.add(lead)
        db.commit()
        db.refresh(lead)
        return {"action": "lead_created", "reply": f"Created lead #{lead.id} for {lead.client_name} ({lead.phone}).", "navigate": "/leadListing", "entity": {"id": lead.id}}

    if lower.startswith(("create project", "add project", "new project")):
        name = re.sub(r"^(create project|add project|new project)\s*:?\s*", "", text, flags=re.I) or "New Interior Project"
        proj = Project(client_name=name.split(" - ")[0][:120], project_name=name[:180], project_owner_id=user_id, sales_owner_id=user_id)
        db.add(proj)
        db.commit()
        db.refresh(proj)
        return {"action": "project_created", "reply": f"Created project #{proj.id}: {proj.project_name}.", "navigate": "/projects", "entity": {"id": proj.id}}

    leads_count = db.query(Lead).count()
    proj_count = db.query(Project).count()
    open_tasks = db.query(Task).filter(Task.status != "Done").count()

    if api_key:
        try:
            with httpx.Client(timeout=12.0) as client:
                r = client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={"x-api-key": api_key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
                    json={
                        "model": "claude-3-5-haiku-latest",
                        "max_tokens": 300,
                        "system": f"You are Daizy, the interior design ERP assistant for Hzylo One (Make My Interiors). Current DB stats: {leads_count} leads, {proj_count} projects, {open_tasks} open tasks. Answer briefly.",
                        "messages": [{"role": "user", "content": text}],
                    },
                )
                if r.is_success:
                    content = r.json().get("content", [{}])[0].get("text", "")
                    if content:
                        return {"action": "ai_answer", "reply": content, "provider": "anthropic"}
        except Exception:
            pass

    return {
        "action": "summary",
        "reply": (
            f"Make My Interiors snapshot: {leads_count} total leads, {proj_count} active/tracked projects, "
            f"and {open_tasks} open tasks. Try: 'Create task Review client moodboard', "
            f"'Add lead Riya Sharma +919820012345', or 'Create project Greenwoods 3BHK'."
        ),
        "provider": "local-daizy",
    }
