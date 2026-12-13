import { Ban, CircleCheck, CircleEllipsis, CircleX, UserRound } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  loanContractStatusConfig,
  loanContractStatusLabel,
} from './loan-contract-status-config';

export const loanContractStatusOptions = [
  ['ALL', 'Tất cả trạng thái'],
  ...Object.entries(loanContractStatusConfig).map(([status, config]) => [status, config.label] as const),
] as const;

export function loanContractStatusBadgeClass(status: string) {
  const tone = loanContractStatusConfig[status as keyof typeof loanContractStatusConfig]?.tone;
  if (tone === 'warning') return 'border-amber-200 bg-amber-50 text-amber-900';
  if (tone === 'danger') return 'border-red-200 bg-red-50 text-red-800';
  if (tone === 'success') return 'border-emerald-200 bg-emerald-50 text-emerald-900';
  if (tone === 'neutral') return 'border-slate-200 bg-slate-100 text-slate-700';
  return 'border-slate-200 bg-slate-100 text-slate-800';
}

function LoanContractStatusIcon({ status }: { status: string }) {
  const icon = loanContractStatusConfig[status as keyof typeof loanContractStatusConfig]?.icon;
  const className = 'size-3.5';
  if (icon === 'pending') return <CircleEllipsis aria-hidden="true" className={className} />;
  if (icon === 'success') return <CircleCheck aria-hidden="true" className={className} />;
  if (icon === 'customer') return <UserRound aria-hidden="true" className={className} />;
  if (icon === 'error') return <CircleX aria-hidden="true" className={className} />;
  if (icon === 'cancelled') return <Ban aria-hidden="true" className={className} />;
  return <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />;
}

export function LoanContractStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={loanContractStatusBadgeClass(status)}>
      <LoanContractStatusIcon status={status} />
      {loanContractStatusLabel(status)}
    </Badge>
  );
}
