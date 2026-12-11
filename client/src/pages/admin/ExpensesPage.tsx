import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Currency,
  CurrencyTotals,
  ExpenseDTO,
  ExpenseDetailDTO,
  ExpenseStatus,
  Paginated,
  UserDTO,
} from "@avtoservis/shared";
import { api, downloadFile, withQuery } from "../../lib/api";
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

const EMPTY_FORM = {
  title: "",
  category: "",
  supplier: "",
  masterId: "",
  description: "",
  amount: "",
  currency: "UZS" as Currency,
  expenseDate: new Date().toISOString().slice(0, 10),
  notes: "",
};

export function ExpensesPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const showError = useErrorToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | ExpenseStatus>("");
  const [currency, setCurrency] = useState<"" | Currency>("");
  const [archived, setArchived] = useState<"false" | "true" | "all">("false");
  const [category, setCategory] = useState("");
  const q = useDebounced(search);

  const [editor, setEditor] = useState<ExpenseDTO | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<number | null>(null);

  const filters = {
    q: q || undefined,
    status: status || undefined,
    currency: currency || undefined,
    archived,
    category: category || undefined,
  };

  const listQuery = useQuery({
    queryKey: ["admin", "expenses", { page, ...filters }],
    queryFn: () => api.get<Paginated<ExpenseDTO>>("/api/admin/expenses", { page, pageSize: 25, ...filters }),
  });

  const statsQuery = useQuery({
    queryKey: ["admin", "expenses", "stats"],
    queryFn: () => api.get<CurrencyTotals>("/api/admin/expenses/stats"),
  });

  const mastersQuery = useQuery({
    queryKey: ["admin", "users", "options"],
    queryFn: () => api.get<Paginated<UserDTO>>("/api/admin/users", { pageSize: 200, active: "true" }),
  });

  const detailQuery = useQuery({
    queryKey: ["admin", "expense", detailId],
    queryFn: () => api.get<ExpenseDetailDTO>(`/api/admin/expenses/${detailId}`),
    enabled: detailId !== null,
  });

  useEffect(() => {
    if (!editor) return;
    if (editor === "new") {
      setForm(EMPTY_FORM);
      return;
    }
    setForm({
      title: editor.title,
      category: editor.category,
      supplier: editor.supplier,
      masterId: editor.masterId ? String(editor.masterId) : "",
      description: editor.description,
      amount: String(editor.totalAmount),
      currency: editor.currency,
      expenseDate: editor.expenseDate ?? "",
      notes: editor.notes,
    });
  }, [editor]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "expenses"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        title: form.title,
        category: form.category,
        supplier: form.supplier,
        masterId: form.masterId ? Number(form.masterId) : null,
        description: form.description,
        totalAmount: parseMoneyInput(form.amount, form.currency),
        currency: form.currency,
        expenseDate: form.expenseDate || null,
        notes: form.notes,
      };
      if (editor === "new") return api.post<ExpenseDetailDTO>("/api/admin/expenses", payload);
      return api.put<ExpenseDetailDTO>(`/api/admin/expenses/${(editor as ExpenseDTO).id}`, payload);
    },
    onSuccess: (data) => {
      notify(editor === "new" ? "Xarajat yaratildi" : "Xarajat saqlandi");
      setEditor(null);
      invalidate();
      queryClient.setQueryData(["admin", "expense", data.id], data);
    },
    onError: showError,
  });

  const paymentMutation = useMutation({
    mutationFn: () =>
      api.post<ExpenseDetailDTO>(`/api/admin/expenses/${detailId}/payments`, {
        amount: parseMoneyInput(paymentAmount, detailQuery.data!.currency),
        note: paymentNote,
      }),
    onSuccess: (data) => {
      notify("To'lov qo'shildi");
      setPaymentAmount("");
      setPaymentNote("");
      queryClient.setQueryData(["admin", "expense", data.id], data);
      invalidate();
    },
    onError: showError,
  });

  const voidMutation = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: number; reason: string }) =>
      api.post<ExpenseDetailDTO>(`/api/admin/expenses/${detailId}/payments/${paymentId}/void`, { reason }),
    onSuccess: (data) => {
      notify("To'lov bekor qilindi", "info");
      queryClient.setQueryData(["admin", "expense", data.id], data);
      invalidate();
    },
    onError: showError,
  });

  const markPaidMutation = useMutation({
    mutationFn: () => api.post<ExpenseDetailDTO>(`/api/admin/expenses/${detailId}/mark-paid`),
    onSuccess: (data) => {
      notify("Xarajat to'langan deb belgilandi");
      queryClient.setQueryData(["admin", "expense", data.id], data);
      invalidate();
    },
    onError: showError,
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, passKey }: { id: number; passKey: string }) =>
      api.delete(`/api/admin/expenses/${id}`, { "X-Debt-Pass-Key": passKey }),
    onSuccess: (_data, variables) => {
      notify("Xarajat arxivlandi", "info");
      setArchiveTarget(null);
      setDetailId(null);
      queryClient.removeQueries({ queryKey: ["admin", "expense", variables.id] });
      invalidate();
    },
  });

  const updateFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const detail = detailQuery.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Xarajatlar"
        description="Yetkazib beruvchilar, ustalar va boshqa xarajatlar. To'lovlar bekor qilinsa ham tarix saqlanadi."
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void downloadFile(withQuery("/api/admin/expenses/export", filters)).catch(showError);
              }}
            >
              CSV
            </Button>
            <Button size="sm" onClick={() => setEditor("new")}>
              Yangi xarajat
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">UZS qoldiq</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{formatPrice(statsQuery.data?.UZS.remaining ?? 0, "UZS")}</p>
          <p className="mt-1 text-xs text-slate-500">
            {statsQuery.data?.UZS.count ?? 0} ta · jami {formatMoney(statsQuery.data?.UZS.total ?? 0, "UZS")}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">USD qoldiq</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{formatPrice(statsQuery.data?.USD.remaining ?? 0, "USD")}</p>
          <p className="mt-1 text-xs text-slate-500">
            {statsQuery.data?.USD.count ?? 0} ta · jami {formatMoney(statsQuery.data?.USD.total ?? 0, "USD")}
          </p>
        </div>
      </div>

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <SearchInput value={search} onChange={updateFilter(setSearch)} placeholder="Nomi, tavsif yoki yetkazib beruvchi…" />
          </div>
          <Field label="Holat">
            <Select value={status} onChange={(event) => updateFilter(setStatus)(event.target.value as "" | ExpenseStatus)}>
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
          <Field label="Kategoriya">
            <Input value={category} onChange={(event) => updateFilter(setCategory)(event.target.value)} placeholder="ehtiyot qism" />
          </Field>
        </div>

        {listQuery.isLoading ? (
          <SkeletonTable rows={6} cols={5} />
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : (listQuery.data?.items ?? []).length === 0 ? (
          <EmptyState
            title="Xarajatlar topilmadi"
            description="Filtrlarni o'zgartiring yoki yangi xarajat qo'shing."
            action={<Button size="sm" onClick={() => setEditor("new")}>Yangi xarajat</Button>}
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Xarajat</th>
                    <th>Kategoriya</th>
                    <th>Usta</th>
                    <th>Jami</th>
                    <th>Qoldiq</th>
                    <th>Holat</th>
                    <th>Sana</th>
                  </tr>
                </thead>
                <tbody>
                  {(listQuery.data?.items ?? []).map((expense) => (
                    <tr key={expense.id}>
                      <td>
                        <button
                          type="button"
                          className="text-left font-medium text-primary hover:underline"
                          onClick={() => setDetailId(expense.id)}
                        >
                          {expense.title}
                        </button>
                        <p className="text-xs text-slate-500">{expense.supplier || "—"}</p>
                      </td>
                      <td>{expense.category || "—"}</td>
                      <td>{expense.masterName ?? "—"}</td>
                      <td className="whitespace-nowrap">{formatPrice(expense.totalAmount, expense.currency)}</td>
                      <td className="whitespace-nowrap font-medium text-rose-700">
                        {formatMoney(expense.remainingAmount, expense.currency)}
                      </td>
                      <td>
                        <Badge tone={statusTone(expense.status)}>{titleCaseStatus(expense.status)}</Badge>
                        {expense.deletedAt ? <Badge tone="slate">arxiv</Badge> : null}
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-500">
                        {formatDate(expense.expenseDate ?? expense.createdAt)}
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
        open={editor !== null}
        title={editor === "new" ? "Yangi xarajat" : "Xarajatni tahrirlash"}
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
          <Field label="Nomi" required className="sm:col-span-2">
            <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </Field>
          <Field label="Kategoriya">
            <Input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} />
          </Field>
          <Field label="Yetkazib beruvchi">
            <Input value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} />
          </Field>
          <Field label="Usta (ixtiyoriy)">
            <Select value={form.masterId} onChange={(event) => setForm({ ...form, masterId: event.target.value })}>
              <option value="">—</option>
              {(mastersQuery.data?.items ?? []).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Sana">
            <Input type="date" value={form.expenseDate} onChange={(event) => setForm({ ...form, expenseDate: event.target.value })} />
          </Field>
          <Field label="Jami summa" required className="sm:col-span-2">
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
          <Field label="Izoh" className="sm:col-span-2">
            <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={2} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={detailId !== null}
        title={detail?.title ?? "Xarajat"}
        description={detail ? `${detail.category || "kategoriya yo'q"} · ${formatDate(detail.expenseDate ?? detail.createdAt)}` : undefined}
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
                <Button variant="secondary" onClick={() => setArchiveTarget(detail.id)}>
                  Arxivlash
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
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Jami</p>
                <p className="mt-1 text-lg font-semibold text-slate-900">{formatPrice(detail.totalAmount, detail.currency)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">To'langan</p>
                <p className="mt-1 text-lg font-semibold text-emerald-700">{formatPrice(detail.paidAmount, detail.currency)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Qoldiq</p>
                <p className="mt-1 text-lg font-semibold text-rose-700">{formatPrice(detail.remainingAmount, detail.currency)}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <Badge tone={statusTone(detail.status)}>{titleCaseStatus(detail.status)}</Badge>
              {detail.supplier ? <span>Yetkazib beruvchi: {detail.supplier}</span> : null}
              {detail.masterName ? <span>Usta: {detail.masterName}</span> : null}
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
                  <table className="table min-w-[620px]">
                    <thead>
                      <tr>
                        <th>Summa</th>
                        <th>Izoh</th>
                        <th>Kim</th>
                        <th>Sana</th>
                        <th>Holat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.payments.map((payment) => (
                        <tr key={payment.id} className={payment.voidedAt ? "opacity-60" : ""}>
                          <td className="whitespace-nowrap font-medium">{formatPrice(payment.amount, payment.currency)}</td>
                          <td>{payment.note || "—"}</td>
                          <td>{payment.createdByUsername ?? "—"}</td>
                          <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(payment.createdAt)}</td>
                          <td>
                            {payment.voidedAt ? (
                              <div className="text-xs text-rose-600">
                                Bekor qilingan
                                {payment.voidReason ? <p>{payment.voidReason}</p> : null}
                              </div>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const reason = window.prompt("Bekor qilish sababi (ixtiyoriy):", "") ?? "";
                                  voidMutation.mutate({ paymentId: payment.id, reason });
                                }}
                              >
                                Bekor qilish
                              </Button>
                            )}
                          </td>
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
                    <Button loading={paymentMutation.isPending} disabled={!paymentAmount} onClick={() => paymentMutation.mutate()}>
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
          <p className="text-sm text-rose-600">Xarajat ma'lumotlarini yuklab bo'lmadi.</p>
        )}
      </Modal>

      <PassKeyDialog
        open={archiveTarget !== null}
        title="Xarajatni arxivlash"
        description="Faqat to'liq yopilgan xarajat arxivlanadi. Tarix saqlanadi."
        confirmLabel="Arxivlash"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={async (passKey) => {
          if (archiveTarget === null) return;
          await archiveMutation.mutateAsync({ id: archiveTarget, passKey });
        }}
      />
    </div>
  );
}
