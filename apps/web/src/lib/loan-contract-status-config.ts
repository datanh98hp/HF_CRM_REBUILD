export const loanContractStatusConfig = {
  PENDING_REVIEW: {
    label: 'Chờ duyệt',
    tone: 'warning',
    icon: 'pending',
    historyReasonLabels: {
      'Contract created; pending branch manager review': 'Hợp đồng được tạo mới và chuyển sang chờ duyệt.',
      'Tạo hợp đồng mới, chuyển sang trạng thái chờ duyệt.': 'Hợp đồng được tạo mới và chuyển sang chờ duyệt.',
      'External import; pending branch manager review': 'Hợp đồng được tiếp nhận từ hệ thống ngoài và chuyển sang chờ duyệt.',
      'Tiếp nhận từ hệ thống ngoài, chuyển sang trạng thái chờ duyệt.': 'Hợp đồng được tiếp nhận từ hệ thống ngoài và chuyển sang chờ duyệt.',
    },
  },
  APPROVED: {
    label: 'Đã duyệt',
    tone: 'neutral',
    icon: 'success',
    historyReasonLabels: {
      'Branch manager approved contract': '',
      'Hợp đồng đã được duyệt.': '',
    },
  },
  REJECTED: {
    label: 'Từ chối',
    tone: 'danger',
    icon: 'error',
    historyReasonLabels: {},
  },
  AWAITING_CUSTOMER_CONFIRMATION: {
    label: 'Chờ quản lý hoàn tất',
    tone: 'warning',
    icon: 'customer',
    historyReasonLabels: {},
  },
  COMPLETED: {
    label: 'Hoàn tất',
    tone: 'success',
    icon: 'success',
    historyReasonLabels: {},
  },
  CANCELLED: {
    label: 'Đã hủy',
    tone: 'danger',
    icon: 'cancelled',
    historyReasonLabels: {},
  },
} as const;

export type LoanContractStatusCode = keyof typeof loanContractStatusConfig;

export function loanContractStatusLabel(status: string) {
  return loanContractStatusConfig[status as LoanContractStatusCode]?.label ?? status;
}

export function loanContractStatusHistoryReason(status: string, reason: string) {
  const reasonLabels = loanContractStatusConfig[status as LoanContractStatusCode]?.historyReasonLabels;
  return reasonLabels && reason in reasonLabels
    ? reasonLabels[reason as keyof typeof reasonLabels]
    : reason;
}
