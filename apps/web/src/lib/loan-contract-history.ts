import { loanContractStatusHistoryReason, loanContractStatusLabel } from './loan-contract-status-config';

type ContractHistoryItem = {
  action: string;
  beforeState: { status?: string; fileName?: string } | null;
  afterState: { status?: string; reason?: string; fileName?: string } | null;
};

export function loanContractHistorySummary(item: ContractHistoryItem) {
  if (item.action === 'STATUS_CHANGED') {
    const from = item.beforeState?.status ? loanContractStatusLabel(item.beforeState.status) : 'Tạo mới';
    const to = item.afterState?.status ? loanContractStatusLabel(item.afterState.status) : '—';
    const reason = item.afterState?.status && item.afterState.reason
      ? loanContractStatusHistoryReason(item.afterState.status, item.afterState.reason)
      : item.afterState?.reason;
    return `Trạng thái: ${from} → ${to}${reason ? ` · ${reason}` : ''}`;
  }
  if (item.action === 'DOCUMENT_UPLOADED') return `Đã thêm tài liệu: ${item.afterState?.fileName ?? 'Tài liệu'}`;
  if (item.action === 'DOCUMENT_REPLACED') return `Đã cập nhật tài liệu: ${item.beforeState?.fileName ?? 'Tài liệu'} → ${item.afterState?.fileName ?? 'Tài liệu mới'}`;
  if (item.action === 'DOCUMENT_SOFT_DELETED') return `Đã xóa mềm tài liệu: ${item.beforeState?.fileName ?? 'Tài liệu'}`;
  return 'Đã cập nhật thông tin hợp đồng.';
}
