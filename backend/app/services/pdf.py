"""SVG → PDF rendering for certificates and offer letters."""
from datetime import datetime
from typing import Dict, List, Optional
import base64
import io
import re

from app.db import db, logger

_TOKEN_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}")


def _xml_escape(s) -> str:
    s = "" if s is None else str(s)
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _substitute_svg(svg: str, values: Dict[str, str]) -> str:
    def repl(m):
        k = m.group(1)
        v = values.get(k)
        if v is None or v == "":
            return ""
        if isinstance(v, str) and v.startswith("data:"):
            return v
        return _xml_escape(v)

    return _TOKEN_RE.sub(repl, svg or "")


def _generate_qr_data_uri(text: str) -> str:
    """Build a small PNG QR code data URI using qrcode (pure python)."""
    try:
        import qrcode
        qr = qrcode.QRCode(border=0, box_size=8, error_correction=qrcode.constants.ERROR_CORRECT_M)
        qr.add_data(text)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception as e:
        logger.warning(f"QR generation failed: {e}")
        return ""


def _decode_data_uri(data_uri: str) -> Optional[bytes]:
    if not data_uri or "," not in data_uri:
        return None
    try:
        return base64.b64decode(data_uri.split(",", 1)[1])
    except Exception:
        return None


def _parse_svg_dimensions(svg: str) -> Optional[tuple]:
    if not svg:
        return None
    vb = re.search(r'viewBox\s*=\s*["\']\s*([0-9.\-\s,]+)["\']', svg, re.IGNORECASE)
    if vb:
        nums = [float(x) for x in re.split(r"[\s,]+", vb.group(1).strip()) if x]
        if len(nums) == 4 and nums[2] > 0 and nums[3] > 0:
            return (int(nums[2]), int(nums[3]))
    svg_tag = re.search(r"<svg\b[^>]*>", svg, re.IGNORECASE)
    if svg_tag:
        w = re.search(r'\swidth\s*=\s*["\']?(\d+(?:\.\d+)?)', svg_tag.group(0), re.IGNORECASE)
        h = re.search(r'\sheight\s*=\s*["\']?(\d+(?:\.\d+)?)', svg_tag.group(0), re.IGNORECASE)
        if w and h:
            return (int(float(w.group(1))), int(float(h.group(1))))
    return None


def render_template_pdf(
    svg_pages: List[Dict], values: Dict[str, str], qr_url: Optional[str] = None
) -> Optional[bytes]:
    """
    Render a multi-page SVG template (bg image + svg overlay per page) to a
    single PDF and return the bytes. Returns None on failure / no content.
    """
    if not svg_pages:
        return None
    try:
        import cairosvg
        from PIL import Image
    except ImportError as e:
        logger.warning(f"PDF generation libs unavailable: {e}")
        return None

    enriched_values = dict(values)
    placeholders = set()
    for p in svg_pages:
        placeholders.update(_TOKEN_RE.findall(p.get("svg") or ""))
    if "QR_CODE" in placeholders and qr_url and not enriched_values.get("QR_CODE"):
        enriched_values["QR_CODE"] = _generate_qr_data_uri(qr_url)

    page_images: List["Image.Image"] = []

    for page in svg_pages:
        bg_uri = page.get("background_b64") or ""
        svg_raw = page.get("svg") or ""

        dims = _parse_svg_dimensions(svg_raw)
        bg_bytes = _decode_data_uri(bg_uri) if bg_uri else None
        bg_img = None
        if bg_bytes:
            try:
                bg_img = Image.open(io.BytesIO(bg_bytes)).convert("RGB")
            except Exception as e:
                logger.warning(f"bg image decode failed: {e}")
                bg_img = None

        if not dims and bg_img:
            dims = bg_img.size
        if not dims:
            dims = (794, 1123)

        canvas = Image.new("RGB", dims, "white")
        if bg_img:
            canvas.paste(bg_img.resize(dims, Image.LANCZOS), (0, 0))

        if svg_raw.strip():
            filled = _substitute_svg(svg_raw, enriched_values)
            try:
                png_bytes = cairosvg.svg2png(
                    bytestring=filled.encode("utf-8"),
                    output_width=dims[0],
                    output_height=dims[1],
                )
                overlay = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
                canvas_rgba = canvas.convert("RGBA")
                canvas_rgba.alpha_composite(overlay)
                canvas = canvas_rgba.convert("RGB")
            except Exception as e:
                logger.warning(f"svg2png failed: {e}")

        page_images.append(canvas)

    if not page_images:
        return None

    out = io.BytesIO()
    first, *rest = page_images
    first.save(
        out,
        format="PDF",
        save_all=True,
        append_images=rest,
        resolution=150.0,
    )
    return out.getvalue()


def _friendly_date(s) -> str:
    if not s:
        return ""
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00")).strftime("%d %B %Y")
    except Exception:
        pass
    try:
        return datetime.strptime(str(s)[:10], "%Y-%m-%d").strftime("%d %B %Y")
    except Exception:
        return str(s)


def _certificate_values(c: Dict) -> Dict[str, str]:
    name = c.get("student_name") or ""
    cid = c.get("certificate_id") or ""
    return {
        "STUDENT_NAME": name,
        "INTERNSHIP_DOMAIN": c.get("domain") or "",
        "START_DATE": _friendly_date(c.get("start_date") or c.get("from_date")),
        "END_DATE": _friendly_date(c.get("completion_date") or c.get("till_date")),
        "CERTIFICATE_ID": cid,
        "ISSUE_DATE": _friendly_date(c.get("issue_date") or c.get("completion_date")),
        "name": name,
        "student_name": name,
        "id": cid,
        "certificate_id": cid,
        "domain": c.get("domain") or "",
        "duration": c.get("duration") or "",
        "from_date": _friendly_date(c.get("start_date")),
        "till_date": _friendly_date(c.get("completion_date")),
        "completion_date": _friendly_date(c.get("completion_date")),
        "issue_date": _friendly_date(c.get("issue_date") or c.get("completion_date")),
        "date": _friendly_date(c.get("issue_date") or c.get("completion_date")),
    }


def _offer_letter_values(letter: Dict) -> Dict[str, str]:
    name = letter.get("student_name") or ""
    oid = letter.get("offer_id") or ""
    base = {
        "name": name,
        "student_name": name,
        "domain": letter.get("domain") or "",
        "id": oid,
        "offer_id": oid,
        "issue_date": _friendly_date(letter.get("issue_date")),
        "stipend": letter.get("stipend") or "",
        "allowance": letter.get("allowance") or "",
        "acceptance_date": _friendly_date(letter.get("acceptance_date")),
        "start_date": _friendly_date(letter.get("start_date")),
        "end_date": _friendly_date(letter.get("end_date")),
        "from_date": _friendly_date(letter.get("start_date")),
        "till_date": _friendly_date(letter.get("end_date")),
    }
    for k, v in (letter.get("extra_fields") or {}).items():
        base.setdefault(k, v)
    return base


async def build_offer_letter_pdf(offer: Dict, frontend_url: str) -> Optional[bytes]:
    tpl = await db.doc_templates.find_one({"type": "offer_letter"})
    if tpl:
        pages = tpl.get("svg_pages") or []
        if not pages and tpl.get("svg"):
            pages = [{"background_b64": "", "svg": tpl["svg"]}]
        if pages:
            values = _offer_letter_values(offer)
            pdf = render_template_pdf(pages, values)
            if pdf:
                return pdf
    # Fallback: plain-text PDF so admin always gets a deliverable file.
    return _build_offer_letter_fallback_pdf(offer)


def _build_offer_letter_fallback_pdf(offer: Dict) -> Optional[bytes]:
    """Render a clean plain-text offer letter using fpdf2. Used when the SVG
    template hasn't been configured yet, so admins still get a usable PDF."""
    try:
        from fpdf import FPDF
    except Exception as e:
        logger.warning(f"fpdf2 unavailable for offer-letter fallback: {e}")
        return None
    try:
        v = _offer_letter_values(offer)
        pdf = FPDF(orientation="P", unit="mm", format="A4")
        pdf.set_auto_page_break(auto=True, margin=20)
        pdf.add_page()

        # Header
        pdf.set_font("Helvetica", "B", 18)
        pdf.set_text_color(10, 10, 10)
        pdf.cell(0, 10, "CHAND WEB TECHNOLOGY PRIVATE LIMITED", new_x="LMARGIN", new_y="NEXT", align="L")
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(90, 90, 90)
        pdf.cell(0, 5, "CIN U62012KA2025PTC201894  |  Bengaluru, Karnataka, India", new_x="LMARGIN", new_y="NEXT")
        pdf.cell(0, 5, "info@chandwebtechnology.com  |  chandwebtechnology.com", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(6)
        pdf.set_draw_color(0, 47, 167)
        pdf.set_line_width(0.6)
        pdf.line(20, pdf.get_y(), 190, pdf.get_y())
        pdf.ln(8)

        # Title block
        pdf.set_text_color(10, 10, 10)
        pdf.set_font("Helvetica", "B", 22)
        pdf.cell(0, 10, "Internship Offer Letter", new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 10)
        pdf.set_text_color(80, 80, 80)
        pdf.cell(0, 6, f"Offer ID: {v.get('offer_id','')}", new_x="LMARGIN", new_y="NEXT")
        pdf.cell(0, 6, f"Issue Date: {v.get('issue_date','')}", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(8)

        # Body
        pdf.set_text_color(20, 20, 20)
        pdf.set_font("Helvetica", "", 11)
        pdf.multi_cell(0, 6, f"Dear {v.get('student_name','')},")
        pdf.ln(2)
        body = (
            f"We are pleased to offer you an internship in the role of "
            f"{v.get('domain','')} at Chand Web Technology Private Limited.\n\n"
            f"Duration: {v.get('start_date','')} to {v.get('end_date','')}.\n"
            f"Stipend / Allowance: {v.get('stipend') or v.get('allowance') or 'As per company policy.'}\n\n"
            f"This internship is a learning-led role. You will be assigned weekly tasks via your "
            f"intern portal at /tasks using this Offer ID. On successful completion you will receive "
            f"a verifiable digital completion certificate.\n\n"
            f"Please confirm your acceptance by replying to this email. We look forward to having you on the team.\n"
        )
        pdf.multi_cell(0, 6, body)
        pdf.ln(8)

        # Signature
        pdf.set_font("Helvetica", "", 11)
        pdf.multi_cell(0, 6, "Warm regards,")
        pdf.set_font("Helvetica", "B", 11)
        pdf.multi_cell(0, 6, "Chandru")
        pdf.set_font("Helvetica", "", 10)
        pdf.set_text_color(90, 90, 90)
        pdf.multi_cell(0, 5, "Founder · Chand Web Technology Private Limited")

        out = pdf.output(dest="S")
        if isinstance(out, str):
            out = out.encode("latin-1")
        return bytes(out)
    except Exception as e:
        logger.error(f"Offer-letter fallback PDF generation failed: {e}")
        return None


async def build_certificate_pdf(cert: Dict, frontend_url: str) -> Optional[bytes]:
    tpl = await db.doc_templates.find_one({"type": "certificate"})
    if not tpl:
        return None
    pages = tpl.get("svg_pages") or []
    if not pages and tpl.get("svg"):
        pages = [{"background_b64": "", "svg": tpl["svg"]}]
    if not pages:
        return None
    values = _certificate_values(cert)
    qr_url = f"{frontend_url.rstrip('/')}/verify-certificate?id={cert.get('certificate_id', '')}"
    return render_template_pdf(pages, values, qr_url=qr_url)
