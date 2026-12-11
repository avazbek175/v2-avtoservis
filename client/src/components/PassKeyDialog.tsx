import { useState } from "react";
import { Button } from "./ui/Button";
import { Field, Input } from "./ui/Field";
import { Modal } from "./ui/Modal";

interface PassKeyDialogProps {
  open: boolean;
  title?: string;
  description?: string;
  confirmLabel?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: (passKey: string) => Promise<void> | void;
}

/**
 * Reusable confirmation dialog for archive/purge actions that require the
 * server-side pass key. The key is sent as a header, never stored.
 */
export function PassKeyDialog({
  open,
  title = "Tasdiqlash",
  description,
  confirmLabel = "Tasdiqlash",
  danger,
  onCancel,
  onConfirm,
}: PassKeyDialogProps) {
  const [passKey, setPassKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setPassKey("");
    setError(null);
    onCancel();
  };

  const submit = async () => {
    if (!passKey.trim()) {
      setError("Pass-key kiritilishi shart");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(passKey.trim());
      setPassKey("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Xatolik");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={close}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={busy}>
            Bekor qilish
          </Button>
          <Button variant={danger ? "danger" : "primary"} loading={busy} onClick={() => void submit()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label="Pass-key" error={error} hint="Bu amal audit jurnaliga yoziladi.">
        <Input
          type="password"
          value={passKey}
          autoFocus
          onChange={(event) => setPassKey(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void submit();
          }}
          placeholder="Maxfiy kalit"
        />
      </Field>
    </Modal>
  );
}
