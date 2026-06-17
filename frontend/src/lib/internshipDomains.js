// Categorised list of internship domains
export const INTERNSHIP_GROUPS = [
  {
    title: "Technology Internships",
    domains: [
      "Web Development",
      "Frontend Development",
      "Backend Development",
      "Full Stack Development",
      "MERN Stack Development",
      "React.js Development",
      "Next.js Development",
      "Node.js Development",
      "Python Development",
      "Django Development",
      "Java Development",
      "PHP Development",
      "WordPress Development",
      "Mobile App Development",
      "Flutter Development",
      "Software Development",
      "API Development",
      "Database Management",
      "Cloud Computing",
      "DevOps",
      "Cyber Security",
      "Artificial Intelligence",
      "Machine Learning",
      "Data Science",
      "Generative AI",
      "Prompt Engineering",
      "Chatbot Development",
    ],
  },
  {
    title: "Design Internships",
    domains: [
      "UI/UX Design",
      "Graphic Design",
      "Video Editing",
      "Motion Graphics",
      "Logo & Brand Design",
    ],
  },
  {
    title: "Marketing Internships",
    domains: [
      "Digital Marketing",
      "Search Engine Optimization (SEO)",
      "Social Media Marketing",
      "Content Marketing",
      "Content Writing",
      "Email Marketing",
    ],
  },
  {
    title: "Business & Management Internships",
    domains: [
      "Business Development",
      "Sales & Lead Generation",
      "Human Resources (HR)",
      "Project Management",
      "Operations Management",
      "Customer Relationship Management (CRM)",
    ],
  },
  {
    title: "Commerce & MBA Friendly",
    domains: [
      "Business Analytics",
      "Market Research",
      "Entrepreneurship & Startup Management",
      "Financial Analysis",
      "Recruitment & Talent Acquisition",
      "Customer Success Management",
    ],
  },
];

// Flat list for legacy use (admin certificates dropdown, etc.)
export const INTERNSHIP_DOMAINS = INTERNSHIP_GROUPS.flatMap((g) => g.domains);
