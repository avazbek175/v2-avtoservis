import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApplicationDTO, ApplicationStatus, Paginated } from "@avtoservis/shared";
import { api } from "../../lib/api";
import { useDebounced } from "../../lib/debounce";
import { formatDate, titleCaseStatus } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge, statusTone } from "../../components/ui/Badge";
import { Field, Select, Textarea } from "../../components/ui/Field";
import { SearchInput } from "../../components/SearchInput";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonTable } from "../../components/ui/States";
import { Modal } from "../../components/ui/Modal";
import { useErrorToast, useToast } from "../../components/ui/Toast";

export function ApplicationsPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const showError = useErrorToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | ApplicationStatus>("pending");
  const q = useDebounced(search);

  const [detail, setDetail] = useState<ApplicationDTO | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApplicationDTO | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const listQuery = useQuery({
    queryKey: ["admin", "applications", { page, q, status }],
    queryFn: () =>
      api.get<Paginated<ApplicationDTO>>("/api/admin/applications", {
        page,
        pageSize: 30,
        q: q || undefined,
        status: status || undefined,
      }),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "applications"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };

  const approveMutation = useMutation({
    mutationFn: (id: number) => api.post(`/api/admin/applications/${id}/approve`),
    onSuccess: () => {
      notify("Ariza tasdiqlandi va usta hisobi yaratildi");
      setDetail(null);
      invalidate();
    },
    onError: showError,
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      api.post<{ ok: boolean }>(`/api/admin/applications/${id}/reject`, { reason }),
    onSuccess: () => {
      notify("Ariza rad etildi", "info");
      setRejectTarget(null);
      setDetail(null);
      setRejectReason("");
      invalidate();
    },
    onError: showError,
  });

  const items = listQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Arizalar"
        description="Usta bo'lish uchun yuborilgan arizalar. Tasdiqlanganda hisob avtomatik yaratiladi."
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <SearchInput
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder="Ism, login yoki telefon…"
            />
          </div>
          <Field label="Holat">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as "" | ApplicationStatus);
                setPage(1);
              }}
            >
              <option value="">Barchasi</option>
              <option value="pending">Kutilmoqda</option>
              <option value="approved">Tasdiqlangan</option>
              <option value="rejected">Rad etilgan</option>
            </Select>
          </Field>
        </div>

        {listQuery.isLoading ? (
          <SkeletonTable rows={6} cols={4} />
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState title="Arizalar topilmadi" description="Hozircha bu holatda ariza yo'q." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Ariza beruvchi</th>
                    <th>Login</th>
                    <th>Mutaxassislik</th>
                    <th>Holat</th>
                    <th>Sana</th>
                    <th className="text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <button
                          type="button"
                          className="text-left font-medium text-primary hover:underline"
                          onClick={() => setDetail(application)}
                        >
                          {application.fullName}
                        </button>
                        <p className="text-xs text-slate-500">
                          {application.phone}
                          {application.email ? ` · ${application.email}` : ""}
                        </p>
                      </td>
                      <td>@{application.username}</td>
                      <td>{application.specialty || "—"}</td>
                      <td>
                        <Badge tone={statusTone(application.status)}>{titleCaseStatus(application.status)}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(application.createdAt)}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setDetail(application)}>
                            Batafsil
                          </Button>
                          {application.status === "pending" ? (
                            <Button
                              size="sm"
                              loading={approveMutation.isPending && approveMutation.variables === application.id}
                              onClick={() => {
                                if (window.confirm(`${application.fullName} arizasini tasdiqlaysizmi?`)) {
                                  approveMutation.mutate(application.id);
                                }
                              }}
                            >
                              Tasdiqlash
                            </Button>
                          ) : null}
                          {application.status === "pending" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setRejectTarget(application);
                                setRejectReason("");
                              }}
                            >
                              Rad etish
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {listQuery.data ? <Pagination meta={listQuery.data.pagination} onChange={setPage} /> : null}
          </>
        )}
      </Card>

      <Modal
        open={detail !== null}
        title={detail?.fullName ?? "Ariza"}
        description={detail ? `@${detail.username} · ${formatDate(detail.createdAt)}` : undefined}
        onClose={() => setDetail(null)}
        size="lg"
        footer={
          detail ? (
            <>
              <Button variant="outline" onClick={() => setDetail(null)}>
                Yopish
              </Button>
              {detail.status === "pending" ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setRejectTarget(detail);
                      setRejectReason("");
                    }}
                  >
                    Rad etish
                  </Button>
                  <Button
                    loading={approveMutation.isPending}
                    onClick={() => {
                      if (window.confirm(`${detail.fullName} arizasini tasdiqlaysizmi?`)) {
                        approveMutation.mutate(detail.id);
                      }
                    }}
                  >
                    Tasdiqlash
                  </Button>
                </>
              ) : null}
            </>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <Info label="Telefon" value={detail.phone} />
              <Info label="Email" value={detail.email ?? "—"} />
              <Info label="Login" value={`@${detail.username}`} />
              <Info label="Mutaxassislik" value={detail.specialty || "—"} />
              <Info
                label="Holat"
                value={<Badge tone={statusTone(detail.status)}>{titleCaseStatus(detail.status)}</Badge>}
              />
              <Info
                label="Ko'rib chiqilgan"
                value={detail.reviewedAt ? formatDate(detail.reviewedAt) : "—"}
              />
            </div>
            {detail.message ? (
              <div>
                <p className="label">Xabar</p>
                <p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-slate-700">{detail.message}</p>
              </div>
            ) : null}
            {detail.rejectionReason ? (
              <div>
                <p className="label">Rad etish sababi</p>
                <p className="whitespace-pre-line rounded-lg bg-rose-50 p-3 text-rose-700">{detail.rejectionReason}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={rejectTarget !== null}
        title="Arizani rad etish"
        description={rejectTarget ? `${rejectTarget.fullName} (@${rejectTarget.username})` : undefined}
        onClose={() => setRejectTarget(null)}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Bekor qilish
            </Button>
            <Button
              variant="danger"
              loading={rejectMutation.isPending}
              onClick={() => {
                if (!rejectTarget) return;
                rejectMutation.mutate({ id: rejectTarget.id, reason: rejectReason.trim() });
              }}
            >
              Rad etish
            </Button>
          </>
        }
      >
        <Field label="Sabab" hint="Ixtiyoriy, lekin foydali.">
          <Textarea
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            rows={3}
            placeholder="Nima uchun rad etilmoqda…"
          />
        </Field>
      </Modal>
    </div>
  );
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-1 font-medium text-slate-900">{value}</div>
    </div>
  );
}
