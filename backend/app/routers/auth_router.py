from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import (
    create_access_token,
    decode_token,
    generate_totp_secret,
    get_current_user,
    get_totp_uri,
    hash_password,
    verify_password,
    verify_totp_code,
)
from ..db import get_db
from ..models import FormConfig, Lead, Notification, Organization, User, Vendor
from ..permissions import get_user_permissions
from ..services import dispatch_webhooks

router = APIRouter(tags=["auth"])


class LoginRequest(BaseModel):
    email: Optional[str] = None
    phone: Optional[str] = None
    password: Optional[str] = None
    otp: Optional[str] = None


class GoogleLoginRequest(BaseModel):
    email: str = "admin@one.hzylo.local"
    name: str = "BHUSHAN Dehadray"


class TwoFactorVerifyRequest(BaseModel):
    code: str
    temp_token: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class PublicLeadFormSubmission(BaseModel):
    client_name: str
    phone: str
    email: str = ""
    project_name: str = ""
    comment: str = ""


class PublicVendorFormSubmission(BaseModel):
    business_name: str
    phone: str
    email: str = ""
    contact_person: str = ""
    city: str = "Pune"
    description: str = ""


def _user_payload(user: User, org: Organization, db: Session) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "dob": user.dob,
        "roleName": user.role_name,
        "permissions": get_user_permissions(db, user),
        "firstTimeLogin": user.first_time_login,
        "is_two_factor_enabled": user.two_factor_enabled,
        "googleCalendarIntegrated": user.google_calendar_integrated,
        "googleCalendarEmail": user.google_calendar_email,
        "deviceNotifications": user.device_notifications,
        "organization": {
            "id": org.id,
            "name": org.name,
            "plan": org.plan,
            "currencySymbol": org.currency_symbol,
            "currencyCode": org.currency_code,
        },
    }


@router.post("/auth/login")
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user: Optional[User] = None
    if body.email:
        user = db.query(User).filter(User.email == body.email.strip()).first()
    elif body.phone:
        user = db.query(User).filter(User.phone == body.phone.strip()).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    if body.otp:
        # Localhost dev OTP: accept "123456" for phone/OTP login tab
        if body.otp.strip() != "123456":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid OTP (use 123456 on localhost)")
    else:
        if not body.password or not verify_password(body.password, user.password_hash):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    org = db.query(Organization).first()
    if user.two_factor_enabled:
        return {"requires_2fa": True, "temp_token": create_access_token(user, pending_2fa=True)}

    user.last_active_at = datetime.now(timezone.utc)
    db.commit()
    return {"requires_2fa": False, "token": create_access_token(user), "user": _user_payload(user, org, db)}


@router.post("/auth/google")
def google_login(body: GoogleLoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email.strip()).first()
    if not user:
        user = User(
            name=body.name,
            email=body.email.strip(),
            password_hash=hash_password("google-oauth-local"),
            role_name="Admin",
            google_calendar_integrated=True,
            google_calendar_email=body.email.strip(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    org = db.query(Organization).first()
    user.last_active_at = datetime.now(timezone.utc)
    db.commit()
    return {"token": create_access_token(user), "user": _user_payload(user, org, db)}


@router.post("/auth/2fa/setup")
def setup_2fa(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    secret = generate_totp_secret()
    user.two_factor_secret = secret
    db.commit()
    return {"secret": secret, "otpauth_uri": get_totp_uri(secret, user.email)}


@router.post("/auth/2fa/verify")
def verify_2fa(body: TwoFactorVerifyRequest, db: Session = Depends(get_db)):
    if not body.temp_token:
        raise HTTPException(status_code=400, detail="Token required")
    payload = decode_token(body.temp_token)
    user = db.get(User, int(payload["sub"]))
    if not user or not verify_totp_code(user.two_factor_secret, body.code):
        raise HTTPException(status_code=400, detail="Invalid 2FA verification code")
    user.two_factor_enabled = True
    user.last_active_at = datetime.now(timezone.utc)
    db.commit()
    org = db.query(Organization).first()
    return {"token": create_access_token(user), "user": _user_payload(user, org, db)}


@router.post("/auth/2fa/enable")
def enable_2fa(body: TwoFactorVerifyRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_totp_code(user.two_factor_secret, body.code):
        raise HTTPException(status_code=400, detail="Invalid TOTP code")
    user.two_factor_enabled = True
    db.commit()
    return {"enabled": True}


@router.post("/auth/2fa/disable")
def disable_2fa(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.two_factor_enabled = False
    user.two_factor_secret = ""
    db.commit()
    return {"enabled": False}


@router.post("/auth/change-password")
def change_password(body: ChangePasswordRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if len(body.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}


@router.get("/auth/public-form/{form_type}/{form_id}")
def get_public_form(form_type: str, form_id: str, db: Session = Depends(get_db)):
    cfg = db.query(FormConfig).filter(FormConfig.form_type == form_type.upper()).first()
    org = db.query(Organization).first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Form not found")
    return {
        "organizationName": org.name if org else "Make My Interiors",
        "formType": cfg.form_type,
        "formId": cfg.form_id,
        "primaryColor": cfg.primary_color,
        "companyMessage": cfg.company_message,
        "submitButtonName": cfg.submit_button_name,
        "thankYouMessage": cfg.thank_you_message,
        "emailField": cfg.email_field,
        "phoneField": cfg.phone_field,
        "commentField": cfg.comment_field,
    }


@router.post("/auth/public-form/LEAD/{form_id}")
def submit_public_lead_form(form_id: str, body: PublicLeadFormSubmission, db: Session = Depends(get_db)):
    lead = Lead(
        client_name=body.client_name,
        phone=body.phone,
        email=body.email,
        project_name=body.project_name or f"{body.client_name} Inquiry",
        description=body.comment,
        latest_remark=body.comment,
        source="Lead Form",
        status="Created",
        assigned_to_id=1,
        sales_owner_id=1,
    )
    db.add(lead)
    db.add(Notification(category="Client", title="Public Lead Form Submission", body=f"{body.client_name} submitted an inquiry.", link="/leadListing"))
    db.commit()
    db.refresh(lead)
    dispatch_webhooks(db, "lead.created", {"id": lead.id, "clientName": lead.client_name, "source": "Lead Form"})
    return {"ok": True, "leadId": lead.id}


@router.post("/auth/public-form/VENDOR/{form_id}")
def submit_public_vendor_form(form_id: str, body: PublicVendorFormSubmission, db: Session = Depends(get_db)):
    vendor = Vendor(
        business_name=body.business_name,
        phone=body.phone,
        email=body.email,
        contact_person=body.contact_person or body.business_name,
        city=body.city,
        description=body.description,
        categories_json=json.dumps(["Misc."]),
    )
    db.add(vendor)
    db.add(Notification(category="User", title="New Vendor Registration", body=f"{body.business_name} registered via Vendor Form.", link="/vendorListing"))
    db.commit()
    db.refresh(vendor)
    return {"ok": True, "vendorId": vendor.id}
