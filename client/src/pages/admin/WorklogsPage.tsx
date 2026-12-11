import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { Paginated, WorklogDTO, WorklogStats, WorklogStatus } from "@avtoservis/shared";
import { api } from "../../lib/api";
import { useDebounced } from "../../lib/debounce";
import { formatDate, titleCaseStatus } from "../../lib/format";
import { formatPrice } from "../../lib/money";
import { useAuth } from "../../lib/auth";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge, statusTone } from "../../components/ui/Badge";
import { Field, Select } from "../../components/ui/Field";
import { SearchInput } from "../../components/SearchInput";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonTable } from "../../components/ui/States";

interface ServiceOption {
  id: number;
  name: string;
}

export function WorklogsPage() {
  const navigate = useNavigate();
  const { isSuperAdmin } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [status, setStatus] = useState<"" | WorklogStatus>("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const q = useDebounced(search, 350);
  const filters = {
    q: q || undefined,
    service_type: serviceType || undefined,
    status: status || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  };

  const servicesQuery = useQuery({
    queryKey: ["admin", "worklog-services"],
    queryFn: () => api.get<ServiceOption[]>("/api/admin/worklogs/services"),
    staleTime: 60_000,
  });

  const listQuery = useQuery({
    queryKey: ["admin", "worklogs", { page, ...filters }],
    queryFn: () => api.get<Paginated<WorklogDTO>>("/api/admin/worklogs", { page, pageSize: 20, ...filters }),
  });

  const statsQuery = useQuery({
    queryKey: ["admin", "worklog-stats", filters],
    queryFn: () => api.get<WorklogStats>("/api/admin/worklogs/stats", filters),
  });

  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ish yozuvlari"
        description="Bajarilgan ishlar, materiallar va narxlar tarixi."
        actions={
          <Button size="sm" onClick={() => navigate("/admin/worklogs/new")}>
            Yangi ish yozuvi
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">UZS tushum</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{formatPrice(statsQuery.data?.UZS.earnings ?? 0, "UZS")}</p>
          <p className="text-xs text-slate-500">{statsQuery.data?.UZS.count ?? 0} ta yozuv</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">USD tushum</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{formatPrice(statsQuery.data?.USD.earnings ?? 0, "USD")}</p>
          <p className="text-xs text-slate-500">{statsQuery.data?.USD.count ?? 0} ta yozuv</p>
        </div>
      </div>

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <SearchInput value={search} onChange={resetPage(setSearch)} placeholder="Ish, mijoz, mashina yoki davlat raqami…" />
          </div>
          <Field label="Xizmat">
            <Select value={serviceType} onChange={(event) => resetPage(setServiceType)(event.target.value)}>
              <option value="">Barchasi</option>
              {(servicesQuery.data ?? []).map((service) => (
                <option key={service.id} value={service.name}>
                  {service.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Holat">
            <Select value={status} onChange={(event) => resetPage(setStatus)(event.target.value as "" | WorklogStatus)}>
              <option value="">Barchasi</option>
              <option value="Jarayonda">Jarayonda</option>
              <option value="Tugallangan">Tugallangan</option>
            </Select>
          </Field>
          <Field label="Sanadan">
            <input type="date" className="input" value={dateFrom} onChange={(event) => resetPage(setDateFrom)(event.target.value)} />
          </Field>
          <Field label="Sanagacha">
            <input type="date" className="input" value={dateTo} onChange={(event) => resetPage(setDateTo)(event.target.value)} />
          </Field>
        </div>

        {listQuery.isLoading ? (
          <SkeletonTable rows={6} cols={5} />
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : (listQuery.data?.items ?? []).length === 0 ? (
          <EmptyState
            title="Ish yozuvlari topilmadi"
            description="Filtrlarni o'zgartiring yoki yangi ish yozuvi qo'shing."
            action={
              <Button size="sm" onClick={() => navigate("/admin/worklogs/new")}>
                Yangi ish yozuvi
              </Button>
            }
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Ish / Mashina</th>
                    <th>Mijoz</th>
                    {isSuperAdmin ? <th>Usta</th> : null}
                    <th>Xizmat</th>
                    <th>Narx</th>
                    <th>Holat</th>
                    <th>Sana</th>
                  </tr>
                </thead>
                <tbody>
                  {(listQuery.data?.items ?? []).map((worklog) => (
                    <tr
                      key={worklog.id}
                      className="cursor-pointer"
                      onClick={() => navigate(`/admin/worklogs/${worklog.id}`)}
                    >
                      <td>
                        <Link
                          to={`/admin/worklogs/${worklog.id}`}
                          className="font-medium text-primary hover:underline"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {worklog.title}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {[worklog.carMake, worklog.carModel, worklog.carPlate].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </td>
                      <td>
                        <p>{worklog.customerName || "—"}</p>
                        <p className="text-xs text-slate-500">{worklog.customerPhone || ""}</p>
                      </td>
                      {isSuperAdmin ? <td>{worklog.masterName ?? "—"}</td> : null}
                      <td>
                        {worklog.serviceType}
                        {worklog.isPublic ? <span className="ml-1 text-xs text-emerald-600">• ommaviy</span> : null}
                      </td>
                      <td className="whitespace-nowrap">{formatPrice(worklog.price, worklog.currency)}</td>
                      <td>
                        <Badge tone={statusTone(worklog.status)}>{titleCaseStatus(worklog.status)}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(worklog.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {listQuery.data ? <Pagination meta={listQuery.data.pagination} onChange={setPage} /> : null}
          </>
        )}
      </Card>
    </div>
  );
}
