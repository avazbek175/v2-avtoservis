import { useRef, useState } from "react";
import { api, mediaSrc } from "../lib/api";
import type { MediaDTO } from "@avtoservis/shared";
import { Button } from "./ui/Button";

interface ImageInputProps {
  value: string | null;
  onChange: (url: string | null) => void;
  prefix?: string;
  label?: string;
  hint?: string;
}

/** Uploads a public image and returns its URL. Keeps external URLs untouched. */
export function ImageInput({ value, onChange, prefix = "gallery", label = "Rasm", hint }: ImageInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("prefix", prefix);
      const media = await api.upload<MediaDTO>("/api/admin/uploads", form);
      onChange(media.url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Yuklashda xatolik");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div>
      {label ? <span className="label">{label}</span> : null}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
          {value ? (
            <img src={mediaSrc(value)} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-xs text-slate-400">Rasm yo'q</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <div className="flex gap-2">
            <Button variant="outline" size="sm" loading={uploading} onClick={() => inputRef.current?.click()}>
              Rasm yuklash
            </Button>
            {value ? (
              <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
                O'chirish
              </Button>
            ) : null}
          </div>
          {error ? <p className="text-xs text-rose-600">{error}</p> : null}
          {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
        </div>
      </div>
    </div>
  );
}
