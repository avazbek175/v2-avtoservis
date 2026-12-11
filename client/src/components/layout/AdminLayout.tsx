import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import type { Permission } from "@avtoservis/shared";
import { useAuth } from "../../lib/auth";
import { useToast } from "../ui/Toast";

type IconName =
  | "dashboard"
  | "worklogs"
  | "debts"
  | "expenses"
  | "inventory"
  | "users"
  | "applications"
  | "services"
  | "settings"
  | "media"
  | "audit";

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  permission?: Permission;
  superOnly?: boolean;
  end?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    title: "Asosiy",
    items: [
      { to: "/admin", label: "Boshqaruv paneli", icon: "dashboard", end: true },
      { to: "/admin/worklogs", label: "Ish yozuvlari", icon: "worklogs", permission: "worklogs" },
    ],
  },
  {
    title: "Moliya",
    items: [
      { to: "/admin/debts", label: "Qarzlar", icon: "debts", permission: "debts" },
      { to: "/admin/expenses", label: "Xarajatlar", icon: "expenses", superOnly: true },
    ],
  },
  {
    title: "Ombor",
    items: [{ to: "/admin/inventory", label: "Ombor", icon: "inventory", superOnly: true }],
  },
  {
    title: "Kontent",
    items: [
      { to: "/admin/services", label: "Xizmatlar", icon: "services", permission: "services" },
      { to: "/admin/media", label: "Media", icon: "media", permission: "media" },
      { to: "/admin/settings", label: "Sozlamalar", icon: "settings", permission: "settings" },
    ],
  },
  {
    title: "Tizim",
    items: [
      { to: "/admin/users", label: "Foydalanuvchilar", icon: "users", superOnly: true },
      { to: "/admin/applications", label: "Arizalar", icon: "applications", superOnly: true },
      { to: "/admin/audit", label: "Audit jurnali", icon: "audit" },
    ],
  },
];

const ICON_PATHS: Record<IconName, string> = {
  dashboard: "M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6V11h-6v9Zm0-16v5h6V4h-6Z",
  worklogs: "M9 4h6v3H9V4Zm-3 3h12v13H6V7Zm3 5h6m-6 4h6",
  debts: "M4 7h16v10H4V7Zm2 3h4m-4 4h7",
  expenses: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h4",
  inventory: "m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 0v9m8-4.5-8 4.5m-8-4.5 8 4.5",
  users: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1m9.5-11a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM17 11a3 3 0 1 0 0-6m4 14v-1a4 4 0 0 0-3-3.87",
  applications: "M4 5h16v14H4V5Zm4 0v4h8V5m-8 8h8m-8 3h5",
  services: "M14.7 6.3a4 4 0 0 1-5 5L6 15l3 3 3.7-3.7a4 4 0 0 0 5-5l-3 3-2.3-.7-.7-2.3 3-3Z",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-3a8 8 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a8 8 0 0 0-2-1.2L15 3H9l-.6 2.7a8 8 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A8 8 0 0 0 4 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a8 8 0 0 0 2 1.2L9 21h6l.6-2.7a8 8 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z",
  media: "M4 5h16v14H4V5Zm0 10 4-4 3 3 3-4 6 6M8 9h.01",
  audit: "M12 8v5l3 2m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
};

function NavIcon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
      <path d={ICON_PATHS[name]} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AdminLayout() {
  const { user, logout, can, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);

  const onLogout = async () => {
    await logout();
    notify("Tizimdan chiqdingiz", "info");
    navigate("/admin/login", { replace: true });
  };

  const visibleGroups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.superOnly) return isSuperAdmin;
      if (item.permission) return can(item.permission);
      if (item.icon === "audit") return isSuperAdmin || can("debts");
      return true;
    }),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="flex">
        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
            menuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-16 items-center gap-2 border-b border-slate-100 px-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">A</span>
            <div>
              <p className="text-sm font-semibold text-slate-900">AvtoServis</p>
              <p className="text-xs text-slate-500">Boshqaruv tizimi</p>
            </div>
          </div>
          <nav className="h-[calc(100vh-4rem)] overflow-y-auto px-2 py-4">
            {visibleGroups.map((group) => (
              <div key={group.title} className="mb-5">
                <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{group.title}</p>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      `mb-0.5 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium ${
                        isActive ? "bg-primary-soft text-primary-dark" : "text-slate-600 hover:bg-slate-100"
                      }`
                    }
                  >
                    <NavIcon name={item.icon} />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        {menuOpen ? (
          <button
            type="button"
            className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
            aria-label="Menyu yopish"
            onClick={() => setMenuOpen(false)}
          />
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur">
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
                onClick={() => setMenuOpen((value) => !value)}
                aria-label="Menyu"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                </svg>
              </button>
              <Link to="/" className="text-sm text-slate-500 hover:text-primary">
                Saytga o'tish
              </Link>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium text-slate-800">{user?.fullName}</p>
                <p className="text-xs text-slate-500">{isSuperAdmin ? "Super admin" : "Usta"}</p>
              </div>
              <Link
                to="/admin/profile"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-dark"
                title="Profil va parol"
              >
                {user?.fullName?.slice(0, 1).toUpperCase() ?? "?"}
              </Link>
              <button
                type="button"
                onClick={() => void onLogout()}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Chiqish
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 p-4 sm:p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
