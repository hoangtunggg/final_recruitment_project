import { lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./context/AuthContext";
import useAuth from "./hooks/useAuth";
import { JobProvider } from "./context/JobContext";
import { ApplicationProvider } from "./context/ApplicationContext";
import { UserProvider } from "./context/UserContext";
import { NotificationProvider } from "./context/NotificationContext";
import { SavedJobsProvider } from "./context/SavedJobsContext";
import { ThemeProvider } from "./context/ThemeContext";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import CandidateShellRoute from "./components/dashboard/CandidateShellRoute";
import AdminRoute from "./components/auth/AdminRoute";
import EmployerRoute from "./components/auth/EmployerRoute";
import Navbar from "./components/layout/Navbar";
import Footer from "./components/layout/Footer";
import PageErrorBoundary from "./components/common/PageErrorBoundary";
import { Spinner } from "./components/ui";
import { useTranslation } from "react-i18next";

// Keep core landing page eager for instantaneous first contentful paint
import HomePage from "./pages/public/HomePage";
// CV Studio is gated at run time (flag from GET /api/settings/public, build value as fallback): the route is always registered and the
// gate loads the page only while the flag is on.
import CvStudioGate from "./pages/cv-studio/CvStudioGate";

// Lazy-loaded public & auth routes
const JobDetailPage = lazy(() => import("./pages/public/JobDetailPage"));
const CompanyJobsPage = lazy(() => import("./pages/public/CompanyJobsPage"));
const Login = lazy(() => import("./pages/auth/Login"));
const Register = lazy(() => import("./pages/auth/Register"));
const NotFoundPage = lazy(() => import("./pages/public/NotFoundPage"));
const PrivacyPolicyPage = lazy(() => import("./pages/public/PrivacyPolicyPage"));
const UserDashboard = lazy(() => import("./pages/UserDashboard"));
const InterviewPage = lazy(() => import("./pages/interview/InterviewPage"));
const InterviewHistoryPage = lazy(() => import("./pages/interview/InterviewHistoryPage"));
const InterviewHistoryDetailPage = lazy(() => import("./pages/interview/InterviewHistoryDetailPage"));
const InterviewRoadmapPage = lazy(() => import("./pages/interview/InterviewRoadmapPage"));

// Lazy-loaded Admin routes
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const JobsManagement = lazy(() => import("./pages/admin/JobsManagement"));
const AddJob = lazy(() => import("./pages/admin/AddJob"));
const UsersManagement = lazy(() => import("./pages/admin/UsersManagementEnhanced"));
const EmployerManagement = lazy(() => import("./pages/admin/EmployerManagement"));
const CompanyManagement = lazy(() => import("./pages/admin/CompanyManagement"));
const ApplicationsManagement = lazy(() => import("./pages/admin/ApplicationsManagement"));
const ReportsAnalytics = lazy(() => import("./pages/admin/ReportsAnalytics"));
const SystemSettings = lazy(() => import("./pages/admin/SystemSettings"));
const Notifications = lazy(() => import("./pages/admin/Notifications"));

// Lazy-loaded Employer routes
const EmployerLayout = lazy(() => import("./pages/employer/EmployerLayout"));
const EmployerDashboard = lazy(() => import("./pages/employer/EmployerDashboard"));
const PostJob = lazy(() => import("./pages/employer/PostJob"));
const ManageJobs = lazy(() => import("./pages/employer/ManageJobs"));
const EditJob = lazy(() => import("./pages/employer/EditJob"));
const JobApplicants = lazy(() => import("./pages/employer/JobApplicants"));
const ApplicantTracking = lazy(() => import("./pages/employer/ApplicantTracking"));
const InterviewManagement = lazy(() => import("./pages/employer/InterviewManagement"));
const EmployerAnalytics = lazy(() => import("./pages/employer/EmployerAnalytics"));
const EmployerSettings = lazy(() => import("./pages/employer/EmployerSettings"));

// Lazy load Devtools only in development to prevent bloating production bundle
const ReactQueryDevtools = import.meta.env.DEV && import.meta.env.VITE_PRODUCT_DEMO !== "true"
  ? lazy(() =>
      import("@tanstack/react-query-devtools").then((m) => ({
        default: m.ReactQueryDevtools,
      }))
    )
  : null;

// Accessible, lightweight page loading fallback
const PageLoadingFallback = () => {
  const { t } = useTranslation("common");
  return (
    <div
      className="flex items-center justify-center min-h-[50vh] w-full"
      role="status"
      aria-label={t("states.loadingPage")}
    >
      <div className="flex flex-col items-center gap-3 text-primary-500">
        <Spinner size="lg" />
        <p className="text-sm font-medium text-muted">{t("states.loading")}</p>
      </div>
    </div>
  );
};

// Create a client with optimal caching defaults
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      gcTime: 1000 * 60 * 15, // 15 minutes
      retry: 1,
      refetchOnWindowFocus: false, // Prevent redundant background fetches on tab focus
    },
  },
});

// Keep role-specific portals isolated while allowing candidates to use the
// same public homepage as guests.
const AuthenticatedHomeRedirect = () => {
  const { isAuthenticated, user } = useAuth();
  if (isAuthenticated) {
    if (user?.role === "admin") return <Navigate to="/admin" replace />;
    if (user?.role === "employer") return <Navigate to="/employer" replace />;
  }
  return <HomePage />;
};

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AuthProvider>
            <UserProvider>
              <JobProvider>
                <ApplicationProvider>
                  <NotificationProvider>
                    <SavedJobsProvider>
                      <div className="flex flex-col min-h-screen">
                        {import.meta.env.VITE_PRODUCT_DEMO === "true" && <div className="border-b border-tint-line bg-tint px-4 py-2 text-center text-sm text-ink" role="note">Demo local · Dữ liệu hư cấu · Điểm CV–JD chỉ hỗ trợ con người, không tự động loại ứng viên · Không dùng cho tuyển dụng thực tế</div>}
                        <Navbar />
                        <main className="flex-1">
                          <PageErrorBoundary fallback={<PageLoadingFallback />}>
                          <Suspense fallback={<PageLoadingFallback />}>
                            <Routes>
                              <Route path="/" element={<AuthenticatedHomeRedirect />} />
                              <Route
                                path="/jobs"
                                element={<Navigate to="/#browse-jobs" replace />}
                              />
                              <Route path="/jobs/:id" element={<JobDetailPage />} />
                              <Route path="/companies/:id" element={<CompanyJobsPage />} />
                              <Route path="/login" element={<Login />} />
                              <Route path="/register" element={<Register />} />
                              <Route path="/privacy" element={<PrivacyPolicyPage />} />
                              <Route
                                path="/dashboard"
                                element={
                                  <ProtectedRoute>
                                    <UserDashboard />
                                  </ProtectedRoute>
                                }
                              />
                              {/* AI mock interview + CV Studio: signed-in candidates and admins (role gate lives in each page).
                                  CandidateShellRoute puts a candidate inside the dashboard's sidebar frame. */}
                              <Route
                                element={
                                  <ProtectedRoute>
                                    <CandidateShellRoute />
                                  </ProtectedRoute>
                                }
                              >
                                <Route path="/interview" element={<InterviewPage />} />
                                <Route path="/interview/history" element={<InterviewHistoryPage />} />
                                <Route path="/interview/roadmap" element={<InterviewRoadmapPage />} />
                                <Route path="/interview/history/:sessionId" element={<InterviewHistoryDetailPage />} />
                                {/* CV Studio: CvStudioGate shows the page, or "temporarily off" while the flag is off. */}
                                {["/cv-studio", "/cv-studio/:documentId"].map((path) => (
                                  <Route key={path} path={path} element={<CvStudioGate />} />
                                ))}
                              </Route>

                              {/* Admin Routes - Protected and Admin Only */}
                              <Route
                                path="/admin"
                                element={
                                  <AdminRoute>
                                    <AdminLayout />
                                  </AdminRoute>
                                }
                              >
                                <Route index element={<AdminDashboard />} />
                                <Route path="jobs" element={<JobsManagement />} />
                                <Route path="jobs/add" element={<AddJob />} />
                                <Route path="users" element={<UsersManagement />} />
                                <Route path="employers" element={<EmployerManagement />} />
                                <Route path="companies" element={<CompanyManagement />} />
                                <Route
                                  path="applications"
                                  element={<ApplicationsManagement />}
                                />
                                <Route path="reports" element={<ReportsAnalytics />} />
                                <Route path="notifications" element={<Notifications />} />
                                <Route path="settings" element={<SystemSettings />} />
                              </Route>

                              {/* Employer Routes - Protected and Employer/Admin Only */}
                              <Route
                                path="/employer"
                                element={
                                  <EmployerRoute>
                                    <EmployerLayout />
                                  </EmployerRoute>
                                }
                              >
                                <Route index element={<EmployerDashboard />} />
                                <Route path="post-job" element={<PostJob />} />
                                <Route path="jobs" element={<ManageJobs />} />
                                <Route path="jobs/:id/edit" element={<EditJob />} />
                                <Route
                                  path="jobs/:jobId/applicants"
                                  element={<JobApplicants />}
                                />
                                <Route
                                  path="applicants"
                                  element={<ApplicantTracking />}
                                />
                                <Route
                                  path="interviews"
                                  element={<InterviewManagement />}
                                />
                                <Route
                                  path="analytics"
                                  element={<EmployerAnalytics />}
                                />
                                <Route
                                  path="settings"
                                  element={<EmployerSettings />}
                                />
                                {/* Fallback for unknown /employer/* subroutes */}
                                <Route
                                  path="*"
                                  element={<Navigate to="/employer" replace />}
                                />
                              </Route>

                              <Route path="*" element={<NotFoundPage />} />
                            </Routes>
                          </Suspense>
                          </PageErrorBoundary>
                        </main>
                        <Footer />
                      </div>
                    </SavedJobsProvider>
                  </NotificationProvider>
                </ApplicationProvider>
              </JobProvider>
            </UserProvider>
          </AuthProvider>
          {ReactQueryDevtools && (
            <Suspense fallback={null}>
              <ReactQueryDevtools initialIsOpen={false} />
            </Suspense>
          )}
        </Router>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
