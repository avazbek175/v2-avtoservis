import clsx from "clsx";
import type { ReactNode } from "react";

type Tone = "slate" | "green" | "amber" | "red" | "blue" | "violet";

const TONES: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700",
  green: "bg-emerald-100 text-emerald-800",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-rose-100 text-rose-800",
  blue: "bg-sky-100 text-sky-800",
  violet: "bg-violet-100 text-violet-800",
};

export function Badge({ tone = "slate", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={clsx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", TONES[tone])}>
      {children}
    </span>
  );
}

export function statusTone(status: string): Tone {
  switch (status) {
    case "paid":
    case "approved":
    case "Tugallangan":
      return "green";
    case "partially_paid":
    case "pending":
    case "Jarayonda":
      return "amber";
    case "rejected":
      return "red";
    case "unpaid":
      return "red";
    default:
      return "slate";
  }
}

export function movementTone(type: string): Tone {
  if (type === "purchase") return "green";
  if (type === "consumption") return "amber";
  return "blue";
}
