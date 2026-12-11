import type { PaginationMeta } from "@avtoservis/shared";
import { Button } from "./Button";

export function Pagination({ meta, onChange }: { meta: PaginationMeta; onChange: (page: number) => void }) {
  if (meta.totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
      <span>
        {meta.total} ta yozuv · {meta.page}/{meta.totalPages} sahifa
      </span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => onChange(meta.page - 1)}>
          Oldingi
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onChange(meta.page + 1)}
        >
          Keyingi
        </Button>
      </div>
    </div>
  );
}
