import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Currency, ServiceDTO } from "@avtoservis/shared";
import { api } from "../../lib/api";
import { formatPrice, parseMoneyInput } from "../../lib/money";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Field, Input, Textarea } from "../../components/ui/Field";
import { EmptyState, ErrorState, SkeletonTable } from "../../components/ui/States";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/MoneyInput";
import { ImageInput } from "../../components/ImageInput";
import { useErrorToast, useToast } from "../../components/ui/Toast";

interface ServiceForm {
  name: string;
  description: string;
  benefits: string;
  image: string | null;
  icon: string;
  price: string;
  priceAmount: string;
  priceCurrency: Currency;
  isActive: boolean;
}

const EMPTY_FORM: ServiceForm = {
  name: "",
  description: "",
  benefits: "",
  image: null,
  icon: "",
  price: "",
  priceAmount: "",
  priceCurrency: "UZS",
  isActive: true,
};

export function ServicesPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const showError = useErrorToast();

  const [editor, setEditor] = useState<ServiceDTO | "new" | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY_FORM);

  const listQuery = useQuery({
    queryKey: ["admin", "services"],
    queryFn: () => api.get<ServiceDTO[]>("/api/admin/services"),
  });

  const services = listQuery.data ?? [];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "services"] });
    void queryClient.invalidateQueries({ queryKey: ["public", "services"] });
  };

  const openEditor = (service: ServiceDTO | "new") => {
    setEditor(service);
    if (service === "new") {
      setForm(EMPTY_FORM);
      return;
    }
    setForm({
      name: service.name,
      description: service.description,
      benefits: service.benefits.join("\n"),
      image: service.image,
      icon: service.icon ?? "",
      price: service.price ?? "",
      priceAmount: service.priceAmount === null ? "" : String(service.priceAmount),
      priceCurrency: service.priceCurrency ?? "UZS",
      isActive: service.isActive,
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const hasAmount = form.priceAmount.trim() !== "";
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        benefits: form.benefits
          .split(/\r?\n|,/)
          .map((value) => value.trim())
          .filter(Boolean),
        image: form.image,
        icon: form.icon.trim() || null,
        price: form.price.trim() || null,
        priceAmount: hasAmount ? parseMoneyInput(form.priceAmount, form.priceCurrency) : null,
        priceCurrency: hasAmount ? form.priceCurrency : null,
        isActive: form.isActive,
      };
      if (editor === "new") return api.post<ServiceDTO>("/api/admin/services", payload);
      return api.put<ServiceDTO>(`/api/admin/services/${(editor as ServiceDTO).id}`, payload);
    },
    onSuccess: () => {
      notify(editor === "new" ? "Xizmat yaratildi" : "Xizmat saqlandi");
      setEditor(null);
      invalidate();
    },
    onError: showError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.delete(`/api/admin/services/${id}`),
    onSuccess: () => {
      notify("Xizmat o'chirildi", "info");
      invalidate();
    },
    onError: showError,
  });

  const reorderMutation = useMutation({
    mutationFn: (ids: number[]) => api.patch<{ ok: boolean }>("/api/admin/services/reorder", { ids }),
    onSuccess: () => {
      notify("Tartib saqlandi", "info");
      invalidate();
    },
    onError: showError,
  });

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= services.length) return;
    const ids = services.map((service) => service.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    reorderMutation.mutate(ids);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Xizmatlar"
        description="Ommaviy sayt katalogi. Tartib, narx va tavsiflar shu yerdan boshqariladi."
        actions={
          <Button size="sm" onClick={() => openEditor("new")}>
            Yangi xizmat
          </Button>
        }
      />

      <Card>
        {listQuery.isLoading ? (
          <SkeletonTable rows={6} cols={4} />
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : services.length === 0 ? (
          <EmptyState
            title="Xizmatlar yo'q"
            description="Katalog bo'sh. Birinchi xizmatni qo'shing."
            action={
              <Button size="sm" onClick={() => openEditor("new")}>
                Yangi xizmat
              </Button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-16">Tartib</th>
                  <th>Xizmat</th>
                  <th>Narx</th>
                  <th>Holat</th>
                  <th className="text-right">Amallar</th>
                </tr>
              </thead>
              <tbody>
                {services.map((service, index) => (
                  <tr key={service.id}>
                    <td>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Yuqoriga"
                          disabled={index === 0 || reorderMutation.isPending}
                          onClick={() => move(index, -1)}
                        >
                          ↑
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Pastga"
                          disabled={index === services.length - 1 || reorderMutation.isPending}
                          onClick={() => move(index, 1)}
                        >
                          ↓
                        </Button>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-start gap-3">
                        {service.image ? (
                          <img
                            src={service.image}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">
                            —
                          </span>
                        )}
                        <div>
                          <p className="font-medium text-slate-900">{service.name}</p>
                          <p className="max-w-md text-xs text-slate-500 line-clamp-2">{service.description || "—"}</p>
                          {service.benefits.length > 0 ? (
                            <p className="text-xs text-slate-400">{service.benefits.join(" · ")}</p>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      {service.priceAmount !== null && service.priceCurrency ? (
                        <span className="font-medium">{formatPrice(service.priceAmount, service.priceCurrency)}</span>
                      ) : (
                        <span className="text-slate-500">{service.price || "Kelishilgan"}</span>
                      )}
                      {service.priceAmount !== null && service.price ? (
                        <p className="text-xs text-slate-400">{service.price}</p>
                      ) : null}
                    </td>
                    <td>{service.isActive ? <Badge tone="green">Faol</Badge> : <Badge tone="slate">Arxiv</Badge>}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => openEditor(service)}>
                          Tahrirlash
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600"
                          onClick={() => {
                            if (window.confirm(`"${service.name}" xizmatini o'chirishni tasdiqlaysizmi?`)) {
                              deleteMutation.mutate(service.id);
                            }
                          }}
                        >
                          O'chirish
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={editor !== null}
        title={editor === "new" ? "Yangi xizmat" : "Xizmatni tahrirlash"}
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
            <Input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
              maxLength={120}
            />
          </Field>
          <Field label="Tavsif" className="sm:col-span-2">
            <Textarea
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              rows={3}
            />
          </Field>
          <Field label="Afzalliklar" hint="Har bir yangi qatorda yoki vergul bilan ajratilgan holda." className="sm:col-span-2">
            <Textarea
              value={form.benefits}
              onChange={(event) => setForm({ ...form, benefits: event.target.value })}
              rows={3}
            />
          </Field>
          <div className="sm:col-span-2">
            <ImageInput
              value={form.image}
              onChange={(value) => setForm({ ...form, image: value })}
              prefix="services"
              label="Xizmat rasmi"
            />
          </div>
          <Field label="Ikonka" hint="Masalan engine, oil, diagnostics">
            <Input value={form.icon} onChange={(event) => setForm({ ...form, icon: event.target.value })} />
          </Field>
          <Field label="Narx izohi" hint="Eski matnli narx saqlanadi.">
            <Input
              value={form.price}
              onChange={(event) => setForm({ ...form, price: event.target.value })}
              placeholder="Kelishilgan narxda"
            />
          </Field>
          <Field label="Aniq narx" className="sm:col-span-2" hint="Bo'sh qoldirilsa, narx matni ko'rsatiladi.">
            <MoneyInput
              value={form.priceAmount}
              onChange={(value) => setForm({ ...form, priceAmount: value })}
              currency={form.priceCurrency}
              onCurrencyChange={(currency) => setForm({ ...form, priceCurrency: currency })}
            />
          </Field>
          <Field label="Faol">
            <label className="flex h-[38px] items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              Saytda ko'rsatish
            </label>
          </Field>
        </div>
      </Modal>
    </div>
  );
}
