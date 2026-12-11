import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Currency,
  CurrencyTotals,
  DebtDTO,
  DebtDetailDTO,
  DebtStatus,
  Paginated,
} from "@avtoservis/shared";
import { api, downloadFile, withQuery } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useDebounced } from "../../lib/debounce";
import { formatMoney, formatPrice, parseMoneyInput } from "../../lib/money";
import { formatDate, titleCaseStatus } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge, statusTone } from "../../components/ui/Badge";
import { Field, Input, Select, Textarea } from "../../components/ui/Field";
import { SearchInput } from "../../components/SearchInput";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonTable } from "../../components/ui/States";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/MoneyInput";
import { PassKeyDialog } from "../../components/PassKeyDialog";
import { AuditTimeline } from "../../components/AuditTimeline";
import { useErrorToast, useToast } from "../../components/ui/Toast";

interface ServiceOption {
  id: number;
  name: string;
}

const EMPTY_FORM = {
  customerName: "",
  phone: "",
  service: "",
  description: "",
  amount: "",
  currency: "UZS" as Currency,
};

export function DebtsPage() {
  const queryClient = useQueryClient();
  const { isSuperAdmin, can } = useAuth();
  const { notify } = useToast();
  const showError = useErrorToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | DebtStatus>("");
  const [currency, setCurrency] = useState<"" | Currency>("");
  const [archived, setArchived] = useState<"false" | "true" | "all">("false");
  const [sort, setSort] = useState<"created_at" | "debt_amount" | "remaining_amount">("created_at");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const q = useDebounced(search);

  const [editor, setEditor] = useState<DebtDTO | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [passAction, setPassAction] = useState<{ type: "archive" | "purge"; id: number } | null>(null);

  const filters = {
    q: q || undefined,
    status: status || undefined,
    currency: currency || undefined,
    archived,
    sort,
    order,
    date_from: undefined,
  };

  const listQuery = useQuery({
    queryKey: ["admin", "debts", { page, ...filters }],
    queryFn: () => api.get<Paginated<DebtDTO>>("/api/admin/debts", { page, pageSize: 25, ...filters }),
  });

  const statsQuery = useQuery({
    queryKey: ["admin", "debts", "stats"],
    queryFn: () => api.get<CurrencyTotals>("/api/admin/debts/stats"),
  });

  const servicesQuery = useQuery({
    queryKey: ["admin", "worklog-services"],
    queryFn: () => api.get<ServiceOption[]>("/api/admin/worklogs/services"),
    enabled: isSuperAdmin || can("worklogs"),
    staleTime: 60_000,
  });

  const detailQuery = useQuery({
    queryKey: ["admin", "debt", detailId],
    queryFn: () => api.get<DebtDetailDTO>(`/api/admin/debts/${detailId}`),
    enabled: detailId !== null,
  });

  useEffect(() => {
    if (!editor) return;
    if (editor === "new") {
      setForm(EMPTY_FORM);
      return;
    }
    setForm({
      customerName: editor.customerName,
      phone: editor.phone,
      service: editor.service,
      description: editor.description,
      amount: String(editor.debtAmount),
      currency: editor.currency,
    });
  }, [editor]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "debts"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        customerName: form.customerName,
        phone: form.phone,
        service: form.service,
        description: form.description,
        debtAmount: parseMoneyInput(form.amount, form.currency),
        currency: form.currency,
      };
      if (editor === "new") return api.post<DebtDetailDTO>("/api/admin/debts", payload);
      return api.put<DebtDetailDTO>(`/api/admin/debts/${(editor as DebtDTO).id}`, payload);
    },
    onSuccess: (data) => {
      notify(editor === "new" ? "Qarz yaratildi" : "Qarz saqlandi");
      setEditor(null);
      invalidate();
      queryClient.setQueryData(["admin", "debt", data.id], data);
    },
    onError: showError,
  });

  const paymentMutation = useMutation({
    mutationFn: () =>
      api.post<DebtDetailDTO>(`/api/admin/debts/${detailId}/payments`, {
        amount: parseMoneyInput(paymentAmount, detailQuery.data!.currency),
        note: paymentNote,
      }),
    onSuccess: (data) => {
      notify("To'lov qo'shildi");
      setPaymentAmount("");
      setPaymentNote("");
      queryClient.setQueryData(["admin", "debt", data.id], data);
      invalidate();
    },
    onError: showError,
  });

  const markPaidMutation = useMutation({
    mutationFn: () => api.post<DebtDetailDTO>(`/api/admin/debts/${detailId}/mark-paid`),
    onSuccess: (data) => {
      notify("Qarz to'langan deb belgilandi");
      queryClient.setQueryData(["admin", "debt", data.id], data);
      invalidate();
    },
    onError: showError,
  });

  const passMutation = useMutation({
    mutationFn: async ({ type, id, passKey }: { type: "archive" | "purge"; id: number; passKey: string }) => {
      if (type === "archive") {
        await api.delete(`/api/admin/debts/${id}`, { "X-Debt-Pass-Key": passKey });
        return { type, id };
      }
      await api.post(`/api/admin/debts/${id}/purge`, undefined, { "X-Debt-Pass-Key": passKey });
      return { type, id };
    },
    onSuccess: ({ type, id }) => {
      notify(type === "archive" ? "Qarz arxivlandi" : "Qarz butunlay o'chirildi", "info");
      setPassAction(null);
      setDetailId(null);
      queryClient.removeQueries({ queryKey: ["admin", "debt", id] });
      invalidate();
    },
  });

  const updateFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const doExport = async (format: "csv" | "xlsx") => {
    try {
      await downloadFile(withQuery("/api/admin/debts/export", { ...filters, format }));
    } catch (error) {
      showError(error);
    }
  };

  const detail = detailQuery.data;
  const totals = statsQuery.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Qarzlar"
        description="Mijoz qarzlari, to'lovlar tarixi va audit. Valyutalar hech qachon aralashmaydi."
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => void doExport("csv")}>
              CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => void doExport("xlsx")}>
              XLSX
            </Button>
            <Button size="sm" onClick={() => setEditor("new")}>
              Yangi qarz
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <CurrencyCard title="UZS qarzlar" totals={totals?.UZS} currency="UZS" />
        <CurrencyCard title="USD qarzlar" totals={totals?.USD} currency="USD" />
      </div>

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <SearchInput value={search} onChange={updateFilter(setSearch)} placeholder="Mijoz, telefon yoki xizmat…" />
          </div>
          <Field label="Holat">
            <Select value={status} onChange={(event) => updateFilter(setStatus)(event.target.value as "" | DebtStatus)}>
              <option value="">Barchasi</option>
              <option value="unpaid">To'lanmagan</option>
              <option value="partially_paid">Qisman to'langan</option>
              <option value="paid">To'langan</option>
            </Select>
          </Field>
          <Field label="Valyuta">
            <Select value={currency} onChange={(event) => updateFilter(setCurrency)(event.target.value as "" | Currency)}>
              <option value="">Barchasi</option>
              <option value="UZS">UZS</option>
              <option value="USD">USD</option>
            </Select>
          </Field>
          <Field label="Arxiv">
            <Select value={archived} onChange={(event) => updateFilter(setArchived)(event.target.value as "false" | "true" | "all")}>
              <option value="false">Faol</option>
              <option value="true">Arxivlangan</option>
              <option value="all">Barchasi</option>
            </Select>
          </Field>
          <Field label="Saralash">
            <div className="flex gap-1">
              <Select value={sort} onChange={(event) => updateFilter(setSort)(event.target.value as typeof sort)}>
                <option value="created_at">Sana</option>
                <option value="debt_amount">Qarz</option>
                <option value="remaining_amount">Qoldiq</option>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => updateFilter(setOrder)(order === "desc" ? "asc" : "desc")}
                title="Tartib"
              >
                {order === "desc" ? "↓" : "↑"}
              </Button>
            </div>
          </Field>
        </div>

        {listQuery.isLoading ? (
          <SkeletonTable rows={6} cols={5} />
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : (listQuery.data?.items ?? []).length === 0 ? (
          <EmptyState
            title="Qarzlar topilmadi"
            description="Filtrlarni o'zgartiring yoki yangi qarz qo'shing."
            action={<Button size="sm" onClick={() => setEditor("new")}>Yangi qarz</Button>}
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Mijoz</th>
                    <th>Xizmat</th>
                    <th>Qarz</th>
                    <th>To'langan</th>
                    <th>Qoldiq</th>
                    <th>Holat</th>
                    <th>Sana</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(listQuery.data?.items ?? []).map((debt) => (
                    <tr key={debt.id}>
                      <td>
                        <button
                          type="button"
                          className="text-left font-medium text-primary hover:underline"
                          onClick={() => setDetailId(debt.id)}
                        >
                          {debt.customerName}
                        </button>
                        <p className="text-xs text-slate-500">{debt.phone || "—"}</p>
                      </td>
                      <td>{debt.service || "—"}</td>
                      <td className="whitespace-nowrap">{formatPrice(debt.debtAmount, debt.currency)}</td>
                      <td className="whitespace-nowrap text-emerald-700">{formatMoney(debt.paidAmount, debt.currency)}</td>
                      <td className="whitespace-nowrap font-medium text-rose-700">
                        {formatMoney(debt.remainingAmount, debt.currency)}
                      </td>
                      <td>
                        <Badge tone={statusTone(debt.status)}>{titleCaseStatus(debt.status)}</Badge>
                        {debt.deletedAt ? <Badge tone="slate">arxiv</Badge> : null}
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(debt.createdAt)}</td>
                      <td className="whitespace-nowrap text-right">
                        <Button variant="ghost" size="sm" onClick={() => setDetailId(debt.id)}>
                          Batafsil
                        </Button>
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

      {/* Editor */}
      <Modal
        open={editor !== null}
        title={editor === "new" ? "Yangi qarz" : "Qarzni tahrirlash"}
        onClose={() => setEditor(null)}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditor(null)}>
              Bekor qilish
            </Button>
            <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              Saqlash
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mijoz ismi" required>
            <Input
              value={form.customerName}
              onChange={(event) => setForm({ ...form, customerName: event.target.value })}
              required
            />
          </Field>
          <Field label="Telefon">
            <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          </Field>
          <Field label="Xizmat" hint="Katalogdagi faol xizmat nomi bilan bir xil bo'lishi kerak">
            <Input
              list="debt-services"
              value={form.service}
              onChange={(event) => setForm({ ...form, service: event.target.value })}
            />
            <datalist id="debt-services">
              {(servicesQuery.data ?? []).map((service) => (
                <option key={service.id} value={service.name} />
              ))}
            </datalist>
          </Field>
          <Field label="Qarz summasi" required>
            <MoneyInput
              value={form.amount}
              onChange={(value) => setForm({ ...form, amount: value })}
              currency={form.currency}
              onCurrencyChange={(next) => setForm({ ...form, currency: next })}
            />
          </Field>
          <Field label="Tavsif" className="sm:col-span-2">
            <Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
        </div>
      </Modal>

      {/* Detail */}
      <Modal
        open={detailId !== null}
        title={detail?.customerName ?? "Qarz"}
        description={detail ? `${detail.service || "Xizmat ko'rsatilmagan"} · ${formatDate(detail.createdAt)}` : undefined}
        onClose={() => setDetailId(null)}
        size="xl"
        footer={
          detail ? (
            <>
              <Button variant="outline" onClick={() => setDetailId(null)}>
                Yopish
              </Button>
              {!detail.deletedAt ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setDetailId(null);
                    setEditor(detail);
                  }}
                >
                  Tahrirlash
                </Button>
              ) : null}
              {!detail.deletedAt && detail.remainingAmount > 0 ? (
                <Button loading={markPaidMutation.isPending} onClick={() => markPaidMutation.mutate()}>
                  To'liq to'lash
                </Button>
              ) : null}
              {!detail.deletedAt && detail.remainingAmount <= 0 ? (
                <Button variant="secondary" onClick={() => setPassAction({ type: "archive", id: detail.id })}>
                  Arxivlash
                </Button>
              ) : null}
              {isSuperAdmin && detail.payments.length === 0 ? (
                <Button variant="danger" onClick={() => setPassAction({ type: "purge", id: detail.id })}>
                  Butunlay o'chirish
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {detailQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">Yuklanmoqda…</p>
        ) : detail ? (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <SummaryTile label="Qarz" value={formatPrice(detail.debtAmount, detail.currency)} />
              <SummaryTile label="To'langan" value={formatPrice(detail.paidAmount, detail.currency)} tone="good" />
              <SummaryTile label="Qoldiq" value={formatPrice(detail.remainingAmount, detail.currency)} tone="danger" />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <Badge tone={statusTone(detail.status)}>{titleCaseStatus(detail.status)}</Badge>
              <span>{detail.phone || "Telefon yo'q"}</span>
              {detail.deletedAt ? <Badge tone="slate">Arxivlangan</Badge> : null}
            </div>
            {detail.description ? (
              <p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{detail.description}</p>
            ) : null}

            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">To'lovlar</h3>
              {detail.payments.length === 0 ? (
                <p className="text-sm text-slate-500">To'lovlar yo'q.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table min-w-[480px]">
                    <thead>
                      <tr>
                        <th>Summa</th>
                        <th>Izoh</th>
                        <th>Kim</th>
                        <th>Sana</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.payments.map((payment) => (
                        <tr key={payment.id}>
                          <td className="whitespace-nowrap font-medium">{formatPrice(payment.amount, payment.currency)}</td>
                          <td>{payment.note || "—"}</td>
                          <td>{payment.createdByUsername ?? "—"}</td>
                          <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(payment.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!detail.deletedAt && detail.remainingAmount > 0 ? (
                <div className="mt-3 grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[180px_1fr_auto]">
                  <Field label={`To'lov (${detail.currency})`}>
                    <Input
                      value={paymentAmount}
                      inputMode="decimal"
                      onChange={(event) => setPaymentAmount(event.target.value)}
                      placeholder={detail.currency === "UZS" ? "0" : "0.00"}
                    />
                  </Field>
                  <Field label="Izoh">
                    <Input value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} />
                  </Field>
                  <div className="flex items-end">
                    <Button
                      loading={paymentMutation.isPending}
                      disabled={!paymentAmount}
                      onClick={() => paymentMutation.mutate()}
                    >
                      To'lov qo'shish
                    </Button>
                  </div>
                </div>
              ) : null}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Audit tarixi</h3>
              <AuditTimeline entries={detail.audit} />
            </section>
          </div>
        ) : (
          <p className="text-sm text-rose-600">Qarz ma'lumotlarini yuklab bo'lmadi.</p>
        )}
      </Modal>

      <PassKeyDialog
        open={passAction !== null}
        title={passAction?.type === "archive" ? "Qarzni arxivlash" : "Qarzni butunlay o'chirish"}
        description={
          passAction?.type === "archive"
            ? "Faqat to'liq yopilgan qarz arxivlanadi. Tarix saqlanadi."
            : "Bu amal qaytarilmaydi va audit jurnaliga yoziladi."
        }
        confirmLabel={passAction?.type === "archive" ? "Arxivlash" : "O'chirish"}
        danger={passAction?.type === "purge"}
        onCancel={() => setPassAction(null)}
        onConfirm={async (passKey) => {
          if (!passAction) return;
          await passMutation.mutateAsync({ ...passAction, passKey });
        }}
      />
    </div>
  );
}

function CurrencyCard({
  title,
  totals,
  currency,
}: {
  title: string;
  totals: CurrencyTotals["UZS"] | undefined;
  currency: Currency;
}) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-1 text-xl font-semibold text-slate-900">{formatPrice(totals?.remaining ?? 0, currency)}</p>
      <p className="mt-1 text-xs text-slate-500">
        {totals?.count ?? 0} ta · jami {formatMoney(totals?.total ?? 0, currency)} · to'langan{" "}
        {formatMoney(totals?.paid ?? 0, currency)}
      </p>
    </div>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: string; tone?: "good" | "danger" }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${tone === "good" ? "text-emerald-700" : tone === "danger" ? "text-rose-700" : "text-slate-900"}`}>
        {value}
      </p>
    </div>
  );
}
