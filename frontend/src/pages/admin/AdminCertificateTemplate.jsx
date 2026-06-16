import AdminHeader from "./_AdminHeader";
import SvgTemplateEditor from "../../components/SvgTemplateEditor";

export default function AdminCertificateTemplate() {
  return (
    <div className="p-8" data-testid="admin-cert-template">
      <AdminHeader
        title="Certificate Template"
        tag="Design"
        subtitle="Upload your SVG certificate. Use {{name}}, {{id}}, {{domain}}, {{from_date}}, {{till_date}} (or any token you like) wherever the values should appear."
      />
      <SvgTemplateEditor type="certificate" />
    </div>
  );
}
