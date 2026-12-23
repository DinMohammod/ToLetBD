import { lazy, Suspense } from 'react';
import { Navigate, createBrowserRouter } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { GuestOnly, NotAdmin, NotOwner, RequireAuth } from '@/auth/guards';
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
      {
        path: 'categories',
        element: page(CategoriesPage),
        handle: { meta: { title: 'meta.categories', description: 'meta.categoriesDescription' } },
      },
      {
        path: 'categories/:key',
        element: page(SubcategoryPage),
        handle: { meta: { title: 'meta.categories', description: 'meta.categoriesDescription' } },
      },
      {
        path: 'listings',
        element: page(ListingsPage),
        handle: { meta: { title: 'meta.browse', description: 'meta.browseDescription' } },
      },
      {
        path: 'listings/:id',
        element: page(ListingDetailPage),
        handle: { meta: { title: 'meta.listingFallback', description: 'meta.browseDescription' } },
      },
      {
        path: 'help',
        element: page(HelpPage),
        handle: { meta: { title: 'meta.help', description: 'meta.helpDescription' } },
      },
      // Credit plans were replaced by category packs.
      { path: 'pricing', element: <Navigate to="/subscriptions" replace /> },
      {
        element: <GuestOnly />,
        children: [
          { index: true, element: <HomePage />, handle: { meta: { home: true } } },
          {
            path: 'login',
            element: <LoginPage />,
            handle: { meta: { title: 'meta.login', noindex: true } },
          },
          {
            path: 'admin/login',
            element: <LoginPage adminOnly />,
            handle: { meta: { title: 'Admin sign in', noindex: true } },
          },
          {
            path: 'register',
            element: <RegisterPage />,
            handle: { meta: { title: 'meta.register', noindex: true } },
          },
          {
            path: 'verify-email',
            element: <VerifyEmailPage />,
            handle: { meta: { title: 'meta.verifyEmail', noindex: true } },
          },
          {
            path: 'verify-phone',
            element: <VerifyPhonePage />,
            handle: { meta: { title: 'Verify your phone', noindex: true } },
          },
          {
            path: 'forgot-password',
            element: <ForgotPasswordPage />,
            handle: { meta: { title: 'meta.forgotPassword', noindex: true } },
          },
          {
            path: 'reset-password',
            element: <ResetPasswordPage />,
            handle: { meta: { title: 'meta.forgotPassword', noindex: true } },
          },
          {
            path: 'two-factor',
            element: <TwoFactorPage />,
            handle: { meta: { title: 'Two-factor sign in', noindex: true } },
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: 'dashboard',
            element: page(SeekerDashboardPage),
            handle: { meta: { title: 'meta.dashboard', noindex: true } },
          },
          {
            path: 'account',
            element: page(UserDashboardPage),
            handle: { meta: { title: 'meta.account', noindex: true } },
          },
          {
            path: 'notifications',
            element: page(NotificationsPage),
            handle: { meta: { title: 'meta.notifications', noindex: true } },
          },
          {
            // Packs are shown after sign-in only; owners see their own plans instead.
            element: <NotOwner redirectTo="/owner/subscription" />,
            children: [
              {
                path: 'subscriptions',
                element: page(CategoryPacksPage),
                handle: { meta: { title: 'meta.packs', noindex: true } },
              },
            ],
          },
          {
            // Admins review complaints at /admin/complaints; they never file them.
            element: <NotAdmin redirectTo="/admin/complaints" />,
            children: [
              {
                path: 'complaints',
                element: page(ComplaintsPage),
                handle: { meta: { title: 'meta.complaints', noindex: true } },
              },
            ],
          },
          {
            path: 'payments/mock/:tranId',
            element: page(MockCheckoutPage),
            handle: { meta: { title: 'Payment', noindex: true } },
          },
        ],
      },
      {
        element: <RequireAuth roles={['owner', 'agent']} />,
        children: [
          {
            path: 'owner',
            element: page(OwnerDashboardPage),
            handle: { meta: { title: 'meta.owner', noindex: true } },
          },
          {
            path: 'owner/visits',
            element: page(OwnerVisitsPage),
            handle: { meta: { title: 'meta.ownerVisits', noindex: true } },
          },
          {
            path: 'owner/subscription',
            element: page(OwnerSubscriptionPage),
            handle: { meta: { title: 'meta.ownerPlan', noindex: true } },
          },
          {
            path: 'owner/verification',
            element: page(OwnerVerificationPage),
            handle: { meta: { title: 'Owner verification', noindex: true } },
          },
          {
            path: 'owner/analytics',
            element: page(OwnerAnalyticsPage),
            handle: { meta: { title: 'Listing analytics', noindex: true } },
          },
          {
            path: 'owner/forms',
            element: page(OwnerFormsPage),
            handle: { meta: { title: 'Listing forms', noindex: true } },
          },
          {
            path: 'owner/listings',
            element: page(MyListingsPage),
            handle: { meta: { title: 'meta.ownerListings', noindex: true } },
          },
          {
            path: 'owner/listings/new',
            element: page(NewListingPage),
            handle: { meta: { title: 'New listing', noindex: true } },
          },
          {
            path: 'owner/listings/:id/edit',
            element: page(ListingEditorPage),
            handle: { meta: { title: 'Edit listing', noindex: true } },
          },
          {
            path: 'owner/forms/:key',
            element: page(FormPreviewPage),
            handle: { meta: { title: 'Listing form preview', noindex: true } },
          },
        ],
      },
      {
        element: <RequireAuth roles={['admin']} />,
        children: [
          {
            path: 'admin',
            element: page(AdminOverviewPage),
            handle: { meta: { title: 'Admin overview', noindex: true } },
          },
          {
            path: 'admin/users',
            element: page(AdminUsersPage),
            handle: { meta: { title: 'Admin · Users', noindex: true } },
          },
          {
            path: 'admin/audit',
            element: page(AdminAuditPage),
            handle: { meta: { title: 'Admin · Audit log', noindex: true } },
          },
          {
            path: 'admin/catalog',
            element: page(AdminCatalogPage),
            handle: { meta: { title: 'Admin · Catalog', noindex: true } },
          },
          {
            path: 'admin/listings',
            element: page(AdminListingsPage),
            handle: { meta: { title: 'Admin · Listing reviews', noindex: true } },
          },
          {
            path: 'admin/listings/:id',
            element: page(AdminListingReviewPage),
            handle: { meta: { title: 'Admin · Review listing', noindex: true } },
          },
          {
            path: 'admin/locations',
            element: page(AdminLocationsPage),
            handle: { meta: { title: 'Admin · Locations', noindex: true } },
          },
          {
            path: 'admin/pricing',
            element: page(AdminPricingPage),
            handle: { meta: { title: 'Admin · Pricing', noindex: true } },
          },
          {
            path: 'admin/complaints',
            element: page(AdminComplaintsPage),
            handle: { meta: { title: 'Admin · Complaints', noindex: true } },
          },
          {
            path: 'admin/owners',
            element: page(AdminOwnersPage),
            handle: { meta: { title: 'Admin · Owners', noindex: true } },
          },
          {
            path: 'admin/revenue',
            element: page(AdminRevenuePage),
            handle: { meta: { title: 'Admin · Revenue', noindex: true } },
          },
          {
            path: 'admin/subscriptions',
            element: page(AdminSubscriptionsPage),
            handle: { meta: { title: 'Admin · Category packs', noindex: true } },
          },
          {
            path: 'admin/owner-subscriptions',
            element: page(AdminOwnerSubscriptionsPage),
            handle: { meta: { title: 'Admin · Owner plans', noindex: true } },
          },
          // Old address of the complaints page.
          { path: 'admin/trust', element: <Navigate to="/admin/complaints" replace /> },
          {
            path: 'admin/verifications',
            element: page(AdminVerificationsPage),
            handle: { meta: { title: 'Admin · Verifications', noindex: true } },
          },
          {
            path: 'admin/catalog/:key',
            element: page(AdminFormEditorPage),
            handle: { meta: { title: 'Admin · Listing form', noindex: true } },
          },
        ],
      },
      {
        path: 'forbidden',
        element: <ForbiddenPage />,
        handle: { meta: { title: 'Access denied', noindex: true } },
      },
      {
        path: '*',
        element: <NotFoundPage />,
        handle: { meta: { title: 'meta.notFound', noindex: true } },
      },
    ],
  },
]);
