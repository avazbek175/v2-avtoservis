import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { api, setToken } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { formatDate } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Field, Input } from "../../components/ui/Field";
import { useErrorToast, useToast } from "../../components/ui/Toast";

export function ProfilePage() {
  const { user, logout, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();
  const showError = useErrorToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const changePassword = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; message: string }>("/api/admin/change-password", {
        currentPassword,
        newPassword,
      }),
    onSuccess: async () => {
      setToken(null);
      await logout();
      notify("Parol o'zgartirildi. Qayta login qiling.", "info");
      navigate("/admin/login", { replace: true });
    },
    onError: showError,
  });

  const submit = () => {
    setFormError(null);
    if (newPassword.length < 8) {
      setFormError("Yangi parol kamida 8 belgidan iborat bo'lishi kerak");
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError("Yangi parol tasdiqlash bilan mos emas");
      return;
    }
    if (currentPassword === newPassword) {
      setFormError("Yangi parol joriydan farq qilishi kerak");
      return;
    }
    changePassword.mutate();
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Profil" description="Hisob ma'lumotlari va parolni boshqarish." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Hisob ma'lumotlari" />
          <CardBody className="space-y-3 text-sm">
            <Row label="To'liq ism" value={user?.fullName ?? "—"} />
            <Row label="Login" value={user ? `@${user.username}` : "—"} />
            <Row label="Email" value={user?.email ?? "—"} />
            <Row
              label="Rol"
              value={isSuperAdmin ? <Badge tone="violet">Super admin</Badge> : <Badge>Usta</Badge>}
            />
            <Row
              label="Ruxsatlar"
              value={
                isSuperAdmin ? (
                  <span className="text-slate-600">Barcha modullar</span>
                ) : user && user.permissions.length > 0 ? (
                  <span className="text-slate-600">{user.permissions.join(", ")}</span>
                ) : (
                  <span className="text-slate-400">—</span>
                )
              }
            />
            <Row label="Yaratilgan" value={formatDate(user?.createdAt)} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Parolni o'zgartirish" description="Parol o'zgargach barcha sessiyalar yopiladi." />
          <CardBody>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <Field label="Joriy parol" required>
                <Input
                  type="password"
                  value={currentPassword}
                  autoComplete="current-password"
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                />
              </Field>
              <Field label="Yangi parol" required hint="Kamida 8 belgi">
                <Input
                  type="password"
                  value={newPassword}
                  autoComplete="new-password"
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                />
              </Field>
              <Field label="Yangi parolni tasdiqlang" required error={formError ?? undefined}>
                <Input
                  type="password"
                  value={confirmPassword}
                  autoComplete="new-password"
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                />
              </Field>
              <Button type="submit" loading={changePassword.isPending}>
                Parolni yangilash
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
      <span className="text-slate-500">{label}</span>
      <span className="font-medium text-slate-900">{value}</span>
    </div>
  );
}
