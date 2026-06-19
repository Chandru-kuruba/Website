"""All Pydantic request/response models used across the API."""
from datetime import datetime
from typing import List, Optional, Literal, Dict

from pydantic import BaseModel, EmailStr, Field


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    totp_code: Optional[str] = None


class TOTPSetupVerifyIn(BaseModel):
    code: str


class TOTPDisableIn(BaseModel):
    password: str
    code: str


class WhatsAppGroupIn(BaseModel):
    domain: str
    group_link: str
    note: Optional[str] = None


class LeadIn(BaseModel):
    name: str
    email: EmailStr
    phone: Optional[str] = None
    company: Optional[str] = None
    country: Optional[str] = None
    industry: Optional[str] = None
    service: Optional[str] = None
    budget: Optional[str] = None
    message: str
    form_type: Literal["contact", "quote", "consultation"] = "contact"
    source_url: Optional[str] = None
    website_url: Optional[str] = None  # honeypot — must be empty


class ProjectIn(BaseModel):
    name: str
    industry: str
    url: str
    thumbnail: Optional[str] = None
    screenshots: List[str] = []
    description: str
    features: List[str] = []
    technologies: List[str] = []
    is_published: bool = True


class AppointmentIn(BaseModel):
    name: str
    email: EmailStr
    phone: Optional[str] = None
    company: Optional[str] = None
    country: Optional[str] = None
    timezone: str  # IANA tz e.g. "America/New_York"
    slot_utc: datetime  # the slot start time in UTC
    duration_min: int = 30
    topic: Optional[str] = None
    notes: Optional[str] = None
    website_url: Optional[str] = None  # honeypot — must be empty


class InternshipApplicationIn(BaseModel):
    name: str
    email: EmailStr
    phone: str
    college: str
    degree: str
    year: str
    domain: str
    linkedin: Optional[str] = None
    github: Optional[str] = None
    resume_url: Optional[str] = None
    cover_note: Optional[str] = None
    referred_by: Optional[str] = None  # offer letter ID of referring intern
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_content: Optional[str] = None
    heard_from: Optional[str] = None
    heard_from_other: Optional[str] = None
    resume_filename: Optional[str] = None
    resume_b64: Optional[str] = None
    website_url: Optional[str] = None  # honeypot


class CertificateIn(BaseModel):
    student_name: str
    student_email: Optional[EmailStr] = None
    domain: str
    duration: str
    start_date: Optional[str] = None
    completion_date: str
    application_id: Optional[str] = None
    offer_id: Optional[str] = None
    letter_recommendation: bool = False
    letter_appreciation: bool = False
    certificate_url: Optional[str] = None
    require_payment: bool = True


class BlogPostIn(BaseModel):
    title: str
    slug: Optional[str] = None
    category: str
    excerpt: str
    content: str
    cover_image: Optional[str] = None
    tags: List[str] = []
    is_published: bool = True


class TestimonialIn(BaseModel):
    name: str
    role: Optional[str] = None
    company: Optional[str] = None
    avatar: Optional[str] = None
    quote: str
    rating: int = 5


class TeamMemberIn(BaseModel):
    name: str
    role: str
    bio: Optional[str] = None
    avatar: Optional[str] = None
    linkedin: Optional[str] = None
    order: int = 0


class VisitorIn(BaseModel):
    session_id: str
    page: str
    project_id: Optional[str] = None
    referrer: Optional[str] = None
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    device: Optional[str] = None
    browser: Optional[str] = None
    os: Optional[str] = None
    screen: Optional[str] = None
    timezone: Optional[str] = None
    language: Optional[str] = None


class LeadStatusUpdate(BaseModel):
    status: Literal["new", "contacted", "qualified", "won", "lost"]


# ---- Document template models (certificate + offer letter) ----

class FieldOverlay(BaseModel):
    key: str
    label: str
    x: float = 50.0
    y: float = 50.0
    font_size: int = 24
    color: str = "#0A0A0A"
    font_weight: str = "normal"
    font_family: str = "serif"
    align: str = "center"
    max_width: float = 60.0
    placeholder: str = ""


class TemplatePage(BaseModel):
    image_b64: Optional[str] = None
    width: int = 1240
    height: int = 1754
    fields: List[FieldOverlay] = []


class SvgPage(BaseModel):
    background_b64: Optional[str] = None
    svg: Optional[str] = None


class DocTemplateIn(BaseModel):
    type: Literal["certificate", "offer_letter"]
    svg: Optional[str] = None
    svg_pages: List[SvgPage] = []
    pages: List[TemplatePage] = []


class OfferLetterIn(BaseModel):
    student_name: str
    student_email: Optional[EmailStr] = None
    domain: str
    issue_date: str
    application_id: Optional[str] = None
    stipend: Optional[str] = None
    allowance: Optional[str] = None
    acceptance_date: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    extra_fields: Dict[str, str] = {}
    notes: Optional[str] = None


class CertificatePricingIn(BaseModel):
    amount_inr: int = Field(gt=0, le=100000)
    currency: str = "INR"
    title: str
    subtitle: str
    features: List[str] = []


class LegalPageIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)


class PaymentOrderIn(BaseModel):
    certificate_id: str


class PaymentVerifyIn(BaseModel):
    certificate_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
