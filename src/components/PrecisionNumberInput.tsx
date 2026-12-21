import React, { useEffect, useState } from 'react';

interface PrecisionNumberInputProps {
  value: number;
  decimals?: number;
  step?: number;
  min?: number;
  max?: number;
  ariaLabel?: string;
  className?: string;
  onChange: (nextVal: number) => void;
}

export const PrecisionNumberInput: React.FC<PrecisionNumberInputProps> = ({
  value,
  decimals = 3,
  step = 0.001,
  min,
  max,
  ariaLabel,
  className = '',
  onChange,
}) => {
  const formatVal = (v: number) => (Number.isFinite(v) ? v : 0).toFixed(decimals);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatVal(value));

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
  }, [value, focused, decimals]);

  const clampVal = (v: number) => {
    let next = v;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return Number(next.toFixed(decimals));
  };

  return (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      min={min}
      max={max}
      aria-label={ariaLabel}
      value={focused ? draft : formatVal(value)}
      onFocus={(e) => {
        setFocused(true);
        setDraft(formatVal(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return;
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed)) {
          onChange(clampVal(parsed));
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseFloat(draft);
        if (Number.isFinite(parsed)) {
          const clamped = clampVal(parsed);
          onChange(clamped);
          setDraft(formatVal(clamped));
        } else {
          setDraft(formatVal(value));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={`select-text ${className}`}
    />
  );
};
