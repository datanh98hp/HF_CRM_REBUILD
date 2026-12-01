export const customerStatusColorOptions = [
  { value: 'blue', label: 'Xanh dương', className: 'border-sky-200 bg-sky-50 text-sky-800' },
  { value: 'cyan', label: 'Xanh ngọc', className: 'border-cyan-200 bg-cyan-50 text-cyan-800' },
  { value: 'green', label: 'Xanh lá', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  { value: 'amber', label: 'Hổ phách', className: 'border-amber-200 bg-amber-50 text-amber-900' },
  { value: 'violet', label: 'Tím', className: 'border-violet-200 bg-violet-50 text-violet-800' },
  { value: 'gray', label: 'Xám', className: 'border-slate-300 bg-slate-100 text-slate-700' },
] as const;

export function customerStatusColorClass(color: string) {
  return customerStatusColorOptions.find((option) => option.value === color)?.className
    ?? customerStatusColorOptions[customerStatusColorOptions.length - 1].className;
}
