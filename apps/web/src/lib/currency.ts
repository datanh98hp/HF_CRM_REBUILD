function normalizeDecimal(value: string | number) {
  const raw = String(value).trim();
  if (!raw) return null;

  const normalized = raw.replace(/\s/g, '').replace(',', '.');
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) return null;

  const sign = match[1] === '-' ? '-' : '';
  const whole = match[2].replace(/^0+(?=\d)/, '');
  const fraction = (match[3] ?? '').replace(/0+$/, '');
  return { sign, whole, fraction };
}

export function formatVndAmount(value: string | number | null | undefined, withSuffix = false) {
  if (value === null || value === undefined || value === '') return '—';

  const decimal = normalizeDecimal(value);
  if (!decimal) return String(value);

  const groupedWhole = BigInt(decimal.whole || '0').toLocaleString('vi-VN');
  const formatted = `${decimal.sign}${groupedWhole}${decimal.fraction ? `,${decimal.fraction}` : ''}`;
  return withSuffix ? `${formatted} ₫` : formatted;
}
