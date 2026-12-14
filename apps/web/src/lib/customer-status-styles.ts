export const customerStatusColorOptions = [
  { value: 'blue', label: 'Xanh dương', hex: '#0EA5E9', className: 'border-sky-200 bg-sky-50 text-sky-800' },
  { value: 'cyan', label: 'Xanh ngọc', hex: '#06B6D4', className: 'border-cyan-200 bg-cyan-50 text-cyan-800' },
  { value: 'green', label: 'Xanh lá', hex: '#10B981', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  { value: 'amber', label: 'Hổ phách', hex: '#F59E0B', className: 'border-amber-200 bg-amber-50 text-amber-900' },
  { value: 'violet', label: 'Tím', hex: '#8B5CF6', className: 'border-violet-200 bg-violet-50 text-violet-800' },
  { value: 'gray', label: 'Xám', hex: '#64748B', className: 'border-slate-300 bg-slate-100 text-slate-700' },
] as const;

export const customerStatusColorSwatches = [
  '#F43F5E',
  '#F59E0B',
  '#10B981',
  '#0EA5E9',
  '#8B5CF6',
  '#EC4899',
  '#64748B',
  '#18181B',
] as const;

const isHexColor = (color: string) => /^#[\da-f]{6}$/i.test(color);

export function customerStatusColorHex(color: string) {
  if (isHexColor(color)) return color.toUpperCase();
  return customerStatusColorOptions.find((option) => option.value === color)?.hex ?? '#64748B';
}

export function customerStatusColorClass(color: string) {
  return customerStatusColorOptions.find((option) => option.value === color)?.className
    ?? customerStatusColorOptions[customerStatusColorOptions.length - 1].className;
}

export function customerStatusColorStyle(color: string) {
  if (!isHexColor(color)) return undefined;
  return {
    color: `color-mix(in srgb, ${color} 45%, black)`,
    backgroundColor: `color-mix(in srgb, ${color} 12%, white)`,
    borderColor: `color-mix(in srgb, ${color} 35%, white)`,
  };
}
