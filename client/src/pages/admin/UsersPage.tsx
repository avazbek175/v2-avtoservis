import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS, type Paginated, type Permission, type UserDTO } from "@avtoservis/shared";
import { api } from "../../lib/api";
import { useDebounced } from "../../lib/debounce";
import { formatDate } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Field, Input, Select } from "../../components/ui/Field";
import { SearchInput } from "../../components/SearchInput";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonTable } from "../../components/ui/States";
import { Modal } from "../../components/ui/Modal";
import { useErrorToast, useToast } from "../../components/ui/Toast";

const PERMISSION_LABELS: Record<Permission, string> = {
  worklogs: "Ish yozuvlari",
  debts: "Qarzlar",
  settings: "Sozlamalar",
  media: "Media",
  services: "Xizmatlar",
};

const EMPTY_FORM = {
  fullName: "",
  username: "",
  email: "",
  password: "",
  permissions: ["worklogs"] as Permission[],
  isActive: true,
};

export function UsersPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const showError = useErrorToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<"" | "true" | "false">("");
  const q = useDebounced(search);

  const [editor, setEditor] = useState<UserDTO | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const filters = { q: q || undefined, active: active || undefined };
  const listQuery = useQuery({
    queryKey: ["admin", "users", { page, ...filters }],
    queryFn: () => api.get<Paginated<UserDTO>>("/api/admin/users", { page, pageSize: 30, ...filters }),
  });

  const openEditor = (user: UserDTO | "new") => {
    setEditor(user);
    if (user === "new") {
      setForm(EMPTY_FORM);
    } else {
      setForm({
        fullName: user.fullName,
        username: user.username,
        email: user.email ?? "",
        password: "",
        permissions: user.permissions,
        isActive: user.isActive,
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editor === "new") {
        return api.post<UserDTO>("/api/admin/users", {
          fullName: form.fullName,
          username: form.username,
          email: form.email || undefined,
          password: form.password,
          permissions: form.permissions,
        });
      }
      const payload: Record<string, unknown> = {
        fullName: form.fullName,
        email: form.email,
        permissions: form.permissions,
        isActive: form.isActive,
      };
      if (form.password) payload.password = form.password;
      return api.put<UserDTO>(`/api/admin/users/${(editor as UserDTO).id}`, payload);
    },
    onSuccess: () => {
      notify(editor === "new" ? "Foydalanuvchi yaratildi" : "Foydalanuvchi saqlandi");
      setEditor(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: showError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.delete(`/api/admin/users/${id}`),
    onSuccess: () => {
      notify("Foydalanuvchi o'chirildi", "info");
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: showError,
  });

  const togglePermission = (permission: Permission) => {
    setForm((previous) => ({
      ...previous,
      permissions: previous.permissions.includes(permission)
        ? previous.permissions.filter((item) => item !== permission)
        : [...previous.permissions, permission],
    }));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Foydalanuvchilar"
        description="Ustalar, ularning ruxsatlari va faolligi."
        actions={
          <Button size="sm" onClick={() => openEditor("new")}>
            Yangi usta
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Ism, login yoki email…" />
          </div>
          <Field label="Holat">
            <Select value={active} onChange={(event) => { setActive(event.target.value as "" | "true" | "false"); setPage(1); }}>
              <option value="">Barchasi</option>
              <option value="true">Faol</option>
              <option value="false">Faol emas</option>
            </Select>
          </Field>
        </div>

        {listQuery.isLoading ? (
          <SkeletonTable rows={6} cols={4} />
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : (listQuery.data?.items ?? []).length === 0 ? (
          <EmptyState title="Foydalanuvchilar topilmadi" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Foydalanuvchi</th>
                    <th>Rol</th>
                    <th>Ruxsatlar</th>
                    <th>Holat</th>
                    <th>Yaratilgan</th>
                    <th className="text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody>
                  {(listQuery.data?.items ?? []).map((user) => (
                    <tr key={user.id}>
                      <td>
                        <p className="font-medium text-slate-900">{user.fullName}</p>
                        <p className="text-xs text-slate-500">
                          @{user.username}
                          {user.email ? ` · ${user.email}` : ""}
                        </p>
                      </td>
                      <td>
                        {user.role === "super_admin" ? <Badge tone="violet">Super admin</Badge> : <Badge>Usta</Badge>}
                      </td>
                      <td>
                        {user.role === "super_admin" ? (
                          <span className="text-xs text-slate-500">Barcha modullar</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {user.permissions.length === 0 ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : (
                              user.permissions.map((permission) => (
                                <Badge key={permission} tone="blue">
                                  {PERMISSION_LABELS[permission] ?? permission}
                                </Badge>
                              ))
                            )}
                          </div>
                        )}
                      </td>
                      <td>{user.isActive ? <Badge tone="green">Faol</Badge> : <Badge tone="red">Faol emas</Badge>}</td>
                      <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(user.createdAt)}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openEditor(user)}>
                            Tahrirlash
                          </Button>
                          {user.role !== "super_admin" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-rose-600"
                              onClick={() => {
                                if (window.confirm(`${user.fullName} ni o'chirishni tasdiqlaysizmi?`)) {
                                  deleteMutation.mutate(user.id);
                                }
                              }}
                            >
                              O'chirish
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
        open={editor !== null}
        title={editor === "new" ? "Yangi usta" : "Foydalanuvchini tahrirlash"}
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
          <Field label="To'liq ism" required>
            <Input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required />
          </Field>
          <Field label="Login" required hint={editor === "new" ? "Kamida 3 belgi" : "Login o'zgartirilmaydi"}>
            <Input
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              disabled={editor !== "new"}
              required
            />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field label={editor === "new" ? "Parol" : "Yangi parol (ixtiyoriy)"} required={editor === "new"} hint="Kamida 8 belgi">
            <Input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              required={editor === "new"}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Ruxsatlar" className="sm:col-span-2" hint="Ish yozuvlari har bir usta uchun majburiy.">
            <div className="grid gap-2 sm:grid-cols-2">
              {PERMISSIONS.map((permission) => (
                <label key={permission} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300"
                    checked={form.permissions.includes(permission)}
                    onChange={() => togglePermission(permission)}
                  />
                  {PERMISSION_LABELS[permission]}
                </label>
              ))}
            </div>
          </Field>
          {editor !== "new" ? (
            <Field label="Hisob faol">
              <label className="flex h-[38px] items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={form.isActive}
                  onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
                />
                Faol
              </label>
            </Field>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
