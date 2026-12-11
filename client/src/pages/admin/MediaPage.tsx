import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MediaDTO, Paginated } from "@avtoservis/shared";
import { api, mediaSrc } from "../../lib/api";
import { useDebounced } from "../../lib/debounce";
import { bytes, formatDate } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { SearchInput } from "../../components/SearchInput";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonTable } from "../../components/ui/States";
import { useErrorToast, useToast } from "../../components/ui/Toast";

export function MediaPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const showError = useErrorToast();
  const fileInput = useRef<HTMLInputElement>(null);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<MediaDTO | null>(null);
  const q = useDebounced(search);

  const listQuery = useQuery({
    queryKey: ["admin", "media", { page, q }],
    queryFn: () =>
      api.get<Paginated<MediaDTO>>("/api/admin/media", {
        page,
        pageSize: 36,
        q: q || undefined,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.delete(`/api/admin/media/${id}`),
    onSuccess: () => {
      notify("Fayl o'chirildi", "info");
      setPreview(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
    },
    onError: showError,
  });

  const upload = async (files: FileList) => {
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append("file", file);
        form.append("prefix", "gallery");
        await api.upload<MediaDTO>("/api/admin/uploads", form);
      }
      notify("Fayllar yuklandi");
      void queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
    } catch (error) {
      showError(error);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      notify("Havola nusxalandi", "info");
    } catch {
      notify("Nusxalash imkonsiz", "error");
    }
  };

  const items = listQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Media"
        description="Sayt va ish yozuvlari uchun yuklangan rasmlar."
        actions={
          <>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              multiple
              className="hidden"
              onChange={(event) => {
                if (event.target.files) void upload(event.target.files);
              }}
            />
            <Button size="sm" loading={uploading} onClick={() => fileInput.current?.click()}>
              Rasm yuklash
            </Button>
          </>
        }
      />

      <Card>
        <div className="border-b border-slate-100 p-4">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder="Fayl nomi bo'yicha qidirish…"
          />
        </div>

        {listQuery.isLoading ? (
          <SkeletonTable rows={4} cols={6} />
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title="Media topilmadi"
            description="Rasm yuklang yoki qidiruvni o'zgartiring."
            action={
              <Button size="sm" loading={uploading} onClick={() => fileInput.current?.click()}>
                Rasm yuklash
              </Button>
            }
          />
        ) : (
          <>
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((media) => (
                <div key={media.id} className="overflow-hidden rounded-lg border border-slate-200">
                  <button
                    type="button"
                    className="block h-40 w-full bg-slate-100"
                    onClick={() => setPreview(media)}
                    title={media.originalName}
                  >
                    {media.mime.startsWith("image/") ? (
                      <img src={mediaSrc(media.url)} alt={media.originalName} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-full items-center justify-center text-sm text-slate-400">Fayl</span>
                    )}
                  </button>
                  <div className="space-y-1 p-3">
                    <p className="truncate text-sm font-medium text-slate-800" title={media.originalName}>
                      {media.originalName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {bytes(media.size)} · {formatDate(media.createdAt)}
                    </p>
                    <div className="flex gap-1 pt-1">
                      <Button size="sm" variant="outline" onClick={() => void copyUrl(media.url)}>
                        Havola
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600"
                        onClick={() => {
                          if (window.confirm(`"${media.originalName}" faylini o'chirishni tasdiqlaysizmi?`)) {
                            deleteMutation.mutate(media.id);
                          }
                        }}
                      >
                        O'chirish
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {listQuery.data ? <Pagination meta={listQuery.data.pagination} onChange={setPage} /> : null}
          </>
        )}
      </Card>

      {preview ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          onClick={() => setPreview(null)}
        >
          <div className="max-h-full w-full max-w-3xl overflow-auto rounded-xl bg-white" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{preview.originalName}</p>
                <p className="text-xs text-slate-500">
                  {bytes(preview.size)} · {preview.mime}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" onClick={() => void copyUrl(preview.url)}>
                  Havola
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={deleteMutation.isPending}
                  onClick={() => {
                    if (window.confirm(`"${preview.originalName}" faylini o'chirishni tasdiqlaysizmi?`)) {
                      deleteMutation.mutate(preview.id);
                    }
                  }}
                >
                  O'chirish
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
                  Yopish
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-center bg-slate-50 p-4">
              {preview.mime.startsWith("image/") ? (
                <img src={mediaSrc(preview.url)} alt={preview.originalName} className="max-h-[70vh] w-auto object-contain" />
              ) : (
                <p className="py-10 text-sm text-slate-500">Ko'rib bo'lmaydigan fayl turi.</p>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
