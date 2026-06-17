"""Default legal-page bodies and sanitisation used by routers + seed."""
import bleach

LEGAL_SLUGS = {"terms", "privacy", "cookies"}

DEFAULT_LEGAL = {
    "terms": {
        "title": "Terms & Conditions",
        "content": (
            "<h2>1. Acceptance of Terms</h2>"
            "<p>By accessing or using the services provided by Chand Web Technology Private Limited "
            "(\"Company\", \"we\", \"us\"), you agree to be bound by these Terms & Conditions.</p>"
            "<h2>2. Services</h2>"
            "<p>We provide software development, web design, internship programs, and related "
            "consulting services. The scope of every engagement is documented separately in a "
            "proposal or statement of work.</p>"
            "<h2>3. Payments</h2>"
            "<p>Fees, milestones, and refund policy are governed by the specific agreement signed "
            "between you and the Company. Online payments are processed via Razorpay.</p>"
            "<h2>4. Intellectual Property</h2>"
            "<p>All trademarks, logos and content on this website are the property of Chand Web "
            "Technology Private Limited unless otherwise stated.</p>"
            "<h2>5. Limitation of Liability</h2>"
            "<p>To the maximum extent permitted by law, the Company shall not be liable for any "
            "indirect, incidental or consequential damages arising out of the use of our services.</p>"
            "<h2>6. Governing Law</h2>"
            "<p>These terms are governed by the laws of India. Disputes shall be subject to the "
            "exclusive jurisdiction of the courts at Bengaluru, Karnataka.</p>"
            "<h2>7. Contact</h2>"
            "<p>For any questions about these Terms, please email "
            "<a href=\"mailto:chandru@chandwebtechnology.com\">chandru@chandwebtechnology.com</a>.</p>"
        ),
    },
    "privacy": {
        "title": "Privacy Policy",
        "content": (
            "<h2>1. Information We Collect</h2>"
            "<p>We collect information you provide directly (such as name, email, phone, and "
            "details submitted via forms) and basic technical data (IP address, device, pages "
            "viewed) for analytics and security.</p>"
            "<h2>2. How We Use Information</h2>"
            "<p>Your information is used to respond to enquiries, deliver services, send "
            "transactional emails, issue certificates, and improve our offerings. We never sell "
            "your personal data.</p>"
            "<h2>3. Cookies</h2>"
            "<p>We use first-party cookies for session management and analytics. You may disable "
            "cookies via your browser settings, but some features may not work as expected.</p>"
            "<h2>4. Third-Party Services</h2>"
            "<p>We rely on trusted processors such as Razorpay (payments), Google (calendar / "
            "authentication), and SMTP providers (email). They process data only as needed.</p>"
            "<h2>5. Data Retention</h2>"
            "<p>We retain personal data only as long as necessary for the purposes for which it "
            "was collected, or as required by law.</p>"
            "<h2>6. Your Rights</h2>"
            "<p>You may request access, correction, or deletion of your personal data by writing "
            "to <a href=\"mailto:chandru@chandwebtechnology.com\">chandru@chandwebtechnology.com</a>.</p>"
            "<h2>7. Updates</h2>"
            "<p>This policy may be updated from time to time. The latest version is always "
            "available on this page.</p>"
        ),
    },
    "cookies": {
        "title": "Cookie Policy",
        "content": (
            "<h2>1. What are cookies?</h2>"
            "<p>Cookies are small text files placed on your device when you visit a website. "
            "They help the site remember your preferences and recognise you on return visits.</p>"
            "<h2>2. How we use cookies</h2>"
            "<p>Chand Web Technology Private Limited uses cookies to keep you signed in to the "
            "admin portal, remember your cookie-consent choice, and measure how visitors use the "
            "site so we can improve it.</p>"
            "<h2>3. Categories of cookies we set</h2>"
            "<ul>"
            "<li><strong>Strictly necessary</strong> — session and authentication cookies "
            "(`access_token`, `refresh_token`). The site cannot function without these.</li>"
            "<li><strong>Preference</strong> — your cookie-consent choice and any UI preferences "
            "(language, theme).</li>"
            "<li><strong>Analytics</strong> — anonymous page-view and visitor analytics so we "
            "know what's working. No advertising profiles are built.</li>"
            "</ul>"
            "<h2>4. Third-party cookies</h2>"
            "<p>Embedded payment (Razorpay) and Google services (Calendar, OAuth) may set their "
            "own cookies when you use those features. They are governed by the respective "
            "providers' privacy policies.</p>"
            "<h2>5. Managing cookies</h2>"
            "<p>You can accept or reject non-essential cookies via the consent banner shown on "
            "your first visit. You can also block or delete cookies any time from your browser "
            "settings — note that disabling strictly necessary cookies will sign you out and may "
            "break key features.</p>"
            "<h2>6. Updates</h2>"
            "<p>We may update this Cookie Policy from time to time. The latest version is "
            "always available on this page.</p>"
            "<h2>7. Contact</h2>"
            "<p>Questions about cookies? Email "
            "<a href=\"mailto:chandru@chandwebtechnology.com\">chandru@chandwebtechnology.com</a>.</p>"
        ),
    },
}


def sanitize_legal_html(html: str) -> str:
    """Sanitize admin-submitted HTML for legal pages."""
    allowed_tags = [
        "p", "br", "strong", "em", "u", "s", "ul", "ol", "li", "a",
        "h1", "h2", "h3", "h4", "blockquote", "code", "pre", "hr",
        "table", "thead", "tbody", "tr", "th", "td", "span", "div",
    ]
    allowed_attrs = {
        "a": ["href", "title", "target", "rel"],
        "span": ["style"],
        "div": ["style"],
        "*": ["class"],
    }
    return bleach.clean(
        html or "",
        tags=allowed_tags,
        attributes=allowed_attrs,
        protocols=["http", "https", "mailto", "tel"],
        strip=True,
    )
