import { lazy, Suspense, type ComponentType, type ReactElement } from "react";
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from "react-router-dom";
import type { Permission } from "@avtoservis/shared";
import { useAuth } from "./lib/auth";
import { LoadingState } from "./components/ui/States";
import { PublicLayout } from "./components/layout/PublicLayout";
import { AdminLayout } from "./components/layout/AdminLayout";

/** Lazy import a named export from a page module. */
function page(loader: () => Promise<Record<string, unknown>>, name: string) {
  return lazy(async () => {
    const module = await loader();
    return { default: module[name] as ComponentType };
  });
}

const HomePage = page(() => import("./pages/public/HomePage"), "HomePage");
const PublicServicesPage = page(() => import("./pages/public/HomePage"), "PublicServicesPage");
const GalleryPage = page(() => import("./pages/public/GalleryPage"), "GalleryPage");
const ApplyPage = page(() => import("./pages/public/ApplyPage"), "ApplyPage");
const NotFoundPage = page(() => import("./pages/public/ApplyPage"), "NotFoundPage");
const LoginPage = page(() => import("./pages/admin/LoginPage"), "LoginPage");
const SetupPage = page(() => import("./pages/admin/LoginPage"), "SetupPage");
const DashboardPage = page(() => import("./pages/admin/DashboardPage"), "DashboardPage");
const WorklogsPage = page(() => import("./pages/admin/WorklogsPage"), "WorklogsPage");
const WorklogDetailPage = page(() => import("./pages/admin/WorklogDetailPage"), "WorklogDetailPage");
const DebtsPage = page(() => import("./pages/admin/DebtsPage"), "DebtsPage");
const ExpensesPage = page(() => import("./pages/admin/ExpensesPage"), "ExpensesPage");
const InventoryPage = page(() => import("./pages/admin/InventoryPage"), "InventoryPage");
const UsersPage = page(() => import("./pages/admin/UsersPage"), "UsersPage");
const ApplicationsPage = page(() => import("./pages/admin/ApplicationsPage"), "ApplicationsPage");
const ServicesPage = page(() => import("./pages/admin/ServicesPage"), "ServicesPage");
const SettingsPage = page(() => import("./pages/admin/SettingsPage"), "SettingsPage");
const MediaPage = page(() => import("./pages/admin/MediaPage"), "MediaPage");
const AuditPage = page(() => import("./pages/admin/AuditPage"), "AuditPage");
const ProfilePage = page(() => import("./pages/admin/ProfilePage"), "ProfilePage");

function SuspensePage({ children }: { children: ReactElement }) {
  return (
    <Suspense fallback={<LoadingState />}>
      {children}
    </Suspense>
  );
}

function RequireAuth({ children, permission }: { children: ReactElement; permission?: Permission }) {
  const { user, loading, can } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Tekshirilmoqda…" />;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (permission && !can(permission)) {
    return (
      <div className="p-6">
        <div className="card p-6 text-center">
          <h1 className="text-lg font-semibold text-slate-900">Ruxsat yo'q</h1>
          <p className="mt-1 text-sm text-slate-500">Bu bo'limga kirish huquqingiz mavjud emas.</p>
        </div>
      </div>
    );
  }
  return children;
}

const router = createBrowserRouter([
  {
    path: "/",
    element: <PublicLayout />,
    children: [
      { index: true, element: <SuspensePage><HomePage /></SuspensePage> },
      { path: "xizmatlar", element: <SuspensePage><PublicServicesPage /></SuspensePage> },
      { path: "ishlar", element: <SuspensePage><GalleryPage /></SuspensePage> },
      { path: "ariza", element: <SuspensePage><ApplyPage /></SuspensePage> },
      { path: "*", element: <SuspensePage><NotFoundPage /></SuspensePage> },
    ],
  },
  { path: "/admin/login", element: <SuspensePage><LoginPage /></SuspensePage> },
  { path: "/admin/setup", element: <SuspensePage><SetupPage /></SuspensePage> },
  {
    path: "/admin",
    element: (
      <RequireAuth>
        <AdminLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <SuspensePage><DashboardPage /></SuspensePage> },
      { path: "worklogs", element: <RequireAuth permission="worklogs"><SuspensePage><WorklogsPage /></SuspensePage></RequireAuth> },
      {
        path: "worklogs/:id",
        element: (
          <RequireAuth permission="worklogs">
            <SuspensePage><WorklogDetailPage /></SuspensePage>
          </RequireAuth>
        ),
      },
      { path: "debts", element: <RequireAuth permission="debts"><SuspensePage><DebtsPage /></SuspensePage></RequireAuth> },
      { path: "expenses", element: <SuspensePage><ExpensesPage /></SuspensePage> },
      { path: "inventory", element: <SuspensePage><InventoryPage /></SuspensePage> },
      { path: "services", element: <RequireAuth permission="services"><SuspensePage><ServicesPage /></SuspensePage></RequireAuth> },
      { path: "media", element: <RequireAuth permission="media"><SuspensePage><MediaPage /></SuspensePage></RequireAuth> },
      { path: "settings", element: <RequireAuth permission="settings"><SuspensePage><SettingsPage /></SuspensePage></RequireAuth> },
      { path: "users", element: <SuspensePage><UsersPage /></SuspensePage> },
      { path: "applications", element: <SuspensePage><ApplicationsPage /></SuspensePage> },
      { path: "audit", element: <SuspensePage><AuditPage /></SuspensePage> },
      { path: "profile", element: <SuspensePage><ProfilePage /></SuspensePage> },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
