import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AuditEntryDTO, Paginated } from "@avtoservis/shared";
import { api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Field, Input } from "../../components/ui/Field";
import { Button } from "../../components/ui/Button";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../../components/ui/States";
import { AuditTimeline } from "../../components/AuditTimeline";

type Source = "debt" | "expense" | "inventory";
type AuditItem = AuditEntryDTO & { source: Source; recordId: number };

const SOURCES: { value: Source; label: string; hint: string }[] = [
  { value: "debt", label: "Qarzlar", hint: "To'lovlar, arxivlash, tahrirlar" },
  { value: "expense", label: "Xarajatlar", hint: "To'lovlar, bekor qilish, arxiv" },
  { value: "inventory", label: "Ombor", hint: "Kirim, sarf, tuzatish" },
];

export function AuditPage() {
  const [source, setSource] = useState<Source>("debt");
  const [page, setPage] = useState(1);
  const [recordId, setRecordId] = useState("");
  const [appliedRecordId, setAppliedRecordId] = useState("");

  const query = useQuery({
    queryKey: ["admin", "audit", { source, page, recordId: appliedRecordId }],
    queryFn: () =>
      api.get<Paginated<AuditItem>>("/api/admin/audit", {
        source,
        page,
        pageSize: 30,
        record_id: appliedRecordId || undefined,
      }),
  });

  const items = query.data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit jurnali"
        description="Barcha moliyaviy va ombor amallari tarixi. Yozuvlar o'chirilmaydi — faqat qo'shiladi."
      />

      <div className="flex flex-wrap gap-1 rounded-lg bg-white p-1 shadow-card">
        {SOURCES.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => {
              setSource(item.value);
              setPage(1);
            }}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
              source === item.value ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-[1fr_auto]">
          <Field
            label="Yozuv ID bo'yicha filtr"
            hint={SOURCES.find((item) => item.value === source)?.hint}
          >
            <Input
              value={recordId}
              inputMode="numeric"
              placeholder="Masalan 12 (ixtiyoriy)"
              onChange={(event) => setRecordId(event.target.value.replace(/[^\d]/g, ""))}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  setAppliedRecordId(recordId);
                  setPage(1);
                }
              }}
            />
          </Field>
          <div className="flex items-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setAppliedRecordId(recordId);
                setPage(1);
              }}
            >
              Filtrlash
            </Button>
            {appliedRecordId ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setRecordId("");
                  setAppliedRecordId("");
                  setPage(1);
                }}
              >
                Tozalash
              </Button>
            ) : null}
          </div>
        </div>

        <div className="p-4">
          {query.isLoading ? (
            <LoadingState />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState title="Audit yozuvlari yo'q" description="Bu manba bo'yicha hozircha amal bajarilmagan." />
          ) : (
            <div className="space-y-4">
              <div className="hidden rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-slate-500 sm:grid sm:grid-cols-[140px_1fr_180px_160px]">
                <span>Manba</span>
                <span>Amal</span>
                <span>Kim</span>
                <span>Sana</span>
              </div>
              <ol className="divide-y divide-slate-100">
                {items.map((entry) => (
                  <li key={`${entry.source}-${entry.id}`} className="grid gap-1 py-3 sm:grid-cols-[140px_1fr_180px_160px] sm:items-center">
                    <div>
                      <Badge tone={entry.source === "inventory" ? "blue" : entry.source === "expense" ? "violet" : "amber"}>
                        {SOURCES.find((item) => item.value === entry.source)?.label ?? entry.source} #{entry.recordId}
                      </Badge>
                    </div>
                    <div className="min-w-0">
                      <AuditTimeline entries={[entry]} />
                    </div>
                    <span className="text-sm text-slate-600">{entry.adminUsername ?? "tizim"}</span>
                    <span className="text-xs text-slate-500">{formatDate(entry.createdAt)}</span>
                  </li>
                ))}
              </ol>
              {query.data ? <Pagination meta={query.data.pagination} onChange={setPage} /> : null}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
