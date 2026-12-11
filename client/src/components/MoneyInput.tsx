import type { Currency } from "@avtoservis/shared";
import { Input, Select } from "./ui/Field";

interface MoneyInputProps {
  value: string;
  onChange: (value: string) => void;
  currency: Currency;
  onCurrencyChange?: (currency: Currency) => void;
  placeholder?: string;
  disabledCurrency?: boolean;
  id?: string;
}

export function MoneyInput({
  value,
  onChange,
  currency,
  onCurrencyChange,
  placeholder,
  disabledCurrency,
  id,
}: MoneyInputProps) {
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputMode="decimal"
        placeholder={placeholder ?? (currency === "UZS" ? "0" : "0.00")}
      />
      <Select
        value={currency}
        onChange={(event) => onCurrencyChange?.(event.target.value as Currency)}
        disabled={!onCurrencyChange || disabledCurrency}
        className="w-24 shrink-0"
        aria-label="Valyuta"
      >
        <option value="UZS">UZS</option>
        <option value="USD">USD</option>
      </Select>
    </div>
  );
}
