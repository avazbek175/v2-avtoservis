import type { ReactNode } from "react";
import { Button } from "./Button";

export function Spinner({ className = "h-6 w-6" }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-primary border-t-transparent ${className}`} />;
}

export function LoadingState({ label = "Yuklanmoqda…" }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-10 text-sm text-slate-500">
      <Spinner className="h-7 w-7" />
      <span>{label}</span>
    </div>
  );
}

export function SkeletonTable({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, colIndex) => (
            <div key={colIndex} className="h-8 animate-pulse rounded bg-slate-100" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title = "Ma'lumot yo'q",
  description,
  action,
  icon,
}: {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      {icon ? <div className="text-3xl text-slate-300">{icon}</div> : null}
      <h3 className="text-base font-semibold text-slate-800">{title}</h3>
      {description ? <p className="max-w-md text-sm text-slate-500">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : "Kutilmagan xatolik yuz berdi";
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <div className="text-2xl text-rose-400">!</div>
      <h3 className="text-base font-semibold text-slate-800">Xatolik</h3>
      <p className="max-w-md text-sm text-slate-500">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">
          Qayta urinish
        </Button>
      ) : null}
    </div>
  );
}
