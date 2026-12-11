import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { Paginated, PublicWorklogDTO, ServiceDTO } from "@avtoservis/shared";
import { api, mediaSrc } from "../../lib/api";
import { usePublicSettings } from "../../lib/public";
import { formatPrice } from "../../lib/money";
import { formatDateOnly } from "../../lib/format";
import { EmptyState, LoadingState } from "../../components/ui/States";

function usePublicServices() {
  return useQuery({
    queryKey: ["public", "services"],
    queryFn: () => api.get<ServiceDTO[]>("/api/public/services"),
    staleTime: 60_000,
  });
}

function usePublicWorklogs(pageSize: number) {
  return useQuery({
    queryKey: ["public", "worklogs", { pageSize }],
    queryFn: () => api.get<Paginated<PublicWorklogDTO>>("/api/public/worklogs", { pageSize }),
    staleTime: 60_000,
  });
}

function servicePrice(service: ServiceDTO): string | null {
  if (service.priceAmount !== null && service.priceCurrency) return formatPrice(service.priceAmount, service.priceCurrency);
  return service.price;
}

export function HomePage() {
  const settingsQuery = usePublicSettings();
  const servicesQuery = usePublicServices();
  const worklogsQuery = usePublicWorklogs(3);
  const settings = settingsQuery.data;
  const hero = settings?.hero;
  const about = settings?.about;
  const contact = settings?.contact;

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-slate-900 text-white">
        {hero?.image ? (
          <img src={mediaSrc(hero.image)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-slate-900/90 via-slate-900/70 to-primary-dark/60" />
        <div className="relative mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:py-24 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
              {settings?.site?.tagline ?? "Ishonchli avtoservis"}
            </p>
            <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">
              {hero?.title ?? "Avtomobilingiz ishonchli qo'llarda"}
            </h1>
            <p className="mt-4 max-w-xl text-base text-white/80 sm:text-lg">
              {hero?.subtitle ?? "Diagnostika, ta'mirlash va xizmat ko'rsatish — barchasi bitta joyda."}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to={hero?.ctaLink || "/ariza"}
                className="rounded-lg bg-secondary px-5 py-2.5 text-sm font-semibold text-slate-900 hover:brightness-95"
              >
                {hero?.ctaText || "Usta bo'lish"}
              </Link>
              <Link
                to="/xizmatlar"
                className="rounded-lg border border-white/40 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
              >
                Xizmatlar
              </Link>
            </div>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 text-white/90">
              <div>
                <dt className="text-xs uppercase tracking-wide text-white/60">Xizmatlar</dt>
                <dd className="text-2xl font-semibold">{servicesQuery.data?.length ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-white/60">Ishlar</dt>
                <dd className="text-2xl font-semibold">{worklogsQuery.data?.pagination.total ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-white/60">Aloqa</dt>
                <dd className="truncate text-sm font-medium">{contact?.phone ?? settings?.site?.phone ?? "—"}</dd>
              </div>
            </dl>
          </div>
          <div className="hidden justify-end lg:flex">
            {hero?.image ? (
              <img src={mediaSrc(hero.image)} alt="" className="w-full max-w-md rounded-2xl border border-white/20 shadow-2xl" />
            ) : (
              <div className="flex aspect-[4/3] w-full max-w-md items-center justify-center rounded-2xl border border-white/20 bg-white/5 text-sm text-white/60">
                {settings?.site?.name ?? "AvtoServis"}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Services */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Bizning xizmatlar</h2>
            <p className="mt-1 text-sm text-slate-500">Faol xizmatlar katalogi har doim dolzarb.</p>
          </div>
          <Link to="/xizmatlar" className="text-sm font-medium text-primary hover:underline">
            Barchasi →
          </Link>
        </div>

        {servicesQuery.isLoading ? (
          <LoadingState />
        ) : servicesQuery.isError ? (
          <EmptyState title="Xizmatlarni yuklab bo'lmadi" description="Keyinroq qayta urinib ko'ring." />
        ) : (servicesQuery.data ?? []).length === 0 ? (
          <EmptyState title="Hozircha xizmatlar yo'q" description="Xizmatlar katalogi tez orada to'ldiriladi." />
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(servicesQuery.data ?? []).slice(0, 6).map((service) => (
              <article key={service.id} className="card flex flex-col p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-soft text-lg text-primary-dark">
                    {service.icon || "🔧"}
                  </span>
                  <h3 className="text-base font-semibold text-slate-900">{service.name}</h3>
                </div>
                <p className="mt-3 line-clamp-3 flex-1 text-sm text-slate-600">{service.description}</p>
                {service.benefits?.length ? (
                  <ul className="mt-3 space-y-1 text-sm text-slate-600">
                    {service.benefits.slice(0, 3).map((benefit) => (
                      <li key={benefit} className="flex gap-2">
                        <span className="text-primary">✓</span>
                        {benefit}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-sm font-semibold text-slate-800">{servicePrice(service) ?? "Narx kelishiladi"}</span>
                  <Link to="/ariza" className="text-sm font-medium text-primary hover:underline">
                    Bog'lanish
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* About */}
      <section className="bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{about?.title ?? "Biz haqimizda"}</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
              {about?.text ?? settings?.site?.description ?? "Tajribali ustalar, zamonaviy uskunalar va sifatli ehtiyot qismlar."}
            </p>
            {about?.features?.length ? (
              <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                {about.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                    <span className="text-primary">✓</span>
                    {feature}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div>
            {about?.image ? (
              <img src={mediaSrc(about.image)} alt="" className="w-full rounded-2xl object-cover shadow-card" />
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-slate-100 text-slate-400">Rasm</div>
            )}
          </div>
        </div>
      </section>

      {/* Gallery preview */}
      {settings?.worklog?.public_show ? (
        <section className="mx-auto max-w-6xl px-4 py-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">So'nggi ishlar</h2>
              <p className="mt-1 text-sm text-slate-500">Tugallangan ishlardan namunalar.</p>
            </div>
            <Link to="/ishlar" className="text-sm font-medium text-primary hover:underline">
              Galereya →
            </Link>
          </div>
          {worklogsQuery.isLoading ? (
            <LoadingState />
          ) : (worklogsQuery.data?.items ?? []).length === 0 ? (
            <EmptyState title="Hozircha ommaviy ishlar yo'q" />
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {(worklogsQuery.data?.items ?? []).map((worklog) => (
                <Link key={worklog.id} to="/ishlar" className="card group overflow-hidden">
                  <div className="aspect-[4/3] overflow-hidden bg-slate-100">
                    {worklog.images[0] ? (
                      <img
                        src={mediaSrc(worklog.images[0])}
                        alt={worklog.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-400">Rasm yo'q</div>
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="font-semibold text-slate-900">{worklog.title}</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {[worklog.carMake, worklog.carModel].filter(Boolean).join(" ") || worklog.serviceType}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">{formatDateOnly(worklog.endDate ?? worklog.startDate)}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Contact */}
      <section className="bg-slate-900 text-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <h2 className="text-2xl font-bold">Bog'laning</h2>
            <p className="mt-2 text-sm text-white/70">
              Savollaringiz bormi? Qo'ng'iroq qiling yoki ariza qoldiring — tez orada javob beramiz.
            </p>
            <Link to="/ariza" className="mt-5 inline-flex rounded-lg bg-secondary px-5 py-2.5 text-sm font-semibold text-slate-900">
              Ariza qoldirish
            </Link>
          </div>
          <div className="text-sm">
            <p className="font-medium text-white/90">Telefon</p>
            <p className="mt-1 text-white/70">{contact?.phone ?? settings?.site?.phone ?? "—"}</p>
            <p className="mt-3 font-medium text-white/90">Email</p>
            <p className="mt-1 text-white/70">{contact?.email ?? "—"}</p>
          </div>
          <div className="text-sm">
            <p className="font-medium text-white/90">Manzil</p>
            <p className="mt-1 text-white/70">{contact?.address ?? settings?.site?.address ?? "—"}</p>
            <p className="mt-3 font-medium text-white/90">Ish vaqti</p>
            <p className="mt-1 text-white/70">{contact?.workHours ?? "—"}</p>
          </div>
        </div>
      </section>
    </div>
  );
}

export function PublicServicesPage() {
  const settingsQuery = usePublicSettings();
  const servicesQuery = usePublicServices();
  const settings = settingsQuery.data;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-slate-900">Xizmatlar</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">
        {settings?.site?.name ?? "AvtoServis"} katalogidagi faol xizmatlar va ularning narxlari.
      </p>
      {servicesQuery.isLoading ? (
        <LoadingState />
      ) : (servicesQuery.data ?? []).length === 0 ? (
        <EmptyState title="Xizmatlar topilmadi" description="Katalog hozircha bo'sh." />
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {(servicesQuery.data ?? []).map((service) => (
            <article key={service.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-soft text-lg text-primary-dark">
                    {service.icon || "🔧"}
                  </span>
                  <h2 className="text-lg font-semibold text-slate-900">{service.name}</h2>
                </div>
                <span className="whitespace-nowrap text-sm font-semibold text-slate-800">
                  {servicePrice(service) ?? "Kelishiladi"}
                </span>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{service.description}</p>
              {service.benefits?.length ? (
                <ul className="mt-3 grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
                  {service.benefits.map((benefit) => (
                    <li key={benefit} className="flex gap-2">
                      <span className="text-primary">✓</span>
                      {benefit}
                    </li>
                  ))}
                </ul>
              ) : null}
              {service.image ? (
                <img src={mediaSrc(service.image)} alt="" loading="lazy" className="mt-4 max-h-52 w-full rounded-lg object-cover" />
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
