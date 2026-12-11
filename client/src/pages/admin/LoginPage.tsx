import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Field";
import { LoadingState } from "../../components/ui/States";

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setupStatus = useQuery({
    queryKey: ["auth", "setup-status"],
    queryFn: () => api.get<{ needsSetup: boolean; requiresSecret: boolean; setupAllowed: boolean }>("/api/auth/setup-status"),
    staleTime: 30_000,
  });

  if (loading) return <LoadingState label="Tekshirilmoqda…" />;
  if (user) {
    const from = (location.state as { from?: string } | null)?.from ?? "/admin";
    return <Navigate to={from} replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      const from = (location.state as { from?: string } | null)?.from ?? "/admin";
      navigate(from, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Kirish amalga oshmadi");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2 text-white">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-lg font-bold">A</span>
          <span className="text-lg font-semibold">AvtoServis</span>
        </Link>
        <form onSubmit={submit} className="card space-y-4 p-6">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Tizimga kirish</h1>
            <p className="mt-1 text-sm text-slate-500">Boshqaruv paneliga kirish uchun login va parolni kiriting.</p>
          </div>
          {setupStatus.data?.needsSetup ? (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Tizim hali sozlanmagan.{" "}
              <Link to="/admin/setup" className="font-medium underline">
                Super admin yaratish
              </Link>
            </div>
          ) : null}
          <Field label="Login" required>
            <Input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required autoFocus />
          </Field>
          <Field label="Parol" required>
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </Field>
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
          <Button type="submit" loading={busy} className="w-full">
            Kirish
          </Button>
          <p className="text-center text-sm text-slate-500">
            <Link to="/" className="hover:text-primary">
              ← Saytga qaytish
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}

export function SetupPage() {
  const { user, loading, setUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: "", username: "", email: "", password: "", secret: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = useQuery({
    queryKey: ["auth", "setup-status"],
    queryFn: () => api.get<{ needsSetup: boolean; requiresSecret: boolean; setupAllowed: boolean }>("/api/auth/setup-status"),
    staleTime: 0,
  });

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((previous) => ({ ...previous, [key]: event.target.value }));

  if (loading) return <LoadingState label="Tekshirilmoqda…" />;
  if (user) return <Navigate to="/admin" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await api.post<{ user: import("@avtoservis/shared").MeDTO; token: string }>("/api/auth/setup", {
        fullName: form.fullName,
        username: form.username,
        email: form.email || undefined,
        password: form.password,
        secret: form.secret || undefined,
      });
      const { setToken } = await import("../../lib/api");
      setToken(response.token);
      setUser(response.user);
      navigate("/admin", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sozlash amalga oshmadi");
    } finally {
      setBusy(false);
    }
  };

  const needsSetup = status.data?.needsSetup ?? true;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-lg">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2 text-white">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-lg font-bold">A</span>
          <span className="text-lg font-semibold">AvtoServis</span>
        </Link>
        <form onSubmit={submit} className="card space-y-4 p-6">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Birinchi sozlash</h1>
            <p className="mt-1 text-sm text-slate-500">Super admin akkauntini yarating. Bu amal faqat bir marta bajariladi.</p>
          </div>
          {!needsSetup ? (
            <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Tizim allaqachon sozlangan.{" "}
              <Link to="/admin/login" className="font-medium underline">
                Kirish
              </Link>
            </div>
          ) : null}
          {status.data?.requiresSecret ? (
            <Field label="Setup secret" required hint="Serverdagi SETUP_SECRET qiymati">
              <Input type="password" value={form.secret} onChange={update("secret")} required />
            </Field>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="To'liq ism" required>
              <Input value={form.fullName} onChange={update("fullName")} required minLength={2} />
            </Field>
            <Field label="Login" required hint="Kamida 3 belgi">
              <Input value={form.username} onChange={update("username")} required minLength={3} autoComplete="username" />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email} onChange={update("email")} />
            </Field>
            <Field label="Parol" required hint="Kamida 8 belgi">
              <Input type="password" value={form.password} onChange={update("password")} required minLength={8} autoComplete="new-password" />
            </Field>
          </div>
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
          <Button type="submit" loading={busy} disabled={!needsSetup} className="w-full">
            Super admin yaratish
          </Button>
          <p className="text-center text-sm text-slate-500">
            <Link to="/admin/login" className="hover:text-primary">
              Kirish sahifasiga o'tish
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
