import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SettingKey, SettingsMap } from "@avtoservis/shared";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Field, Input, Textarea } from "../../components/ui/Field";
import { ErrorState, LoadingState } from "../../components/ui/States";
import { ImageInput } from "../../components/ImageInput";
import { useErrorToast, useToast } from "../../components/ui/Toast";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const showError = useErrorToast();

  const settingsQuery = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api.get<SettingsMap>("/api/admin/settings"),
  });

  const [draft, setDraft] = useState<SettingsMap | null>(null);

  useEffect(() => {
    if (settingsQuery.data && !draft) setDraft(settingsQuery.data);
  }, [settingsQuery.data, draft]);

  const update = <K extends SettingKey>(key: K, patch: Partial<SettingsMap[K]>) => {
    setDraft((previous) => {
      if (!previous) return previous;
      return { ...previous, [key]: { ...previous[key], ...patch } } as SettingsMap;
    });
  };

  const payloadFor = (key: SettingKey): SettingsMap[SettingKey] => {
    if (!draft) throw new Error("Sozlamalar yuklanmagan");
    const value = draft[key];
    if (key === "about") {
      return {
        ...value,
        features: (value as SettingsMap["about"]).features.map((item) => item.trim()).filter(Boolean),
      } as SettingsMap[SettingKey];
    }
    return value;
  };

  const saveMutation = useMutation({
    mutationFn: async (key: SettingKey) => {
      const saved = await api.put<SettingsMap[SettingKey]>(`/api/admin/settings/${key}`, {
        value: payloadFor(key),
      });
      return { key, saved };
    },
    onSuccess: ({ key, saved }) => {
      notify("Sozlamalar saqlandi");
      setDraft((previous) => (previous ? ({ ...previous, [key]: saved } as SettingsMap) : previous));
      void queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      void queryClient.invalidateQueries({ queryKey: ["public", "settings"] });
    },
    onError: showError,
  });

  if (settingsQuery.isLoading || !draft) {
    return (
      <div className="space-y-5">
        <PageHeader title="Sozlamalar" description="Sayt kontenti va dizayni." />
        {settingsQuery.isError ? (
          <Card>
            <ErrorState error={settingsQuery.error} onRetry={() => void settingsQuery.refetch()} />
          </Card>
        ) : (
          <LoadingState />
        )}
      </div>
    );
  }

  const saving = (key: SettingKey) => saveMutation.isPending && saveMutation.variables === key;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sozlamalar"
        description="Har bir bo'lim alohida saqlanadi. O'zgarishlar ommaviy saytda darhol ko'rinadi."
      />

      <Section
        title="Sayt"
        description="Asosiy brending, logo va aloqa ma'lumotlari."
        saving={saving("site")}
        onSave={() => saveMutation.mutate("site")}
      >
        <Field label="Sayt nomi" required>
          <Input value={draft.site.name} onChange={(event) => update("site", { name: event.target.value })} />
        </Field>
        <Field label="Shior">
          <Input value={draft.site.tagline} onChange={(event) => update("site", { tagline: event.target.value })} />
        </Field>
        <Field label="Tavsif" className="sm:col-span-2">
          <Textarea
            value={draft.site.description}
            onChange={(event) => update("site", { description: event.target.value })}
            rows={2}
          />
        </Field>
        <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
          <ImageInput
            value={draft.site.logo}
            onChange={(value) => update("site", { logo: value })}
            prefix="gallery"
            label="Logo"
          />
          <ImageInput
            value={draft.site.favicon}
            onChange={(value) => update("site", { favicon: value })}
            prefix="gallery"
            label="Favicon"
          />
        </div>
        <Field label="Telefon">
          <Input value={draft.site.phone} onChange={(event) => update("site", { phone: event.target.value })} />
        </Field>
        <Field label="Manzil">
          <Input value={draft.site.address} onChange={(event) => update("site", { address: event.target.value })} />
        </Field>
      </Section>

      <Section
        title="Bosh sahifa (Hero)"
        description="Birinchi ekranda ko'rinadigan sarlavha va tugma."
        saving={saving("hero")}
        onSave={() => saveMutation.mutate("hero")}
      >
        <Field label="Sarlavha" required className="sm:col-span-2">
          <Input value={draft.hero.title} onChange={(event) => update("hero", { title: event.target.value })} />
        </Field>
        <Field label="Qo'shimcha matn" className="sm:col-span-2">
          <Textarea
            value={draft.hero.subtitle}
            onChange={(event) => update("hero", { subtitle: event.target.value })}
            rows={2}
          />
        </Field>
        <Field label="Tugma matni">
          <Input value={draft.hero.ctaText} onChange={(event) => update("hero", { ctaText: event.target.value })} />
        </Field>
        <Field label="Tugma havolasi" hint="#services, /ariza yoki https://…">
          <Input value={draft.hero.ctaLink} onChange={(event) => update("hero", { ctaLink: event.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <ImageInput
            value={draft.hero.image}
            onChange={(value) => update("hero", { image: value })}
            prefix="gallery"
            label="Hero rasmi"
          />
        </div>
      </Section>

      <Section
        title="Biz haqimizda"
        description="Kompaniya haqida matn va afzalliklar."
        saving={saving("about")}
        onSave={() => saveMutation.mutate("about")}
      >
        <Field label="Sarlavha" className="sm:col-span-2">
          <Input value={draft.about.title} onChange={(event) => update("about", { title: event.target.value })} />
        </Field>
        <Field label="Matn" className="sm:col-span-2">
          <Textarea
            value={draft.about.text}
            onChange={(event) => update("about", { text: event.target.value })}
            rows={4}
          />
        </Field>
        <Field label="Afzalliklar" hint="Har bir yangi qatorda bitta afzallik." className="sm:col-span-2">
          <Textarea
            value={draft.about.features.join("\n")}
            onChange={(event) => update("about", { features: event.target.value.split("\n") })}
            rows={4}
          />
        </Field>
        <div className="sm:col-span-2">
          <ImageInput
            value={draft.about.image}
            onChange={(value) => update("about", { image: value })}
            prefix="gallery"
            label="Rasm"
          />
        </div>
      </Section>

      <Section
        title="Aloqa"
        description="Telefon, manzil, ish vaqti va ijtimoiy tarmoqlar."
        saving={saving("contact")}
        onSave={() => saveMutation.mutate("contact")}
      >
        <Field label="Telefon">
          <Input value={draft.contact.phone} onChange={(event) => update("contact", { phone: event.target.value })} />
        </Field>
        <Field label="Email">
          <Input type="email" value={draft.contact.email} onChange={(event) => update("contact", { email: event.target.value })} />
        </Field>
        <Field label="Manzil" className="sm:col-span-2">
          <Input value={draft.contact.address} onChange={(event) => update("contact", { address: event.target.value })} />
        </Field>
        <Field label="Ish vaqti" className="sm:col-span-2">
          <Input
            value={draft.contact.workHours}
            onChange={(event) => update("contact", { workHours: event.target.value })}
          />
        </Field>
        <Field label="Telegram" hint="https://t.me/…">
          <Input value={draft.contact.telegram} onChange={(event) => update("contact", { telegram: event.target.value })} />
        </Field>
        <Field label="Instagram" hint="https://instagram.com/…">
          <Input
            value={draft.contact.instagram}
            onChange={(event) => update("contact", { instagram: event.target.value })}
          />
        </Field>
        <Field label="Xarita (iframe yoki havola)" className="sm:col-span-2">
          <Textarea
            value={draft.contact.mapEmbed}
            onChange={(event) => update("contact", { mapEmbed: event.target.value })}
            rows={3}
          />
        </Field>
      </Section>

      <Section
        title="Dizayn"
        description="Ranglar va shrift. CSS o'zgaruvchilari orqali butun saytga qo'llanadi."
        saving={saving("design")}
        onSave={() => saveMutation.mutate("design")}
      >
        <ColorField
          label="Asosiy rang"
          value={draft.design.primaryColor}
          onChange={(value) => update("design", { primaryColor: value })}
        />
        <ColorField
          label="Ikkinchi rang"
          value={draft.design.secondaryColor}
          onChange={(value) => update("design", { secondaryColor: value })}
        />
        <Field label="Shrift (font-family)" className="sm:col-span-2">
          <Input value={draft.design.fontSans} onChange={(event) => update("design", { fontSans: event.target.value })} />
        </Field>
        <Field label="Burchak radiusi" hint="Masalan 0.75rem yoki 12px">
          <Input value={draft.design.radius} onChange={(event) => update("design", { radius: event.target.value })} />
        </Field>
      </Section>

      <Section
        title="Footer"
        description="Pastki qism matni va havolalar."
        saving={saving("footer")}
        onSave={() => saveMutation.mutate("footer")}
      >
        <Field label="Matn" className="sm:col-span-2">
          <Textarea value={draft.footer.text} onChange={(event) => update("footer", { text: event.target.value })} rows={2} />
        </Field>
        <Field label="Copyright" className="sm:col-span-2">
          <Input value={draft.footer.copyright} onChange={(event) => update("footer", { copyright: event.target.value })} />
        </Field>
        <div className="space-y-2 sm:col-span-2">
          <div className="flex items-center justify-between">
            <span className="label mb-0">Havolalar</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => update("footer", { links: [...draft.footer.links, { label: "", href: "/" }] })}
            >
              + Havola
            </Button>
          </div>
          {draft.footer.links.length === 0 ? (
            <p className="text-sm text-slate-500">Havolalar yo'q.</p>
          ) : (
            draft.footer.links.map((link, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Input
                  value={link.label}
                  placeholder="Nomi"
                  onChange={(event) =>
                    update("footer", {
                      links: draft.footer.links.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, label: event.target.value } : item,
                      ),
                    })
                  }
                />
                <Input
                  value={link.href}
                  placeholder="/xizmatlar yoki https://…"
                  onChange={(event) =>
                    update("footer", {
                      links: draft.footer.links.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, href: event.target.value } : item,
                      ),
                    })
                  }
                />
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600"
                  onClick={() => update("footer", { links: draft.footer.links.filter((_, itemIndex) => itemIndex !== index) })}
                >
                  O'chirish
                </Button>
              </div>
            ))
          )}
        </div>
      </Section>

      {isSuperAdmin ? (
        <Section
          title="Ish galereyasi"
          description="Ommaviy galereyani yoqish yoki o'chirish."
          saving={saving("worklog")}
          onSave={() => saveMutation.mutate("worklog")}
        >
          <Field label="Ommaviy galereya" className="sm:col-span-2">
            <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={draft.worklog.public_show}
                onChange={(event) => update("worklog", { public_show: event.target.checked })}
              />
              Saytda "Ishlar" galereyasini ko'rsatish
            </label>
          </Field>
        </Section>
      ) : null}
    </div>
  );
}

function Section({
  title,
  description,
  onSave,
  saving,
  children,
}: {
  title: string;
  description?: string;
  onSave: () => void;
  saving: boolean;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        description={description}
        actions={
          <Button size="sm" loading={saving} onClick={onSave}>
            Saqlash
          </Button>
        }
      />
      <CardBody className="grid gap-4 sm:grid-cols-2">{children}</CardBody>
    </Card>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#0f766e"}
          onChange={(event) => onChange(event.target.value)}
          className="h-[38px] w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
          aria-label={label}
        />
        <Input value={value} onChange={(event) => onChange(event.target.value)} />
      </div>
    </Field>
  );
}
