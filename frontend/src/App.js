import "@/App.css";
import "@/index.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth";

import PublicLayout from "@/components/layout/PublicLayout";
import AdminLayout from "@/components/layout/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

import Home from "@/pages/public/Home";
import Services from "@/pages/public/Services";
import Projects from "@/pages/public/Projects";
import ProjectDetail from "@/pages/public/ProjectDetail";
import Contact from "@/pages/public/Contact";
import Appointment from "@/pages/public/Appointment";
import Internships from "@/pages/public/Internships";
import VerifyCertificate from "@/pages/public/VerifyCertificate";
import Blog from "@/pages/public/Blog";
import BlogPost from "@/pages/public/BlogPost";
import About from "@/pages/public/About";
import LegalPage from "@/pages/public/LegalPage";
import Tasks from "@/pages/public/Tasks";
import Reschedule from "@/pages/public/Reschedule";
import Unsubscribe from "@/pages/public/Unsubscribe";
import Quote from "@/pages/public/Quote";
import Feedback from "@/pages/public/Feedback";
import NotFound from "@/pages/NotFound";

import AdminLogin from "@/pages/admin/Login";
import Dashboard from "@/pages/admin/Dashboard";
import AdminLeads from "@/pages/admin/AdminLeads";
import AdminAppointments from "@/pages/admin/AdminAppointments";
import AdminInternships from "@/pages/admin/AdminInternships";
import AdminInternshipSettings from "@/pages/admin/AdminInternshipSettings";
import AdminTasks from "@/pages/admin/AdminTasks";
import AdminInternWorks from "@/pages/admin/AdminInternWorks";
import AdminNewsletter from "@/pages/admin/AdminNewsletter";
import AdminPaymentsWebhook from "@/pages/admin/AdminPaymentsWebhook";
import AdminQuotes from "@/pages/admin/AdminQuotes";
import AdminCertificates from "@/pages/admin/AdminCertificates";
import AdminCertificateTemplate from "@/pages/admin/AdminCertificateTemplate";
import AdminOfferLetters from "@/pages/admin/AdminOfferLetters";
import AdminReferrals from "@/pages/admin/AdminReferrals";
import AdminProjects from "@/pages/admin/AdminProjects";
import AdminBlog from "@/pages/admin/AdminBlog";
import AdminTestimonials from "@/pages/admin/AdminTestimonials";
import AdminTeam from "@/pages/admin/AdminTeam";
import AdminAnalytics from "@/pages/admin/AdminAnalytics";
import AdminVisitors from "@/pages/admin/AdminVisitors";
import AdminIntegrations from "@/pages/admin/AdminIntegrations";
import AdminEmailProvider from "@/pages/admin/AdminEmailProvider";
import AdminEmailIdentities from "@/pages/admin/AdminEmailIdentities";
import AdminEmailRouting from "@/pages/admin/AdminEmailRouting";
import AdminEmailTemplates from "@/pages/admin/AdminEmailTemplates";
import AdminEmailLimits from "@/pages/admin/AdminEmailLimits";
import AdminAuditLog from "@/pages/admin/AdminAuditLog";
import AdminBackup from "@/pages/admin/AdminBackup";
import AdminEmailQueue from "@/pages/admin/AdminEmailQueue";
import AdminFeedback from "@/pages/admin/AdminFeedback";
import AdminUtilities from "@/pages/admin/AdminUtilities";
import AdminUsers from "@/pages/admin/AdminUsers";
import AdminWhatsAppGroups from "@/pages/admin/AdminWhatsAppGroups";
import AdminSecurity from "@/pages/admin/AdminSecurity";
import AdminLegal from "@/pages/admin/AdminLegal";

import { ADMIN_BASE } from "@/lib/adminPath";

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster richColors position="top-right" />
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/services" element={<Services />} />
            <Route path="/services/:industry" element={<Services />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/appointment" element={<Appointment />} />
            <Route path="/internships" element={<Internships />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/reschedule/:token" element={<Reschedule />} />
            <Route path="/unsubscribe" element={<Unsubscribe />} />
            <Route path="/quote" element={<Quote />} />
            <Route path="/feedback/:token" element={<Feedback />} />
            <Route path="/verify-certificate" element={<VerifyCertificate />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
            <Route path="/terms" element={<LegalPage slug="terms" />} />
            <Route path="/privacy" element={<LegalPage slug="privacy" />} />
            <Route path="/cookies" element={<LegalPage slug="cookies" />} />
            <Route path="/refund" element={<LegalPage slug="refund" />} />
            <Route path="/internship-policy" element={<LegalPage slug="internship" />} />
          </Route>

          {}
          <Route path={`${ADMIN_BASE}/login`} element={<AdminLogin />} />
          <Route
            path={ADMIN_BASE}
            element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="leads" element={<AdminLeads />} />
            <Route path="appointments" element={<AdminAppointments />} />
            <Route path="internships" element={<AdminInternships />} />
            <Route path="internship-settings" element={<AdminInternshipSettings />} />
            <Route path="tasks" element={<AdminTasks />} />
            <Route path="intern-works" element={<AdminInternWorks />} />
            <Route path="newsletter" element={<AdminNewsletter />} />
            <Route path="payments-webhook" element={<AdminPaymentsWebhook />} />
            <Route path="quotes" element={<AdminQuotes />} />
            <Route path="whatsapp-groups" element={<AdminWhatsAppGroups />} />
            <Route path="certificates" element={<AdminCertificates />} />
            <Route path="certificate-template" element={<AdminCertificateTemplate />} />
            <Route path="offer-letters" element={<AdminOfferLetters />} />
            <Route path="referrals" element={<AdminReferrals />} />
            <Route path="projects" element={<AdminProjects />} />
            <Route path="blog" element={<AdminBlog />} />
            <Route path="testimonials" element={<AdminTestimonials />} />
            <Route path="team" element={<AdminTeam />} />
            <Route path="analytics" element={<AdminAnalytics />} />
            <Route path="visitors" element={<AdminVisitors />} />
            <Route path="integrations" element={<AdminIntegrations />} />
            <Route path="email-provider" element={<AdminEmailProvider />} />
            <Route path="email-identities" element={<AdminEmailIdentities />} />
            <Route path="email-routing" element={<AdminEmailRouting />} />
            <Route path="email-templates" element={<AdminEmailTemplates />} />
            <Route path="email-limits" element={<AdminEmailLimits />} />
            <Route path="audit-log" element={<AdminAuditLog />} />
            <Route path="backup" element={<AdminBackup />} />
            <Route path="email-queue" element={<AdminEmailQueue />} />
            <Route path="feedback" element={<AdminFeedback />} />
            <Route path="utilities" element={<AdminUtilities />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="security" element={<AdminSecurity />} />
            <Route path="legal" element={<AdminLegal />} />
          </Route>

          {}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;

