import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Paginated, PublicWorklogDTO } from "@avtoservis/shared";
import { api, mediaSrc } from "../../lib/api";
import { formatDateOnly } from "../../lib/format";
import { EmptyState, ErrorState, LoadingState } from "../../components/ui/States";
import { Pagination } from "../../components/ui/Pagination";
import { Modal } from "../../components/ui/Modal";
import { usePublicSettings } from "../../lib/public";

export function GalleryPage() {
  const [page, setPage] = useState(1);
  const [active, setActive] = useState<PublicWorklogDTO | null>(null);
  const settingsQuery = usePublicSettings();
  const query = useQuery({
    queryKey: ["public", "worklogs", { page }],
    queryFn: () => api.get<Paginated<PublicWorklogDTO>>("/api/public/worklogs", { page, pageSize: 9 }),
  });

  const enabled = settingsQuery.data?.worklog.public_show ?? true;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-slate-900">Ishlar galereyasi</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">Tugallangan va ommaviy ko'rsatishga ruxsat berilgan ishlar.</p>

      {!enabled ? (
        <EmptyState title="Galereya hozircha o'chirilgan" description="Administrator tomonidan yoqilganda ishlar shu yerda ko'rinadi." />
      ) : query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (query.data?.items ?? []).length === 0 ? (
        <EmptyState title="Hozircha ishlar yo'q" description="Yaqin orada yangi ishlar qo'shiladi." />
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(query.data?.items ?? []).map((worklog) => (
              <button
                key={worklog.id}
                type="button"
                onClick={() => setActive(worklog)}
                className="card group overflow-hidden text-left transition hover:shadow-lg"
              >
                <div className="aspect-[4/3] overflow-hidden bg-slate-100">
                  {worklog.images[0] ? (
                    <img
                      src={mediaSrc(worklog.images[0])}
                      alt={worklog.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">Rasm yo'q</div>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold text-slate-900">{worklog.title}</h2>
                    <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary-dark">
                      {worklog.serviceType}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    {[worklog.carMake, worklog.carModel].filter(Boolean).join(" ") || "—"}
                  </p>
                  <div className="mt-2 flex justify-between text-xs text-slate-400">
                    <span>{worklog.masterName ?? "Usta"}</span>
                    <span>{formatDateOnly(worklog.endDate ?? worklog.startDate)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
          {query.data ? <Pagination meta={query.data.pagination} onChange={setPage} /> : null}
        </>
      )}

      <Modal open={Boolean(active)} title={active?.title ?? ""} onClose={() => setActive(null)} size="lg">
        {active ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-xs text-slate-500">
              <span className="rounded-full bg-slate-100 px-2 py-0.5">{active.serviceType}</span>
              {[active.carMake, active.carModel].filter(Boolean).length ? (
                <span className="rounded-full bg-slate-100 px-2 py-0.5">
                  {[active.carMake, active.carModel].filter(Boolean).join(" ")}
                </span>
              ) : null}
              {active.masterName ? <span className="rounded-full bg-slate-100 px-2 py-0.5">{active.masterName}</span> : null}
              <span className="rounded-full bg-slate-100 px-2 py-0.5">
                {formatDateOnly(active.startDate)} — {formatDateOnly(active.endDate)}
              </span>
            </div>
            {active.description ? <p className="whitespace-pre-line text-sm text-slate-600">{active.description}</p> : null}
            {active.images.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {active.images.map((image) => (
                  <img key={image} src={mediaSrc(image)} alt={active.title} className="w-full rounded-lg object-cover" />
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">Rasmlar mavjud emas.</p>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
