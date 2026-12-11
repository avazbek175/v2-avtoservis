import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AuditEntryDTO,
  Currency,
  InventoryMovementDTO,
  InventoryProductDTO,
  InventoryStats,
  Paginated,
  ProductType,
  ProductUnit,
} from "@avtoservis/shared";
import { api, downloadFile, withQuery } from "../../lib/api";
import { useDebounced } from "../../lib/debounce";
import { formatMoney, formatPrice, parseMoneyInput } from "../../lib/money";
import { bytes, formatDate, titleCaseStatus } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge, movementTone } from "../../components/ui/Badge";
import { Field, Input, Select, Textarea } from "../../components/ui/Field";
import { SearchInput } from "../../components/SearchInput";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonTable } from "../../components/ui/States";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/MoneyInput";
import { AuditTimeline } from "../../components/AuditTimeline";
import { useErrorToast, useToast } from "../../components/ui/Toast";

type Tab = "products" | "movements" | "audit";

const TYPE_LABELS: Record<ProductType, string> = { oil: "Moy", filter: "Filtr", part: "Ehtiyot qism" };
const UNIT_LABELS: Record<ProductUnit, string> = {
  liter: "litr",
  piece: "dona",
  set: "to'plam",
  pair: "juft",
  other: "boshqa",
};

const EMPTY_PRODUCT = {
  name: "",
  type: "oil" as ProductType,
  brand: "",
  viscosity: "",
  unit: "liter" as ProductUnit,
  packageSize: "",
  initialQuantity: "",
  minimumQuantity: "0",
  costPrice: "",
  markupAmount: "",
  currency: "UZS" as Currency,
  articul: "",
  compatibleCar: "",
  isActive: true,
};

const EMPTY_ACTION = {
  quantity: "",
  unitCost: "",
  supplier: "",
  note: "",
  reason: "",
  target: "",
  delta: "",
  worklogId: "",
};

export function InventoryPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const showError = useErrorToast();

  const [tab, setTab] = useState<Tab>("products");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [type, setType] = useState<"" | ProductType>("");
  const [active, setActive] = useState<"true" | "false" | "all">("true");
  const [lowStock, setLowStock] = useState(false);
  const [movementType, setMovementType] = useState("");
  const [movementProduct, setMovementProduct] = useState("");
  const q = useDebounced(search);

  const [editor, setEditor] = useState<InventoryProductDTO | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [action, setAction] = useState<{ type: "stock-in" | "consume" | "adjust"; product: InventoryProductDTO } | null>(null);
  const [actionForm, setActionForm] = useState(EMPTY_ACTION);

  const filters = {
    q: q || undefined,
    type: type || undefined,
    active,
    low_stock: lowStock ? "true" : undefined,
  };

  const statsQuery = useQuery({
    queryKey: ["admin", "inventory", "stats"],
    queryFn: () => api.get<InventoryStats>("/api/admin/inventory/stats"),
  });

  const productsQuery = useQuery({
    queryKey: ["admin", "inventory", "products", { page, ...filters }],
    queryFn: () => api.get<Paginated<InventoryProductDTO>>("/api/admin/inventory/products", {
      page,
      pageSize: 25,
      ...filters,
    }),
  });

  const allProductsQuery = useQuery({
    queryKey: ["admin", "inventory", "products", "all"],
    queryFn: () => api.get<Paginated<InventoryProductDTO>>("/api/admin/inventory/products", {
      pageSize: 200,
      active: "all",
    }),
  });

  const movementsQuery = useQuery({
    queryKey: ["admin", "inventory", "movements", { page, movementType, movementProduct }],
    queryFn: () =>
      api.get<Paginated<InventoryMovementDTO>>("/api/admin/inventory/movements", {
        page,
        pageSize: 30,
        movement_type: movementType || undefined,
        product_id: movementProduct || undefined,
      }),
    enabled: tab === "movements",
  });

  const auditQuery = useQuery({
    queryKey: ["admin", "inventory", "audit", { page }],
    queryFn: () => api.get<Paginated<AuditEntryDTO>>("/api/admin/inventory/audit", { page, pageSize: 30 }),
    enabled: tab === "audit",
  });

  const products = productsQuery.data?.items ?? [];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "inventory"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };

  const openEditor = (product: InventoryProductDTO | "new") => {
    setEditor(product);
    if (product === "new") {
      setForm(EMPTY_PRODUCT);
    } else {
      setForm({
        name: product.name,
        type: product.type,
        brand: product.brand,
        viscosity: product.viscosity ?? "",
        unit: product.unit,
        packageSize: product.packageSize,
        initialQuantity: "",
        minimumQuantity: String(product.minimumQuantity),
        costPrice: String(product.costPrice),
        markupAmount: String(product.markupAmount),
        currency: product.currency,
        articul: product.articul ?? "",
        compatibleCar: product.compatibleCar ?? "",
        isActive: product.isActive,
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        name: form.name,
        type: form.type,
        brand: form.brand,
        viscosity: form.type === "oil" ? form.viscosity : null,
        unit: form.unit,
        packageSize: form.packageSize,
        minimumQuantity: form.minimumQuantity || "0",
        costPrice: parseMoneyInput(form.costPrice || "0", form.currency),
        markupAmount: parseMoneyInput(form.markupAmount || "0", form.currency),
        currency: form.currency,
        articul: form.articul || null,
        compatibleCar: form.compatibleCar || null,
        isActive: form.isActive,
      };
      if (editor === "new") {
        payload.initialQuantity = form.initialQuantity || "0";
        return api.post<InventoryProductDTO>("/api/admin/inventory/products", payload);
      }
      return api.patch<{ product: InventoryProductDTO }>(`/api/admin/inventory/products/${(editor as InventoryProductDTO).id}`, payload);
    },
    onSuccess: () => {
      notify(editor === "new" ? "Mahsulot yaratildi" : "Mahsulot saqlandi");
      setEditor(null);
      invalidate();
    },
    onError: showError,
  });

  const actionMutation = useMutation({
    mutationFn: async () => {
      if (!action) return;
      const productId = action.product.id;
      if (action.type === "stock-in") {
        return api.post(`/api/admin/inventory/products/${productId}/stock-in`, {
          quantity: actionForm.quantity,
          unitCost: actionForm.unitCost ? parseMoneyInput(actionForm.unitCost, action.product.currency) : undefined,
          supplier: actionForm.supplier,
          note: actionForm.note,
        });
      }
      if (action.type === "consume") {
        return api.post(`/api/admin/inventory/products/${productId}/consume`, {
          quantity: actionForm.quantity,
          note: actionForm.note,
          worklogId: actionForm.worklogId ? Number(actionForm.worklogId) : undefined,
        });
      }
      const useTarget = Boolean(actionForm.target);
      return api.post(`/api/admin/inventory/products/${productId}/adjust`, {
        reason: actionForm.reason,
        ...(useTarget ? { currentQuantity: actionForm.target } : { quantity: actionForm.delta }),
      });
    },
    onSuccess: () => {
      notify("Ombor harakati saqlandi");
      setAction(null);
      setActionForm(EMPTY_ACTION);
      invalidate();
    },
    onError: showError,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, actionName }: { id: number; actionName: "archive" | "restore" }) =>
      api.post(`/api/admin/inventory/products/${id}/${actionName}`),
    onSuccess: () => {
      notify("Holat o'zgartirildi");
      invalidate();
    },
    onError: showError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.delete(`/api/admin/inventory/products/${id}`),
    onSuccess: () => {
      notify("Mahsulot o'chirildi", "info");
      invalidate();
    },
    onError: showError,
  });

  const updateFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const openAction = (type: "stock-in" | "consume" | "adjust", product: InventoryProductDTO) => {
    setAction({ type, product });
    setActionForm(EMPTY_ACTION);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ombor"
        description="Qoldiq faqat harakatlar orqali o'zgaradi — buxgalteriya izchilligi saqlanadi."
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void downloadFile(withQuery("/api/admin/inventory/export/products", filters)).catch(showError)}
            >
              Mahsulotlar CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void downloadFile(
                  withQuery("/api/admin/inventory/export/movements", {
                    movement_type: movementType || undefined,
                    product_id: movementProduct || undefined,
                  }),
                ).catch(showError)
              }
            >
              Harakatlar CSV
            </Button>
            <Button size="sm" onClick={() => openEditor("new")}>
              Yangi mahsulot
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mahsulotlar</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{statsQuery.data?.products ?? 0}</p>
          <p className="text-xs text-slate-500">{statsQuery.data?.activeProducts ?? 0} faol</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kam qoldiq</p>
          <p className={`mt-1 text-xl font-semibold ${(statsQuery.data?.lowStock ?? 0) > 0 ? "text-rose-700" : "text-slate-900"}`}>
            {statsQuery.data?.lowStock ?? 0}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">UZS qiymat</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {formatPrice(statsQuery.data?.valueByCurrency.UZS ?? 0, "UZS")}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">USD qiymat</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {formatPrice(statsQuery.data?.valueByCurrency.USD ?? 0, "USD")}
          </p>
        </div>
      </div>

      <div className="flex gap-1 rounded-lg bg-white p-1 shadow-card">
        {([
          ["products", "Mahsulotlar"],
          ["movements", "Harakatlar"],
          ["audit", "Audit"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              setTab(value);
              setPage(1);
            }}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
              tab === value ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "products" ? (
        <Card>
          <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <SearchInput value={search} onChange={updateFilter(setSearch)} placeholder="Nomi, brend, articul yoki mos avtomobil…" />
            </div>
            <Field label="Turi">
              <Select value={type} onChange={(event) => updateFilter(setType)(event.target.value as "" | ProductType)}>
                <option value="">Barchasi</option>
                <option value="oil">Moy</option>
                <option value="filter">Filtr</option>
                <option value="part">Ehtiyot qism</option>
              </Select>
            </Field>
            <Field label="Holat">
              <Select value={active} onChange={(event) => updateFilter(setActive)(event.target.value as "true" | "false" | "all")}>
                <option value="true">Faol</option>
                <option value="false">Arxivlangan</option>
                <option value="all">Barchasi</option>
              </Select>
            </Field>
            <Field label="Filtr">
              <label className="flex h-[38px] items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={lowStock}
                  onChange={(event) => updateFilter(setLowStock)(event.target.checked)}
                />
                Faqat kam qoldiq
              </label>
            </Field>
          </div>

          {productsQuery.isLoading ? (
            <SkeletonTable rows={6} cols={5} />
          ) : productsQuery.isError ? (
            <ErrorState error={productsQuery.error} onRetry={() => void productsQuery.refetch()} />
          ) : products.length === 0 ? (
            <EmptyState
              title="Mahsulotlar topilmadi"
              description="Yangi mahsulot qo'shing yoki filtrlarni o'zgartiring."
              action={<Button size="sm" onClick={() => openEditor("new")}>Yangi mahsulot</Button>}
            />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Mahsulot</th>
                      <th>Turi</th>
                      <th>Qoldiq</th>
                      <th>Tannarx / sotuv</th>
                      <th>Holat</th>
                      <th className="text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((product) => {
                      const low = product.isActive && product.currentQuantity <= product.minimumQuantity;
                      return (
                        <tr key={product.id}>
                          <td>
                            <p className="font-medium text-slate-900">{product.name}</p>
                            <p className="text-xs text-slate-500">
                              {[product.brand, product.viscosity, product.articul].filter(Boolean).join(" · ") || "—"}
                            </p>
                            {product.compatibleCar ? (
                              <p className="text-xs text-slate-400">{product.compatibleCar}</p>
                            ) : null}
                          </td>
                          <td>
                            <Badge tone={product.type === "oil" ? "blue" : product.type === "filter" ? "violet" : "slate"}>
                              {TYPE_LABELS[product.type]}
                            </Badge>
                            <p className="mt-1 text-xs text-slate-500">{UNIT_LABELS[product.unit]}</p>
                          </td>
                          <td>
                            <span className={`font-semibold ${low ? "text-rose-700" : "text-slate-900"}`}>
                              {product.currentQuantity}
                            </span>
                            <span className="text-xs text-slate-500"> / min {product.minimumQuantity}</span>
                            {low ? <p className="text-xs text-rose-600">Kam qoldiq</p> : null}
                          </td>
                          <td className="whitespace-nowrap">
                            <p>{formatPrice(product.costPrice, product.currency)}</p>
                            <p className="text-xs text-emerald-700">{formatPrice(product.salePrice, product.currency)}</p>
                          </td>
                          <td>{product.isActive ? <Badge tone="green">Faol</Badge> : <Badge tone="slate">Arxiv</Badge>}</td>
                          <td>
                            <div className="flex flex-wrap justify-end gap-1">
                              <Button size="sm" variant="outline" onClick={() => openAction("stock-in", product)}>
                                Kirim
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => openAction("consume", product)}>
                                Sarf
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => openAction("adjust", product)}>
                                Tuzatish
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => openEditor(product)}>
                                Tahrir
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  statusMutation.mutate({
                                    id: product.id,
                                    actionName: product.isActive ? "archive" : "restore",
                                  })
                                }
                              >
                                {product.isActive ? "Arxiv" : "Tiklash"}
                              </Button>
                              {product.currentQuantity === 0 ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-rose-600"
                                  onClick={() => {
                                    if (window.confirm(`"${product.name}" mahsulotini butunlay o'chirishni tasdiqlaysizmi?`)) {
                                      deleteMutation.mutate(product.id);
                                    }
                                  }}
                                >
                                  O'chirish
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {productsQuery.data ? <Pagination meta={productsQuery.data.pagination} onChange={setPage} /> : null}
            </>
          )}
        </Card>
      ) : null}

      {tab === "movements" ? (
        <Card>
          <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-2">
            <Field label="Mahsulot">
              <Select value={movementProduct} onChange={(event) => updateFilter(setMovementProduct)(event.target.value)}>
                <option value="">Barchasi</option>
                {(allProductsQuery.data?.items ?? []).map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Harakat turi">
              <Select value={movementType} onChange={(event) => updateFilter(setMovementType)(event.target.value)}>
                <option value="">Barchasi</option>
                <option value="purchase">Kirim</option>
                <option value="consumption">Sarflandi</option>
                <option value="adjustment">Tuzatish</option>
              </Select>
            </Field>
          </div>
          {movementsQuery.isLoading ? (
            <SkeletonTable rows={6} cols={5} />
          ) : movementsQuery.isError ? (
            <ErrorState error={movementsQuery.error} onRetry={() => void movementsQuery.refetch()} />
          ) : (movementsQuery.data?.items ?? []).length === 0 ? (
            <EmptyState title="Harakatlar yo'q" description="Omborga kirim yoki sarf qilinganda shu yerda ko'rinadi." />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Sana</th>
                      <th>Mahsulot</th>
                      <th>Harakat</th>
                      <th>Miqdor</th>
                      <th>Oldin → keyin</th>
                      <th>Manba / admin</th>
                      <th>Izoh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(movementsQuery.data?.items ?? []).map((movement) => (
                      <tr key={movement.id}>
                        <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(movement.createdAt)}</td>
                        <td>
                          <p className="font-medium">{movement.productName}</p>
                          <p className="text-xs text-slate-500">
                            {movement.productType} · {UNIT_LABELS[movement.productUnit as ProductUnit] ?? movement.productUnit}
                          </p>
                        </td>
                        <td>
                          <Badge tone={movementTone(movement.movementType)}>{titleCaseStatus(movement.movementType)}</Badge>
                        </td>
                        <td className={`font-semibold ${movement.quantity < 0 ? "text-rose-700" : "text-emerald-700"}`}>
                          {movement.quantity > 0 ? "+" : ""}
                          {movement.quantity}
                        </td>
                        <td className="whitespace-nowrap text-xs">
                          {movement.beforeQuantity} → {movement.afterQuantity}
                        </td>
                        <td className="text-xs">
                          <p>{movement.referenceType ? `${movement.referenceType}#${movement.referenceId ?? ""}` : "—"}</p>
                          <p className="text-slate-500">{movement.adminUsername ?? "—"}</p>
                        </td>
                        <td className="max-w-[220px] text-xs text-slate-500">{movement.note || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {movementsQuery.data ? <Pagination meta={movementsQuery.data.pagination} onChange={setPage} /> : null}
            </>
          )}
        </Card>
      ) : null}

      {tab === "audit" ? (
        <Card>
          <div className="border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-800">Ombor audit jurnali</h2>
            <p className="text-xs text-slate-500">Har bir amal kim tomonidan va qachon bajarilgani.</p>
          </div>
          <div className="p-4">
            {auditQuery.isLoading ? (
              <p className="py-4 text-center text-sm text-slate-500">Yuklanmoqda…</p>
            ) : auditQuery.isError ? (
              <ErrorState error={auditQuery.error} onRetry={() => void auditQuery.refetch()} />
            ) : (
              <>
                <AuditTimeline entries={auditQuery.data?.items ?? []} />
                {auditQuery.data ? <Pagination meta={auditQuery.data.pagination} onChange={setPage} /> : null}
              </>
            )}
          </div>
        </Card>
      ) : null}

      {/* Product editor */}
      <Modal
        open={editor !== null}
        title={editor === "new" ? "Yangi mahsulot" : "Mahsulotni tahrirlash"}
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
            <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </Field>
          <Field label="Turi">
            <Select
              value={form.type}
              onChange={(event) => {
                const nextType = event.target.value as ProductType;
                setForm({
                  ...form,
                  type: nextType,
                  unit: nextType === "oil" ? "liter" : nextType === "filter" ? "piece" : form.unit === "liter" ? "piece" : form.unit,
                });
              }}
            >
              <option value="oil">Moy</option>
              <option value="filter">Filtr</option>
              <option value="part">Ehtiyot qism</option>
            </Select>
          </Field>
          <Field label="Brend">
            <Input value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} />
          </Field>
          {form.type === "oil" ? (
            <Field label="Viskozite" required hint="Masalan 5W-30">
              <Input value={form.viscosity} onChange={(event) => setForm({ ...form, viscosity: event.target.value })} />
            </Field>
          ) : null}
          <Field label="O'lchov birligi">
            <Select
              value={form.type === "oil" ? "liter" : form.type === "filter" ? "piece" : form.unit}
              disabled={form.type !== "part"}
              onChange={(event) => setForm({ ...form, unit: event.target.value as ProductUnit })}
            >
              {form.type === "oil" ? <option value="liter">litr</option> : null}
              {form.type === "filter" ? <option value="piece">dona</option> : null}
              {form.type === "part" ? (
                <>
                  <option value="piece">dona</option>
                  <option value="set">to'plam</option>
                  <option value="pair">juft</option>
                  <option value="other">boshqa</option>
                </>
              ) : null}
            </Select>
          </Field>
          <Field label="Qadoq hajmi">
            <Input value={form.packageSize} onChange={(event) => setForm({ ...form, packageSize: event.target.value })} placeholder="1L, 4L…" />
          </Field>
          {editor === "new" ? (
            <Field label="Boshlang'ich qoldiq">
              <Input
                value={form.initialQuantity}
                inputMode="decimal"
                onChange={(event) => setForm({ ...form, initialQuantity: event.target.value })}
                placeholder="0"
              />
            </Field>
          ) : null}
          <Field label="Minimal qoldiq">
            <Input
              value={form.minimumQuantity}
              inputMode="decimal"
              onChange={(event) => setForm({ ...form, minimumQuantity: event.target.value })}
            />
          </Field>
          <Field label="Tannarx">
            <MoneyInput
              value={form.costPrice}
              onChange={(value) => setForm({ ...form, costPrice: value })}
              currency={form.currency}
              onCurrencyChange={(next) => setForm({ ...form, currency: next })}
            />
          </Field>
          <Field label="Ustama">
            <Input
              value={form.markupAmount}
              inputMode="decimal"
              onChange={(event) => setForm({ ...form, markupAmount: event.target.value })}
              placeholder="0"
            />
          </Field>
          <Field label="Articul">
            <Input value={form.articul} onChange={(event) => setForm({ ...form, articul: event.target.value })} />
          </Field>
          <Field label="Mos avtomobil">
            <Input value={form.compatibleCar} onChange={(event) => setForm({ ...form, compatibleCar: event.target.value })} />
          </Field>
          <Field label="Faol">
            <label className="flex h-[38px] items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              Sotuvda mavjud
            </label>
          </Field>
        </div>
      </Modal>

      {/* Stock action */}
      <Modal
        open={action !== null}
        title={
          action?.type === "stock-in" ? "Omborga kirim" : action?.type === "consume" ? "Sarflash" : "Qoldiqni tuzatish"
        }
        description={action ? `${action.product.name} · mavjud ${action.product.currentQuantity} ${UNIT_LABELS[action.product.unit]}` : undefined}
        onClose={() => setAction(null)}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setAction(null)}>
              Bekor qilish
            </Button>
            <Button loading={actionMutation.isPending} onClick={() => actionMutation.mutate()}>
              Saqlash
            </Button>
          </>
        }
      >
        {action ? (
          <div className="grid gap-4">
            {action.type === "adjust" ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className={`rounded-lg border px-3 py-2 text-sm ${
                      actionForm.target ? "border-primary bg-primary-soft text-primary-dark" : "border-slate-300"
                    }`}
                    onClick={() => setActionForm({ ...actionForm, target: String(action.product.currentQuantity), delta: "" })}
                  >
                    Yangi qoldiq
                  </button>
                  <button
                    type="button"
                    className={`rounded-lg border px-3 py-2 text-sm ${
                      actionForm.delta ? "border-primary bg-primary-soft text-primary-dark" : "border-slate-300"
                    }`}
                    onClick={() => setActionForm({ ...actionForm, delta: "", target: "" })}
                  >
                    O'zgarish (+/-)
                  </button>
                </div>
                {actionForm.delta || !actionForm.target ? (
                  <Field label="O'zgarish" hint="Masalan -2 yoki 5">
                    <Input
                      value={actionForm.delta}
                      inputMode="decimal"
                      onChange={(event) => setActionForm({ ...actionForm, delta: event.target.value })}
                    />
                  </Field>
                ) : (
                  <Field label="Yangi qoldiq">
                    <Input
                      value={actionForm.target}
                      inputMode="decimal"
                      onChange={(event) => setActionForm({ ...actionForm, target: event.target.value })}
                    />
                  </Field>
                )}
                <Field label="Sabab" required>
                  <Textarea
                    value={actionForm.reason}
                    onChange={(event) => setActionForm({ ...actionForm, reason: event.target.value })}
                    rows={2}
                    placeholder="Inventarizatsiya natijasi…"
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="Miqdor" required>
                  <Input
                    value={actionForm.quantity}
                    inputMode="decimal"
                    onChange={(event) => setActionForm({ ...actionForm, quantity: event.target.value })}
                    placeholder="0"
                  />
                </Field>
                {action.type === "stock-in" ? (
                  <>
                    <Field label="Birlik tannarxi">
                      <Input
                        value={actionForm.unitCost}
                        inputMode="decimal"
                        onChange={(event) => setActionForm({ ...actionForm, unitCost: event.target.value })}
                      />
                    </Field>
                    <Field label="Yetkazib beruvchi">
                      <Input
                        value={actionForm.supplier}
                        onChange={(event) => setActionForm({ ...actionForm, supplier: event.target.value })}
                      />
                    </Field>
                  </>
                ) : (
                  <Field label="Ish yozuvi ID (ixtiyoriy)" hint="Materialni ish bilan bog'lash uchun">
                    <Input
                      value={actionForm.worklogId}
                      inputMode="numeric"
                      onChange={(event) => setActionForm({ ...actionForm, worklogId: event.target.value })}
                    />
                  </Field>
                )}
                <Field label="Izoh">
                  <Input value={actionForm.note} onChange={(event) => setActionForm({ ...actionForm, note: event.target.value })} />
                </Field>
              </>
            )}
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Qoldiq faqat shu harakat orqali o'zgaradi va audit jurnaliga yoziladi.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
