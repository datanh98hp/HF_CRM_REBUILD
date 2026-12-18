export const loanPaymentMethods = [
  { value: 'MONTHLY_INTEREST_PRINCIPAL_END', label: 'Trả lãi hàng tháng + gốc cuối kỳ' },
  { value: 'PRINCIPAL_AND_INTEREST', label: 'Lãi + gốc' },
  { value: 'PRINCIPAL_GRACE', label: 'Ân hạn gốc (BĐS / Hoàn vốn BĐS)' },
] as const;

export function supportsPrincipalGrace(loanType: string | null | undefined) {
  const normalized = (loanType ?? '').replace(/[đĐ]/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('vi-VN');
  return normalized.includes('bat dong san')
    || /\bbds\b/.test(normalized)
    || normalized.includes('hoan von');
}

export function loanPaymentMethodLabel(value: string | null | undefined, graceMonths?: number | null) {
  const method = loanPaymentMethods.find((item) => item.value === value);
  if (!method) return '—';
  return value === 'PRINCIPAL_GRACE' && graceMonths ? `${method.label} · ${graceMonths} tháng` : method.label;
}
