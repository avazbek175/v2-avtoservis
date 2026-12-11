import type { AuditEntryDTO } from "@avtoservis/shared";
import { auditActionLabel, formatDate } from "../lib/format";
import { formatMoney } from "../lib/money";

export function AuditTimeline({ entries }: { entries: AuditEntryDTO[] }) {
  if (entries.length === 0) return <p className="text-sm text-slate-500">Audit yozuvlari yo'q.</p>;
  return (
    <ol className="space-y-3">
      {entries.map((entry) => {
        const metadata = entry.metadata ?? {};
        const amount = metadata.amount ?? metadata.debtAmount ?? metadata.totalAmount;
        const currency = typeof metadata.currency === "string" ? (metadata.currency as "UZS" | "USD") : null;
        return (
          <li key={entry.id} className="flex gap-3">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">{auditActionLabel(entry.action)}</p>
              <p className="text-xs text-slate-500">
                {entry.adminUsername ?? "tizim"} · {formatDate(entry.createdAt)}
                {amount !== undefined && currency ? ` · ${formatMoney(Number(amount), currency)} ${currency}` : ""}
              </p>
              {entry.action === "payment_voided" && typeof metadata.reason === "string" && metadata.reason ? (
                <p className="text-xs text-rose-600">Sabab: {metadata.reason}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
