import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth, homeFor } from "@/hooks/useAuth";
import { AdminLayout, MobileShell, RequireRole } from "@/components/Layouts";
import { FullPageSpinner, Spinner } from "@/components/common";

// Code-split by area so phones only download what they use
const Landing = lazy(() => import("@/pages/auth/Landing"));
const Login = lazy(() => import("@/pages/auth/Login"));
const Signup = lazy(() => import("@/pages/auth/Signup"));
const CheckEmail = lazy(() => import("@/pages/auth/CheckEmail"));
const ForgotPassword = lazy(() => import("@/pages/auth/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/auth/ResetPassword"));

const CustomerHome = lazy(() => import("@/pages/customer/Home"));
const NewRequest = lazy(() => import("@/pages/customer/NewRequest"));
const RequestDetail = lazy(() => import("@/pages/customer/RequestDetail"));
const CustomerBooking = lazy(() => import("@/pages/customer/BookingDetail"));
const Requests = lazy(() => import("@/pages/customer/Requests"));
const CustomerProfile = lazy(() => import("@/pages/customer/Profile"));

const Onboarding = lazy(() => import("@/pages/provider/Onboarding"));
const Jobs = lazy(() => import("@/pages/provider/Jobs"));
const JobDetail = lazy(() => import("@/pages/provider/JobDetail"));
const Earnings = lazy(() => import("@/pages/provider/Earnings"));
const ProviderProfile = lazy(() => import("@/pages/provider/Profile"));

const Conversations = lazy(() => import("@/pages/shared/Conversations"));
const NotFound = lazy(() => import("@/pages/shared/NotFound"));

const AdminOverview = lazy(() => import("@/pages/admin/Overview"));
const AdminVerifications = lazy(() => import("@/pages/admin/Verifications"));
const AdminVerificationDetail = lazy(() => import("@/pages/admin/VerificationDetail"));
const AdminCategories = lazy(() => import("@/pages/admin/Categories"));
const AdminBookings = lazy(() => import("@/pages/admin/Bookings"));
const AdminBookingDetail = lazy(() => import("@/pages/admin/BookingDetail"));
const AdminUsers = lazy(() => import("@/pages/admin/Users"));
const AdminReports = lazy(() => import("@/pages/admin/Reports"));

function GuestOnly({ children }: { children: ReactNode }) {
  const { session, profile, loading, recovery } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (recovery) return <Navigate to="/reset-password" replace />;
  if (session && profile) return <Navigate to={homeFor(profile.role)} replace />;
  return <>{children}</>;
}

/** Providers stay in onboarding until approved. */
function ProviderApproved({ children }: { children: ReactNode }) {
  const { provider } = useAuth();
  if (!provider) return <FullPageSpinner />;
  if (provider.verification_status !== "approved") return <Navigate to="/pro/onboarding" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/" element={<GuestOnly><Landing /></GuestOnly>} />
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
        <Route path="/check-email" element={<CheckEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route path="/app" element={<RequireRole role="customer" />}>
          <Route element={<MobileShell kind="customer"><Suspense fallback={<Spinner />}><OutletProxy /></Suspense></MobileShell>}>
            <Route index element={<CustomerHome />} />
            <Route path="new" element={<NewRequest />} />
            <Route path="requests" element={<Requests />} />
            <Route path="requests/:id" element={<RequestDetail />} />
            <Route path="bookings/:id" element={<CustomerBooking />} />
            <Route path="messages" element={<Conversations />} />
            <Route path="profile" element={<CustomerProfile />} />
          </Route>
        </Route>

        <Route path="/pro" element={<RequireRole role="provider" />}>
          <Route path="onboarding" element={<Onboarding />} />
          <Route element={<ProviderApproved><MobileShell kind="provider"><Suspense fallback={<Spinner />}><OutletProxy /></Suspense></MobileShell></ProviderApproved>}>
            <Route index element={<Jobs />} />
            <Route path="jobs/:id" element={<JobDetail />} />
            <Route path="earnings" element={<Earnings />} />
            <Route path="messages" element={<Conversations />} />
            <Route path="profile" element={<ProviderProfile />} />
          </Route>
        </Route>

        <Route path="/admin" element={<RequireRole role="admin" />}>
          <Route element={<AdminLayout />}>
            <Route index element={<AdminOverview />} />
            <Route path="verifications" element={<AdminVerifications />} />
            <Route path="verifications/:id" element={<AdminVerificationDetail />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="bookings/:id" element={<AdminBookingDetail />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="reports" element={<AdminReports />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

// MobileShell renders its children in <main>; this passes the matched child route through.
function OutletProxy() {
  return <Outlet />;
}
