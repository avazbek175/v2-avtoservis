import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { Button } from "../../components/ui/Button";
import { Field, Input, Textarea } from "../../components/ui/Field";
import { usePublicSettings } from "../../lib/public";

const EMPTY = {
  fullName: "",
  phone: "",
  email: "",
  username: "",
  password: "",
  specialty: "",
  message: "",
};

export function ApplyPage() {
  const settingsQuery = usePublicSettings();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const update = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((previous) => ({ ...previous, [key]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/auth/apply", form);
      setDone(true);
      setForm(EMPTY);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Ariza yuborilmadi");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="card p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-600">✓</div>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Ariza yuborildi</h1>
          <p className="mt-2 text-sm text-slate-600">
            Administrator arizangizni ko'rib chiqadi. Tasdiqlangach, siz tanlagan login va parol bilan tizimga kirishingiz mumkin.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Link to="/" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
              Bosh sahifa
            </Link>
            <button
              type="button"
              onClick={() => setDone(false)}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white"
            >
              Yangi ariza
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 lg:grid-cols-[1fr_1.2fr] lg:items-start">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Usta bo'lish</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          {settingsQuery.data?.site?.name ?? "AvtoServis"} jamoasiga qo'shilish uchun ariza qoldiring. Ariza tasdiqlangach,
          ish yozuvlarini yuritish uchun shaxsiy kabinet ochiladi.
        </p>
        <ul className="mt-6 space-y-3 text-sm text-slate-600">
          <li className="flex gap-2 rounded-lg bg-white p-3 shadow-sm">
            <span className="text-primary">1</span>Arizani to'ldiring
          </li>
          <li className="flex gap-2 rounded-lg bg-white p-3 shadow-sm">
            <span className="text-primary">2</span>Administrator ko'rib chiqadi
          </li>
          <li className="flex gap-2 rounded-lg bg-white p-3 shadow-sm">
            <span className="text-primary">3</span>Tasdiqlangach tizimga kirasiz
          </li>
        </ul>
        <p className="mt-6 text-sm text-slate-500">
          Savol bo'lsa: <span className="font-medium text-slate-700">{settingsQuery.data?.contact?.phone ?? "—"}</span>
        </p>
      </div>

      <form onSubmit={submit} className="card space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="To'liq ism" required>
            <Input value={form.fullName} onChange={update("fullName")} required minLength={2} placeholder="Ism Familiya" />
          </Field>
          <Field label="Telefon" required>
            <Input value={form.phone} onChange={update("phone")} required placeholder="+998 90 123 45 67" />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={update("email")} placeholder="usta@example.com" />
          </Field>
          <Field label="Mutaxassislik">
            <Input value={form.specialty} onChange={update("specialty")} placeholder="Motor, kuzov, elektr…" />
          </Field>
          <Field label="Login" required hint="Kamida 3 belgi: harf, raqam, _ . -">
            <Input value={form.username} onChange={update("username")} required minLength={3} autoComplete="username" />
          </Field>
          <Field label="Parol" required hint="Kamida 8 belgi">
            <Input
              type="password"
              value={form.password}
              onChange={update("password")}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>
        </div>
        <Field label="Qo'shimcha ma'lumot">
          <Textarea value={form.message} onChange={update("message")} rows={4} placeholder="Tajribangiz haqida qisqacha…" />
        </Field>
        {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
        <Button type="submit" loading={busy} className="w-full sm:w-auto">
          Arizani yuborish
        </Button>
      </form>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="text-6xl font-bold text-slate-200">404</p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Sahifa topilmadi</h1>
      <p className="mt-2 text-sm text-slate-500">Siz izlagan sahifa mavjud emas yoki ko'chirilgan.</p>
      <Link to="/" className="mt-6 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white">
        Bosh sahifaga qaytish
      </Link>
    </div>
  );
}
