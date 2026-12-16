import React, {useMemo, useState} from 'react';

interface NumericInputProps {
  value: number | '' | null | undefined;
  onValueChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number | string;
  allowDecimal?: boolean;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
  title?: string;
  id?: string;
  name?: string;
  autoFocus?: boolean;
}

function toWesternNumericChars(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/٫/g, '.');
}

function sanitizeNumericDraft(raw: string, allowDecimal: boolean): string {
  const western = toWesternNumericChars(raw).replace(/[\s,٬]/g, '');
  let out = '';
  let seenDot = false;
  for (const ch of western) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (allowDecimal && ch === '.' && !seenDot) {
      out += '.';
      seenDot = true;
    }
  }
  // Remove leading zeros before another digit (e.g. "05" -> "5", "00" -> "0", keep "0.5")
  out = out.replace(/^0+(\d)/, '$1');
  return out;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onValueChange,
  min,
  max,
  step,
  allowDecimal,
  required,
  disabled,
  readOnly,
  placeholder = '0',
  className = '',
  title,
  id,
  name,
  autoFocus,
}) => {
  const isDecimalAllowed = useMemo(() => {
    if (typeof allowDecimal === 'boolean') return allowDecimal;
    if (step === 'any') return true;
    if (typeof step === 'string' && step.includes('.')) return true;
    if (typeof step === 'number' && !Number.isInteger(step)) return true;
    return false;
  }, [allowDecimal, step]);

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const externalDisplay =
    value === undefined || value === null || value === '' || !Number.isFinite(Number(value)) || Number(value) === 0
      ? ''
      : String(value);

  const displayedValue = focused ? draft : externalDisplay;

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    setDraft(externalDisplay);
    if (externalDisplay) {
      e.currentTarget.select();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = sanitizeNumericDraft(e.target.value, isDecimalAllowed);
    setDraft(cleaned);

    if (cleaned === '' || cleaned === '.') {
      onValueChange(0);
      return;
    }
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      onValueChange(parsed);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const trimmed = draft.trim();
    if (!trimmed || trimmed === '.') {
      onValueChange(0);
      setDraft('');
      return;
    }
    let parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      onValueChange(0);
      setDraft('');
      return;
    }
    if (typeof min === 'number' && parsed < min) {
      parsed = min;
    }
    if (typeof max === 'number' && parsed > max) {
      parsed = max;
    }
    onValueChange(parsed);
    setDraft(parsed === 0 ? '' : String(parsed));
  };

  return (
    <input
      id={id}
      name={name}
      type="text"
      inputMode={isDecimalAllowed ? 'decimal' : 'numeric'}
      dir="ltr"
      required={required}
      disabled={disabled}
      readOnly={readOnly}
      autoFocus={autoFocus}
      placeholder={placeholder}
      title={title}
      value={displayedValue}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
};
