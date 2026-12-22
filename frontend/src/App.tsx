import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import RootLayout from './layouts/RootLayout';
import DashboardLayout from './layouts/DashboardLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RoleProtectedRoute } from './components/RoleProtectedRoute';
import { Loader } from './components/Loader';

// Core frequently visited pages eagerly imported for 0ms instant navigation
import Landing from './pages/Landing';
import NotFound from './pages/NotFound';
import AccessDenied from './pages/AccessDenied';
import Login from './pages/Login';
import Register from './pages/Register';
import DonorDashboard from './pages/donor/DonorDashboard';
import HospitalDashboard from './pages/hospital/HospitalDashboard';
import BloodBankDashboard from './pages/bloodbank/BloodBankDashboard';
import Profile from './pages/Profile';
import Inventory from './pages/Inventory';
import BloodRequests from './pages/BloodRequests';
import MedicalEligibility from './pages/MedicalEligibility';
import Notifications from './pages/Notifications';
import MyIdCard from './pages/MyIdCard';
import PublicIdCard from './pages/PublicIdCard';

// Heavy/secondary modules kept lazy with hover prefetching & inner Suspense
const VerifyOtp = lazy(() => import('./pages/VerifyOtp'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const AdminManagement = lazy(() => import('./pages/admin/AdminManagement'));
const Donations = lazy(() => import('./pages/Donations'));
const DonationCamps = lazy(() => import('./pages/DonationCamps'));
const EmergencyMap = lazy(() => import('./pages/EmergencyMap'));

const PageFallback = (
  <div className="min-h-screen flex items-center justify-center bg-slate-950">
    <Loader size="lg" />
  </div>
);

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Top-Level Providers Wrapper */}
        <Route element={<RootLayout />}>
          {/* Public Routes */}
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route
            path="/verify-otp"
            element={
              <Suspense fallback={PageFallback}>
                <VerifyOtp />
              </Suspense>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <Suspense fallback={PageFallback}>
                <ForgotPassword />
              </Suspense>
            }
          />
          <Route
            path="/reset-password"
            element={
              <Suspense fallback={PageFallback}>
                <ResetPassword />
              </Suspense>
            }
          />
          <Route path="/access-denied" element={<AccessDenied />} />
          <Route path="/id-card/:cardId" element={<PublicIdCard />} />

          {/* Protected Area Layout — DashboardLayout stays mounted across all page switches */}
          <Route element={<ProtectedRoute />}>
            <Route element={<DashboardLayout />}>
              {/* Profile - Available to all authenticated roles */}
              <Route path="/profile" element={<Profile />} />

              {/* Role Protected Dashboards */}
              <Route
                path="/admin/dashboard"
                element={
                  <RoleProtectedRoute allowedRoles={['ADMIN']}>
                    <AdminDashboard />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/donor/dashboard"
                element={
                  <RoleProtectedRoute allowedRoles={['DONOR']}>
                    <DonorDashboard />
                  </RoleProtectedRoute>
                }
              />
              <Route path="/patient/*" element={<Navigate to="/access-denied" replace />} />
              <Route
                path="/hospital/dashboard"
                element={
                  <RoleProtectedRoute allowedRoles={['HOSPITAL']}>
                    <HospitalDashboard />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/blood-bank/dashboard"
                element={
                  <RoleProtectedRoute allowedRoles={['BLOOD_BANK']}>
                    <BloodBankDashboard />
                  </RoleProtectedRoute>
                }
              />

              {/* Business Modules (Role Restricted) */}
              <Route
                path="/inventory"
                element={
                  <RoleProtectedRoute allowedRoles={['BLOOD_BANK', 'ADMIN', 'HOSPITAL']}>
                    <Inventory />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/requests"
                element={
                  <RoleProtectedRoute allowedRoles={['HOSPITAL', 'ADMIN', 'BLOOD_BANK']}>
                    <BloodRequests />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/donations"
                element={
                  <RoleProtectedRoute allowedRoles={['DONOR', 'BLOOD_BANK', 'ADMIN']}>
                    <Donations />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/eligibility"
                element={
                  <RoleProtectedRoute allowedRoles={['DONOR']}>
                    <MedicalEligibility />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/my-id-card"
                element={
                  <RoleProtectedRoute allowedRoles={['DONOR']}>
                    <MyIdCard />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/camps"
                element={
                  <RoleProtectedRoute allowedRoles={['DONOR', 'ADMIN', 'HOSPITAL', 'BLOOD_BANK']}>
                    <DonationCamps />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/admin/management"
                element={
                  <RoleProtectedRoute allowedRoles={['ADMIN']}>
                    <AdminManagement />
                  </RoleProtectedRoute>
                }
              />
              <Route path="/emergency-map" element={<EmergencyMap />} />
              <Route path="/map" element={<Navigate to="/emergency-map" replace />} />
              <Route path="/notifications" element={<Notifications />} />
            </Route>
          </Route>

          {/* Catch All Fallbacks */}
          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
