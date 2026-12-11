const MONTHS = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avgust",
  "sentabr",
  "oktabr",
  "noyabr",
  "dekabr",
];

function parts(value: string): { date: string; time: string } {
  const [date = "", time = ""] = value.replace("T", " ").split(" ");
  return { date, time };
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const { date, time } = parts(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return value;
  const [year, month, day] = date.split("-");
  const human = `${Number(day)} ${MONTHS[Number(month) - 1] ?? month} ${year}`;
  return time ? `${human}, ${time.slice(0, 5)}` : human;
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return "—";
  const { date } = parts(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return value;
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
}

export function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

export function titleCaseStatus(status: string): string {
  switch (status) {
    case "unpaid":
      return "To'lanmagan";
    case "partially_paid":
      return "Qisman to'langan";
    case "paid":
      return "To'langan";
    case "pending":
      return "Kutilmoqda";
    case "approved":
      return "Tasdiqlangan";
    case "rejected":
      return "Rad etilgan";
    case "purchase":
      return "Kirim";
    case "consumption":
      return "Sarflandi";
    case "adjustment":
      return "Tuzatish";
    default:
      return status;
  }
}

export function bytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

const AUDIT_LABELS: Record<string, string> = {
  created: "Yaratildi",
  updated: "Tahrirlandi",
  payment_added: "To'lov qo'shildi",
  payment_voided: "To'lov bekor qilindi",
  marked_paid: "To'langan deb belgilandi",
  archived: "Arxivlandi",
  purged: "Butunlay o'chirildi",
  stock_in: "Omborga kirim",
  consumed: "Sarflandi",
  adjusted: "Qoldiq tuzatildi",
  deleted: "O'chirildi",
  restored: "Tiklandi",
};

export function auditActionLabel(action: string): string {
  return AUDIT_LABELS[action] ?? action;
}
