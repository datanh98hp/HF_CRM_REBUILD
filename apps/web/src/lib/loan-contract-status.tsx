import { Ban, CircleCheck, CircleEllipsis, CircleX, UserRound } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export const loanContractStatusLabels: Record<string, string> = {
  PENDING_REVIEW: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  AWAITING_CUSTOMER_CONFIRMATION: 'Chờ quản lý hoàn tất',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};

export const loanContractStatusOptions = [
  ['ALL', 'Tất cả trạng thái'],
  ['PENDING_REVIEW', 'Chờ duyệt'],
  ['APPROVED', 'Đã duyệt'],
  ['AWAITING_CUSTOMER_CONFIRMATION', 'Chờ quản lý hoàn tất'],
  ['COMPLETED', 'Hoàn tất'],
  ['REJECTED', 'Từ chối'],
  ['CANCELLED', 'Đã hủy'],
] as const;

export function loanContractStatusLabel(status: string) {
  return loanContractStatusLabels[status] ?? status;
}

export function loanContractStatusBadgeClass(status: string) {
  if (status === 'PENDING_REVIEW' || status === 'AWAITING_CUSTOMER_CONFIRMATION') {
    return 'border-amber-200 bg-amber-50 text-amber-900';
  }
  if (status === 'REJECTED' || status === 'CANCELLED') {
    return 'border-red-200 bg-red-50 text-red-800';
  }
  if (status === 'COMPLETED') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-900';
  }
  if (status === 'APPROVED') {
    return 'border-slate-200 bg-slate-100 text-slate-700';
  }
  return 'border-slate-200 bg-slate-100 text-slate-800';
}

function LoanContractStatusIcon({ status }: { status: string }) {
  const className = 'size-3.5';
  if (status === 'PENDING_REVIEW') return <CircleEllipsis aria-hidden="true" className={className} />;
  if (status === 'APPROVED' || status === 'COMPLETED') return <CircleCheck aria-hidden="true" className={className} />;
  if (status === 'AWAITING_CUSTOMER_CONFIRMATION') return <UserRound aria-hidden="true" className={className} />;
  if (status === 'REJECTED') return <CircleX aria-hidden="true" className={className} />;
  if (status === 'CANCELLED') return <Ban aria-hidden="true" className={className} />;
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
