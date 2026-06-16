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

import AdminLogin from "@/pages/admin/Login";
import Dashboard from "@/pages/admin/Dashboard";
import AdminLeads from "@/pages/admin/AdminLeads";
import AdminAppointments from "@/pages/admin/AdminAppointments";
import AdminInternships from "@/pages/admin/AdminInternships";
import AdminCertificates from "@/pages/admin/AdminCertificates";
import AdminProjects from "@/pages/admin/AdminProjects";
import AdminBlog from "@/pages/admin/AdminBlog";
import AdminTestimonials from "@/pages/admin/AdminTestimonials";
import AdminTeam from "@/pages/admin/AdminTeam";
import AdminAnalytics from "@/pages/admin/AdminAnalytics";
import AdminVisitors from "@/pages/admin/AdminVisitors";
import AdminIntegrations from "@/pages/admin/AdminIntegrations";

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
            <Route path="/verify-certificate" element={<VerifyCertificate />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
          </Route>

          <Route path="/admin/login" element={<AdminLogin />} />
          <Route
            path="/admin"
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
            <Route path="certificates" element={<AdminCertificates />} />
            <Route path="projects" element={<AdminProjects />} />
            <Route path="blog" element={<AdminBlog />} />
            <Route path="testimonials" element={<AdminTestimonials />} />
            <Route path="team" element={<AdminTeam />} />
            <Route path="analytics" element={<AdminAnalytics />} />
            <Route path="visitors" element={<AdminVisitors />} />
            <Route path="integrations" element={<AdminIntegrations />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
