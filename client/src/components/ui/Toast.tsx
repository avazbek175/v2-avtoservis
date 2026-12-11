import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import clsx from "clsx";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, tone: ToastTone = "success") => {
    const id = ++counter;
    setItems((previous) => [...previous, { id, message, tone }]);
    setTimeout(() => setItems((previous) => previous.filter((item) => item.id !== id)), 4000);
  }, []);

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
        {items.map((item) => (
          <div
            key={item.id}
            className={clsx(
              "pointer-events-auto rounded-lg px-4 py-3 text-sm font-medium shadow-lg",
              item.tone === "success" && "bg-emerald-600 text-white",
              item.tone === "error" && "bg-rose-600 text-white",
              item.tone === "info" && "bg-slate-800 text-white",
            )}
            style={{ animation: "toast-in 150ms ease-out" }}
            role="status"
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}

/** Show the error message of a rejected promise in a toast. */
export function useErrorToast() {
  const { notify } = useToast();
  return useCallback(
    (error: unknown) => {
      const message = error instanceof Error ? error.message : "Kutilmagan xatolik";
      notify(message, "error");
    },
    [notify],
  );
}

export function useAutoFocus(open: boolean) {
  useEffect(() => {
    if (open) return;
  }, [open]);
}
