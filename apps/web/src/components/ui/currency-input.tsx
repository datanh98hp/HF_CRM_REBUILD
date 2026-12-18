'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';

type CurrencyInputProps = Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onValueChange: (value: string) => void;
};

function normalizeCurrencyInput(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits.replace(/^0+(?=\d)/, '');
}

function formatCurrencyInput(value: string) {
  if (!value) return '';
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function CurrencyInput({ value, onValueChange, onFocus, onBlur, ...props }: CurrencyInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatCurrencyInput(value));

  useEffect(() => {
    if (!focused) setDraft(formatCurrencyInput(value));
  }, [focused, value]);

  return <Input
    {...props}
    type="text"
    inputMode="numeric"
    value={draft}
    onFocus={(event) => {
      setFocused(true);
      onFocus?.(event);
    }}
    onBlur={(event) => {
      setFocused(false);
      setDraft(formatCurrencyInput(value));
      onBlur?.(event);
    }}
    onChange={(event) => {
      const nextValue = normalizeCurrencyInput(event.target.value);
      setDraft(formatCurrencyInput(nextValue));
      onValueChange(nextValue);
    }}
  />;
}
