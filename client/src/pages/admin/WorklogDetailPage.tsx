import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Currency,
  InventoryProductDTO,
  Paginated,
  UserDTO,
  WorklogDetailDTO,
  WorklogImageDTO,
  WorklogStatus,
} from "@avtoservis/shared";
import { api, mediaSrc } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { parseMoneyInput } from "../../lib/money";
import { useToast, useErrorToast } from "../../components/ui/Toast";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Badge, statusTone } from "../../components/ui/Badge";
import { Field, Input, Select, Textarea } from "../../components/ui/Field";
import { MoneyInput } from "../../components/MoneyInput";
import { LoadingState, ErrorState } from "../../components/ui/States";
import { formatDate, titleCaseStatus } from "../../lib/format";

interface ServiceOption {
  id: number;
  name: string;
}

interface MaterialDraft {
  key: string;
  productId: string;
  quantity: string;
}

interface FormState {
  title: string;
  customerName: string;
  customerPhone: string;
  carMake: string;
  carModel: string;
  carPlate: string;
  carYear: string;
  serviceType: string;
  description: string;
  startDate: string;
  endDate: string;
  price: string;
  currency: Currency;
  status: WorklogStatus;
  isPublic: boolean;
  notes: string;
  masterId: string;
}

const EMPTY_FORM: FormState = {
  title: "",
  customerName: "",
  customerPhone: "",
  carMake: "",
  carModel: "",
  carPlate: "",
  carYear: "",
  serviceType: "",
  description: "",
  startDate: new Date().toISOString().slice(0, 10),
  endDate: "",
  price: "",
  currency: "UZS",
  status: "Jarayonda",
  isPublic: false,
  notes: "",
  masterId: "",
};

let materialKey = 0;

export function WorklogDetailPage() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const worklogId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const showError = useErrorToast();
  const fileInput = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [materials, setMaterials] = useState<MaterialDraft[]>([]);
  const [uploading, setUploading] = useState(false);

  const detailQuery = useQuery({
    queryKey: ["admin", "worklog", worklogId],
    queryFn: () => api.get<WorklogDetailDTO>(`/api/admin/worklogs/${worklogId}`),
    enabled: !isNew,
  });

  const servicesQuery = useQuery({
    queryKey: ["admin", "worklog-services"],
    queryFn: () => api.get<ServiceOption[]>("/api/admin/worklogs/services"),
    staleTime: 60_000,
  });

  const productsQuery = useQuery({
    queryKey: ["admin", "inventory", "options"],
    queryFn: () => api.get<Paginated<InventoryProductDTO>>("/api/admin/inventory/products", { active: "true", pageSize: 200 }),
    enabled: isSuperAdmin && !isNew,
  });

  const mastersQuery = useQuery({
    queryKey: ["admin", "users", "options"],
    queryFn: () => api.get<Paginated<UserDTO>>("/api/admin/users", { pageSize: 200, active: "true" }),
    enabled: isSuperAdmin,
  });

  const products = productsQuery.data?.items ?? [];
  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  useEffect(() => {
    const data = detailQuery.data;
    if (!data) return;
    setForm({
      title: data.title,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      carMake: data.carMake,
      carModel: data.carModel,
      carPlate: data.carPlate,
      carYear: data.carYear ?? "",
      serviceType: data.serviceType,
      description: data.description,
      startDate: data.startDate ?? "",
      endDate: data.endDate ?? "",
      price: String(data.price ?? ""),
      currency: data.currency,
      status: data.status,
      isPublic: data.isPublic,
      notes: data.notes,
      masterId: String(data.masterId ?? ""),
    });
    setMaterials(
      data.materials
        .filter((material) => material.productId !== null)
        .map((material) => ({
          key: `m${++materialKey}`,
          productId: String(material.productId),
          quantity: String(material.quantity),
        })),
    );
  }, [detailQuery.data]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));

  const buildPayload = () => {
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      customerName: form.customerName.trim(),
      customerPhone: form.customerPhone.trim(),
      carMake: form.carMake.trim(),
      carModel: form.carModel.trim(),
      carPlate: form.carPlate.trim(),
      carYear: form.carYear.trim() || null,
      serviceType: form.serviceType,
      description: form.description.trim(),
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      price: parseMoneyInput(form.price, form.currency),
      currency: form.currency,
      status: form.status,
      notes: form.notes.trim(),
    };
    if (isSuperAdmin) {
      payload.isPublic = form.status === "Tugallangan" ? form.isPublic : false;
      if (form.masterId) payload.masterId = Number(form.masterId);
      payload.materials = materials
        .filter((material) => material.productId && material.quantity)
        .map((material) => ({ productId: Number(material.productId), quantity: material.quantity }));
    }
    return payload;
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = buildPayload();
      if (isNew) return api.post<WorklogDetailDTO>("/api/admin/worklogs", payload);
      return api.put<WorklogDetailDTO>(`/api/admin/worklogs/${worklogId}`, payload);
    },
    onSuccess: (data) => {
      notify(isNew ? "Ish yozuvi yaratildi" : "Ish yozuvi saqlandi");
      void queryClient.invalidateQueries({ queryKey: ["admin", "worklogs"] });
      queryClient.setQueryData(["admin", "worklog", data.id], data);
      if (isNew) navigate(`/admin/worklogs/${data.id}`, { replace: true });
    },
    onError: showError,
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/api/admin/worklogs/${worklogId}`),
    onSuccess: () => {
      notify("Ish yozuvi o'chirildi", "info");
      void queryClient.invalidateQueries({ queryKey: ["admin", "worklogs"] });
      navigate("/admin/worklogs", { replace: true });
    },
    onError: showError,
  });

  const uploadImages = async (files: FileList) => {
    if (!files.length) return;
    setUploading(true);
    try {
      const formData = new FormData();
      for (const file of Array.from(files)) formData.append("files", file);
      await api.upload<WorklogImageDTO[]>(`/api/admin/worklogs/${worklogId}/images`, formData);
      notify("Rasmlar yuklandi");
      void queryClient.invalidateQueries({ queryKey: ["admin", "worklog", worklogId] });
    } catch (error) {
      showError(error);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const deleteImageMutation = useMutation({
    mutationFn: (imageId: number) => api.delete(`/api/admin/worklogs/images/${imageId}`),
    onSuccess: () => {
      notify("Rasm o'chirildi", "info");
      void queryClient.invalidateQueries({ queryKey: ["admin", "worklog", worklogId] });
    },
    onError: showError,
  });

  if (!isNew && detailQuery.isLoading) return <LoadingState />;
  if (!isNew && detailQuery.isError) return <ErrorState error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />;

  const detail = detailQuery.data;
  const imageList = detail?.images ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title={isNew ? "Yangi ish yozuvi" : form.title || "Ish yozuvi"}
        description={isNew ? "Yangi bajarilgan ishni qayd eting." : `Yaratilgan: ${formatDate(detail?.createdAt)}`}
        actions={
          <>
            <Link to="/admin/worklogs">
              <Button variant="outline" size="sm">
                ← Ro'yxatga
              </Button>
            </Link>
            {!isNew ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  if (window.confirm("Ish yozuvini o'chirishni tasdiqlaysizmi? Materiallar omborga qaytariladi.")) {
                    deleteMutation.mutate();
                  }
                }}
                loading={deleteMutation.isPending}
              >
                O'chirish
              </Button>
            ) : null}
          </>
        }
      />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate();
        }}
        className="space-y-5"
      >
        <Card>
          <CardHeader title="Asosiy ma'lumotlar" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Ish nomi" required className="sm:col-span-2">
              <Input value={form.title} onChange={(event) => set("title", event.target.value)} required maxLength={200} />
            </Field>
            <Field label="Xizmat turi" required hint="Faol xizmatlar katalogidan tanlanadi">
              <Select value={form.serviceType} onChange={(event) => set("serviceType", event.target.value)} required>
                <option value="">Tanlang…</option>
                {(servicesQuery.data ?? []).map((service) => (
                  <option key={service.id} value={service.name}>
                    {service.name}
                  </option>
                ))}
                {form.serviceType && !(servicesQuery.data ?? []).some((service) => service.name === form.serviceType) ? (
                  <option value={form.serviceType}>{form.serviceType} (arxivlangan)</option>
                ) : null}
              </Select>
            </Field>
            <Field label="Holat">
              <Select value={form.status} onChange={(event) => set("status", event.target.value as WorklogStatus)}>
                <option value="Jarayonda">Jarayonda</option>
                <option value="Tugallangan">Tugallangan</option>
              </Select>
            </Field>
            {isSuperAdmin ? (
              <Field label="Usta" hint="Bo'sh qoldirilsa — o'zingiz">
                <Select value={form.masterId} onChange={(event) => set("masterId", event.target.value)}>
                  <option value="">O'zim</option>
                  {(mastersQuery.data?.items ?? []).map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName} ({user.username})
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            {isSuperAdmin ? (
              <Field label="Ommaviy galereya" hint="Faqat tugallangan ishlar ommaviy bo'lishi mumkin">
                <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300"
                    checked={form.isPublic}
                    disabled={form.status !== "Tugallangan"}
                    onChange={(event) => set("isPublic", event.target.checked)}
                  />
                  Sayt galereyasida ko'rsatish
                </label>
              </Field>
            ) : null}
            <Field label="Narx" className="sm:col-span-2">
              <MoneyInput
                value={form.price}
                onChange={(value) => set("price", value)}
                currency={form.currency}
                onCurrencyChange={(currency) => set("currency", currency)}
              />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Mijoz va avtomobil" />
          <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Mijoz ismi">
              <Input value={form.customerName} onChange={(event) => set("customerName", event.target.value)} />
            </Field>
            <Field label="Telefon">
              <Input value={form.customerPhone} onChange={(event) => set("customerPhone", event.target.value)} />
            </Field>
            <Field label="Davlat raqami">
              <Input value={form.carPlate} onChange={(event) => set("carPlate", event.target.value)} placeholder="01 A 123 BC" />
            </Field>
            <Field label="Marka">
              <Input value={form.carMake} onChange={(event) => set("carMake", event.target.value)} placeholder="Chevrolet" />
            </Field>
            <Field label="Model">
              <Input value={form.carModel} onChange={(event) => set("carModel", event.target.value)} placeholder="Cobalt" />
            </Field>
            <Field label="Yil">
              <Input value={form.carYear} onChange={(event) => set("carYear", event.target.value)} placeholder="2019" />
            </Field>
            <Field label="Boshlangan sana">
              <Input type="date" value={form.startDate} onChange={(event) => set("startDate", event.target.value)} />
            </Field>
            <Field label="Tugagan sana">
              <Input type="date" value={form.endDate} onChange={(event) => set("endDate", event.target.value)} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Tavsif va izohlar" />
          <CardBody className="grid gap-4">
            <Field label="Bajarilgan ish tavsifi">
              <Textarea value={form.description} onChange={(event) => set("description", event.target.value)} rows={4} />
            </Field>
            <Field label="Ichki izoh">
              <Textarea value={form.notes} onChange={(event) => set("notes", event.target.value)} rows={2} />
            </Field>
          </CardBody>
        </Card>

        {isSuperAdmin ? (
          <Card>
            <CardHeader
              title="Materiallar"
              description="Sarflangan ehtiyot qismlar ombordan avtomatik ayiriladi."
              actions={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setMaterials((previous) => [
                      ...previous,
                      { key: `m${++materialKey}`, productId: "", quantity: "1" },
                    ])
                  }
                >
                  + Material
                </Button>
              }
            />
            <CardBody className="space-y-3">
              {materials.length === 0 ? (
                <p className="text-sm text-slate-500">Material qo'shilmagan.</p>
              ) : (
                materials.map((material, index) => {
                  const product = productMap.get(Number(material.productId));
                  return (
                    <div key={material.key} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_140px_auto]">
                      <Field label="Mahsulot">
                        <Select
                          value={material.productId}
                          onChange={(event) =>
                            setMaterials((previous) =>
                              previous.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, productId: event.target.value } : item,
                              ),
                            )
                          }
                        >
                          <option value="">Tanlang…</option>
                          {products.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.name} — {option.currentQuantity} {option.unit}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Miqdor" hint={product ? `Mavjud: ${product.currentQuantity} ${product.unit}` : undefined}>
                        <Input
                          value={material.quantity}
                          inputMode="decimal"
                          onChange={(event) =>
                            setMaterials((previous) =>
                              previous.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, quantity: event.target.value } : item,
                              ),
                            )
                          }
                        />
                      </Field>
                      <div className="flex items-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setMaterials((previous) => previous.filter((_, itemIndex) => itemIndex !== index))}
                        >
                          Olib tashlash
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardBody>
          </Card>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={saveMutation.isPending}>
            {isNew ? "Yaratish" : "Saqlash"}
          </Button>
          {!isNew ? (
            <Badge tone={statusTone(form.status)}>{titleCaseStatus(form.status)}</Badge>
          ) : null}
        </div>
      </form>

      {!isNew ? (
        <Card>
          <CardHeader
            title="Rasmlar"
            description="Ish jarayoni va natijasi. Ommaviy ishlarda rasmlar saytda ko'rinadi."
            actions={
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    if (event.target.files) void uploadImages(event.target.files);
                  }}
                />
                <Button variant="outline" size="sm" loading={uploading} onClick={() => fileInput.current?.click()}>
                  Rasm yuklash
                </Button>
              </>
            }
          />
          <CardBody>
            {imageList.length === 0 ? (
              <p className="text-sm text-slate-500">Hozircha rasmlar yo'q.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {imageList.map((image) => (
                  <div key={image.id} className="group relative overflow-hidden rounded-lg border border-slate-200">
                    <img src={mediaSrc(image.url)} alt={image.originalFilename} className="h-36 w-full object-cover" loading="lazy" />
                    <button
                      type="button"
                      className="absolute right-1 top-1 rounded-md bg-white/90 px-2 py-1 text-xs font-medium text-rose-600 opacity-0 shadow transition group-hover:opacity-100"
                      onClick={() => {
                        if (window.confirm("Rasmni o'chirishni tasdiqlaysizmi?")) deleteImageMutation.mutate(image.id);
                      }}
                    >
                      O'chirish
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
