import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { DashboardDTO } from "@avtoservis/shared";
import { api } from "../../lib/api";
import { formatMoney, formatPrice } from "../../lib/money";
import { formatDate, titleCaseStatus } from "../../lib/format";
import { useAuth } from "../../lib/auth";
import { PageHeader } from "../../components/ui/PageHeader";
import { Card, CardBody, CardHeader, StatCard } from "../../components/ui/Card";
import { Badge, statusTone } from "../../components/ui/Badge";
import { ErrorState, LoadingState } from "../../components/ui/States";
import { Button } from "../../components/ui/Button";

export function DashboardPage() {
  const { isSuperAdmin, user } = useAuth();
  const query = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: () => api.get<DashboardDTO>("/api/admin/dashboard"),
    staleTime: 30_000,
  });

  if (query.isLoading) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const data = query.data!;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Salom, ${user?.fullName?.split(" ")[0] ?? "usta"}`}
        description="Bugungi holat va so'nggi harakatlar."
        actions={
          <>
            <Link to="/admin/worklogs/new">
              <Button size="sm">Yangi ish yozuvi</Button>
            </Link>
            {isSuperAdmin ? (
              <Link to="/admin/inventory">
                <Button size="sm" variant="outline">Ombor</Button>
              </Link>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Ish yozuvlari" value={data.worklogs} hint="Barcha vaqt" />
        <StatCard label="Faol xizmatlar" value={data.services} hint="Katalog" tone="good" />
        <StatCard
          label="Kutilayotgan arizalar"
          value={data.pendingApplications}
          hint={isSuperAdmin ? "Ko'rib chiqish kerak" : "Faqat super admin"}
          tone={data.pendingApplications > 0 ? "warn" : "default"}
        />
        <StatCard
          label="Kam qolgan mahsulotlar"
          value={data.inventory.lowStock}
          hint={`${data.inventory.activeProducts} faol mahsulot`}
          tone={data.inventory.lowStock > 0 ? "danger" : "default"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Qarzlar" description="Valyutalar aralashmaydi" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">UZS</p>
              <p className="mt-1 text-xl font-semibold text-slate-900">{formatPrice(data.debt.UZS.remaining, "UZS")}</p>
              <p className="mt-1 text-xs text-slate-500">
                {data.debt.UZS.count} ta qarz · to'langan {formatMoney(data.debt.UZS.paid, "UZS")}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">USD</p>
              <p className="mt-1 text-xl font-semibold text-slate-900">{formatPrice(data.debt.USD.remaining, "USD")}</p>
              <p className="mt-1 text-xs text-slate-500">
                {data.debt.USD.count} ta qarz · to'langan {formatMoney(data.debt.USD.paid, "USD")}
              </p>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Ombor qiymati" description="Tannarx bo'yicha" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">UZS</p>
              <p className="mt-1 text-xl font-semibold text-slate-900">
                {formatPrice(data.inventory.valueByCurrency.UZS, "UZS")}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">USD</p>
              <p className="mt-1 text-xl font-semibold text-slate-900">
                {formatPrice(data.inventory.valueByCurrency.USD, "USD")}
              </p>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="So'nggi ish yozuvlari"
          actions={
            <Link to="/admin/worklogs" className="text-sm font-medium text-primary hover:underline">
              Barchasi →
            </Link>
          }
        />
        {data.recentWorklogs.length === 0 ? (
          <CardBody>
            <p className="text-sm text-slate-500">Hozircha ish yozuvlari yo'q.</p>
          </CardBody>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Ish</th>
                  <th>Mijoz</th>
                  <th>Xizmat</th>
                  <th>Narx</th>
                  <th>Holat</th>
                  <th>Sana</th>
                </tr>
              </thead>
              <tbody>
                {data.recentWorklogs.map((worklog) => (
                  <tr key={worklog.id}>
                    <td>
                      <Link to={`/admin/worklogs/${worklog.id}`} className="font-medium text-primary hover:underline">
                        {worklog.title}
                      </Link>
                      <p className="text-xs text-slate-500">{[worklog.carMake, worklog.carModel].filter(Boolean).join(" ") || "—"}</p>
                    </td>
                    <td>{worklog.customerName || "—"}</td>
                    <td>{worklog.serviceType}</td>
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
        )}
      </Card>
    </div>
  );
}
