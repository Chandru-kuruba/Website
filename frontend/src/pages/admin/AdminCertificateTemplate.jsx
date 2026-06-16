import AdminHeader from "./_AdminHeader";
import TemplateEditor from "../../components/TemplateEditor";

const FIELDS = [
  { key: "student_name", label: "Student Name", placeholder: "Student Name" },
  { key: "certificate_id", label: "Certificate ID", placeholder: "CWT2026-0001" },
  { key: "domain", label: "Domain", placeholder: "Full Stack Development" },
  { key: "duration", label: "Duration", placeholder: "8 weeks" },
  { key: "completion_date", label: "Completion Date", placeholder: "15 January 2026" },
  { key: "issue_date", label: "Issue Date", placeholder: "16 February 2026" },
];

export default function AdminCertificateTemplate() {
  return (
    <div className="p-8" data-testid="admin-cert-template">
      <AdminHeader
        title="Certificate Template"
        tag="Design"
        subtitle="Upload your Canva-designed certificate. Drag the placeholders into position. Save once — every issued certificate reuses this layout."
      />
      <TemplateEditor type="certificate" fieldPresets={FIELDS} />
    </div>
  );
}
