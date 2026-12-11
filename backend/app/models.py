from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Organization(Base):
    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, default="Make My Interiors")
    plan = Column(String(40), nullable=False, default="Enterprise")  # Growth | Professional | Enterprise
    phone = Column(String(40), default="+91-9667413741")
    currency_symbol = Column(String(10), default="₹")
    currency_code = Column(String(10), default="INR")
    purchased_licenses = Column(Integer, default=12)
    # Supplier / Business Profile
    profile_completed = Column(Boolean, default=False)
    profile_name = Column(String(200), default="")
    profile_phone = Column(String(40), default="")
    profile_email = Column(String(200), default="")
    years_of_experience = Column(Integer, default=0)
    projects_completed = Column(Integer, default=0)
    categories_json = Column(Text, default="[]")
    sub_categories_json = Column(Text, default="[]")
    city = Column(String(120), default="Pune")
    state = Column(String(120), default="Maharashtra")
    country = Column(String(120), default="India")
    gst_number = Column(String(60), default="")
    about_text = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True)
    name = Column(String(80), unique=True, nullable=False)
    description = Column(String(255), default="")
    is_global = Column(Boolean, default=False)
    permissions_json = Column(Text, default='["all"]')


class UserGroup(Base):
    __tablename__ = "user_groups"

    id = Column(Integer, primary_key=True)
    name = Column(String(120), unique=True, nullable=False)
    member_ids_json = Column(Text, default="[]")
    created_at = Column(DateTime, default=utcnow)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(160), nullable=False)
    email = Column(String(200), unique=True, nullable=False, index=True)
    phone = Column(String(40), default="")
    dob = Column(String(30), default="")
    password_hash = Column(String(255), nullable=False)
    role_name = Column(String(80), default="Sales")
    manager_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    is_active = Column(Boolean, default=True)
    first_time_login = Column(Boolean, default=False)
    two_factor_enabled = Column(Boolean, default=False)
    two_factor_secret = Column(String(64), default="")
    google_calendar_integrated = Column(Boolean, default=False)
    google_calendar_email = Column(String(200), default="")
    device_notifications = Column(Boolean, default=True)
    cookie_consent_json = Column(Text, default='{"essential":true,"analytics":true,"marketing":false}')
    last_active_at = Column(DateTime, default=utcnow)
    created_at = Column(DateTime, default=utcnow)


class ConfigOption(Base):
    __tablename__ = "config_options"

    id = Column(String(64), primary_key=True)
    config_type = Column(String(60), nullable=False, index=True)
    name = Column(String(160), nullable=False)
    color_code = Column(String(32), default="#E6E6E6")
    sort_order = Column(Integer, default=0)
    readonly = Column(Boolean, default=False)
    terminate_state = Column(Boolean, default=False)
    editable = Column(Boolean, default=True)
    action_ids_json = Column(Text, default="[]")


class Lead(Base):
    __tablename__ = "leads"

    id = Column(Integer, primary_key=True, index=True)
    client_name = Column(String(255), nullable=False)
    phone = Column(String(60), nullable=False)
    country_code = Column(String(16), default="+91")
    email = Column(String(200), default="")
    role = Column(String(80), default="Owner")
    alternate_contacts_json = Column(Text, default="[]")
    allow_multiple_phone = Column(Boolean, default=False)
    project_name = Column(String(255), default="")
    sales_owner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    assigned_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    status = Column(String(120), default="Created", index=True)
    budget = Column(String(120), default="")
    scope = Column(String(160), default="")
    project_type = Column(String(80), default="Residential")
    tentative_start_date = Column(String(32), default="")
    financial_year = Column(String(20), default="2026-27")
    description = Column(Text, default="")
    latest_remark = Column(Text, default="")
    source = Column(String(120), default="Website")
    meta_details = Column(String(255), default="")
    tags_json = Column(Text, default="[]")
    tax_ids_json = Column(Text, default="[]")
    rating = Column(Integer, default=0)
    is_prospect = Column(Boolean, default=False)
    client_portal_enabled = Column(Boolean, default=True)
    lead_value = Column(Float, default=0.0)
    city = Column(String(120), default="Pune")
    state = Column(String(120), default="Maharashtra")
    country = Column(String(120), default="India")
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class LeadActivity(Base):
    __tablename__ = "lead_activities"

    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("leads.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    user_name = Column(String(160), default="")
    activity_type = Column(String(40), default="remark")  # remark | status | note | followup | call | promotion | welcome
    content = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id"), nullable=True)
    client_name = Column(String(255), nullable=False)
    phone = Column(String(60), default="")
    email = Column(String(200), default="")
    role = Column(String(80), default="Owner")
    project_name = Column(String(255), nullable=False)
    stage = Column(String(80), default="Planning", index=True)
    progress = Column(Float, default=0.0)
    project_owner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    assigned_to_ids_json = Column(Text, default="[]")
    sales_owner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    budget = Column(String(120), default="")
    scope = Column(String(160), default="")
    project_type = Column(String(80), default="Residential")
    tentative_start_date = Column(String(32), default="")
    handover_date = Column(String(32), default="")
    promotion_date = Column(String(32), default="")
    financial_year = Column(String(20), default="2026-27")
    description = Column(Text, default="")
    latest_remark = Column(Text, default="")
    source = Column(String(120), default="Website")
    tags_json = Column(Text, default="[]")
    project_value = Column(Float, default=0.0)
    estimated_expenses = Column(Float, default=0.0)
    is_delayed = Column(Boolean, default=False)
    client_portal_enabled = Column(Boolean, default=True)
    city = Column(String(120), default="Pune")
    state = Column(String(120), default="Maharashtra")
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class FollowUp(Base):
    __tablename__ = "follow_ups"

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id"), nullable=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    followup_type = Column(String(32), default="Callback")  # Callback | Meeting
    assignee_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    title = Column(String(200), nullable=False)
    meet_link = Column(String(500), default="")
    duration_minutes = Column(Integer, default=30)
    scheduled_date = Column(String(32), nullable=False)
    scheduled_time = Column(String(32), default="11:00")
    priority = Column(String(20), default="Medium")  # Low | Medium | High
    status = Column(String(32), default="Pending")  # Pending | Done | Missed | Rescheduled | Cancelled
    reminder_minutes = Column(Integer, default=15)
    notes = Column(Text, default="")
    attachments_json = Column(Text, default="[]")
    reschedule_history_json = Column(Text, default="[]")
    comments_json = Column(Text, default="[]")
    completion_note = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class CallLog(Base):
    __tablename__ = "call_logs"

    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("leads.id"), nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    contact_name = Column(String(200), default="")
    phone = Column(String(60), default="")
    direction = Column(String(20), default="Outbound")  # Inbound | Outbound
    duration_sec = Column(Integer, default=0)
    status = Column(String(40), default="Completed")  # Completed | Missed | No Answer
    notes = Column(Text, default="")
    called_at = Column(DateTime, default=utcnow)


class Task(Base):
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(32), unique=True, nullable=False)
    title = Column(String(255), nullable=False)
    assignee_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    status = Column(String(40), default="Created")  # Created | In-Progress | Done
    review_status = Column(String(40), default="None")  # None | Pending | Approved | Changes Requested
    priority = Column(String(20), default="Medium")  # Critical | High | Medium | Low
    rank = Column(Integer, default=50)
    recurring = Column(String(40), default="Does not repeat")
    reminder = Column(String(64), default="")
    due_date = Column(String(32), default="")
    due_time = Column(String(20), default="5:30 pm")
    project_or_lead_type = Column(String(20), default="")
    project_or_lead_id = Column(Integer, nullable=True)
    project_or_lead_name = Column(String(255), default="")
    description = Column(Text, default="")
    checklists_json = Column(Text, default="[]")
    attachments_json = Column(Text, default="[]")
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)
    activities = relationship("TaskActivity", back_populates="task", cascade="all, delete-orphan")


class TaskActivity(Base):
    __tablename__ = "task_activities"

    id = Column(Integer, primary_key=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    user_name = Column(String(160), default="")
    action = Column(String(120), default="comment")
    comment = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)
    task = relationship("Task", back_populates="activities")


class Quotation(Base):
    __tablename__ = "quotations"

    id = Column(Integer, primary_key=True, index=True)
    reference_number = Column(String(80), unique=True, nullable=False)
    name = Column(String(255), nullable=False)
    quotation_type = Column(String(40), default="Regular")  # Regular | Modular
    source_type = Column(String(20), default="Leads")  # Leads | Projects
    source_id = Column(Integer, nullable=True)
    source_name = Column(String(255), default="")
    status = Column(String(60), default="Created")
    author_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    version = Column(Integer, default=1)
    parent_quotation_id = Column(Integer, nullable=True)
    is_starred = Column(Boolean, default=False)
    pricing_mode = Column(String(20), default="legacy")
    prices_locked = Column(Boolean, default=True)
    prices_locked_at = Column(String(40), default="")
    prices_locked_by_id = Column(Integer, nullable=True)
    prices_locked_by_name = Column(String(160), default="")
    room_order_json = Column(Text, default="[]")
    items_json = Column(Text, default="[]")
    subtotal = Column(Float, default=0.0)
    designing_fee_pct = Column(Float, default=0.0)
    designing_fee_amount = Column(Float, default=0.0)
    other_charges_pct = Column(Float, default=0.0)
    other_charges_amount = Column(Float, default=0.0)
    discount_pct = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)
    tax_pct = Column(Float, default=18.0)
    tax_amount = Column(Float, default=0.0)
    total_amount = Column(Float, default=0.0)
    client_details_json = Column(Text, default="{}")
    material_specs_json = Column(Text, default="[]")
    payment_slabs_json = Column(Text, default="[]")
    terms_text = Column(Text, default="")
    contract_project_id = Column(Integer, nullable=True)
    stage_changed_at = Column(DateTime, nullable=True)
    valid_until = Column(String(32), default="")
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class BoqMasterItem(Base):
    __tablename__ = "boq_master_items"

    id = Column(Integer, primary_key=True, index=True)
    item_name = Column(String(120), nullable=False, index=True)
    item_type = Column(String(200), default="")
    specification = Column(Text, default="")
    default_qty = Column(Float, nullable=True)
    pricing_type = Column(String(32), default="Rate")
    rate = Column(Float, default=0.0)
    fixed_amount = Column(Float, default=0.0)
    is_active = Column(Boolean, default=True)
    created_by_id = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class BoqMasterRequest(Base):
    __tablename__ = "boq_master_requests"

    id = Column(Integer, primary_key=True, index=True)
    quotation_id = Column(Integer, nullable=True)
    item_name = Column(String(120), nullable=False)
    item_type = Column(String(200), default="")
    specification = Column(Text, default="")
    default_qty = Column(Float, nullable=True)
    pricing_type = Column(String(32), default="Rate")
    rate = Column(Float, default=0.0)
    fixed_amount = Column(Float, default=0.0)
    reason = Column(Text, default="")
    requested_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    requested_by_name = Column(String(160), default="")
    status = Column(String(32), default="Pending")
    reviewed_by_id = Column(Integer, nullable=True)
    reviewed_by_name = Column(String(160), default="")
    review_note = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)
    reviewed_at = Column(DateTime, nullable=True)


class MeasurementSheet(Base):
    __tablename__ = "measurement_sheets"

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    project_name = Column(String(255), default="")
    title = Column(String(255), nullable=False)
    room_name = Column(String(120), default="Living Room")
    items_json = Column(Text, default="[]")
    total_area = Column(Float, default=0.0)
    total_amount = Column(Float, default=0.0)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class ChatThread(Base):
    __tablename__ = "chat_threads"

    id = Column(Integer, primary_key=True)
    channel = Column(String(32), default="hzylochat")  # hzylochat | whatsapp
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    title = Column(String(255), nullable=False)
    participant_phone = Column(String(40), default="")
    stage = Column(String(80), default="Planning")
    unread_count = Column(Integer, default=0)
    updated_at = Column(DateTime, default=utcnow)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True)
    thread_id = Column(Integer, ForeignKey("chat_threads.id"), nullable=False, index=True)
    sender_id = Column(Integer, nullable=True)
    sender_name = Column(String(160), nullable=False)
    sender_type = Column(String(32), default="team")  # team | client | ai
    body = Column(Text, nullable=False)
    attachments_json = Column(Text, default="[]")
    created_at = Column(DateTime, default=utcnow)


class PettyTransaction(Base):
    __tablename__ = "petty_transactions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    project_name = Column(String(255), default="")
    tx_type = Column(String(20), nullable=False)  # Expense | Fund
    tx_date = Column(String(32), nullable=False)
    amount = Column(Float, nullable=False)
    category = Column(String(120), default="Site Misc")
    payment_mode = Column(String(60), default="Cash")
    remark = Column(Text, default="")
    receipt_url = Column(String(500), default="")
    approval_status = Column(String(32), default="Pending")  # Pending | Approved | Rejected
    approval_level = Column(String(32), default="Level 1")
    approved_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class ProjectPayment(Base):
    __tablename__ = "project_payments"

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    tx_type = Column(String(32), nullable=False)  # Receivable | FundReceived | Payable | Disbursed
    party_name = Column(String(200), default="")
    amount = Column(Float, nullable=False)
    tds_rate = Column(Float, default=0.0)
    tds_amount = Column(Float, default=0.0)
    due_date = Column(String(32), default="")
    tx_date = Column(String(32), default="")
    status = Column(String(32), default="Pending")  # Pending | Completed | Overdue
    mode = Column(String(60), default="Bank Transfer")
    reference_no = Column(String(120), default="")
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class Invoice(Base):
    __tablename__ = "invoices"

    id = Column(Integer, primary_key=True)
    invoice_number = Column(String(80), unique=True, nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    client_name = Column(String(255), nullable=False)
    issue_date = Column(String(32), nullable=False)
    due_date = Column(String(32), nullable=False)
    items_json = Column(Text, default="[]")
    subtotal = Column(Float, default=0.0)
    tax_amount = Column(Float, default=0.0)
    total_amount = Column(Float, default=0.0)
    paid_amount = Column(Float, default=0.0)
    status = Column(String(32), default="Draft")  # Draft | Sent | Partially Paid | Paid | Overdue
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class ProcurementRequest(Base):
    __tablename__ = "procurement_requests"

    id = Column(Integer, primary_key=True)
    request_code = Column(String(60), unique=True, nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    project_name = Column(String(255), default="")
    item_name = Column(String(255), nullable=False)
    quantity = Column(Float, default=1.0)
    unit = Column(String(32), default="Nos")
    required_date = Column(String(32), default="")
    status = Column(String(32), default="Requested")  # Requested | RFQ Sent | Ordered | Delivered
    requested_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class RFQ(Base):
    __tablename__ = "rfqs"

    id = Column(Integer, primary_key=True)
    rfq_code = Column(String(60), unique=True, nullable=False)
    request_id = Column(Integer, ForeignKey("procurement_requests.id"), nullable=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id"), nullable=True)
    vendor_name = Column(String(255), default="")
    item_summary = Column(String(255), default="")
    quoted_amount = Column(Float, default=0.0)
    delivery_days = Column(Integer, default=7)
    status = Column(String(32), default="Sent")  # Sent | Quoted | Awarded | Rejected
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class PurchaseOrder(Base):
    __tablename__ = "purchase_orders"

    id = Column(Integer, primary_key=True)
    po_number = Column(String(60), unique=True, nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    project_name = Column(String(255), default="")
    vendor_id = Column(Integer, ForeignKey("vendors.id"), nullable=True)
    vendor_name = Column(String(255), default="")
    items_json = Column(Text, default="[]")
    total_amount = Column(Float, default=0.0)
    status = Column(String(32), default="Issued")  # Issued | Dispatched | Partially Accepted | Accepted
    expected_delivery = Column(String(32), default="")
    accepted_qty = Column(Float, default=0.0)
    acceptance_notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class InventoryItem(Base):
    __tablename__ = "inventory_items"

    id = Column(Integer, primary_key=True)
    sku = Column(String(80), unique=True, nullable=False)
    name = Column(String(255), nullable=False)
    category = Column(String(120), default="Hardware")
    unit = Column(String(32), default="Pcs")
    stock_qty = Column(Float, default=0.0)
    reorder_level = Column(Float, default=10.0)
    unit_cost = Column(Float, default=0.0)
    warehouse = Column(String(120), default="Main Store")
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class SalesOrder(Base):
    __tablename__ = "sales_orders"

    id = Column(Integer, primary_key=True)
    order_number = Column(String(60), unique=True, nullable=False)
    quotation_id = Column(Integer, ForeignKey("quotations.id"), nullable=True)
    client_name = Column(String(255), nullable=False)
    project_name = Column(String(255), default="")
    amount = Column(Float, default=0.0)
    status = Column(String(40), default="Pending Response")  # Pending Response | Accepted | In Progress | Delivered
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class CustomerRequest(Base):
    __tablename__ = "customer_requests"

    id = Column(Integer, primary_key=True)
    ticket_code = Column(String(60), unique=True, nullable=False)
    client_name = Column(String(255), nullable=False)
    project_name = Column(String(255), default="")
    subject = Column(String(255), nullable=False)
    category = Column(String(80), default="Snag / Warranty")
    priority = Column(String(20), default="Medium")
    status = Column(String(32), default="Open")  # Open | In Progress | Resolved
    assigned_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    description = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)


class Vendor(Base):
    __tablename__ = "vendors"

    id = Column(Integer, primary_key=True, index=True)
    business_name = Column(String(255), nullable=False)
    phone = Column(String(60), nullable=False)
    country_code = Column(String(16), default="+91")
    email = Column(String(200), default="")
    contact_person = Column(String(160), default="")
    status = Column(String(40), default="Active")
    categories_json = Column(Text, default="[]")
    working_model = Column(String(80), default="Labour + Material only")
    gst = Column(String(60), default="")
    aadhar = Column(String(60), default="")
    pan = Column(String(60), default="")
    description = Column(Text, default="")
    city = Column(String(120), default="Pune")
    state = Column(String(120), default="Maharashtra")
    country = Column(String(120), default="India")
    locations_json = Column(Text, default="[]")
    bank_details_json = Column(Text, default="{}")
    tds_slab = Column(String(60), default="194C - 2%")
    is_global_supplier = Column(Boolean, default=False)
    years_of_experience = Column(Integer, default=5)
    projects_completed = Column(Integer, default=20)
    is_deleted = Column(Boolean, default=False)
    created_at = Column(DateTime, default=utcnow)


class Inspiration(Base):
    __tablename__ = "inspirations"

    id = Column(Integer, primary_key=True)
    scope = Column(String(20), default="Custom")  # Global | Custom
    title = Column(String(255), nullable=False)
    style = Column(String(80), default="Contemporary")
    room_type = Column(String(80), default="Living Room")
    image_url = Column(String(500), nullable=False)
    tags_json = Column(Text, default="[]")
    uploaded_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class VirtualTour(Base):
    __tablename__ = "virtual_tours"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    project_name = Column(String(255), default="")
    tour_type = Column(String(40), default="Virtual Tours")  # Virtual Tours | Concept board
    thumbnail_url = Column(String(500), default="")
    scenes_json = Column(Text, default="[]")
    created_at = Column(DateTime, default=utcnow)


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    work_date = Column(String(32), nullable=False, index=True)
    check_in_time = Column(String(32), default="")
    check_in_location = Column(String(255), default="")
    check_out_time = Column(String(32), default="")
    check_out_location = Column(String(255), default="")
    checkout_approved = Column(Boolean, default=True)
    status = Column(String(32), default="Present")
    lat = Column(Float, default=18.5204)
    lng = Column(Float, default=73.8567)


class FieldVisit(Base):
    __tablename__ = "field_visits"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    project_name = Column(String(255), default="")
    location = Column(String(255), default="")
    visit_date = Column(String(32), default="")
    started_at = Column(String(32), default="")
    ended_at = Column(String(32), default="")
    notes = Column(Text, default="")
    status = Column(String(32), default="Active")  # Active | Completed
    approval_status = Column(String(32), default="Approved")


class LeaveRequest(Base):
    __tablename__ = "leave_requests"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    request_type = Column(String(40), default="Leave Request")  # Leave Request | Apply for WFH
    leave_type = Column(String(40), default="Casual")  # Sick | Casual | Unpaid | Other | WFH
    start_date = Column(String(32), nullable=False)
    end_date = Column(String(32), nullable=False)
    half_day = Column(Boolean, default=False)
    days_count = Column(Float, default=1.0)
    reason = Column(String(250), default="")
    attachment_url = Column(String(500), default="")
    status = Column(String(32), default="Pending")  # Pending | Approved | Rejected
    created_at = Column(DateTime, default=utcnow)


class DriveItem(Base):
    __tablename__ = "drive_items"

    id = Column(Integer, primary_key=True)
    scope = Column(String(32), default="My Company")  # My Company | Global Data
    parent_path = Column(String(255), default="/")
    item_type = Column(String(20), default="file")  # folder | file
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    file_url = Column(String(500), default="")
    size_bytes = Column(Integer, default=0)
    tags_json = Column(Text, default="[]")
    lead_id = Column(Integer, ForeignKey("leads.id"), nullable=True)
    uploaded_by_name = Column(String(160), default="BHUSHAN Dehadray")
    uploaded_at = Column(DateTime, default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True)
    category = Column(String(32), default="User")  # User | Client | Tasks
    title = Column(String(255), nullable=False)
    body = Column(Text, default="")
    link = Column(String(255), default="/dashboard")
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=utcnow)


class Announcement(Base):
    __tablename__ = "announcements"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    summary = Column(Text, default="")
    image_url = Column(String(500), default="")
    published_at = Column(String(32), default="")


class IntegrationConfig(Base):
    __tablename__ = "integration_configs"

    id = Column(Integer, primary_key=True)
    key = Column(String(80), unique=True, nullable=False)
    category = Column(String(80), default="Integrations")
    name = Column(String(160), nullable=False)
    description = Column(Text, default="")
    enabled = Column(Boolean, default=False)
    config_json = Column(Text, default="{}")
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class WebhookLog(Base):
    __tablename__ = "webhook_logs"

    id = Column(Integer, primary_key=True)
    event_name = Column(String(80), nullable=False)
    target_url = Column(String(500), nullable=False)
    status_code = Column(Integer, default=0)
    response_body = Column(Text, default="")
    payload_json = Column(Text, default="{}")
    created_at = Column(DateTime, default=utcnow)


class EmailOutbox(Base):
    __tablename__ = "email_outbox"

    id = Column(Integer, primary_key=True)
    to_email = Column(String(200), nullable=False)
    subject = Column(String(255), nullable=False)
    body = Column(Text, default="")
    status = Column(String(40), default="Logged (Localhost)")
    created_at = Column(DateTime, default=utcnow)


class SubOrg(Base):
    __tablename__ = "sub_orgs"

    id = Column(Integer, primary_key=True)
    name = Column(String(200), nullable=False)
    city = Column(String(120), default="")
    manager_name = Column(String(160), default="")
    users_count = Column(Integer, default=1)
    projects_count = Column(Integer, default=0)
    status = Column(String(40), default="Active")
    created_at = Column(DateTime, default=utcnow)


class FormConfig(Base):
    __tablename__ = "form_configs"

    id = Column(Integer, primary_key=True)
    form_type = Column(String(20), unique=True, nullable=False)  # LEAD | VENDOR
    form_id = Column(String(80), nullable=False)
    primary_color = Column(String(32), default="#fc5e6a")
    company_message = Column(String(500), default="Tell us about your interior project")
    submit_button_name = Column(String(80), default="Submit Inquiry")
    thank_you_message = Column(String(300), default="Thank you! Our team will reach out shortly.")
    email_field = Column(Boolean, default=True)
    phone_field = Column(Boolean, default=True)
    comment_field = Column(Boolean, default=True)
    country_iso = Column(String(10), default="IN")
