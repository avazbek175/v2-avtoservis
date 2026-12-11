import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { usePublicSettings, useDesignTokens } from "../../lib/public";
import { useAuth } from "../../lib/auth";
import { mediaSrc } from "../../lib/api";

const NAV = [
  { to: "/", label: "Bosh sahifa", end: true },
  { to: "/xizmatlar", label: "Xizmatlar" },
  { to: "/ishlar", label: "Ishlar" },
  { to: "/ariza", label: "Usta bo'lish" },
];

export function PublicLayout() {
  const settingsQuery = usePublicSettings();
  const settings = settingsQuery.data;
  const { user } = useAuth();
  const location = useLocation();
  useDesignTokens(settings);

  const site = settings?.site;
  const contact = settings?.contact;
  const footer = settings?.footer;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5">
            {site?.logo ? (
              <img src={mediaSrc(site.logo)} alt="" className="h-9 w-9 rounded-lg object-cover" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-lg font-bold text-white">A</span>
            )}
            <span>
              <span className="block text-sm font-semibold leading-tight text-slate-900">{site?.name ?? "AvtoServis"}</span>
              <span className="block text-xs text-slate-500">{site?.tagline ?? "Ishonchli avtoservis"}</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive ? "bg-primary-soft text-primary-dark" : "text-slate-600 hover:bg-slate-100"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link
              to={user ? "/admin" : "/admin/login"}
              className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {user ? "Boshqaruv" : "Kirish"}
            </Link>
          </nav>

          <Link to="/ariza" className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white md:hidden">
            Ariza
          </Link>
        </div>
        <div className="border-t border-slate-100 md:hidden">
          <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${
                    isActive ? "bg-primary-soft text-primary-dark" : "text-slate-600"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link to={user ? "/admin" : "/admin/login"} className="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm text-slate-600">
              {user ? "Boshqaruv" : "Kirish"}
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">{site?.name ?? "AvtoServis"}</p>
            <p className="mt-2 text-sm text-slate-500">{footer?.text ?? site?.description ?? ""}</p>
          </div>
          <div className="text-sm">
            <p className="font-medium text-slate-800">Aloqa</p>
            <p className="mt-2 text-slate-600">{contact?.phone ?? site?.phone ?? "—"}</p>
            <p className="text-slate-600">{contact?.address ?? site?.address ?? "—"}</p>
            <p className="text-slate-600">{contact?.workHours ?? ""}</p>
          </div>
          <div className="text-sm">
            <p className="font-medium text-slate-800">Havolalar</p>
            <ul className="mt-2 space-y-1 text-slate-600">
              {(footer?.links?.length ? footer.links : NAV.map((item) => ({ label: item.label, href: item.to }))).map((link) => (
                <li key={`${link.label}-${link.href}`}>
                  <Link to={link.href} className="hover:text-primary">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="text-sm">
            <p className="font-medium text-slate-800">Ijtimoiy tarmoqlar</p>
            <div className="mt-2 flex flex-col gap-1 text-slate-600">
              {contact?.telegram ? (
                <a href={contact.telegram} target="_blank" rel="noreferrer" className="hover:text-primary">
                  Telegram
                </a>
              ) : null}
              {contact?.instagram ? (
                <a href={contact.instagram} target="_blank" rel="noreferrer" className="hover:text-primary">
                  Instagram
                </a>
              ) : null}
              <span className="text-xs text-slate-400">{contact?.email ?? ""}</span>
            </div>
          </div>
        </div>
        <div className="border-t border-slate-100 px-4 py-4 text-center text-xs text-slate-500">
          {footer?.copyright ?? `© ${new Date().getFullYear()} ${site?.name ?? "AvtoServis"}`}
        </div>
      </footer>
      <span className="sr-only">{location.pathname}</span>
    </div>
  );
}
