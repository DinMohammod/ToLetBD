import { lazy, Suspense } from 'react';
import { Navigate, createBrowserRouter } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { GuestOnly, NotAdmin, RequireAuth } from '@/auth/guards';
import HomePage from '@/pages/HomePage';
import LoginPage from '@/pages/auth/LoginPage';
import RegisterPage from '@/pages/auth/RegisterPage';
import VerifyEmailPage from '@/pages/auth/VerifyEmailPage';
import VerifyPhonePage from '@/pages/auth/VerifyPhonePage';
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '@/pages/auth/ResetPasswordPage';
import TwoFactorPage from '@/pages/auth/TwoFactorPage';
// Signed-in areas load on demand so the public pages stay light.
const HelpPage = lazy(() => import('@/pages/HelpPage'));
const ComplaintsPage = lazy(() => import('@/pages/ComplaintsPage'));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'));
const AdminVerificationsPage = lazy(() => import('@/pages/admin/AdminVerificationsPage'));
const UserDashboardPage = lazy(() => import('@/pages/dashboard/UserDashboardPage'));
const OwnerDashboardPage = lazy(() => import('@/pages/dashboard/OwnerDashboardPage'));
const AdminOverviewPage = lazy(() => import('@/pages/admin/AdminOverviewPage'));
const AdminUsersPage = lazy(() => import('@/pages/admin/AdminUsersPage'));
const AdminAuditPage = lazy(() => import('@/pages/admin/AdminAuditPage'));
const AdminCatalogPage = lazy(() => import('@/pages/admin/AdminCatalogPage'));
const AdminFormEditorPage = lazy(() => import('@/pages/admin/AdminFormEditorPage'));
const OwnerFormsPage = lazy(() => import('@/pages/owner/OwnerFormsPage'));
const OwnerVisitsPage = lazy(() => import('@/pages/owner/OwnerVisitsPage'));
const OwnerVerificationPage = lazy(() => import('@/pages/owner/OwnerVerificationPage'));
const OwnerAnalyticsPage = lazy(() => import('@/pages/owner/OwnerAnalyticsPage'));
const MyListingsPage = lazy(() => import('@/pages/owner/MyListingsPage'));
const NewListingPage = lazy(() => import('@/pages/owner/NewListingPage'));
const ListingEditorPage = lazy(() => import('@/pages/owner/ListingEditorPage'));
const ListingDetailPage = lazy(() => import('@/pages/listings/ListingDetailPage'));
const ListingsPage = lazy(() => import('@/pages/listings/ListingsPage'));
const MockCheckoutPage = lazy(() => import('@/pages/payments/MockCheckoutPage'));
const AdminListingsPage = lazy(() => import('@/pages/admin/AdminListingsPage'));
const AdminListingReviewPage = lazy(() => import('@/pages/admin/AdminListingReviewPage'));
const AdminLocationsPage = lazy(() => import('@/pages/admin/AdminLocationsPage'));
const AdminPricingPage = lazy(() => import('@/pages/admin/AdminPricingPage'));
const AdminComplaintsPage = lazy(() => import('@/pages/admin/AdminComplaintsPage'));
const AdminOwnersPage = lazy(() => import('@/pages/admin/AdminOwnersPage'));
const AdminRevenuePage = lazy(() => import('@/pages/admin/AdminRevenuePage'));
const CategoryPacksPage = lazy(() => import('@/pages/CategoryPacksPage'));
const SeekerDashboardPage = lazy(() => import('@/pages/dashboard/SeekerDashboardPage'));
const AdminSubscriptionsPage = lazy(() => import('@/pages/admin/AdminSubscriptionsPage'));
const AdminOwnerSubscriptionsPage = lazy(() => import('@/pages/admin/AdminOwnerSubscriptionsPage'));
const OwnerSubscriptionPage = lazy(() => import('@/pages/owner/OwnerSubscriptionPage'));
const FormPreviewPage = lazy(() => import('@/pages/owner/FormPreviewPage'));
const CategoriesPage = lazy(() => import('@/pages/catalog/CategoriesPage'));
const SubcategoryPage = lazy(() => import('@/pages/catalog/SubcategoryPage'));

const page = (Component) => (
  <Suspense fallback={<p className="text-sm text-muted-foreground">Loading...</p>}>
    <Component />
  </Suspense>
);
import { ForbiddenPage, NotFoundPage } from '@/pages/StatusPages';

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: 'categories', element: page(CategoriesPage) },
      { path: 'categories/:key', element: page(SubcategoryPage) },
      { path: 'listings', element: page(ListingsPage) },
      { path: 'listings/:id', element: page(ListingDetailPage) },
      { path: 'help', element: page(HelpPage) },
      { path: 'subscriptions', element: page(CategoryPacksPage) },
      // Credit plans were replaced by category packs.
      { path: 'pricing', element: <Navigate to="/subscriptions" replace /> },
      {
        element: <GuestOnly />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'login', element: <LoginPage /> },
          { path: 'admin/login', element: <LoginPage adminOnly /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'verify-email', element: <VerifyEmailPage /> },
          { path: 'verify-phone', element: <VerifyPhonePage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          { path: 'two-factor', element: <TwoFactorPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: 'dashboard', element: page(SeekerDashboardPage) },
          { path: 'account', element: page(UserDashboardPage) },
          { path: 'notifications', element: page(NotificationsPage) },
          {
            // Admins review complaints at /admin/complaints; they never file them.
            element: <NotAdmin redirectTo="/admin/complaints" />,
            children: [{ path: 'complaints', element: page(ComplaintsPage) }],
          },
          { path: 'payments/mock/:tranId', element: page(MockCheckoutPage) },
        ],
      },
      {
        element: <RequireAuth roles={['owner', 'agent']} />,
        children: [
          { path: 'owner', element: page(OwnerDashboardPage) },
          { path: 'owner/visits', element: page(OwnerVisitsPage) },
          { path: 'owner/subscription', element: page(OwnerSubscriptionPage) },
          { path: 'owner/verification', element: page(OwnerVerificationPage) },
          { path: 'owner/analytics', element: page(OwnerAnalyticsPage) },
          { path: 'owner/forms', element: page(OwnerFormsPage) },
          { path: 'owner/listings', element: page(MyListingsPage) },
          { path: 'owner/listings/new', element: page(NewListingPage) },
          { path: 'owner/listings/:id/edit', element: page(ListingEditorPage) },
          { path: 'owner/forms/:key', element: page(FormPreviewPage) },
        ],
      },
      {
        element: <RequireAuth roles={['admin']} />,
        children: [
          { path: 'admin', element: page(AdminOverviewPage) },
          { path: 'admin/users', element: page(AdminUsersPage) },
          { path: 'admin/audit', element: page(AdminAuditPage) },
          { path: 'admin/catalog', element: page(AdminCatalogPage) },
          { path: 'admin/listings', element: page(AdminListingsPage) },
          { path: 'admin/listings/:id', element: page(AdminListingReviewPage) },
          { path: 'admin/locations', element: page(AdminLocationsPage) },
          { path: 'admin/pricing', element: page(AdminPricingPage) },
          { path: 'admin/complaints', element: page(AdminComplaintsPage) },
          { path: 'admin/owners', element: page(AdminOwnersPage) },
          { path: 'admin/revenue', element: page(AdminRevenuePage) },
          { path: 'admin/subscriptions', element: page(AdminSubscriptionsPage) },
          { path: 'admin/owner-subscriptions', element: page(AdminOwnerSubscriptionsPage) },
          // Old address of the complaints page.
          { path: 'admin/trust', element: <Navigate to="/admin/complaints" replace /> },
          { path: 'admin/verifications', element: page(AdminVerificationsPage) },
          { path: 'admin/catalog/:key', element: page(AdminFormEditorPage) },
        ],
      },
      { path: 'forbidden', element: <ForbiddenPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
