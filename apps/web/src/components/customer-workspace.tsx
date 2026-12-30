'use client';

import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Combobox } from '@/components/ui/combobox';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Download, FileText, History, Phone, Plus, Trash2, Upload, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { AccordionItem } from '@/components/ui/accordion';
import { Toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ExpandableText } from '@/components/expandable-text';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { downloadFile } from '@/lib/crm-api';
import { useApiMutationVersion } from '@/hooks/use-api-mutation-version';
import { customerStatusColorClass, customerStatusColorHex, customerStatusColorStyle } from '@/lib/customer-status-styles';
import { loanContractHistorySummary } from '@/lib/loan-contract-history';
import { loanContractStatusLabel } from '@/lib/loan-contract-status-config';
import { LoanContractStatusBadge } from '@/lib/loan-contract-status';
import { formatVndAmount } from '@/lib/currency';
import { loanTypeOptions } from '@/lib/loan-type-options';
import { loanPaymentMethods, loanPaymentMethodLabel, supportsPrincipalGrace } from '@/lib/loan-payment-method';
import { useCrmSession } from '@/components/crm-session';

type Request = <T>(path: string, options?: RequestInit, accessToken?: string) => Promise<T>;

function phoneToTelUri(phone: string): string | null {
  const normalizedPhone = phone.trim().replace(/[\s().-]/g, '');
  return /^\+?\d{8,15}$/.test(normalizedPhone) ? `tel:${normalizedPhone}` : null;
}

type Customer = {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  dateOfBirth: string | null;
  cccd?: string | null;
  address?: string | null;
  placeOfOrigin?: string | null;
  sex?: 'Nam' | 'Nữ' | 'Khác' | null;
  placeOfIssue?: string | null;
  provenance: string;
  verificationStatus: string;
  status: string;
  visitedStatuses?: string[];
  branchId: string;
  contractCount: number;
  branchName?: string;
  primaryAdviserId: string | null;
  primaryAssignedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};
type CustomerStatusDefinition = {
  code: string;
  name: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
  customerCount: number;
  historyCount: number;
  usageCount: number;
};
type CustomerStatusTransition = { fromCode: string; toCode: string; requiresReason: boolean; isDisplayOnly?: boolean };
type CustomerStatusWorkflow = { isEnforced: boolean; transitions: CustomerStatusTransition[] };

const statusGraphCardHeight = 52;
const MASKED_CUSTOMER_PHONE = '0xxxxxxxxx';

type StatusGraphPoint = { x: number; y: number };

function layoutCustomerStatusGraph(
  nodes: CustomerStatusDefinition[],
  transitions: CustomerStatusTransition[],
  viewportWidth: number,
) {
  const viewport = Math.max(280, Math.min(960, viewportWidth));
  const cardWidth = Math.min(168, viewport - 24);
  const byCode = new Map(nodes.map((node) => [node.code, node]));
  const rank = new Map(nodes.map((node) => [node.code, 0]));
  const indegree = new Map(nodes.map((node) => [node.code, 0]));
  for (const transition of transitions) {
    if (byCode.has(transition.fromCode) && byCode.has(transition.toCode)) {
      indegree.set(transition.toCode, (indegree.get(transition.toCode) ?? 0) + 1);
    }
  }
  const outgoing = new Map<string, string[]>();
  for (const transition of transitions) {
    if (!byCode.has(transition.fromCode) || !byCode.has(transition.toCode)) continue;
    outgoing.set(transition.fromCode, [...(outgoing.get(transition.fromCode) ?? []), transition.toCode]);
  }
  const queue = nodes.filter((node) => indegree.get(node.code) === 0).map((node) => node.code);
  let processed = 0;
  while (queue.length) {
    const code = queue.shift()!;
    processed += 1;
    for (const target of outgoing.get(code) ?? []) {
      rank.set(target, Math.max(rank.get(target) ?? 0, (rank.get(code) ?? 0) + 1));
      const remaining = (indegree.get(target) ?? 1) - 1;
      indegree.set(target, remaining);
      if (remaining === 0) queue.push(target);
    }
  }
  if (processed < nodes.length) {
    nodes.forEach((node, index) => rank.set(node.code, index));
  }

  const maxRank = Math.max(0, ...rank.values());
  const columnGap = 32;
  const rankGroups = new Map<number, CustomerStatusDefinition[]>();
  for (const node of nodes) {
    const nodeRank = rank.get(node.code) ?? 0;
    rankGroups.set(nodeRank, [...(rankGroups.get(nodeRank) ?? []), node]);
  }
  const originalOrder = new Map(nodes.map((node, index) => [node.code, index]));
  const orderByRank = () => new Map([...rankGroups].map(([nodeRank, group]) => [
    nodeRank,
    new Map(group.map((node, index) => [node.code, index])),
  ]));
  for (let pass = 0; pass < 3; pass += 1) {
    const currentOrder = orderByRank();
    for (let nodeRank = 1; nodeRank <= maxRank; nodeRank += 1) {
      const group = rankGroups.get(nodeRank);
      if (!group) continue;
      const barycenter = (node: CustomerStatusDefinition) => {
        const parents = transitions
          .filter((transition) => transition.toCode === node.code && (rank.get(transition.fromCode) ?? 0) < nodeRank)
          .map((transition) => currentOrder.get(rank.get(transition.fromCode) ?? 0)?.get(transition.fromCode))
          .filter((index): index is number => index !== undefined);
        return parents.length ? parents.reduce((sum, index) => sum + index, 0) / parents.length : (originalOrder.get(node.code) ?? 0);
      };
      group.sort((left, right) => barycenter(left) - barycenter(right)
        || (originalOrder.get(left.code) ?? 0) - (originalOrder.get(right.code) ?? 0));
    }
  }
  const columns = Math.max(1, ...[...rankGroups.values()].map((group) => group.length));
  const width = Math.max(viewport, columns * cardWidth + Math.max(0, columns - 1) * columnGap + 24);
  const positions = new Map<string, StatusGraphPoint>();
  const rowOffsets: number[] = [];
  let nextRowY = 28;
  for (let layer = 0; layer <= maxRank; layer += 1) {
    rowOffsets[layer] = nextRowY;
    nextRowY += 120;
  }
  for (const [nodeRank, group] of rankGroups) {
    group.forEach((node, lane) => {
      const column = lane;
      const rowWidth = group.length * cardWidth + Math.max(0, group.length - 1) * columnGap;
      const rowStartX = (width - rowWidth) / 2;
      positions.set(node.code, {
        x: rowStartX + cardWidth / 2 + column * (cardWidth + columnGap),
        y: rowOffsets[nodeRank] + 26,
      });
    });
  }
  return { width, height: Math.max(120, nextRowY - 70), cardWidth, columns, positions, ranks: rank };
}

function statusGraphEdge(
  from: StatusGraphPoint,
  to: StatusGraphPoint,
  cardWidth: number,
  branchIndex: number,
  branchCount: number,
  targetBranchIndex: number,
  targetBranchCount: number,
  graphWidth: number,
) {
  const branchSpacing = branchCount > 1
    ? Math.min(14, (statusGraphCardHeight - 16) / (branchCount - 1))
    : 0;
  const branchOffset = (branchIndex - (branchCount - 1) / 2) * branchSpacing;
  const targetBranchSpacing = targetBranchCount > 1
    ? Math.min(14, (statusGraphCardHeight - 16) / (targetBranchCount - 1))
    : 0;
  const targetBranchOffset = (targetBranchIndex - (targetBranchCount - 1) / 2) * targetBranchSpacing;
  const arrowClearance = 2;
  if (to.y > from.y) {
    const start = { x: from.x + branchOffset, y: from.y + statusGraphCardHeight / 2 };
    const end = { x: to.x + targetBranchOffset, y: to.y - statusGraphCardHeight / 2 - arrowClearance };
    const channelY = (start.y + end.y) / 2;
    return {
      d: `M ${start.x} ${start.y} V ${channelY} H ${end.x} V ${end.y}`,
    };
  }
  const start = { x: from.x - cardWidth / 2, y: from.y + branchOffset };
  const end = { x: to.x - cardWidth / 2 - arrowClearance, y: to.y + targetBranchOffset };
  const channelX = Math.max(4, Math.min(graphWidth - 4, 8 + (branchIndex + targetBranchIndex) * 10));
  return {
    d: `M ${start.x} ${start.y} H ${channelX} V ${end.y} H ${end.x}`,
  };
}

type CustomerStatusHistoryItem = {
  id: string;
  fromStatus: string;
  toStatus: string;
  reason: string;
  changedAt: string;
  changedBy: string | null;
};
type CustomerStatusHistoryPage = { items: CustomerStatusHistoryItem[]; nextCursor: string | null };
type LoanRequest = {
  id: string;
  customerId: string;
  productId: string | null;
  requestedAmount: string | null;
  requestedTermMonths: number | null;
  topic: string;
  notes: string | null;
  status: string;
  source?: string;
  createdAt: string;
};
type LoanRequestPage = { items: LoanRequest[] };
type Contract = {
  id: string;
  customerId: string;
  version: number;
  contractNumber: string;
  contractType: string;
  notes: string | null;
  customFields?: Array<{ name: string; value: string }>;
  packageName: string;
  packageCode: string | null;
  packageVersion: string | null;
  loanType: string | null;
  termMonths: number | null;
  paymentMethod: string | null;
  principalGraceMonths: number | null;
  loanAmount: string | null;
  annualInterestRate: string | null;
  interestAmount: string | null;
  monthlyPayment: string | null;
  loanProduct: {
    code: string | null;
    name: string | null;
    loanType: string | null;
    source: string | null;
    description: string | null;
    minAmount: string | null;
    maxAmount: string | null;
    minTermMonths: number | null;
    maxTermMonths: number | null;
    annualInterestRate: string | null;
  } | null;
  status: string;
  approvedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

function contractTypeLabel(type: string | null | undefined) {
  if (!type || type === 'UNCLASSIFIED') return 'Chưa phân loại';
  if (type === 'UNSECURED') return 'Tín chấp';
  if (type === 'MORTGAGE') return 'Thế chấp';
  return type;
}

function ContractTypeBadge({ type }: { type: string | null | undefined }) {
  const colorClass = type === 'UNSECURED'
    ? 'border-blue-300 bg-blue-50 text-blue-800'
    : type === 'MORTGAGE'
      ? 'border-amber-300 bg-amber-50 text-amber-800'
      : 'border-slate-300 bg-slate-100 text-slate-700';
  return <Badge variant="outline" className={colorClass}>{contractTypeLabel(type)}</Badge>;
}
type ContractDocument = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: { displayName: string; username: string } | null;
  downloadPath: string;
};
type ContractHistoryItem = {
  id: string;
  action: string;
  beforeState: { status?: string; fileName?: string } | null;
  afterState: { status?: string; reason?: string; fileName?: string } | null;
  changedBy: { displayName: string; username: string | null } | null;
  createdAt: string;
};
type LoanProductOption = { id: string; code: string; name: string; loanType: string; status: string; minAmount: string | null; maxAmount: string | null; minTermMonths: number; maxTermMonths: number };
type LoanCalculation = { productId: string; formulaVersion: number; inputs: Record<string, string>; outputs: { interestAmount: string; monthlyPayment: string; totalRepayment: string } };
type FormulaInputDefinition = { key: string; label: string; min: string; max: string; defaultValue: string };
type Assignment = {
  id: string;
  adviserId: string;
  assignedAt: string;
  endedAt: string | null;
  isPrimary: boolean;
  adviser: { id: string; username: string; displayName: string };
};
type DuplicateCandidate = {
  id: string;
  status: string;
  matchReasons: string[];
  resolutionReason: string | null;
  candidateCustomer: {
    id: string;
    fullName: string;
    phone: string;
    email: string | null;
    dateOfBirth: string | null;
    branchId: string;
  };
};
type BranchOption = { id: string; code: string; name: string; parentId: string | null; status: string };
type AdviserOption = {
  id: string;
  displayName: string;
  username: string;
  status: string;
  roleGrants: { role: { key: string }; branch: { id: string } | null }[];
};
type Props = {
  accessToken: string;
  request: Request;
  targetCustomerId?: string | null;
  canManageCustomers: boolean;
  canDeleteCustomers: boolean;
  canChangeCustomerBranch: boolean;
  canAssignCustomers: boolean;
  canReviewDuplicates: boolean;
  canReadUsers: boolean;
  canReadBranches: boolean;
  canViewCustomerBranch: boolean;
  canManageRequests: boolean;
  canManageContracts: boolean;
  canManageContractDocuments: boolean;
  canReviewContracts: boolean;
  canReadLoanProducts: boolean;
};

const CUSTOMER_PAGE_SIZES = [5, 10, 20, 50, 100];
const MAX_BULK_ASSIGNMENT_CUSTOMERS = 100;
const statusLabels: Record<string, string> = {
  NEW: 'Mới',
  CONTACTED: 'Đã liên hệ',
  QUALIFIED: 'Đủ điều kiện',
  IN_PROGRESS: 'Đang xử lý',
  CONVERTED: 'Đã có khoản vay chuyển đổi',
  CLOSED: 'Đã đóng',
  OPEN: 'Đang mở',
  PENDING_REVIEW: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  AWAITING_CUSTOMER_CONFIRMATION: 'Chờ hoàn tất',
  COMPLETED: 'Hoàn tất',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
  CONFIRMED_DUPLICATE: 'Đã xác nhận trùng',
  NOT_DUPLICATE: 'Không trùng',
};
function customerStatusBadgeClass(status: string, definitions: CustomerStatusDefinition[]) {
  return customerStatusColorClass(definitions.find((definition) => definition.code === status)?.color ?? 'gray');
}
function customerStatusBadgeStyle(status: string, definitions: CustomerStatusDefinition[]) {
  return customerStatusColorStyle(definitions.find((definition) => definition.code === status)?.color ?? 'gray');
}
const matchReasonLabels: Record<string, string> = {
  PHONE: 'Trùng số điện thoại',
  EMAIL: 'Trùng email',
  NAME: 'Tương đồng họ tên',
  NAME_AND_DATE_OF_BIRTH: 'Trùng họ tên và ngày sinh',
};
const contractDocumentAccept = '.docx,.pdf,.png,.jpg,.jpeg';
const contractDocumentMaxBytes = 25 * 1024 * 1024;

function label(value: string) {
  return statusLabels[value] ?? loanContractStatusLabel(value);
}

function customerStatusName(value: string, definitions: CustomerStatusDefinition[]) {
  return definitions.find((definition) => definition.code === value)?.name ?? label(value);
}

function formatMoney(value: string) {
  return formatVndAmount(value);
}

function formatLoanAmountBounds(minAmount: string | null, maxAmount: string | null) {
  if (minAmount && maxAmount) return `${formatMoney(minAmount)}–${formatMoney(maxAmount)} ₫`;
  if (minAmount) return `Từ ${formatMoney(minAmount)} ₫`;
  if (maxAmount) return `Đến ${formatMoney(maxAmount)} ₫`;
  return 'Không giới hạn theo số tiền';
}

function compareLoanAmounts(left: string, right: string) {
  const [leftWhole, leftFraction = ''] = left.split('.');
  const [rightWhole, rightFraction = ''] = right.split('.');
  const normalizedLeftWhole = leftWhole.replace(/^0+(?=\d)/, '');
  const normalizedRightWhole = rightWhole.replace(/^0+(?=\d)/, '');
  if (normalizedLeftWhole.length !== normalizedRightWhole.length) {
    return normalizedLeftWhole.length < normalizedRightWhole.length ? -1 : 1;
  }
  if (normalizedLeftWhole !== normalizedRightWhole) {
    return normalizedLeftWhole < normalizedRightWhole ? -1 : 1;
  }
  const normalizedLeftFraction = leftFraction.padEnd(2, '0');
  const normalizedRightFraction = rightFraction.padEnd(2, '0');
  if (normalizedLeftFraction === normalizedRightFraction) return 0;
  return normalizedLeftFraction < normalizedRightFraction ? -1 : 1;
}

function loanAmountError(value: string, product: LoanProductOption | null) {
  if (!product || !/^\d+(?:\.\d{1,2})?$/.test(value)) return '';
  if (product.minAmount && compareLoanAmounts(value, product.minAmount) < 0) {
    return `Số tiền thấp hơn mức tối thiểu ${formatMoney(product.minAmount)} ₫.`;
  }
  if (product.maxAmount && compareLoanAmounts(value, product.maxAmount) > 0) {
    return `Số tiền vượt mức tối đa ${formatMoney(product.maxAmount)} ₫.`;
  }
  return '';
}

function loanTermError(value: string, product: LoanProductOption | null) {
  if (!product || !value) return '';
  const months = Number(value);
  if (!Number.isInteger(months)) return 'Kỳ hạn phải là số tháng nguyên.';
  if (months < product.minTermMonths) return `Kỳ hạn tối thiểu là ${product.minTermMonths} tháng.`;
  if (months > product.maxTermMonths) return `Kỳ hạn tối đa là ${product.maxTermMonths} tháng.`;
  return '';
}

function formulaInputError(value: string, variable: FormulaInputDefinition) {
  if (!value) return '';
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return 'Giá trị phải là một số hợp lệ.';
  if (numericValue < Number(variable.min)) return `Giá trị tối thiểu là ${variable.min}.`;
  if (numericValue > Number(variable.max)) return `Giá trị tối đa là ${variable.max}.`;
  return '';
}

function date(value: string | null) {
  return value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(value)) : '—';
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

function generatedContractNumber(productCode?: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const dateCode = ['day', 'month', 'year', 'hour', 'minute'].map((type) => part(type)).join('_');
  return `${productCode || 'CUS'}_HĐ_${dateCode}`;
}

function mergeConsecutiveStatusNotes(entries: CustomerStatusHistoryItem[]) {
  const merged: CustomerStatusHistoryItem[] = [];
  for (const entry of [...entries].reverse()) {
    const previous = merged.at(-1);
    if (entry.fromStatus === entry.toStatus && previous?.toStatus === entry.toStatus) {
      previous.reason = [previous.reason.trimEnd(), entry.reason].filter(Boolean).join('\n');
      previous.changedAt = entry.changedAt;
      previous.changedBy = entry.changedBy;
    } else {
      merged.push({ ...entry });
    }
  }
  return merged.reverse();
}

function formatDateOfBirth(value: string | null) {
  if (!value) return '—';
  const isoDate = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return isoDate ? `${isoDate[3]}/${isoDate[2]}/${isoDate[1]}` : date(value);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function formatContractFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${new Intl.NumberFormat('vi-VN').format(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))} MB`;
}

function ContractDetailsDialog({
  contract,
  customer,
  accessToken,
  request,
  canManageContracts,
  canManageContractDocuments,
  maskCustomerPhone,
  onContractUpdated,
  onClose,
}: {
  contract: Contract | null;
  customer: Customer | null;
  accessToken: string;
  request: Request;
  canManageContracts: boolean;
  canManageContractDocuments: boolean;
  maskCustomerPhone: boolean;
  onContractUpdated: (contract: Contract) => void;
  onClose: () => void;
}) {
  const apiMutationVersion = useApiMutationVersion(['/loan-contracts']);
  const [documents, setDocuments] = useState<ContractDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState('');
  const [history, setHistory] = useState<ContractHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [downloadingDocumentId, setDownloadingDocumentId] = useState('');
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [editContractNumber, setEditContractNumber] = useState('');
  const [editContractType, setEditContractType] = useState('UNCLASSIFIED');
  const [editingContractType, setEditingContractType] = useState(false);
  const [contractTypeDraft, setContractTypeDraft] = useState('UNCLASSIFIED');
  const [savingContractType, setSavingContractType] = useState(false);
  const [contractTypeError, setContractTypeError] = useState('');
  const [editPackageName, setEditPackageName] = useState('');
  const [editLoanType, setEditLoanType] = useState('');
  const [editLoanAmount, setEditLoanAmount] = useState('');
  const [editTermMonths, setEditTermMonths] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState('');
  const [editPrincipalGraceMonths, setEditPrincipalGraceMonths] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCustomFields, setEditCustomFields] = useState<Array<{ name: string; value: string }>>([]);
  const [pendingContractDocument, setPendingContractDocument] = useState<File | null>(null);
  const [uploadingContractDocument, setUploadingContractDocument] = useState(false);
  const [contractDocumentUploadError, setContractDocumentUploadError] = useState('');
  const [replacingContractDocumentId, setReplacingContractDocumentId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ContractDocument | null>(null);
  const [deletingContractDocumentId, setDeletingContractDocumentId] = useState('');
  const editInputClass = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:border-teal-700 focus-visible:ring-3 focus-visible:ring-teal-700/20';
  const isEditable = canManageContracts && (contract?.status === 'PENDING_REVIEW' || contract?.status === 'REJECTED');
  const canUploadContractDocuments = canManageContracts || canManageContractDocuments;
  const isCatalogContract = Boolean(contract?.loanProduct);

  useEffect(() => {
    if (!contract) return;
    let active = true;
    setEditing(false);
    setPendingContractDocument(null);
    setContractDocumentUploadError('');
    setDeleteTarget(null);
    setDocuments([]);
    setDocumentsLoading(true);
    setDocumentsError('');
    setHistory([]);
    setHistoryLoading(true);
    setHistoryError('');

    void request<ContractDocument[]>(`/loan-contracts/${contract.id}/documents`, {}, accessToken)
      .then((result) => {
        if (active) setDocuments(result);
      })
      .catch((error: unknown) => {
        if (active) setDocumentsError(errorMessage(error, 'Không thể tải tài liệu hợp đồng.'));
      })
      .finally(() => {
        if (active) setDocumentsLoading(false);
      });

    void request<{ items: ContractHistoryItem[] }>(`/loan-contracts/${contract.id}/history`, {}, accessToken)
      .then((result) => {
        if (active) setHistory(result.items);
      })
      .catch((error: unknown) => {
        if (active) setHistoryError(errorMessage(error, 'Không thể tải lịch sử hợp đồng.'));
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, apiMutationVersion, contract, request]);

  async function downloadContractDocument(document: ContractDocument) {
    setDownloadingDocumentId(document.id);
    setDocumentsError('');
    try {
      const file = await downloadFile(document.downloadPath, accessToken);
      const url = URL.createObjectURL(file);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = document.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setDocumentsError(errorMessage(error, 'Không thể tải tài liệu xuống.'));
    } finally {
      setDownloadingDocumentId('');
    }
  }

  async function uploadContractDocument() {
    if (!contract || !pendingContractDocument) return;
    if (pendingContractDocument.size === 0) {
      setContractDocumentUploadError('Tệp tải lên đang trống.');
      return;
    }
    if (pendingContractDocument.size > contractDocumentMaxBytes) {
      setContractDocumentUploadError('Tệp không được vượt quá 25 MB.');
      return;
    }

    setUploadingContractDocument(true);
    setContractDocumentUploadError('');
    const formData = new FormData();
    formData.append('file', pendingContractDocument);
    try {
      const uploaded = await request<ContractDocument>(`/loan-contracts/${contract.id}/documents`, {
        method: 'POST',
        body: formData,
      }, accessToken);
      setDocuments((current) => [uploaded, ...current.filter((item) => item.id !== uploaded.id)]);
      setPendingContractDocument(null);
      void request<{ items: ContractHistoryItem[] }>(`/loan-contracts/${contract.id}/history`, {}, accessToken)
        .then((result) => setHistory(result.items))
        .catch((error: unknown) => setHistoryError(errorMessage(error, 'Không thể tải lịch sử hợp đồng.')));
    } catch (error) {
      setContractDocumentUploadError(errorMessage(error, 'Không thể tải tài liệu lên.'));
    } finally {
      setUploadingContractDocument(false);
    }
  }

  async function deleteContractDocument() {
    if (!contract || !deleteTarget || !canManageContractDocuments) return;
    setDeletingContractDocumentId(deleteTarget.id);
    setDocumentsError('');
    try {
      await request(`/loan-contracts/${contract.id}/documents/${deleteTarget.id}`, {
        method: 'DELETE',
      }, accessToken);
      setDocuments((current) => current.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      void request<{ items: ContractHistoryItem[] }>(`/loan-contracts/${contract.id}/history`, {}, accessToken)
        .then((result) => setHistory(result.items))
        .catch((error: unknown) => setHistoryError(errorMessage(error, 'Không thể tải lịch sử hợp đồng.')));
    } catch (error) {
      setDocumentsError(errorMessage(error, 'Không thể xóa tài liệu hợp đồng.'));
    } finally {
      setDeletingContractDocumentId('');
    }
  }

  async function replaceContractDocument(document: ContractDocument, file: File) {
    if (!contract) return;
    if (file.size === 0) {
      setDocumentsError('Tệp tải lên đang trống.');
      return;
    }
    if (file.size > contractDocumentMaxBytes) {
      setDocumentsError('Tệp không được vượt quá 25 MB.');
      return;
    }

    setReplacingContractDocumentId(document.id);
    setDocumentsError('');
    const formData = new FormData();
    formData.append('file', file);
    try {
      const replacement = await request<ContractDocument>(
        `/loan-contracts/${contract.id}/documents/${document.id}`,
        { method: 'PUT', body: formData },
        accessToken,
      );
      setDocuments((current) => [
        replacement,
        ...current.filter((item) => item.id !== document.id && item.id !== replacement.id),
      ]);
      void request<{ items: ContractHistoryItem[] }>(`/loan-contracts/${contract.id}/history`, {}, accessToken)
        .then((result) => setHistory(result.items))
        .catch((error: unknown) => setHistoryError(errorMessage(error, 'Không thể tải lịch sử hợp đồng.')));
    } catch (error) {
      setDocumentsError(errorMessage(error, 'Không thể thay thế tài liệu hợp đồng.'));
    } finally {
      setReplacingContractDocumentId('');
    }
  }

  function startEditing() {
    if (!contract || !isEditable) return;
    setEditContractNumber(contract.contractNumber);
    setEditContractType(contract.contractType ?? 'UNCLASSIFIED');
    setEditPackageName(contract.packageName);
    setEditLoanType(contract.loanType ?? '');
    setEditLoanAmount(contract.loanAmount ?? '');
    setEditTermMonths(contract.termMonths === null ? '' : String(contract.termMonths));
    setEditPaymentMethod(supportsPrincipalGrace(`${contract.loanProduct?.name ?? contract.packageName} ${contract.loanProduct?.loanType ?? contract.loanType ?? ''}`) ? 'PRINCIPAL_GRACE' : contract.paymentMethod ?? '');
    setEditPrincipalGraceMonths(contract.principalGraceMonths ? String(contract.principalGraceMonths) : '');
    setEditNotes(contract.notes ?? '');
    setEditCustomFields((contract.customFields ?? []).map((field) => ({ name: field.name, value: field.value })));
    setEditError('');
    setEditing(true);
  }

  async function saveContractChanges(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contract || !isEditable) return;
    if (!editLoanType.trim()) {
      setEditError('Vui lòng nhập hoặc chọn loại khoản vay.');
      return;
    }
    if (supportsPrincipalGrace(`${editPackageName} ${editLoanType}`) && (!editPrincipalGraceMonths || editPaymentMethod !== 'PRINCIPAL_GRACE')) {
      setEditError('Khoản vay Bất động sản bắt buộc chọn ân hạn gốc 12 hoặc 24 tháng.');
      return;
    }
    const customFieldNames = editCustomFields.map((field) => field.name.trim()).filter(Boolean);
    if (editCustomFields.some((field) => !field.name.trim() && field.value.trim())) {
      setEditError('Vui lòng nhập tên cho từng trường thông tin bổ sung.');
      return;
    }
    if (new Set(customFieldNames.map((name) => name.toLocaleLowerCase('vi-VN'))).size !== customFieldNames.length) {
      setEditError('Tên các trường thông tin bổ sung không được trùng nhau.');
      return;
    }
    setSavingEdit(true);
    setEditError('');
    try {
      const updated = await request<Contract>(`/loan-contracts/${contract.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          version: contract.version,
          contractNumber: isCatalogContract ? undefined : editContractNumber.trim(),
          contractType: editContractType,
          packageName: editPackageName.trim(),
          loanType: editLoanType.trim(),
          loanAmount: editLoanAmount.trim() || null,
          termMonths: editTermMonths ? Number(editTermMonths) : null,
          paymentMethod: editPaymentMethod || null,
          principalGraceMonths: editPaymentMethod === 'PRINCIPAL_GRACE' ? Number(editPrincipalGraceMonths) : null,
          notes: editNotes.trim(),
          customFields: editCustomFields
            .map((field) => ({ name: field.name.trim(), value: field.value.trim() }))
            .filter((field) => field.name),
        }),
      }, accessToken);
      onContractUpdated(updated);
      setEditing(false);
    } catch (error) {
      setEditError(errorMessage(error, 'Không thể cập nhật hợp đồng.'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function saveContractType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contract || !isEditable) return;
    const contractType = contractTypeDraft.trim();
    if (!contractType) {
      setContractTypeError('Vui lòng nhập loại hợp đồng.');
      return;
    }
    setSavingContractType(true);
    setContractTypeError('');
    try {
      const updated = await request<Contract>(`/loan-contracts/${contract.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ version: contract.version, contractType }),
      }, accessToken);
      onContractUpdated(updated);
      setEditingContractType(false);
    } catch (error) {
      setContractTypeError(errorMessage(error, 'Không thể cập nhật loại hợp đồng.'));
    } finally {
      setSavingContractType(false);
    }
  }

  return (
    <>
    <Dialog
      open={Boolean(contract)}
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open && !savingEdit && !uploadingContractDocument && !replacingContractDocumentId && !deletingContractDocumentId) onClose();
      }}
    >
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-3xl" closeLabel="Đóng">
        <DialogHeader className="shrink-0 pr-10">
          <DialogTitle>Chi tiết hợp đồng {contract?.contractNumber}</DialogTitle>
          <DialogDescription>Hồ sơ, tài liệu liên quan và lịch sử thay đổi hợp đồng.</DialogDescription>
        </DialogHeader>
        {contract && (
          <div className="min-h-0 space-y-5 overflow-y-auto pr-2">
            {!editing && <section aria-labelledby="contract-details-heading">
              <div className="flex items-center justify-between gap-3">
                <h3 id="contract-details-heading" className="font-semibold text-slate-900">Thông tin hồ sơ</h3>
                {isEditable && !editing && <Button type="button" variant="outline" onClick={startEditing}>Cập nhật thông tin</Button>}
              </div>
              <dl className="mt-2 grid gap-x-6 sm:grid-cols-2">
                {[
                  ['Khách hàng', customer?.fullName ?? '—'],
                  ['Số điện thoại', customer ? (maskCustomerPhone ? MASKED_CUSTOMER_PHONE : customer.phone) : '—'],
                  ['CCCD', customer?.cccd ?? '—'],
                  ['Trạng thái', label(contract.status)],
                  ['Sản phẩm vay', contract.loanProduct?.name ?? contract.packageName],
                  ['Mã gói vay', contract.loanProduct?.code ?? contract.packageCode ?? '—'],
                  ['Loại khoản vay', contract.loanProduct?.loanType ?? contract.loanType ?? '—'],
                  ['Số tiền vay', contract.loanAmount ? `${formatMoney(contract.loanAmount)} ₫` : '—'],
                  ['Ghi chú', contract.notes || '—'],
                  ['Kỳ hạn', contract.termMonths ? `${contract.termMonths} tháng` : '—'],
                  ['Phương thức thanh toán', loanPaymentMethodLabel(contract.paymentMethod, contract.principalGraceMonths)],
                  ['Lãi suất năm', contract.annualInterestRate
                    ? `${Number(contract.annualInterestRate).toLocaleString('vi-VN')}%`
                    : contract.loanProduct?.annualInterestRate
                      ? `${Number(contract.loanProduct.annualInterestRate).toLocaleString('vi-VN')}%`
                      : '—'],
                  ['Tiền lãi dự kiến', contract.interestAmount ? `${formatMoney(contract.interestAmount)} ₫` : '—'],
                  ['Thanh toán hàng tháng', contract.monthlyPayment ? `${formatMoney(contract.monthlyPayment)} ₫` : '—'],
                  ['Ngày tạo hồ sơ', dateTime(contract.createdAt)],
                  ['Ngày duyệt', contract.approvedAt ? dateTime(contract.approvedAt) : '—'],
                  ['Ngày hoàn tất', contract.completedAt ? dateTime(contract.completedAt) : '—'],
                ].map(([field, value]) => (
                  <div key={field} className="border-b border-slate-100 py-2.5">
                    <dt className="text-xs text-slate-500">{field}</dt>
                    <dd className="mt-1 break-words text-sm font-medium text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
              {(contract.customFields ?? []).length > 0 && (
                <section className="mt-4 rounded-xl border border-teal-200 bg-teal-50/40 p-4" aria-labelledby="contract-custom-fields-heading">
                  <div className="flex items-center justify-between gap-3">
                    <h4 id="contract-custom-fields-heading" className="font-semibold text-slate-900">Thông tin bổ sung</h4>
                    <span className="rounded-full border border-teal-200 bg-white px-2 py-0.5 text-xs font-medium text-teal-700">
                      {(contract.customFields ?? []).length} trường
                    </span>
                  </div>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(contract.customFields ?? []).map((field) => (
                      <div key={field.name} className="rounded-lg border border-teal-100 bg-white px-3 py-2.5">
                        <dt className="text-xs font-medium text-slate-500">{field.name}</dt>
                        <dd className="mt-1 break-words text-sm font-semibold text-slate-900">{field.value || '—'}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
              <div className="mt-3">
                <p className="text-xs text-slate-500">Phân loại hợp đồng</p>
                {editingContractType ? <form onSubmit={saveContractType} className="mt-1 grid max-w-md gap-2">
                  <select autoFocus value={contractTypeDraft} onChange={(event) => setContractTypeDraft(event.target.value)} aria-label="Loại hợp đồng" className={editInputClass}>
                    {[{ code: 'UNCLASSIFIED', name: 'Chưa phân loại' }, { code: 'UNSECURED', name: 'Tín chấp' }, { code: 'MORTGAGE', name: 'Thế chấp' }, ...(contract.contractType && !['UNCLASSIFIED', 'UNSECURED', 'MORTGAGE'].includes(contract.contractType) ? [{ code: contract.contractType, name: contractTypeLabel(contract.contractType) }] : [])].map((type) => <option key={type.code} value={type.code}>{type.name}</option>)}
                  </select>
                  {contractTypeError && <p role="alert" className="text-xs text-red-700">{contractTypeError}</p>}
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={savingContractType || !contractTypeDraft.trim()}>{savingContractType ? 'Đang lưu…' : 'Lưu phân loại'}</Button>
                    <Button type="button" size="sm" variant="outline" disabled={savingContractType} onClick={() => { setEditingContractType(false); setContractTypeError(''); }}>Hủy</Button>
                  </div>
                </form> : <div className="mt-1 flex flex-wrap items-center gap-2">
                  <ContractTypeBadge type={contract.contractType} />
                  {isEditable && <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setContractTypeDraft(contract.contractType || 'UNCLASSIFIED'); setContractTypeError(''); setEditingContractType(true); }}>Thay đổi</Button>}
                </div>}
              </div>
            </section>}

            {editing && (
              <form id="edit-contract-form" onSubmit={saveContractChanges} className="grid gap-3 border-t border-slate-200 pt-4">
                <h3 className="font-semibold text-slate-900">Cập nhật thông tin hợp đồng</h3>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Số hợp đồng
                  <input
                    value={editContractNumber}
                    onChange={(event) => setEditContractNumber(event.target.value)}
                    readOnly={isCatalogContract}
                    required
                    minLength={2}
                    maxLength={120}
                    className={editInputClass}
                  />
                  {isCatalogContract && <span className="font-normal text-slate-500">Số hợp đồng do hệ thống tạo và không thể thay đổi.</span>}
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Phân loại hợp đồng
                  <select value={editContractType} onChange={(event) => setEditContractType(event.target.value)} className={editInputClass}>
                    {[{ code: 'UNCLASSIFIED', name: 'Chưa phân loại' }, { code: 'UNSECURED', name: 'Tín chấp' }, { code: 'MORTGAGE', name: 'Thế chấp' }, ...(contract.contractType && !['UNCLASSIFIED', 'UNSECURED', 'MORTGAGE'].includes(contract.contractType) ? [{ code: contract.contractType, name: contractTypeLabel(contract.contractType) }] : [])].map((type) => <option key={type.code} value={type.code}>{type.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Tên gói vay
                  <input
                    value={editPackageName}
                    onChange={(event) => setEditPackageName(event.target.value)}
                    required
                    minLength={2}
                    maxLength={200}
                    className={editInputClass}
                  />
                </label>
                {isCatalogContract ? (
                  <label className="grid gap-1 text-xs font-medium text-slate-700">
                    Loại khoản vay
                    <input
                      value={editLoanType}
                      onChange={(event) => {
                        const value = event.target.value;
                        setEditLoanType(value);
                        if (supportsPrincipalGrace(`${editPackageName} ${value}`)) setEditPaymentMethod('PRINCIPAL_GRACE');
                        else if (editPaymentMethod === 'PRINCIPAL_GRACE') { setEditPaymentMethod(''); setEditPrincipalGraceMonths(''); }
                      }}
                      required
                      minLength={2}
                      maxLength={120}
                      className={editInputClass}
                    />
                  </label>
                ) : contract.loanType && !loanTypeOptions.some((option) => option === contract.loanType) ? (
                  <label className="grid gap-1 text-xs font-medium text-slate-700">
                    Loại khoản vay
                    <input
                      value={editLoanType}
                      onChange={(event) => {
                        const value = event.target.value;
                        setEditLoanType(value);
                        if (supportsPrincipalGrace(`${editPackageName} ${value}`)) setEditPaymentMethod('PRINCIPAL_GRACE');
                        else if (editPaymentMethod === 'PRINCIPAL_GRACE') { setEditPaymentMethod(''); setEditPrincipalGraceMonths(''); }
                      }}
                      required
                      minLength={2}
                      maxLength={120}
                      className={editInputClass}
                    />
                  </label>
                ) : (
                  <label className="grid gap-1 text-xs font-medium text-slate-700">
                    Loại khoản vay
                    <Select value={editLoanType || undefined} onValueChange={(value) => {
                      if (typeof value === 'string') {
                        setEditLoanType(value);
                        if (supportsPrincipalGrace(`${editPackageName} ${value}`)) setEditPaymentMethod('PRINCIPAL_GRACE');
                        else if (editPaymentMethod === 'PRINCIPAL_GRACE') {
                          setEditPaymentMethod('');
                          setEditPrincipalGraceMonths('');
                        }
                      }
                    }}>
                      <SelectTrigger className="h-10 w-full bg-white"><SelectValue placeholder="Chọn loại khoản vay" /></SelectTrigger>
                      <SelectContent align="start">{loanTypeOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                    </Select>
                  </label>
                )}
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Số tiền vay (₫)
                  <CurrencyInput
                    value={editLoanAmount}
                    onValueChange={setEditLoanAmount}
                    required={isCatalogContract}
                    className={editInputClass}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Kỳ hạn (tháng)
                  <input
                    value={editTermMonths}
                    onChange={(event) => setEditTermMonths(event.target.value)}
                    type="number"
                    min={contract.loanProduct?.minTermMonths ?? 1}
                    max={contract.loanProduct?.maxTermMonths ?? 1200}
                    step="1"
                    required={isCatalogContract}
                    className={editInputClass}
                  />
                </label>
                {supportsPrincipalGrace(`${editPackageName} ${editLoanType}`) ? <div className="grid gap-2 text-xs font-medium text-slate-700">
                  <span>Phương thức thanh toán</span>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800">Ân hạn gốc (BĐS / Hoàn vốn BĐS)</div>
                  <span>Thời gian ân hạn gốc *</span>
                  <div className="flex flex-wrap gap-4">
                    {[12, 24].map((months) => <label key={months} className="inline-flex items-center gap-2 font-normal"><input type="checkbox" checked={editPrincipalGraceMonths === String(months)} onChange={(event) => setEditPrincipalGraceMonths(event.target.checked ? String(months) : '')} />{months} tháng</label>)}
                  </div>
                </div> : <label className="grid gap-1 text-xs font-medium text-slate-700">Phương thức thanh toán
                  <select value={editPaymentMethod} onChange={(event) => setEditPaymentMethod(event.target.value)} className={editInputClass}>
                    <option value="">Chọn phương thức thanh toán</option>
                    {loanPaymentMethods.filter((method) => method.value !== 'PRINCIPAL_GRACE').map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
                  </select>
                </label>}
                <div className="grid gap-2 border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-700">Thông tin bổ sung</p>
                      <p className="mt-0.5 text-xs text-slate-500">Cập nhật tên và giá trị các trường tùy chỉnh.</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={savingEdit || editCustomFields.length >= 20}
                      onClick={() => setEditCustomFields((current) => [...current, { name: '', value: '' }])}
                    >
                      <Plus aria-hidden="true" />
                      Thêm trường
                    </Button>
                  </div>
                  {editCustomFields.map((field, index) => (
                    <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] sm:items-end">
                      <label className="grid gap-1 text-xs font-medium text-slate-700" htmlFor={`edit-contract-custom-name-${index}`}>
                        Tên trường
                        <Input
                          id={`edit-contract-custom-name-${index}`}
                          value={field.name}
                          onChange={(event) => setEditCustomFields((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))}
                          maxLength={100}
                          disabled={savingEdit}
                          className="h-10 bg-white"
                        />
                      </label>
                      <label className="grid gap-1 text-xs font-medium text-slate-700" htmlFor={`edit-contract-custom-value-${index}`}>
                        Giá trị
                        <Input
                          id={`edit-contract-custom-value-${index}`}
                          value={field.value}
                          onChange={(event) => setEditCustomFields((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item))}
                          maxLength={2000}
                          disabled={savingEdit}
                          className="h-10 bg-white"
                        />
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={savingEdit}
                        onClick={() => setEditCustomFields((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                        aria-label={`Xóa trường bổ sung ${field.name || index + 1}`}
                        className="h-10 w-10 text-slate-500"
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
                <label className="grid gap-1 text-xs font-medium text-slate-700" htmlFor="edit-contract-notes">
                  Ghi chú <span className="font-normal text-slate-500">(không bắt buộc)</span>
                  <textarea
                    id="edit-contract-notes"
                    value={editNotes}
                    onChange={(event) => setEditNotes(event.target.value)}
                    maxLength={2000}
                    rows={4}
                    disabled={savingEdit}
                    placeholder="Nhập ghi chú cho hợp đồng"
                    className={editInputClass}
                  />
                </label>
                <p className="text-xs text-slate-600">Sau khi lưu, hợp đồng sẽ được chuyển về trạng thái Chờ duyệt.</p>
                {editError && <p role="alert" className="text-sm text-red-700">{editError}</p>}
              </form>
            )}

            <section aria-labelledby="contract-documents-heading">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h3 id="contract-documents-heading" className="font-semibold text-slate-900">Tài liệu liên quan</h3>
                {canUploadContractDocuments && <label className="inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  Bổ sung tài liệu
                  <input
                    type="file"
                    accept={contractDocumentAccept}
                    disabled={savingEdit || uploadingContractDocument || Boolean(replacingContractDocumentId) || Boolean(deletingContractDocumentId)}
                    className="sr-only"
                    aria-label="Chọn tài liệu bổ sung cho hợp đồng"
                    onChange={(event) => {
                      setPendingContractDocument(event.currentTarget.files?.[0] ?? null);
                      setContractDocumentUploadError('');
                      event.currentTarget.value = '';
                    }}
                  />
                </label>}
              </div>
              {pendingContractDocument && canUploadContractDocuments && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="min-w-0 flex-1 break-all">{pendingContractDocument.name} · {formatContractFileSize(pendingContractDocument.size)}</span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingEdit || uploadingContractDocument}
                  onClick={() => void uploadContractDocument()}
                >
                  {uploadingContractDocument ? 'Đang tải lên…' : 'Tải lên tài liệu'}
                </Button>
              </div>}
              {contractDocumentUploadError && <p role="alert" className="mt-2 text-xs text-red-600">{contractDocumentUploadError}</p>}
              {documentsError && <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{documentsError}</p>}
              {documentsLoading && documents.length === 0
                ? <p className="py-3 text-sm text-slate-600">Đang tải tài liệu…</p>
                : documents.length === 0
                  ? <p className="py-3 text-sm text-slate-600">Chưa có tài liệu liên quan.</p>
                  : <ul className="mt-2 divide-y divide-slate-200">
                    {documents.map((document) => (
                      <li key={document.id} className="flex min-w-0 items-center gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="break-all text-sm font-medium text-slate-900">{document.fileName}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {formatContractFileSize(document.sizeBytes)} · {dateTime(document.createdAt)}
                            {document.uploadedBy ? ` · ${document.uploadedBy.displayName}` : ''}
                          </p>
                        </div>
                        {canManageContractDocuments && (
                          <label
                            className={`${buttonVariants({ variant: 'ghost', size: 'icon' })} cursor-pointer`}
                            aria-label={`Thay thế ${document.fileName}`}
                            title={replacingContractDocumentId === document.id ? `Đang thay thế ${document.fileName}` : `Thay thế ${document.fileName}`}
                          >
                            <Upload aria-hidden="true" />
                            <input
                              type="file"
                              accept={contractDocumentAccept}
                              disabled={savingEdit || uploadingContractDocument || Boolean(replacingContractDocumentId) || Boolean(deletingContractDocumentId)}
                              className="sr-only"
                              aria-label={`Chọn tài liệu thay thế cho ${document.fileName}`}
                              onChange={(event) => {
                                const file = event.currentTarget.files?.[0];
                                event.currentTarget.value = '';
                                if (file) void replaceContractDocument(document, file);
                              }}
                            />
                          </label>
                        )}
                        {canManageContractDocuments && <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          aria-label={`Xóa ${document.fileName}`}
                          title={`Xóa ${document.fileName}`}
                          disabled={Boolean(deletingContractDocumentId) || Boolean(replacingContractDocumentId) || uploadingContractDocument}
                          onClick={() => setDeleteTarget(document)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Tải xuống ${document.fileName}`}
                          title={`Tải xuống ${document.fileName}`}
                          disabled={Boolean(downloadingDocumentId) || Boolean(replacingContractDocumentId)}
                          onClick={() => void downloadContractDocument(document)}
                        >
                          <Download aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>}
            </section>

            <section>
              <AccordionItem title="Lịch sử thay đổi" headingLevel={3}>
              {historyError && <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{historyError}</p>}
              {historyLoading && history.length === 0
                ? <p className="py-3 text-sm text-slate-600">Đang tải lịch sử…</p>
                : history.length === 0
                  ? <p className="py-3 text-sm text-slate-600">Chưa có lịch sử thay đổi.</p>
                  : <ol className="mt-2 divide-y divide-slate-200">
                    {history.map((item) => (
                      <li key={item.id} className="py-3">
                        <p className="text-sm text-slate-900">{loanContractHistorySummary(item)}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {dateTime(item.createdAt)}{item.changedBy ? ` · ${item.changedBy.displayName}` : ''}
                        </p>
                      </li>
                    ))}
                  </ol>}
              </AccordionItem>
            </section>
          </div>
        )}
        <DialogFooter className="shrink-0">
          {editing && (
            <>
              <Button type="button" variant="outline" disabled={savingEdit || uploadingContractDocument || Boolean(replacingContractDocumentId) || Boolean(deletingContractDocumentId)} onClick={() => {
                setEditing(false);
                setEditError('');
              }}>Hủy</Button>
              <Button type="submit" form="edit-contract-form" disabled={savingEdit || uploadingContractDocument || Boolean(replacingContractDocumentId) || Boolean(deletingContractDocumentId)} variant="default">{savingEdit ? 'Đang lưu…' : 'Lưu thay đổi'}</Button>
            </>
          )}
          <Button type="button" variant="outline" disabled={savingEdit || uploadingContractDocument || Boolean(replacingContractDocumentId) || Boolean(deletingContractDocumentId)} onClick={onClose}>Đóng</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => {
      if (!open && !deletingContractDocumentId) setDeleteTarget(null);
    }}>
      <DialogContent className="sm:max-w-md" closeLabel="Đóng">
        <DialogHeader>
          <DialogTitle>Xóa tài liệu hợp đồng?</DialogTitle>
          <DialogDescription>
            {deleteTarget ? `Tài liệu “${deleteTarget.fileName}” sẽ bị ẩn khỏi danh sách. Đây là xóa mềm và thao tác được ghi vào lịch sử hợp đồng.` : ''}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={Boolean(deletingContractDocumentId)} onClick={() => setDeleteTarget(null)}>Hủy</Button>
          <Button type="button" variant="destructive" disabled={Boolean(deletingContractDocumentId)} onClick={() => void deleteContractDocument()}>
            {deletingContractDocumentId ? 'Đang xóa…' : 'Xóa tài liệu'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

export function CustomerWorkspace({
  accessToken,
  request,
  targetCustomerId,
  canManageCustomers,
  canDeleteCustomers,
  canChangeCustomerBranch,
  canAssignCustomers,
  canReviewDuplicates,
  canReadUsers,
  canReadBranches,
  canViewCustomerBranch,
  canManageRequests,
  canManageContracts,
  canManageContractDocuments,
  canReviewContracts,
  canReadLoanProducts,
}: Props) {
  const { staff } = useCrmSession();
  const apiMutationVersion = useApiMutationVersion([
    '/customers', '/customer-statuses', '/loan-requests', '/loan-contracts',
    '/loan-products', '/access/branches', '/access/users',
  ]);
  const customerPhoneReadOnly = Boolean(staff?.roles.some(({ key }) => key === 'ADVISING' || key === 'MANAGE'));
  const canEditCustomerPhone = !customerPhoneReadOnly;
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerStatusDefinitions, setCustomerStatusDefinitions] = useState<CustomerStatusDefinition[]>([]);
  const [customerStatusWorkflow, setCustomerStatusWorkflow] = useState<CustomerStatusWorkflow>({ isEnforced: false, transitions: [] });
  const [workflowCanvasWidth, setWorkflowCanvasWidth] = useState(280);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [requests, setRequests] = useState<LoanRequest[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [viewingContract, setViewingContract] = useState<Contract | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [statusHistory, setStatusHistory] = useState<CustomerStatusHistoryItem[]>([]);
  const [statusHistoryCursor, setStatusHistoryCursor] = useState<string | null>(null);
  const [statusHistoryLoading, setStatusHistoryLoading] = useState(false);
  const [statusHistoryError, setStatusHistoryError] = useState('');
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [advisers, setAdvisers] = useState<AdviserOption[]>([]);
  const [loanProducts, setLoanProducts] = useState<LoanProductOption[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [customerPage, setCustomerPage] = useState(1);
  const [customerPageSize, setCustomerPageSize] = useState(20);
  const [customerPageDraft, setCustomerPageDraft] = useState('1');
  const [customerPageJumpError, setCustomerPageJumpError] = useState('');
  const [hasNextCustomerPage, setHasNextCustomerPage] = useState(false);
  const [customerListError, setCustomerListError] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [statusProgressOpen, setStatusProgressOpen] = useState(false);
  const [deleteCustomerConfirmOpen, setDeleteCustomerConfirmOpen] = useState(false);
  const [pendingDeleteCustomer, setPendingDeleteCustomer] = useState<Customer | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [cccd, setCccd] = useState('');
  const [address, setAddress] = useState('');
  const [placeOfOrigin, setPlaceOfOrigin] = useState('');
  const [sex, setSex] = useState('');
  const [placeOfIssue, setPlaceOfIssue] = useState('');
  const [branchId, setBranchId] = useState('');
  const [provenance, setProvenance] = useState('Nhập thủ công');
  const [showStatusForm, setShowStatusForm] = useState(false);
  const [statusDraft, setStatusDraft] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [showAssignmentForm, setShowAssignmentForm] = useState(false);
  const [adviserId, setAdviserId] = useState('');
  const [assignmentReason, setAssignmentReason] = useState('');
  const [bulkSelectedCustomers, setBulkSelectedCustomers] = useState<Map<string, Customer>>(() => new Map());
  const [bulkAdviserId, setBulkAdviserId] = useState('');
  const [bulkAssignmentReason, setBulkAssignmentReason] = useState('');
  const [duplicateAction, setDuplicateAction] = useState<{ candidateId: string; status: string } | null>(null);
  const [duplicateReason, setDuplicateReason] = useState('');
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [requestProductId, setRequestProductId] = useState('');
  const [requestAmount, setRequestAmount] = useState('');
  const [requestTermMonths, setRequestTermMonths] = useState('');
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestFormError, setRequestFormError] = useState('');
  const [showContractForm, setShowContractForm] = useState(false);
  const [contractNumber, setContractNumber] = useState('');
  const contractType = 'UNCLASSIFIED';
  const [contractNotes, setContractNotes] = useState('');
  const [contractCustomFields, setContractCustomFields] = useState<Array<{ name: string; value: string }>>([]);
  const [packageName, setPackageName] = useState('');
  const [loanType, setLoanType] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [contractProductId, setContractProductId] = useState('');
  const [contractLoanRequestId, setContractLoanRequestId] = useState('');
  const [contractLoanAmount, setContractLoanAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [principalGraceMonths, setPrincipalGraceMonths] = useState('');
  const [contractDocument, setContractDocument] = useState<File | null>(null);
  const [formulaVariables, setFormulaVariables] = useState<FormulaInputDefinition[]>([]);
  const [formulaInputs, setFormulaInputs] = useState<Record<string, string>>({});
  const [formulaInputsLoading, setFormulaInputsLoading] = useState(false);
  const [formulaInputsError, setFormulaInputsError] = useState('');
  const [loanCalculation, setLoanCalculation] = useState<{ inputKey: string; result: LoanCalculation } | null>(null);
  const [rejectingContractId, setRejectingContractId] = useState('');
  const [contractRejectionReason, setContractRejectionReason] = useState('');
  const selectionVersion = useRef(0);
  const initialTargetCustomerId = useRef('');
  const customerPageCursors = useRef<Array<string | undefined>>([undefined]);
  const customerPageJumpActive = useRef(false);
  const customerListRequestVersion = useRef(0);
  const customerPageRef = useRef(customerPage);
  const lastCustomerMutationVersion = useRef(0);
  const mobileDetailTriggerRef = useRef<HTMLElement | null>(null);
  const mobileDetailCloseRef = useRef<HTMLButtonElement>(null);
  const workflowCanvasRef = useRef<HTMLDivElement>(null);
  const activeBranches = useMemo(() => branches.filter((branch) => branch.status === 'ACTIVE'), [branches]);
  const activeCustomerStatuses = useMemo(
    () => customerStatusDefinitions.filter((status) => status.isActive),
    [customerStatusDefinitions],
  );
  const customerStatusDiagramNodes = useMemo(() => {
    const activeStatuses = customerStatusDefinitions.filter((status) => status.isActive);
    if (!selected) return activeStatuses;
    const currentStatus = customerStatusDefinitions.find((status) => status.code === selected.status);
    if (currentStatus) return currentStatus.isActive ? activeStatuses : [...activeStatuses, currentStatus];
    return [...activeStatuses, {
      code: selected.status,
      name: customerStatusName(selected.status, customerStatusDefinitions),
      color: 'gray',
      sortOrder: customerStatusDefinitions.length,
      isActive: false,
      isSystem: false,
      customerCount: 1,
      historyCount: 0,
      usageCount: 1,
    }];
  }, [customerStatusDefinitions, selected]);
  const customerStatusDiagramNodeIndex = useMemo(
    () => new Map(customerStatusDiagramNodes.map((status, index) => [status.code, index])),
    [customerStatusDiagramNodes],
  );
  const customerStatusDiagramTransitions = useMemo(() => {
    const visibleCodes = new Set(customerStatusDiagramNodes.map(({ code }) => code));
    if (customerStatusWorkflow.transitions.length || customerStatusWorkflow.isEnforced) {
      const seen = new Set<string>();
      return customerStatusWorkflow.transitions.filter((transition) => {
        const key = `${transition.fromCode}:${transition.toCode}`;
        if (transition.fromCode === transition.toCode
          || !visibleCodes.has(transition.fromCode)
          || !visibleCodes.has(transition.toCode)
          || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    return activeCustomerStatuses.slice(0, -1).map((status, index) => ({
      fromCode: status.code,
      toCode: activeCustomerStatuses[index + 1].code,
      requiresReason: false,
      isDisplayOnly: true,
    }));
  }, [activeCustomerStatuses, customerStatusDiagramNodes, customerStatusWorkflow]);
  const customerStatusGraphLayout = useMemo(
    () => layoutCustomerStatusGraph(customerStatusDiagramNodes, customerStatusDiagramTransitions, workflowCanvasWidth),
    [customerStatusDiagramNodes, customerStatusDiagramTransitions, workflowCanvasWidth],
  );

  useEffect(() => {
    const canvas = workflowCanvasRef.current;
    if (!canvas) return;
    const updateWidth = () => {
      const bounds = canvas.getBoundingClientRect();
      const styles = window.getComputedStyle(canvas);
      const horizontalInsets = [
        styles.paddingLeft,
        styles.paddingRight,
        styles.borderLeftWidth,
        styles.borderRightWidth,
      ].reduce((total, value) => total + (Number.parseFloat(value) || 0), 0);
      const width = Math.floor(bounds.width - horizontalInsets);
      if (width > 0) setWorkflowCanvasWidth(width);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [selected?.id, mobileDetailOpen, statusProgressOpen]);
  const selectableCustomerStatuses = useMemo(() => {
    const currentStatus = customerStatusDefinitions.find((status) => status.code === selected?.status);
    const visitedStatuses = new Set([
      ...(selected?.visitedStatuses ?? []),
      ...statusHistory.flatMap((entry) => [entry.fromStatus, entry.toStatus]),
    ]);
    if (selected?.status) visitedStatuses.add(selected.status);
    const currentStatusIsInWorkflow = customerStatusDiagramTransitions.some((transition) =>
      transition.fromCode === selected?.status || transition.toCode === selected?.status,
    );
    const shouldLimitToWorkflow = customerStatusWorkflow.isEnforced || customerStatusWorkflow.transitions.length > 0;
    const allowedCodes = shouldLimitToWorkflow
      ? new Set([
          ...visitedStatuses,
          ...(currentStatusIsInWorkflow
            ? customerStatusDiagramTransitions
              .filter((transition) => transition.fromCode === selected?.status)
              .map((transition) => transition.toCode)
            : customerStatusDiagramTransitions.flatMap((transition) => [transition.fromCode, transition.toCode])),
        ])
      : null;
    const available = customerStatusDefinitions.filter((status) =>
      status.isActive || status.code === selected?.status || visitedStatuses.has(status.code),
    );
    const filtered = allowedCodes ? available.filter((status) => allowedCodes.has(status.code)) : available;
    return currentStatus && !filtered.some((status) => status.code === currentStatus.code)
      ? [...filtered, currentStatus]
      : filtered;
  }, [customerStatusDefinitions, customerStatusDiagramTransitions, customerStatusWorkflow, selected?.status, selected?.visitedStatuses, statusHistory]);
  const selectedStatusTransition = customerStatusDiagramTransitions.find(
    (transition) => transition.fromCode === selected?.status && transition.toCode === statusDraft,
  );
  const activeLoanProducts = useMemo(() => loanProducts.filter((product) => product.status === 'ACTIVE'), [loanProducts]);
  const selectedRequestProduct = activeLoanProducts.find((product) => product.id === requestProductId) ?? null;
  const selectedPhoneTelUri = selected ? phoneToTelUri(selected.phone) : null;
  const contractProduct = activeLoanProducts.find((product) => product.id === contractProductId) ?? null;
  const requestAmountError = loanAmountError(requestAmount, selectedRequestProduct);
  const requestTermError = loanTermError(requestTermMonths, selectedRequestProduct);
  const contractAmountError = loanAmountError(contractLoanAmount, contractProduct);
  const contractTermError = loanTermError(termMonths, contractProduct);
  const contractDocumentError = contractDocument
    ? contractDocument.size === 0
      ? 'Tệp đang trống. Hãy chọn một tệp khác.'
      : contractDocument.size > contractDocumentMaxBytes
        ? 'Tệp vượt quá giới hạn 25 MB.'
        : !/\.(docx|pdf|png|jpe?g)$/i.test(contractDocument.name)
          ? 'Chỉ chấp nhận tệp DOCX, PDF, PNG hoặc JPG.'
          : ''
    : '';
  const formulaInputErrors = Object.fromEntries(formulaVariables.map((variable) => [
    variable.key,
    formulaInputError(formulaInputs[variable.key] ?? '', variable),
  ]));
  const hasFormulaInputErrors = Object.values(formulaInputErrors).some(Boolean);
  const contractCalculationKey = JSON.stringify([contractProductId, contractLoanRequestId, contractLoanAmount, termMonths, formulaInputs]);
  const currentLoanCalculation = loanCalculation?.inputKey === contractCalculationKey ? loanCalculation.result : null;
  const adviserBranchScope = useMemo(() => {
    const branchById = new Map(branches.map((branch) => [branch.id, branch]));
    const scope = new Set<string>();
    let branch = selected ? branchById.get(selected.branchId) : undefined;
    while (branch && !scope.has(branch.id)) {
      scope.add(branch.id);
      branch = branch.parentId ? branchById.get(branch.parentId) : undefined;
    }
    return scope;
  }, [branches, selected?.branchId]);
  const directlyManagedBranchIds = useMemo(
    () => new Set(staff?.roles.flatMap((role) => role.key === 'MANAGE' && role.scope.branch ? [role.scope.branch.id] : []) ?? []),
    [staff],
  );
  const isGlobalAdministrator = Boolean(staff?.roles.some(
    (role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global,
  ));
  const visibleCustomers = customers;
  const paginatedCustomers = customers;
  const eligibleAdvisers = useMemo(() => advisers.filter((user) => {
    if (user.status !== 'ACTIVE') return false;
    if (isGlobalAdministrator) {
      return user.roleGrants.some((grant) => ['MANAGE', 'ADMIN', 'OPERATOR'].includes(grant.role.key));
    }
    return user.roleGrants.some((grant) => grant.role.key === 'ADVISING'
      && (user.id === staff?.id || (grant.branch !== null
        && adviserBranchScope.has(grant.branch.id)
        && directlyManagedBranchIds.has(grant.branch.id))));
  }), [adviserBranchScope, advisers, directlyManagedBranchIds, isGlobalAdministrator, staff?.id]);
  const adviserOptions = useMemo(
    () => eligibleAdvisers.map((adviser) => ({
      value: adviser.id,
      label: `${adviser.displayName} · @${adviser.username}`,
    })),
    [eligibleAdvisers],
  );
  const selectedBulkCustomerList = useMemo(() => Array.from(bulkSelectedCustomers.values()), [bulkSelectedCustomers]);
  const eligibleBulkAdvisers = useMemo(() => {
    if (!selectedBulkCustomerList.length) return [];
    const branchById = new Map(branches.map((branch) => [branch.id, branch]));
    const branchScopes = selectedBulkCustomerList.map((customer) => {
      const scope = new Set<string>();
      let branch = branchById.get(customer.branchId);
      while (branch && !scope.has(branch.id)) {
        scope.add(branch.id);
        branch = branch.parentId ? branchById.get(branch.parentId) : undefined;
      }
      return scope;
    });
    return advisers.filter((user) => user.status === 'ACTIVE' && (isGlobalAdministrator
      ? user.roleGrants.some((grant) => ['MANAGE', 'ADMIN', 'OPERATOR'].includes(grant.role.key))
      : branchScopes.every((scope) => user.roleGrants.some((grant) => grant.role.key === 'ADVISING'
        && (user.id === staff?.id || (grant.branch !== null
          && scope.has(grant.branch.id)
          && directlyManagedBranchIds.has(grant.branch.id)))))));
  }, [advisers, branches, directlyManagedBranchIds, isGlobalAdministrator, selectedBulkCustomerList, staff?.id]);
  const currentAssignment = assignments.find((assignment) => assignment.endedAt === null);

  async function loadCustomers(cursor: string | undefined, targetPage: number, version: number, usePageIndex = false) {
    setLoading(true);
    setError('');
    setCustomerListError(false);
    setCustomerPageJumpError('');
    if (!usePageIndex) setCustomers([]);
    const buildQuery = (pageIndex?: number) => {
      const query = new URLSearchParams({ take: String(customerPageSize + 1) });
      if (search.trim()) query.set('search', search.trim());
      if (statusFilter !== 'ALL') query.set('status', statusFilter);
      if (branchFilter !== 'ALL') query.set('branchId', branchFilter);
      if (pageIndex !== undefined) {
        query.set('page', String(pageIndex));
        query.set('pageSize', String(customerPageSize));
      } else if (cursor) query.set('cursor', cursor);
      return query;
    };
    try {
      let resolvedPage = targetPage;
      let results = await request<Customer[]>(`/customers?${buildQuery(usePageIndex ? targetPage : undefined)}`, {}, accessToken);
      if (version !== customerListRequestVersion.current) return;
      if (usePageIndex && targetPage > 1 && results.length === 0) {
        if (targetPage > customerPage && !hasNextCustomerPage) {
          resolvedPage = customerPage;
          results = customers;
        } else {
          let lowerBound = targetPage > customerPage ? customerPage : 1;
          let upperBound = targetPage;
          let lowerPageResults = lowerBound === customerPage ? customers : [];
          while (upperBound - lowerBound > 1) {
            const probePage = Math.floor((lowerBound + upperBound) / 2);
            const probeResults = await request<Customer[]>(`/customers?${buildQuery(probePage)}`, {}, accessToken);
            if (version !== customerListRequestVersion.current) return;
            if (probeResults.length > 0) {
              lowerBound = probePage;
              lowerPageResults = probeResults;
            } else {
              upperBound = probePage;
            }
          }
          if (lowerPageResults.length === 0) {
            lowerPageResults = await request<Customer[]>(`/customers?${buildQuery(lowerBound)}`, {}, accessToken);
            if (version !== customerListRequestVersion.current) return;
          }
          resolvedPage = lowerBound;
          results = lowerPageResults;
        }
      }
      setCustomers(results.slice(0, customerPageSize));
      setHasNextCustomerPage(results.length > customerPageSize);
      setCustomerPage(resolvedPage);
      setCustomerPageDraft(String(resolvedPage));
      if (usePageIndex) {
        customerPageJumpActive.current = true;
        customerPageCursors.current = [undefined];
      }
    } catch (err) {
      if (version === customerListRequestVersion.current) {
        if (usePageIndex) {
          setCustomerPageJumpError(`Không thể tải trang ${targetPage}. Vẫn đang ở trang ${customerPage}.`);
        } else {
          setCustomerListError(true);
          setError(errorMessage(err, 'Không thể tải khách hàng.'));
        }
      }
    } finally {
      if (version === customerListRequestVersion.current) setLoading(false);
    }
  }

  function refreshCustomerPage(page = customerPage) {
    const version = ++customerListRequestVersion.current;
    customerPageJumpActive.current = true;
    customerPageCursors.current = [undefined];
    void loadCustomers(undefined, page, version, true);
  }

  function goToNextCustomerPage() {
    const cursor = customers[customers.length - 1]?.id;
    if (!hasNextCustomerPage || !cursor || loading) return;
    const nextPage = customerPage + 1;
    const version = ++customerListRequestVersion.current;
    if (customerPageJumpActive.current) {
      void loadCustomers(undefined, nextPage, version, true);
      return;
    }
    customerPageCursors.current[nextPage] = cursor;
    void loadCustomers(cursor, nextPage, version);
  }

  function goToPreviousCustomerPage() {
    if (customerPage <= 1 || loading) return;
    const previousPage = customerPage - 1;
    const version = ++customerListRequestVersion.current;
    const usePageIndex = customerPageJumpActive.current;
    void loadCustomers(usePageIndex ? undefined : customerPageCursors.current[previousPage], previousPage, version, usePageIndex);
  }

  function submitCustomerPageJump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetPage = Number(customerPageDraft);
    if (!customerPageDraft.trim() || !Number.isSafeInteger(targetPage) || targetPage < 1) {
      setCustomerPageJumpError('Nhập số trang là số nguyên lớn hơn 0.');
      return;
    }
    if (targetPage === customerPage) {
      setCustomerPageDraft(String(customerPage));
      setCustomerPageJumpError('');
      return;
    }
    const version = ++customerListRequestVersion.current;
    void loadCustomers(undefined, targetPage, version, true);
  }

  async function loadCustomerStatusHistory(customerId: string, version: number, cursor?: string) {
    setStatusHistoryLoading(true);
    setStatusHistoryError('');
    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
      const page = await request<CustomerStatusHistoryPage>(
        `/customers/${customerId}/status-history${query}`,
        {},
        accessToken,
      );
      if (version !== selectionVersion.current) return;
      setStatusHistory((current) => cursor ? [...current, ...page.items] : page.items);
      setStatusHistoryCursor(page.nextCursor);
    } catch (err) {
      if (version === selectionVersion.current) {
        setStatusHistoryError(errorMessage(err, 'Không thể tải lịch sử trạng thái khách hàng.'));
      }
    } finally {
      if (version === selectionVersion.current) setStatusHistoryLoading(false);
    }
  }

  async function selectCustomer(customer: Customer) {
    const version = ++selectionVersion.current;
    setViewingContract(null);
    setSelected(customer);
    if (window.matchMedia('(max-width: 1279px)').matches) setMobileDetailOpen(true);
    setRequests([]);
    setContracts([]);
    setAssignments([]);
    setStatusHistory([]);
    setStatusHistoryCursor(null);
    setStatusHistoryError('');
    setDuplicates([]);
    setLoadingDetail(true);
    setError('');
    setNotice('');
    setShowStatusForm(canManageCustomers);
    setShowAssignmentForm(false);
    setShowEdit(false);
    setDuplicateAction(null);
    setShowContractForm(false);
    setStatusDraft(customer.status);
    void loadCustomerStatusHistory(customer.id, version);

    try {
      const [detail, loanRequests, loanContracts, customerAssignments, duplicateCandidates] = await Promise.all([
        request<Customer>(`/customers/${customer.id}`, {}, accessToken),
        request<LoanRequestPage>(`/loan-requests?customerId=${customer.id}&pageSize=100`, {}, accessToken),
        request<{ items: Contract[] }>(`/loan-contracts?customerId=${customer.id}`, {}, accessToken),
        request<Assignment[]>(`/customers/${customer.id}/assignments`, {}, accessToken),
        canReviewDuplicates
          ? request<DuplicateCandidate[]>(`/customers/${customer.id}/duplicates`, {}, accessToken)
          : Promise.resolve([]),
      ]);
      if (version !== selectionVersion.current) return;
      setSelected(detail);
      setCustomers((current) => current.map((item) => item.id === detail.id
        ? { ...item, primaryAdviserId: detail.primaryAdviserId, primaryAssignedAt: detail.primaryAssignedAt }
        : item));
      setStatusDraft(detail.status);
      setRequests(loanRequests.items);
      setContracts(loanContracts.items);
      setAssignments(customerAssignments);
      setDuplicates(duplicateCandidates);
    } catch (err) {
      if (version === selectionVersion.current) setError(errorMessage(err, 'Không thể tải hồ sơ khách hàng.'));
    } finally {
      if (version === selectionVersion.current) setLoadingDetail(false);
    }
  }

  useEffect(() => {
    const loadOptions = async () => {
      const lookups: Promise<void>[] = [];
      lookups.push(request<CustomerStatusDefinition[]>('/customer-statuses', {}, accessToken).then(setCustomerStatusDefinitions));
      lookups.push(request<CustomerStatusWorkflow>('/customer-statuses/transitions', {}, accessToken).then(setCustomerStatusWorkflow));
      if (canReadBranches) {
        lookups.push(request<BranchOption[]>('/access/branches', {}, accessToken).then(setBranches));
      }
      if (canAssignCustomers && canReadUsers) {
        lookups.push(request<AdviserOption[]>('/access/users', {}, accessToken).then(setAdvisers));
      }
      if (canReadLoanProducts) {
        lookups.push(request<LoanProductOption[]>('/loan-products', {}, accessToken).then(setLoanProducts));
      }
      try {
        await Promise.all(lookups);
      } catch (err) {
        setError(errorMessage(err, 'Không thể tải danh mục trạng thái hoặc các lựa chọn khách hàng.'));
      }
    };
    void loadOptions();
    return () => {
      selectionVersion.current += 1;
    };
  }, [accessToken, apiMutationVersion, request, canReadBranches, canAssignCustomers, canReadUsers, canReadLoanProducts]);

  useEffect(() => {
    setFormulaVariables([]);
    setFormulaInputs({});
    setFormulaInputsError('');
    setLoanCalculation(null);
    if (!contractProductId) return;
    let current = true;
    setFormulaInputsLoading(true);
    void request<{ version: number; variables: FormulaInputDefinition[] }>(`/loan-products/${contractProductId}/formula-inputs`, {}, accessToken)
      .then(({ variables }) => {
        if (!current) return;
        setFormulaVariables(variables);
        setFormulaInputs(Object.fromEntries(variables.map((variable) => [variable.key, variable.defaultValue])));
      })
      .catch((loadError: unknown) => { if (current) setFormulaInputsError(errorMessage(loadError, 'Không thể tải biến công thức.')); })
      .finally(() => { if (current) setFormulaInputsLoading(false); });
    return () => { current = false; };
  }, [accessToken, apiMutationVersion, request, contractProductId]);

  useEffect(() => { customerPageRef.current = customerPage; }, [customerPage]);

  useEffect(() => {
    const refreshingAfterMutation = apiMutationVersion > lastCustomerMutationVersion.current;
    lastCustomerMutationVersion.current = apiMutationVersion;
    const version = ++customerListRequestVersion.current;
    const targetPage = refreshingAfterMutation ? customerPageRef.current : 1;
    if (!refreshingAfterMutation) {
      customerPageCursors.current = [undefined];
      customerPageJumpActive.current = false;
      setCustomerPage(1);
      setCustomerPageDraft('1');
      setCustomerPageJumpError('');
      setCustomers([]);
      setHasNextCustomerPage(false);
    }
    setCustomerListError(false);
    setLoading(true);
    const usePageIndex = customerPageJumpActive.current;
    const cursor = customerPageCursors.current[targetPage];
    const timer = window.setTimeout(() => void loadCustomers(usePageIndex ? undefined : cursor, targetPage, version, usePageIndex), search ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      if (customerListRequestVersion.current === version) customerListRequestVersion.current += 1;
    };
  }, [accessToken, apiMutationVersion, branchFilter, customerPageSize, request, search, statusFilter]);

  useEffect(() => {
    if (!targetCustomerId || loading || initialTargetCustomerId.current === targetCustomerId) return;
    initialTargetCustomerId.current = targetCustomerId;
    let active = true;
    void request<Customer>(`/customers/${encodeURIComponent(targetCustomerId)}`, {}, accessToken)
      .then((customer) => {
        if (!active) return;
        setCustomers((current) => current.some((item) => item.id === customer.id)
          ? current
          : [customer, ...current]);
        void selectCustomer(customer);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause, 'Không thể mở hồ sơ khách hàng từ thông báo.'));
      });
    return () => { active = false; };
  }, [accessToken, loading, request, targetCustomerId]);

  useEffect(() => {
    if (!mobileDetailOpen) return;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileDetailOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = document.querySelector<HTMLElement>('[data-customer-detail-dialog]');
      const focusable = dialog?.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const handleResize = () => {
      if (!window.matchMedia('(max-width: 1279px)').matches) setMobileDetailOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    mobileDetailCloseRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      document.body.style.overflow = previousBodyOverflow;
      mobileDetailTriggerRef.current?.focus();
      mobileDetailTriggerRef.current = null;
    };
  }, [mobileDetailOpen]);

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const created = await request<Customer>('/customers', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          phone,
          email: email || undefined,
          dateOfBirth: dateOfBirth || undefined,
          cccd: cccd.trim() || undefined,
          address: address.trim() || undefined,
          placeOfOrigin: placeOfOrigin.trim() || undefined,
          sex: sex || undefined,
          placeOfIssue: placeOfIssue.trim() || undefined,
          provenance,
          branchId,
        }),
      }, accessToken);
      customerPageCursors.current = [undefined];
      customerPageJumpActive.current = false;
      setCustomerPage(1);
      setCustomerPageDraft('1');
      setCustomerPageJumpError('');
      setShowCreate(false);
      setFullName('');
      setPhone('');
      setEmail('');
      setDateOfBirth('');
      setCccd('');
      setAddress('');
      setPlaceOfOrigin('');
      setSex('');
      setPlaceOfIssue('');
      setBranchId('');
      setProvenance('Nhập trực tiếp');
      await selectCustomer(created);
      refreshCustomerPage(1);
      setNotice('Đã tạo khách hàng.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể tạo khách hàng.'));
    } finally {
      setSaving(false);
    }
  }

  async function updateCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const formData = new FormData(event.currentTarget);
      const value = (name: string) => String(formData.get(name) ?? '').trim();
      const optional = (name: string) => value(name) || null;
      const updated = await request<Customer>(`/customers/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: value('fullName'),
          ...(canEditCustomerPhone ? { phone: value('phone') } : {}),
          email: optional('email'),
          dateOfBirth: optional('dateOfBirth'),
          cccd: optional('cccd'),
          address: optional('address'),
          placeOfOrigin: optional('placeOfOrigin'),
          sex: optional('sex'),
          placeOfIssue: optional('placeOfIssue'),
          ...(canChangeCustomerBranch ? { branchId: value('branchId') } : {}),
        }),
      }, accessToken);
      setSelected(updated);
      setCustomers((current) => current.map((customer) => customer.id === updated.id
        ? { ...customer, ...updated }
        : customer));
      setShowEdit(false);
      setNotice('Đã cập nhật hồ sơ khách hàng.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể cập nhật hồ sơ khách hàng.'));
    } finally {
      setSaving(false);
    }
  }

  async function deleteCustomer() {
    if (!pendingDeleteCustomer) return;
    const deletedCustomerId = pendingDeleteCustomer.id;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await request<{ id: string; deletedAt: string }>(`/customers/${deletedCustomerId}`, {
        method: 'DELETE',
      }, accessToken);
      selectionVersion.current += 1;
      setSelected((current) => current?.id === deletedCustomerId ? null : current);
      setCustomers((current) => current.filter((customer) => customer.id !== deletedCustomerId));
      setBulkSelectedCustomers((current) => {
        const next = new Map(current);
        next.delete(deletedCustomerId);
        return next;
      });
      setRequests([]);
      setContracts([]);
      setAssignments([]);
      setStatusHistory([]);
      setDuplicates([]);
      setLoadingDetail(false);
      setViewingContract(null);
      setShowEdit(false);
      setShowStatusForm(false);
      setShowAssignmentForm(false);
      setMobileDetailOpen(false);
      setDeleteCustomerConfirmOpen(false);
      setPendingDeleteCustomer(null);
      setNotice('Đã xóa mềm hồ sơ khách hàng. Hợp đồng, yêu cầu vay, lịch sử và các thông tin liên quan vẫn được lưu.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể xóa hồ sơ khách hàng.'));
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const statusChanged = statusDraft !== selected.status;
    const reason = statusReason.trim();
    if (!statusChanged && reason.length < 2) return;
    const selectionVersionAtSubmit = selectionVersion.current;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const updated = await request<Customer>(`/customers/${selected.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: statusDraft,
          ...(reason ? { reason } : {}),
        }),
      }, accessToken);
      if (statusChanged) {
        setSelected(updated);
        setCustomers((current) => current.map((item) => item.id === updated.id ? { ...item, status: updated.status, updatedAt: updated.updatedAt } : item));
        refreshCustomerPage();
      }
      setShowStatusForm(false);
      setStatusReason('');
      await loadCustomerStatusHistory(selected.id, selectionVersionAtSubmit);
      setNotice(statusChanged ? 'Đã cập nhật trạng thái khách hàng.' : 'Đã cập nhật ghi chú trạng thái khách hàng.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể cập nhật trạng thái.'));
    } finally {
      setSaving(false);
    }
  }

  async function assignAdviser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    if (!eligibleAdvisers.some((adviser) => adviser.id === adviserId)) {
      setError('Hãy chọn nhân viên chăm sóc.');
      return;
    }
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await request(`/customers/${selected.id}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          adviserId,
          ...(assignmentReason.trim() ? { reason: assignmentReason.trim() } : {}),
        }),
      }, accessToken);
      await selectCustomer(selected);
      refreshCustomerPage();
      setShowAssignmentForm(false);
      setAssignmentReason('');
      setNotice('Đã phân công tư vấn viên; lịch sử phân công được lưu lại.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể phân công tư vấn viên.'));
    } finally {
      setSaving(false);
    }
  }

  async function bulkAssignAdviser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const customerIds = Array.from(bulkSelectedCustomers.keys());
    if (!customerIds.length || customerIds.length > MAX_BULK_ASSIGNMENT_CUSTOMERS || !eligibleBulkAdvisers.some((adviser) => adviser.id === bulkAdviserId)) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await request('/customers/assignments/bulk', {
        method: 'POST',
        body: JSON.stringify({
          customerIds,
          adviserId: bulkAdviserId,
          ...(bulkAssignmentReason.trim() ? { reason: bulkAssignmentReason.trim() } : {}),
        }),
      }, accessToken);
      const selectedForRefresh = selected && bulkSelectedCustomers.has(selected.id) ? selected : null;
      setBulkSelectedCustomers(new Map());
      setBulkAdviserId('');
      setBulkAssignmentReason('');
      refreshCustomerPage();
      if (selectedForRefresh) await selectCustomer(selectedForRefresh);
      setNotice(`Đã phân công ${customerIds.length} khách hàng cho tư vấn viên; lịch sử từng hồ sơ đã được lưu.`);
    } catch (err) {
      setError(errorMessage(err, 'Không thể phân công các khách hàng đã chọn.'));
    } finally {
      setSaving(false);
    }
  }

  function toggleBulkCustomer(customer: Customer, checked: boolean) {
    if (checked && !bulkSelectedCustomers.has(customer.id) && bulkSelectedCustomers.size >= MAX_BULK_ASSIGNMENT_CUSTOMERS) {
      setError(`Có thể phân công tối đa ${MAX_BULK_ASSIGNMENT_CUSTOMERS} khách hàng mỗi lần.`);
      return;
    }
    setBulkSelectedCustomers((current) => {
      const next = new Map(current);
      if (checked) next.set(customer.id, customer);
      else next.delete(customer.id);
      return next;
    });
  }

  function toggleCurrentPageSelection(checked: boolean) {
    const additionalCustomers = checked
      ? paginatedCustomers.filter((customer) => !bulkSelectedCustomers.has(customer.id))
      : [];
    if (checked && bulkSelectedCustomers.size + additionalCustomers.length > MAX_BULK_ASSIGNMENT_CUSTOMERS) {
      setError(`Có thể phân công tối đa ${MAX_BULK_ASSIGNMENT_CUSTOMERS} khách hàng mỗi lần. Hãy bỏ bớt lựa chọn rồi thử lại.`);
      return;
    }
    setBulkSelectedCustomers((current) => {
      const next = new Map(current);
      for (const customer of paginatedCustomers) {
        if (checked) next.set(customer.id, customer);
        else next.delete(customer.id);
      }
      return next;
    });
  }

  async function resolveDuplicate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !duplicateAction) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await request(`/customers/${selected.id}/duplicates/${duplicateAction.candidateId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ status: duplicateAction.status, reason: duplicateReason.trim() }),
      }, accessToken);
      setDuplicates((current) => current.map((candidate) => candidate.id === duplicateAction.candidateId
        ? { ...candidate, status: duplicateAction.status, resolutionReason: duplicateReason.trim() }
        : candidate));
      setDuplicateAction(null);
      setDuplicateReason('');
      setNotice('Đã ghi nhận kết quả rà soát; hệ thống không tự gộp hồ sơ.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể ghi nhận kết quả rà soát.'));
    } finally {
      setSaving(false);
    }
  }

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    if (requestAmountError || requestTermError) return;
    setRequestFormError('');
    setNotice('');
    setSaving(true);
    try {
      const created = await request<LoanRequest>('/loan-requests', {
        method: 'POST',
        body: JSON.stringify({
          customerId: selected.id,
          ...(requestProductId ? { productId: requestProductId } : {}),
          ...(topic.trim() ? { topic: topic.trim() } : {}),
          ...(requestAmount ? { requestedAmount: requestAmount } : {}),
          ...(requestTermMonths ? { requestedTermMonths: Number(requestTermMonths) } : {}),
          notes: notes.trim() || undefined,
        }),
      }, accessToken);
      setRequests((current) => [created, ...current]);
      setTopic('');
      setNotes('');
      setRequestProductId('');
      setRequestAmount('');
      setRequestTermMonths('');
      setShowRequestForm(false);
      setNotice('Đã ghi nhận yêu cầu vay; yêu cầu này không đồng nghĩa với phê duyệt khoản vay.');
    } catch (err) {
      setRequestFormError(errorMessage(err, 'Không thể tạo yêu cầu vay.'));
    } finally {
      setSaving(false);
    }
  }

  async function updateRequestStatus(requestId: string, status: string) {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const updated = await request<LoanRequest>(`/loan-requests/${requestId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, accessToken);
      setRequests((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice('Đã cập nhật trạng thái yêu cầu vay.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể cập nhật trạng thái yêu cầu vay.'));
    } finally {
      setSaving(false);
    }
  }

  async function approve(contractId: string) {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await request(`/loan-contracts/${contractId}/approve`, { method: 'POST' }, accessToken);
      setContracts((current) => current.map((item) => item.id === contractId
        ? { ...item, status: 'APPROVED', approvedAt: new Date().toISOString() }
        : item));
      setSelected((current) => current ? { ...current, status: 'CONVERTED' } : current);
      setCustomers((current) => current.map((customer) => customer.id === selected?.id
        ? { ...customer, status: 'CONVERTED' }
        : customer));
      setStatusDraft('CONVERTED');
      setNotice('Đã duyệt hợp đồng và chuyển trạng thái khách hàng sang “Đã có khoản vay chuyển đổi”. Quản lý chi nhánh có thể xác nhận hoàn tất tại màn Quản lý hợp đồng.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể duyệt hợp đồng.'));
    } finally {
      setSaving(false);
    }
  }

  async function rejectContract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectingContractId) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await request(`/loan-contracts/${rejectingContractId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: contractRejectionReason.trim() }),
      }, accessToken);
      setContracts((current) => current.map((item) => item.id === rejectingContractId ? { ...item, status: 'REJECTED' } : item));
      setRejectingContractId('');
      setContractRejectionReason('');
      setNotice('Đã từ chối hợp đồng.');
    } catch (err) {
      setError(errorMessage(err, 'Không thể từ chối hợp đồng.'));
    } finally {
      setSaving(false);
    }
  }

  async function createContract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    if (!contractProduct && !loanType) {
      setError('Vui lòng chọn loại khoản vay.');
      return;
    }
    const effectiveLoanType = contractProduct?.loanType ?? loanType;
    if (supportsPrincipalGrace(`${contractProduct?.name ?? packageName} ${effectiveLoanType}`) && (!principalGraceMonths || paymentMethod !== 'PRINCIPAL_GRACE')) {
      setError('Khoản vay Bất động sản bắt buộc chọn ân hạn gốc 12 hoặc 24 tháng.');
      return;
    }
    if (contractAmountError || contractTermError || (contractProduct && hasFormulaInputErrors)) return;
    if (contractDocumentError) {
      setError(contractDocumentError);
      return;
    }
    const customFieldNames = contractCustomFields.map((field) => field.name.trim()).filter(Boolean);
    if (contractCustomFields.some((field) => !field.name.trim() && field.value.trim())) {
      setError('Vui lòng nhập tên cho từng trường thông tin bổ sung.');
      return;
    }
    if (new Set(customFieldNames.map((name) => name.toLocaleLowerCase('vi-VN'))).size !== customFieldNames.length) {
      setError('Tên các trường thông tin bổ sung không được trùng nhau.');
      return;
    }
    setError('');
    setNotice('');
    setSaving(true);
    try {
      let contractFormulaInputs: Record<string, unknown> | undefined;
      if (contractProductId) {
        contractFormulaInputs = formulaInputs;
      }
      const created = await request<Contract>('/loan-contracts', {
        method: 'POST',
        body: JSON.stringify({
          customerId: selected.id,
          ...(contractProductId ? {
            productId: contractProductId,
            loanRequestId: contractLoanRequestId || undefined,
            loanAmount: contractLoanAmount,
            termMonths: Number(termMonths),
            formulaInputs: contractFormulaInputs,
          } : {
            packageName,
            loanType: loanType || undefined,
            termMonths: termMonths ? Number(termMonths) : undefined,
            loanAmount: contractLoanAmount || undefined,
          }),
          paymentMethod: paymentMethod || undefined,
          principalGraceMonths: paymentMethod === 'PRINCIPAL_GRACE' ? Number(principalGraceMonths) : undefined,
          contractNumber,
          contractType,
          notes: contractNotes.trim() || undefined,
          customFields: contractCustomFields
            .map((field) => ({ name: field.name.trim(), value: field.value.trim() }))
            .filter((field) => field.name),
        }),
      }, accessToken);
      setContracts((current) => [created, ...current]);
      setShowContractForm(false);
      setContractNumber('');
      setContractNotes('');
      setContractCustomFields([]);
      setPackageName('');
      setLoanType('');
      setTermMonths('');
      setContractProductId('');
      setContractLoanRequestId('');
      setContractLoanAmount('');
      setPaymentMethod('');
      setPrincipalGraceMonths('');
      setContractDocument(null);
      setFormulaVariables([]);
      setFormulaInputs({});
      setLoanCalculation(null);
      if (contractDocument) {
        const formData = new FormData();
        formData.append('file', contractDocument);
        try {
          await request<ContractDocument>(`/loan-contracts/${created.id}/documents`, {
            method: 'POST',
            body: formData,
          }, accessToken);
          setNotice('Đã tạo hợp đồng chờ duyệt và đính kèm tài liệu.');
        } catch (uploadError) {
          setError(`Hợp đồng đã được tạo, nhưng không thể tải tài liệu lên: ${errorMessage(uploadError, 'Vui lòng mở chi tiết hợp đồng để thử tải lại.')}`);
        }
      } else {
        setNotice('Đã tạo hợp đồng chờ duyệt.');
      }
    } catch (err) {
      setError(errorMessage(err, 'Không thể tạo hợp đồng.'));
    } finally {
      setSaving(false);
    }
  }

  async function calculateContract() {
    if (!contractProductId) return;
    setError('');
    setNotice('');
    try {
      const result = await request<LoanCalculation>(`/loan-products/${contractProductId}/calculate`, {
        method: 'POST',
        body: JSON.stringify({ principal: contractLoanAmount, termMonths: Number(termMonths), formulaInputs }),
      }, accessToken);
      setLoanCalculation({ inputKey: contractCalculationKey, result });
    } catch (calculationError) {
      setLoanCalculation(null);
      setError(errorMessage(calculationError, 'Không thể tính theo công thức sản phẩm.'));
    }
  }

  const inputClass = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
  const secondaryButtonClass = buttonVariants({ variant: 'outline', size: 'default' });
  const displayedStatusHistory = mergeConsecutiveStatusNotes(statusHistory);

  return (
    <main className="w-full min-w-0">
      <header className="mb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-950">Khách hàng</h1>
          <p className="mt-1 text-sm text-slate-600">Tra cứu, phân công và theo dõi hồ sơ trong phạm vi quyền được cấp.</p>
        </div>
      </header>

      {error && <Toast message={error} variant="error" onDismiss={() => setError('')} />}
      {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}

      <Dialog open={deleteCustomerConfirmOpen} onOpenChange={(open) => {
        setDeleteCustomerConfirmOpen(open);
        if (!open) setPendingDeleteCustomer(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xóa mềm hồ sơ khách hàng?</DialogTitle>
            <DialogDescription>
              Hồ sơ {pendingDeleteCustomer?.fullName ? `“${pendingDeleteCustomer.fullName}”` : 'này'} sẽ bị ẩn khỏi danh sách khách hàng.
              Hợp đồng, yêu cầu vay, lịch sử và các thông tin liên quan vẫn được giữ nguyên trong hệ thống.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setDeleteCustomerConfirmOpen(false)}>Hủy</Button>
            <Button type="button" variant="destructive" disabled={saving || !pendingDeleteCustomer} onClick={() => void deleteCustomer()}>
              {saving ? 'Đang xóa…' : 'Xóa mềm hồ sơ'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <section
        className={`mb-4 grid min-w-0 gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 ${canReadBranches && canViewCustomerBranch ? (canManageCustomers ? 'xl:grid-cols-5' : 'xl:grid-cols-4') : (canManageCustomers ? 'xl:grid-cols-4' : 'xl:grid-cols-3')}`}
        aria-label="Tìm kiếm và lọc khách hàng"
      >
        <div className="grid min-w-0 content-start gap-1 sm:col-span-2 xl:col-span-2">
          <label className="text-sm font-medium text-slate-800" htmlFor="customer-search">Tìm khách hàng</label>
          <div className="relative min-w-0">
            <Input id="customer-search" aria-label="Tìm khách hàng" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setCustomerPage(1); setLoading(true); }} placeholder="Tìm tên, số điện thoại, email" className="h-11 bg-white pr-9 text-sm md:h-10 [&::-webkit-search-cancel-button]:hidden" />
            {search && <button type="button" aria-label="Xóa tìm kiếm" onClick={() => { setSearch(''); setCustomerPage(1); }} className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <X aria-hidden="true" className="size-4" />
            </button>}
          </div>
        </div>
        <div className="grid min-w-0 gap-1">
          <span id="customer-status-filter-label" className="text-sm font-medium text-slate-800">Trạng thái</span>
          <Select value={statusFilter} itemToStringLabel={(value) => value === 'ALL'
            ? 'Tất cả trạng thái'
            : customerStatusName(typeof value === 'string' ? value : '', customerStatusDefinitions)} onValueChange={(value) => {
            if (typeof value === 'string') {
              setStatusFilter(value);
              setCustomerPage(1);
            }
          }}>
            <SelectTrigger aria-labelledby="customer-status-filter-label" className="w-full bg-white data-[size=default]:h-11 md:data-[size=default]:h-10">
              <SelectValue placeholder="Tất cả trạng thái" />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectItem value="ALL" label="Tất cả trạng thái">Tất cả trạng thái</SelectItem>
              {customerStatusDefinitions.map((status) => (
                <SelectItem value={status.code} key={status.code} label={status.name}>{status.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canReadBranches && canViewCustomerBranch && (
          <div className="grid min-w-0 gap-1">
            <span id="customer-branch-filter-label" className="text-sm font-medium text-slate-800">Chi nhánh</span>
            <Select value={branchFilter} itemToStringLabel={(value) => value === 'ALL'
              ? 'Tất cả chi nhánh'
              : activeBranches.find((branch) => branch.id === value)?.name ?? (typeof value === 'string' ? value : '')} onValueChange={(value) => {
              if (typeof value === 'string') {
                setBranchFilter(value);
                setCustomerPage(1);
              }
            }}>
              <SelectTrigger aria-labelledby="customer-branch-filter-label" className="w-full bg-white data-[size=default]:h-11 md:data-[size=default]:h-10">
                <SelectValue placeholder="Tất cả chi nhánh" />
              </SelectTrigger>
              <SelectContent align="start">
                <SelectItem value="ALL">Tất cả chi nhánh</SelectItem>
                {branches.filter((branch) => branch.status === 'ACTIVE').map((branch) => (
                  <SelectItem key={branch.id} value={branch.id} label={branch.name}>{branch.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {canManageCustomers && canReadBranches && <button
          type="button"
          onClick={() => {
            setShowCreate(true);
            if (!branchId && activeBranches.length === 1) setBranchId(activeBranches[0].id);
          }}
          className="inline-flex h-10 items-center justify-center gap-2 self-end whitespace-nowrap rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span aria-hidden="true">＋</span>Thêm khách hàng
        </button>}
      </section>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-3xl" closeLabel="Đóng">
          <DialogHeader className="pr-10">
            <DialogTitle>Thêm khách hàng</DialogTitle>
            <DialogDescription>Nhập thông tin khách hàng và chọn chi nhánh trong phạm vi được cấp.</DialogDescription>
          </DialogHeader>
          <form id="create-customer-form" onSubmit={createCustomer} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid gap-1 text-sm font-medium text-slate-800">Họ tên *
              <input value={fullName} onChange={(event) => setFullName(event.target.value)} minLength={2} required className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Số điện thoại *
              <input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" required className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Email
              <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Ngày sinh
              <input value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} type="date" className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">CCCD
              <input value={cccd} onChange={(event) => setCccd(event.target.value)} maxLength={32} className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Địa chỉ
              <input value={address} onChange={(event) => setAddress(event.target.value)} maxLength={500} className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Quê quán
              <input value={placeOfOrigin} onChange={(event) => setPlaceOfOrigin(event.target.value)} maxLength={160} className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Giới tính
              <select value={sex} onChange={(event) => setSex(event.target.value)} className={inputClass}>
                <option value="">Chọn giới tính (không bắt buộc)</option>
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Nơi cấp
              <input value={placeOfIssue} onChange={(event) => setPlaceOfIssue(event.target.value)} maxLength={160} className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Nguồn dữ liệu *
              <input value={provenance} onChange={(event) => setProvenance(event.target.value)} minLength={2} required className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-800">Chi nhánh *
              <select value={branchId} onChange={(event) => setBranchId(event.target.value)} required className={inputClass}>
                <option value="">Chọn chi nhánh trong phạm vi được cấp</option>
                {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
              </select>
            </label>
          </form>
          {activeBranches.length === 0 && <p className="text-sm text-amber-800">Không có chi nhánh hoạt động trong phạm vi được cấp.</p>}
          <DialogFooter>
            <button type="button" onClick={() => setShowCreate(false)} className={secondaryButtonClass}>
              Hủy
            </button>
            <button type="submit" form="create-customer-form" disabled={saving || activeBranches.length === 0} className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85 disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? 'Đang lưu…' : 'Lưu khách hàng'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {mobileDetailOpen && <button
        type="button"
        aria-label="Đóng chi tiết khách hàng"
        onClick={() => setMobileDetailOpen(false)}
        className="fixed inset-0 z-40 bg-slate-950/40 xl:hidden"
      />}
      <div className="grid gap-4 xl:grid-cols-12">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white xl:col-span-8" aria-labelledby="customer-list-heading">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <div>
              <h2 id="customer-list-heading" className="font-semibold text-slate-950">Danh sách khách hàng</h2>
              <p className="text-sm text-slate-600">{loading ? 'Đang tải…' : `${visibleCustomers.length}${hasNextCustomerPage ? '+' : ''} khách hàng · Trang ${customerPage}`}</p>
            </div>
          </div>
          {loading
            ? <p className="p-4 text-sm text-slate-600">Đang tải dữ liệu khách hàng…</p>
            : customerListError
              ? <div className="p-6 text-center text-sm text-slate-600">
                Không thể tải danh sách khách hàng.
                <button type="button" onClick={() => refreshCustomerPage()} className="ml-1 font-semibold text-teal-700 underline">Thử lại</button>
              </div>
            : visibleCustomers.length
              ? <>
                {canAssignCustomers && <form onSubmit={bulkAssignAdviser} className="grid gap-3 border-b border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(9rem,auto)_minmax(12rem,1fr)_minmax(12rem,1fr)_auto_auto] xl:items-end">
                  <p className="text-sm font-medium text-slate-800" aria-live="polite">Đã chọn {bulkSelectedCustomers.size}/{MAX_BULK_ASSIGNMENT_CUSTOMERS}</p>
                  <label className="grid min-w-0 gap-1 text-sm font-medium text-slate-800">
                    Nhân viên chăm sóc
                    <Combobox
                      ariaLabel="Chọn nhân viên chăm sóc"
                      placeholder="Chọn một nhân viên"
                      searchPlaceholder="Tìm theo tên hoặc tài khoản"
                      emptyMessage="Không tìm thấy nhân viên."
                      options={adviserOptions}
                      value={bulkAdviserId}
                      onValueChange={setBulkAdviserId}
                      disabled={saving}
                    />
                  </label>
                  <label className="grid min-w-0 gap-1 text-sm font-medium text-slate-800">
                    Lý do phân công (không bắt buộc)
                    <Input value={bulkAssignmentReason} onChange={(event) => setBulkAssignmentReason(event.target.value)} minLength={2} maxLength={1000} placeholder="Nhập nếu cần" className="bg-white" />
                  </label>
                  <button type="submit" disabled={saving || bulkSelectedCustomers.size === 0 || !bulkAdviserId || !eligibleBulkAdvisers.some((adviser) => adviser.id === bulkAdviserId)} className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85 disabled:cursor-not-allowed disabled:opacity-50">
                    {saving ? 'Đang phân công…' : 'Phân công'}
                  </button>
                  {/* <button type="button" disabled={saving || bulkSelectedCustomers.size === 0} onClick={() => { setBulkSelectedCustomers(new Map()); setBulkAdviserId(''); setBulkAssignmentReason(''); }} className={secondaryButtonClass}>
                    Bỏ chọn
                  </button> */}
                  {bulkSelectedCustomers.size > 0 && !canReadUsers && <p className="text-xs text-amber-800 sm:col-span-2 xl:col-span-full">Bạn cần quyền đọc danh sách nhân viên để chọn người chăm sóc.</p>}
                  {bulkSelectedCustomers.size > 0 && canReadUsers && eligibleBulkAdvisers.length === 0 && <p className="text-xs text-amber-800 sm:col-span-2 xl:col-span-full">Không có nhân viên chăm sóc đang hoạt động.</p>}
                </form>}
                <div className="overflow-x-auto">
                  <table className={`w-full ${canDeleteCustomers ? 'min-w-[760px]' : 'min-w-[680px]'} text-left text-sm`}>
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        {canAssignCustomers && <th className="w-12 px-4 py-3">
                          <input type="checkbox" aria-label="Chọn tất cả khách hàng trên trang này" checked={paginatedCustomers.length > 0 && paginatedCustomers.every((customer) => bulkSelectedCustomers.has(customer.id))} onChange={(event) => toggleCurrentPageSelection(event.target.checked)} className="size-4 accent-teal-700" />
                        </th>}
                        <th className="px-4 py-3">Khách hàng</th><th className="px-4 py-3 text-center"><span className="sr-only">Liên hệ</span><Phone aria-hidden="true" className="mx-auto size-4" /></th>{canViewCustomerBranch && <th className="px-4 py-3">Chi nhánh</th>}<th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Số hợp đồng</th>{canDeleteCustomers && <th className="sticky right-0 z-10 bg-slate-50 px-4 py-3 text-center">Thao tác</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedCustomers.map((customer) => (
                        <tr
                          key={customer.id}
                          onClick={(event) => {
                            if (window.matchMedia('(max-width: 1279px)').matches) mobileDetailTriggerRef.current = event.currentTarget;
                            void selectCustomer(customer);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              if (window.matchMedia('(max-width: 1279px)').matches) mobileDetailTriggerRef.current = event.currentTarget;
                              void selectCustomer(customer);
                            }
                          }}
                          tabIndex={0}
                          aria-selected={selected?.id === customer.id}
                          className={`group cursor-pointer border-t border-slate-100 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700 ${bulkSelectedCustomers.has(customer.id) ? 'bg-emerald-50/70' : ''} ${selected?.id === customer.id ? 'bg-teal-50' : ''}`}
                        >
                          {canAssignCustomers && <td className="px-4 py-3" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                            <input type="checkbox" aria-label={`Chọn ${customer.fullName}`} checked={bulkSelectedCustomers.has(customer.id)} onChange={(event) => toggleBulkCustomer(customer, event.target.checked)} className="size-4 accent-teal-700" />
                          </td>}
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-950">{customer.fullName}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{customer.email ?? 'Chưa có email'}</p>
                          </td>
                          <td className="px-4 py-3 text-center" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                            {phoneToTelUri(customer.phone)
                              ? <button type="button" aria-label={`Gọi ${customer.fullName}`} title={`Gọi ${customer.fullName}`} onClick={() => { window.location.href = phoneToTelUri(customer.phone)!; }} className="inline-flex size-9 items-center justify-center rounded-lg text-teal-700 transition-colors hover:bg-teal-50 hover:text-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700">
                                <Phone aria-hidden="true" className="size-4" />
                              </button>
                              : <span aria-label="Số điện thoại không hợp lệ" title="Số điện thoại không hợp lệ" className="inline-flex size-9 items-center justify-center text-slate-400">
                                <Phone aria-hidden="true" className="size-4" />
                              </span>}
                          </td>
                          {canViewCustomerBranch && <td className="px-4 py-3 text-slate-700">{customer.branchName ?? branches.find((branch) => branch.id === customer.branchId)?.name ?? '—'}</td>}
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${customerStatusBadgeClass(customer.status, customerStatusDefinitions)}`}
                              style={customerStatusBadgeStyle(customer.status, customerStatusDefinitions)}
                            >
                              {customerStatusName(customer.status, customerStatusDefinitions)}
                            </span>
                          </td>
                          <td className="px-4 py-3 tabular-nums text-slate-700">{customer.contractCount}</td>
                          {canDeleteCustomers && <td className={`sticky right-0 z-[1] bg-white px-4 py-2 text-center group-hover:bg-teal-50 ${bulkSelectedCustomers.has(customer.id) ? 'bg-emerald-50/70' : ''} ${selected?.id === customer.id ? 'bg-teal-50' : ''}`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Xóa mềm hồ sơ ${customer.fullName}`} title="Xóa mềm hồ sơ" disabled={saving} className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => { setPendingDeleteCustomer(customer); setDeleteCustomerConfirmOpen(true); }}>
                              <Trash2 aria-hidden="true" className="size-4" />
                            </Button>
                          </td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                  <p className="min-w-0 basis-full truncate text-xs tabular-nums text-slate-600 sm:basis-auto">
                    Hiển thị {(customerPage - 1) * customerPageSize + (visibleCustomers.length ? 1 : 0)}–{(customerPage - 1) * customerPageSize + visibleCustomers.length} khách hàng · Trang {customerPage}
                  </p>
                  <div className="grid min-w-0 shrink-0 justify-items-end gap-1">
                    <div className="flex items-center gap-3">
                      <label id="customer-page-size-label" className="text-xs text-slate-600">Mỗi trang</label>
                      <Select value={String(customerPageSize)} onValueChange={(value) => {
                        if (typeof value === 'string') setCustomerPageSize(Number(value));
                      }}>
                        <SelectTrigger aria-labelledby="customer-page-size-label" className="w-[4.5rem] bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent align="end">
                          {CUSTOMER_PAGE_SIZES.map((pageSize) => <SelectItem value={String(pageSize)} key={pageSize}>{pageSize}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <nav aria-label="Phân trang khách hàng" className="flex shrink-0 items-center gap-1">
                        <button type="button" aria-label="Trang trước" disabled={customerPage === 1 || loading} onClick={goToPreviousCustomerPage} className="inline-flex size-9 items-center justify-center rounded-lg border border-transparent text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">‹</button>
                        <form onSubmit={submitCustomerPageJump} className="flex items-center gap-1">
                          <label htmlFor="customer-page-number" className="text-xs text-slate-600">Trang</label>
                          <Input
                            id="customer-page-number"
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            aria-label="Số trang muốn đến"
                            aria-invalid={Boolean(customerPageJumpError)}
                            aria-describedby={customerPageJumpError ? 'customer-page-jump-error' : undefined}
                            value={customerPageDraft}
                            disabled={loading}
                            onChange={(event) => {
                              setCustomerPageDraft(event.target.value);
                              setCustomerPageJumpError('');
                            }}
                            className="h-10 w-16 rounded-lg bg-white px-2 text-center text-base tabular-nums md:h-9 md:text-sm"
                          />
                          <button type="submit" disabled={loading} className="inline-flex h-10 min-w-9 items-center justify-center rounded-lg border border-slate-200 px-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 md:h-9">
                            Đi
                          </button>
                        </form>
                        <button type="button" aria-label="Trang sau" disabled={!hasNextCustomerPage || loading} onClick={goToNextCustomerPage} className="inline-flex size-9 items-center justify-center rounded-lg border border-transparent text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">›</button>
                      </nav>
                    </div>
                    <p id="customer-page-jump-error" role="alert" aria-live="polite" className="min-h-4 max-w-full text-right text-xs text-rose-700">
                      {customerPageJumpError}
                    </p>
                  </div>
                </div>
              </>
              : <div className="p-8 text-center text-sm text-slate-600">
                Không tìm thấy khách hàng phù hợp.
                {(search || statusFilter !== 'ALL' || branchFilter !== 'ALL') && <button className="ml-1 font-semibold text-teal-700 underline" onClick={() => { setSearch(''); setStatusFilter('ALL'); setBranchFilter('ALL'); setCustomerPage(1); }}>Xóa bộ lọc</button>}
              </div>}
        </section>

        <section
          className={mobileDetailOpen
            ? 'fixed inset-3 z-50 max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl xl:static xl:z-auto xl:col-span-4 xl:max-h-[calc(100dvh-2rem)] xl:shadow-none'
            : 'hidden xl:sticky xl:top-4 xl:col-span-4 xl:block xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto'}
          aria-labelledby="customer-detail-heading"
          role={mobileDetailOpen ? 'dialog' : undefined}
          aria-modal={mobileDetailOpen ? true : undefined}
          data-customer-detail-dialog={mobileDetailOpen ? '' : undefined}
        >
          {selected
            ? <>
              <div className="relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-slate-200 pb-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-[0.12em] text-teal-700">HỒ SƠ KHÁCH HÀNG</p>
                  <h2 id="customer-detail-heading" className="mt-1 break-words text-xl font-semibold text-slate-950">{selected.fullName}</h2>
                  <p className="mt-1 grid min-w-0 gap-0.5 text-sm text-slate-600">
                    <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">{customerPhoneReadOnly ? MASKED_CUSTOMER_PHONE : selected.phone}</span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{selected.email ?? 'Chưa có email'}</span>
                  </p>
                </div>
                {selectedPhoneTelUri && (
                  <a
                    href={selectedPhoneTelUri}
                    aria-label={`Gọi cho ${selected.fullName}`}
                    onClick={(event) => {
                      if (!window.matchMedia('(max-width: 1279px)').matches) event.preventDefault();
                    }}
                    className="mr-10 mt-1 inline-flex rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 xl:mr-0"
                  >
                    <QRCodeSVG
                      value={selectedPhoneTelUri}
                      size={96}
                      level="M"
                      marginSize={4}
                      title={`Chạm để gọi hoặc quét mã để gọi cho ${selected.fullName}`}
                      className="size-20 xl:size-24"
                    />
                  </a>
                )}
                <button
                  ref={mobileDetailCloseRef}
                  type="button"
                  aria-label="Đóng chi tiết khách hàng"
                  onClick={() => setMobileDetailOpen(false)}
                  className="absolute right-0 top-0 inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 xl:hidden"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
                {selectedPhoneTelUri && (
                  <p className="col-span-2 text-xs text-slate-600">
                    Quét mã bằng camera để mở ứng dụng gọi điện, sau đó xác nhận cuộc gọi.
                  </p>
                )}
                {!selectedPhoneTelUri && <p className="col-span-2 text-sm text-red-700" role="alert">Không thể tạo mã QR vì số điện thoại không đúng định dạng.</p>}
                <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex max-w-full rounded-full border px-2.5 py-1 text-xs font-semibold [overflow-wrap:anywhere] ${customerStatusBadgeClass(selected.status, customerStatusDefinitions)}`}
                    style={customerStatusBadgeStyle(selected.status, customerStatusDefinitions)}
                  >
                    {customerStatusName(selected.status, customerStatusDefinitions)}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    {canManageCustomers && !loadingDetail && selected.cccd !== undefined && !showEdit && <button type="button" onClick={() => setShowEdit(true)} className={secondaryButtonClass}>Sửa hồ sơ</button>}
                    {!loadingDetail && <button type="button" onClick={() => setStatusProgressOpen(true)} className={secondaryButtonClass}>Tiến trình trạng thái</button>}
                  </div>
                </div>
              </div>

              {loadingDetail
                ? <p className="py-6 text-sm text-slate-600">Đang tải chi tiết hồ sơ…</p>
                : <>
                  {showEdit && <Dialog open={showEdit} onOpenChange={setShowEdit}>
                    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-3xl" closeLabel="Đóng">
                      <DialogHeader className="shrink-0 pr-10">
                        <DialogTitle>Sửa hồ sơ khách hàng</DialogTitle>
                        <DialogDescription>Cập nhật thông tin của khách hàng {selected.fullName}.</DialogDescription>
                      </DialogHeader>
                      <form id="edit-customer-form" onSubmit={updateCustomer} className="grid min-h-0 gap-3 overflow-y-auto py-1 sm:grid-cols-2">
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Họ tên *
                        <input name="fullName" defaultValue={selected.fullName} minLength={2} maxLength={160} required className={inputClass} />
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Số điện thoại *
                        {canEditCustomerPhone
                          ? <input name="phone" defaultValue={selected.phone} type="tel" minLength={8} maxLength={32} required className={inputClass} />
                          : <input value={MASKED_CUSTOMER_PHONE} type="text" disabled aria-label="Số điện thoại được ẩn và không thể chỉnh sửa" className={`${inputClass} cursor-not-allowed bg-slate-100 text-slate-500`} />}
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Email
                        <input name="email" defaultValue={selected.email ?? ''} type="email" maxLength={254} className={inputClass} />
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Ngày sinh
                        <input name="dateOfBirth" defaultValue={selected.dateOfBirth?.slice(0, 10) ?? ''} type="date" className={inputClass} />
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">CCCD
                        <input name="cccd" defaultValue={selected.cccd ?? ''} maxLength={32} className={inputClass} />
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Địa chỉ
                        <input name="address" defaultValue={selected.address ?? ''} maxLength={500} className={inputClass} />
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Quê quán
                        <input name="placeOfOrigin" defaultValue={selected.placeOfOrigin ?? ''} maxLength={160} className={inputClass} />
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Giới tính
                        <select name="sex" defaultValue={selected.sex ?? ''} className={inputClass}>
                          <option value="">Chọn giới tính (không bắt buộc)</option>
                          <option value="Nam">Nam</option>
                          <option value="Nữ">Nữ</option>
                          <option value="Khác">Khác</option>
                        </select>
                      </label>
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Nơi cấp
                        <input name="placeOfIssue" defaultValue={selected.placeOfIssue ?? ''} maxLength={160} className={inputClass} />
                      </label>
                      {canChangeCustomerBranch && <label className="grid gap-1 text-sm font-medium text-slate-800">Chi nhánh *
                        <select name="branchId" defaultValue={selected.branchId} required className={inputClass}>
                          {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
                        </select>
                      </label>}
                      </form>
                      <DialogFooter className="shrink-0">
                        <button type="button" disabled={saving} onClick={() => setShowEdit(false)} className={secondaryButtonClass}>Hủy</button>
                        <button type="submit" form="edit-customer-form" disabled={saving} className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/85 disabled:cursor-not-allowed disabled:opacity-60">
                          {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
                        </button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>}
                  <div className="my-4">
                      <AccordionItem title="Thông tin chi tiết hồ sơ" headingLevel={4}>
                        <dl className="grid grid-cols-2 gap-3 text-sm">
                          <div><dt className="text-slate-500">Nguồn</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.provenance}</dd></div>
                          <div><dt className="text-slate-500">Xác minh</dt><dd className="mt-1 font-medium text-slate-900">{selected.verificationStatus === 'VERIFIED' ? 'Đã xác minh' : 'Chưa xác minh'}</dd></div>
                          <div><dt className="text-slate-500">Ngày sinh</dt><dd className="mt-1 font-medium text-slate-900">{formatDateOfBirth(selected.dateOfBirth)}</dd></div>
                          <div><dt className="text-slate-500">CCCD</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.cccd ?? '—'}</dd></div>
                          <div><dt className="text-slate-500">Giới tính</dt><dd className="mt-1 font-medium text-slate-900">{selected.sex ?? '—'}</dd></div>
                          <div><dt className="text-slate-500">Quê quán</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.placeOfOrigin ?? '—'}</dd></div>
                          <div><dt className="text-slate-500">Nơi cấp</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.placeOfIssue ?? '—'}</dd></div>
                          <div className="col-span-2"><dt className="text-slate-500">Địa chỉ</dt><dd className="mt-1 max-w-[30ch] break-words font-medium text-slate-900">{selected.address ?? '—'}</dd></div>
                          <div><dt className="text-slate-500">Tạo lúc</dt><dd className="mt-1 font-medium text-slate-900">{date(selected.createdAt)}</dd></div>
                        </dl>
                      </AccordionItem>
                  </div>

                  <Dialog
                    open={statusProgressOpen}
                    modal
                    disablePointerDismissal
                    onOpenChange={(open, eventDetails) => {
                      if (open || eventDetails.reason === 'close-press') setStatusProgressOpen(open);
                    }}
                  >
                    <DialogContent
                      className="flex max-h-[calc(100dvh-2rem)] w-fit flex-col overflow-hidden max-w-[calc(100vw-2rem)] sm:max-w-none"
                      style={{
                        width: `min(${customerStatusGraphLayout.width + 82}px, calc(100vw - 2rem))`,
                        maxWidth: 'calc(100vw - 2rem)',
                      }}
                      closeLabel="Đóng tiến trình trạng thái"
                    >
                      <DialogHeader className="shrink-0">
                        <DialogTitle>Sơ đồ luồng chuyển đổi trạng thái</DialogTitle>
                        <DialogDescription>Tiến trình trạng thái hiện tại của khách hàng {selected.fullName}.</DialogDescription>
                      </DialogHeader>
                  <section className="flex min-h-0 flex-col gap-2 py-2" aria-label="Sơ đồ chuyển đổi trạng thái khách hàng">
                    <div className="min-w-0">
                      <div ref={workflowCanvasRef} className="max-h-[min(62dvh,720px)] w-full max-w-full overflow-auto overscroll-contain rounded-xl border border-slate-200 bg-slate-50/70 p-2 sm:p-4">
                            <svg
                              viewBox={`0 0 ${customerStatusGraphLayout.width} ${customerStatusGraphLayout.height}`}
                              role="img"
                              aria-label={`Sơ đồ trạng thái khách hàng. Trạng thái hiện tại: ${customerStatusName(selected.status, customerStatusDefinitions)}.`}
                              className="block h-auto max-w-none"
                              style={{ width: `${customerStatusGraphLayout.width}px` }}
                            >
                              <title>Sơ đồ chuyển đổi trạng thái khách hàng</title>
                              <defs>
                                {customerStatusDiagramNodes.map((status, index) => {
                                  const color = customerStatusColorHex(status.color);
                                  return (
                                    <marker key={status.code} id={`customer-status-arrow-${index}`} markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto" markerUnits="userSpaceOnUse">
                                      <path d="M 0 0 L 9 4.5 L 0 9 z" fill={color} />
                                    </marker>
                                  );
                                })}
                              </defs>

                              {customerStatusDiagramTransitions.map((transition) => {
                                const fromIndex = customerStatusDiagramNodeIndex.get(transition.fromCode);
                                const toIndex = customerStatusDiagramNodeIndex.get(transition.toCode);
                                if (fromIndex === undefined || toIndex === undefined) return null;
                                const fromPoint = customerStatusGraphLayout.positions.get(transition.fromCode);
                                const toPoint = customerStatusGraphLayout.positions.get(transition.toCode);
                                if (!fromPoint || !toPoint) return null;
                                const siblingTransitions = customerStatusDiagramTransitions
                                  .filter(({ fromCode }) => fromCode === transition.fromCode)
                                  .sort((left, right) => (customerStatusGraphLayout.positions.get(left.toCode)?.x ?? 0)
                                    - (customerStatusGraphLayout.positions.get(right.toCode)?.x ?? 0));
                                const branchIndex = siblingTransitions.findIndex(({ toCode }) => toCode === transition.toCode);
                                const incomingTransitions = customerStatusDiagramTransitions
                                  .filter(({ toCode }) => toCode === transition.toCode)
                                  .sort((left, right) => (customerStatusGraphLayout.positions.get(left.fromCode)?.x ?? 0)
                                    - (customerStatusGraphLayout.positions.get(right.fromCode)?.x ?? 0));
                                const targetBranchIndex = incomingTransitions.findIndex(({ fromCode }) => fromCode === transition.fromCode);
                                const geometry = statusGraphEdge(
                                  fromPoint,
                                  toPoint,
                                  customerStatusGraphLayout.cardWidth,
                                  branchIndex,
                                  siblingTransitions.length,
                                  targetBranchIndex,
                                  incomingTransitions.length,
                                  customerStatusGraphLayout.width,
                                );
                                const startsHere = transition.fromCode === selected.status;
                                const fromStatus = customerStatusDiagramNodes[fromIndex];
                                const toStatus = customerStatusDiagramNodes[toIndex];
                                const edgeColor = customerStatusColorHex(fromStatus.color);
                                return (
                                  <g key={`${transition.fromCode}:${transition.toCode}`}>
                                    <path
                                      d={geometry.d}
                                      fill="none"
                                      stroke={edgeColor}
                                      strokeWidth={startsHere ? 2.75 : 2.25}
                                      strokeDasharray={transition.requiresReason ? '7 5' : transition.isDisplayOnly || !fromStatus.isActive || !toStatus.isActive ? '2 4' : undefined}
                                      markerEnd={`url(#customer-status-arrow-${fromIndex})`}
                                      opacity={startsHere ? 1 : 0.72}
                                    />
                                  </g>
                                );
                              })}

                              {customerStatusDiagramNodes.map((status, index) => {
                                const point = customerStatusGraphLayout.positions.get(status.code);
                                if (!point) return null;
                                const outgoingCount = customerStatusDiagramTransitions.filter(({ fromCode }) => fromCode === status.code).length;
                                const isCurrent = status.code === selected.status;
                                const maxLabelLength = Math.max(12, Math.floor((customerStatusGraphLayout.cardWidth - 48) / 7));
                                const label = status.name.length > maxLabelLength ? `${status.name.slice(0, maxLabelLength - 1)}…` : status.name;
                                return (
                                  <g key={status.code} aria-current={isCurrent ? 'step' : undefined} opacity={status.isActive ? 1 : 0.65}>
                                    <title>{`${status.name}${isCurrent ? ' — trạng thái hiện tại' : ''}${!status.isActive ? ' — đã ngừng dùng' : ''}`}</title>
                                    <rect
                                      x={point.x - customerStatusGraphLayout.cardWidth / 2}
                                      y={point.y - statusGraphCardHeight / 2}
                                      width={customerStatusGraphLayout.cardWidth}
                                      height={statusGraphCardHeight}
                                      rx="14"
                                      fill={isCurrent ? '#f0fdfa' : 'white'}
                                      stroke={isCurrent ? '#0f766e' : '#cbd5e1'}
                                      strokeWidth={isCurrent ? 3 : 1.5}
                                    />
                                    <circle cx={point.x - customerStatusGraphLayout.cardWidth / 2 + 16} cy={point.y - 7} r="5" fill={customerStatusColorHex(status.color)} />
                                    <text x={point.x - customerStatusGraphLayout.cardWidth / 2 + 27} y={point.y - 4} fontSize="11" fontWeight="600" fill="#0f172a">{label}</text>
                                    <text x={point.x - customerStatusGraphLayout.cardWidth / 2 + 27} y={point.y + 15} fontSize="9" fill="#64748b">
                                      {isCurrent ? 'Hiện tại' : !status.isActive ? 'Đã ngừng dùng' : status.code === 'CONVERTED' || outgoingCount === 0 ? 'Trạng thái kết thúc' : 'Trạng thái quy trình'}
                                    </text>
                                    {status.code === 'CONVERTED' && (
                                      <text x={point.x + customerStatusGraphLayout.cardWidth / 2 - 8} y={point.y - 12} textAnchor="end" fontSize="8" fill="#64748b" className="border-red-500 text-red-700">Kết thúc</text>
                                    )}
                                  </g>
                                );
                              })}
                            </svg>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-teal-700" />Trạng thái hiện tại</span>
                        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 bg-slate-400" />Chuyển đổi không bắt buộc ghi chú</span>
                        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 border-t border-dashed border-slate-500" />Bắt buộc ghi chú</span>
                        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 border-t border-dotted border-slate-400" />Nhánh xem trước hoặc trạng thái đã ngừng dùng</span>
                      </div>
                      <p className={`mt-1 text-xs ${customerStatusWorkflow.isEnforced ? 'text-teal-800' : 'text-amber-700'}`}>
                        {customerStatusWorkflow.isEnforced
                          ? 'Quy tắc đang được thực thi; chỉ các nhánh đã cấu hình được chấp nhận.'
                          : 'Sơ đồ đang ở chế độ xem trước; thao tác chuyển trạng thái vẫn linh hoạt.'}
                        {selected.status !== 'CONVERTED' && ' Duyệt hợp đồng đủ điều kiện vẫn có thể tự động chuyển sang Đã chuyển đổi.'}
                      </p>
                    </div>
                  </section>
                    </DialogContent>
                  </Dialog>

                  <section className="border-t border-slate-200 py-4" aria-labelledby="customer-status-heading">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 id="customer-status-heading" className="font-semibold text-slate-950">Trạng thái khách hàng</h3>
                        {/* <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${customerStatusBadgeClass(selected.status, customerStatusDefinitions)}`}>
                          Hiện tại: {customerStatusName(selected.status, customerStatusDefinitions)}
                        </span> */}
                      </div>
                      {canManageCustomers && (
                        <button type="button" className="text-sm font-semibold text-teal-700 hover:underline" onClick={() => setShowStatusForm((value) => !value)}>
                          {showStatusForm ? 'Đóng' : 'Cập nhật'}
                        </button>
                      )}
                    </div>
                    {canManageCustomers && showStatusForm && <form onSubmit={changeStatus} className="mt-3 grid gap-2">
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Trạng thái mới
                        <select value={statusDraft} onChange={(event) => setStatusDraft(event.target.value)} className={inputClass}>
                          {selectableCustomerStatuses.map((status) => (
                            <option value={status.code} key={status.code}>{status.name}</option>
                          ))}
                        </select>
                      </label>
                      {/* <div className="flex items-center gap-2 text-xs text-slate-600">
                        Màu trạng thái
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${customerStatusBadgeClass(statusDraft, customerStatusDefinitions)}`}>
                          {customerStatusName(statusDraft, customerStatusDefinitions)}
                        </span>
                      </div> */}
                      <label className="grid gap-1 text-sm font-medium text-slate-800">
                        Ghi chú {selectedStatusTransition?.requiresReason ? '(bắt buộc)' : '(không bắt buộc)'}
                        <textarea
                          value={statusReason}
                          onChange={(event) => setStatusReason(event.target.value)}
                          minLength={2}
                          maxLength={1000}
                          rows={2}
                          required={Boolean(selectedStatusTransition?.requiresReason)}
                          className={inputClass}
                        />
                      </label>
                      <button
                        disabled={saving
                          || (statusDraft === selected.status && statusReason.trim().length < 2)
                          || (selectedStatusTransition?.requiresReason === true && statusReason.trim().length < 2)}
                        className={secondaryButtonClass}
                      >
                        {statusDraft === selected.status ? 'Lưu ghi chú' : 'Lưu trạng thái'}
                      </button>
                    </form>}
                    <div className="mt-4">
                      <AccordionItem
                        title={
                          displayedStatusHistory.length > 0
                            ? `Lịch sử trạng thái và ghi chú (${displayedStatusHistory.length}${statusHistoryCursor ? '+' : ''} cập nhật)`
                            : 'Lịch sử trạng thái và ghi chú'
                        }
                        headingLevel={4}
                      >
                        {statusHistoryLoading && statusHistory.length === 0 ? (
                          <p className="mt-3 text-sm text-slate-600" role="status">Đang tải lịch sử cập nhật…</p>
                        ) : statusHistory.length > 0 ? (
                          <ol className="mt-3 text-sm" aria-label="Các lần thay đổi trạng thái khách hàng">
                            {displayedStatusHistory.map((entry, index) => (
                              <li className="relative flex gap-3 pb-5 last:pb-0" key={entry.id}>
                                {index < displayedStatusHistory.length - 1 && (
                                  <span className="absolute bottom-1 left-[15px] top-8 w-0.5 bg-slate-200" aria-hidden="true" />
                                )}
                                <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600">
                                  <History className="size-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0 flex-1 pt-1.5">
                                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {entry.fromStatus === entry.toStatus ? (
                                        <span className="text-xs font-medium text-slate-600">
                                          Ghi chú · {customerStatusName(entry.toStatus, customerStatusDefinitions)}
                                        </span>
                                      ) : (
                                        <>
                                          <span
                                            className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${customerStatusBadgeClass(entry.fromStatus, customerStatusDefinitions)}`}
                                            style={customerStatusBadgeStyle(entry.fromStatus, customerStatusDefinitions)}
                                          >
                                            {customerStatusName(entry.fromStatus, customerStatusDefinitions)}
                                          </span>
                                          <span className="text-slate-400" aria-hidden="true">→</span>
                                          <span
                                            className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${customerStatusBadgeClass(entry.toStatus, customerStatusDefinitions)}`}
                                            style={customerStatusBadgeStyle(entry.toStatus, customerStatusDefinitions)}
                                          >
                                            {customerStatusName(entry.toStatus, customerStatusDefinitions)}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                    <time className="shrink-0 text-xs tabular-nums text-slate-500 sm:whitespace-nowrap" dateTime={entry.changedAt}>
                                      {dateTime(entry.changedAt)}
                                    </time>
                                  </div>
                                  {entry.reason && <p className="mt-1 whitespace-pre-line break-words text-pretty text-slate-700">Ghi chú: {entry.reason}</p>}
                                  <p className="mt-1 text-xs text-slate-500">
                                    {entry.changedBy ?? 'Không xác định người cập nhật'}
                                  </p>
                                </div>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="mt-3 text-sm text-slate-600">Chưa có lịch sử cập nhật trạng thái.</p>
                        )}
                        {statusHistoryError && (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <p className="text-sm text-red-700" role="alert">{statusHistoryError}</p>
                            <button
                              type="button"
                              className="text-sm font-semibold text-teal-700 hover:underline"
                              disabled={statusHistoryLoading}
                              onClick={() => void loadCustomerStatusHistory(
                                selected.id,
                                selectionVersion.current,
                                statusHistoryCursor ?? undefined,
                              )}
                            >
                              Thử lại
                            </button>
                          </div>
                        )}
                        {statusHistoryCursor && (
                          <button
                            type="button"
                            className="ml-11 mt-2 text-sm font-medium text-teal-700 hover:underline disabled:cursor-wait disabled:opacity-60"
                            disabled={statusHistoryLoading}
                            onClick={() => void loadCustomerStatusHistory(selected.id, selectionVersion.current, statusHistoryCursor)}
                          >
                            {statusHistoryLoading ? 'Đang tải…' : 'Xem lịch sử cũ hơn'}
                          </button>
                        )}
                      </AccordionItem>
                    </div>
                  </section>

                  <section className="border-t border-slate-200 py-4" aria-labelledby="assignment-heading">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 id="assignment-heading" className="font-semibold text-slate-950">Tư vấn viên phụ trách</h3>
                      {canAssignCustomers && canReadUsers && <button type="button" className="text-sm font-semibold text-teal-700 hover:underline" onClick={() => setShowAssignmentForm((value) => !value)}>
                        {showAssignmentForm ? 'Đóng' : currentAssignment ? 'Đổi phân công' : 'Phân công'}
                      </button>}
                    </div>
                    {currentAssignment
                      ? <p className="mt-2 text-sm text-slate-700">{currentAssignment.adviser.displayName} <span className="text-slate-500">· từ {date(currentAssignment.assignedAt)}</span></p>
                      : <p className="mt-2 text-sm text-slate-600">Chưa có tư vấn viên chính.</p>}
                    {canAssignCustomers && !canReadUsers && <p className="mt-2 text-sm text-amber-800">Không có quyền đọc danh sách nhân viên để chọn tư vấn viên.</p>}
                    {showAssignmentForm && <form onSubmit={assignAdviser} className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3">
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Tư vấn viên
                        <Combobox
                          ariaLabel="Chọn nhân viên chăm sóc"
                          placeholder="Chọn nhân viên đang hoạt động"
                          searchPlaceholder="Tìm theo tên hoặc tài khoản"
                          emptyMessage="Không tìm thấy nhân viên."
                          options={adviserOptions}
                          value={adviserId}
                          onValueChange={setAdviserId}
                          disabled={saving}
                        />
                      </label>
                      {eligibleAdvisers.length === 0 && <p className="text-sm text-amber-800">Không có tư vấn viên đang hoạt động.</p>}
                      <label className="grid gap-1 text-sm font-medium text-slate-800">Lý do phân công (không bắt buộc)
                        <textarea value={assignmentReason} onChange={(event) => setAssignmentReason(event.target.value)} minLength={2} maxLength={1000} rows={2} className={inputClass} />
                      </label>
                      <button disabled={saving || !eligibleAdvisers.length || !eligibleAdvisers.some((adviser) => adviser.id === adviserId)} className={secondaryButtonClass}>Lưu phân công</button>
                    </form>}
                    {assignments.length > 1 && <details className="mt-3 text-sm">
                      <summary className="cursor-pointer font-medium text-teal-800">Lịch sử phân công ({assignments.length})</summary>
                      <ul className="mt-2 space-y-2 border-l border-slate-200 pl-3">
                        {assignments.map((assignment) => <li key={assignment.id} className="text-slate-700">
                          <span className="font-medium">{assignment.adviser.displayName}</span>
                          <span className="text-slate-500"> · {date(assignment.assignedAt)}{assignment.endedAt ? ` – ${date(assignment.endedAt)}` : ' – hiện tại'}</span>
                        </li>)}
                      </ul>
                    </details>}
                  </section>

                  {canReviewDuplicates && (
                    <AccordionItem title={`Hồ sơ có thể trùng (${duplicates.length})`} headingLevel={4}>
                    {duplicates.length
                      ? <ul className="mt-3 space-y-3">
                        {duplicates.map((candidate) => <li key={candidate.id} className="rounded-lg border border-slate-200 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="font-medium text-slate-900">{candidate.candidateCustomer.fullName}</p>
                              <p className="mt-1 text-sm text-slate-600">{customerPhoneReadOnly ? MASKED_CUSTOMER_PHONE : candidate.candidateCustomer.phone} · {candidate.candidateCustomer.email ?? 'Chưa có email'}</p>
                              <p className="mt-1 text-xs text-slate-500">{candidate.matchReasons.map((reason) => matchReasonLabels[reason] ?? reason).join(' · ')}</p>
                            </div>
                            <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">{label(candidate.status)}</span>
                          </div>
                          {candidate.resolutionReason && <p className="mt-2 text-xs text-slate-600">Lý do rà soát: {candidate.resolutionReason}</p>}
                          {candidate.status === 'OPEN' && canReviewDuplicates && (
                            duplicateAction?.candidateId === candidate.id
                              ? <form onSubmit={resolveDuplicate} className="mt-3 grid gap-2">
                                <p className="text-sm font-medium text-slate-800">{duplicateAction.status === 'CONFIRMED_DUPLICATE' ? 'Xác nhận đây là hồ sơ trùng' : 'Xác nhận hai hồ sơ không trùng'}</p>
                                <label className="grid gap-1 text-xs font-medium text-slate-700">Lý do (tối thiểu 2 ký tự)
                                  <textarea value={duplicateReason} onChange={(event) => setDuplicateReason(event.target.value)} required minLength={2} maxLength={1000} rows={2} className={inputClass} />
                                </label>
                                <div className="flex flex-wrap gap-2">
                                  <button disabled={saving} className={secondaryButtonClass}>Xác nhận rà soát</button>
                                  <button type="button" onClick={() => { setDuplicateAction(null); setDuplicateReason(''); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Hủy</button>
                                </div>
                              </form>
                              : <div className="mt-3 flex flex-wrap gap-2">
                                <button type="button" disabled={saving} onClick={() => setDuplicateAction({ candidateId: candidate.id, status: 'CONFIRMED_DUPLICATE' })} className={secondaryButtonClass}>Xác nhận trùng</button>
                                <button type="button" disabled={saving} onClick={() => setDuplicateAction({ candidateId: candidate.id, status: 'NOT_DUPLICATE' })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Không trùng</button>
                              </div>
                          )}
                        </li>)}
                      </ul>
                      : <p className="mt-2 text-sm text-slate-600">Không có ứng viên trùng hiện tại.</p>}
                    <p className="mt-3 text-xs text-slate-500">Quyết định rà soát được lưu audit; hồ sơ không tự động gộp.</p>
                    </AccordionItem>
                  )}

                  <div className="border-t border-slate-200 pt-4">
                    <Dialog
                      open={canManageRequests && showRequestForm}
                      onOpenChange={(open) => {
                        setShowRequestForm(open);
                        if (open) setRequestFormError('');
                      }}
                      disablePointerDismissal
                    >
                      <AccordionItem
                        title={`Yêu cầu vay (${requests.length})`}
                        headingLevel={4}
                        headerAction={canManageRequests
                          ? <DialogTrigger render={<Button type="button" variant="outline">Tạo yêu cầu</Button>} />
                          : undefined}
                      >
                        {requests.length
                          ? <ul className="mt-2 space-y-2">
                            {requests.map((item) => <li className="rounded-lg bg-slate-50 p-3 text-sm" key={item.id}>
                              <div className="min-w-0">
                                <ExpandableText id={`loan-request-topic-${item.id}`} text={item.topic} className="font-medium text-slate-900" />
                                <ExpandableText id={`loan-request-notes-${item.id}`} text={item.notes ?? 'Không có ghi chú'} className="mt-1 text-slate-600" />
                              </div>
                              {(item.requestedAmount || item.requestedTermMonths) && <p className="mt-2 tabular-nums text-slate-600">{item.requestedAmount ? `${formatMoney(item.requestedAmount)} ₫` : 'Chưa có số tiền'}{item.requestedTermMonths ? ` · ${item.requestedTermMonths} tháng` : ''}</p>}
                              <p className="mt-2 text-xs text-slate-500">{item.source === 'CUSTOMER' ? 'Khách hàng gửi' : 'Nhân viên ghi nhận'} · {date(item.createdAt)}</p>
                              <div className="mt-2 flex justify-end">
                                {canManageRequests
                                  ? <>
                                    <label className="sr-only" htmlFor={`request-status-${item.id}`}>Trạng thái yêu cầu {item.topic}</label>
                                    <select id={`request-status-${item.id}`} value={item.status} disabled={saving} onChange={(event) => void updateRequestStatus(item.id, event.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700">
                                      {['OPEN', 'CLOSED', 'CANCELLED'].map((status) => <option value={status} key={status}>{label(status)}</option>)}
                                    </select>
                                  </>
                                  : <span className="h-fit rounded-full bg-white px-2 py-1 text-xs text-slate-700">{label(item.status)}</span>}
                              </div>
                            </li>)}
                          </ul>
                          : <p className="mt-2 text-sm text-slate-600">Chưa có yêu cầu vay.</p>}
                      </AccordionItem>
                      {canManageRequests && (
                        <DialogContent className="max-h-[85dvh] sm:max-w-lg" closeLabel="Đóng">
                          <DialogHeader>
                            <DialogTitle>Tạo yêu cầu vay</DialogTitle>
                          </DialogHeader>
                          <form onSubmit={createRequest} className="grid gap-3">
                            {canReadLoanProducts && <label className="grid gap-1 text-xs font-medium text-slate-700">Sản phẩm gói vay
                              <Select value={requestProductId || 'NO_PRODUCT'} onValueChange={(value) => {
                                if (typeof value !== 'string') return;
                                setRequestProductId(value === 'NO_PRODUCT' ? '' : value);
                                setRequestAmount('');
                                setRequestTermMonths('');
                              }}>
                                <SelectTrigger aria-label="Chọn sản phẩm vay" className="w-full bg-white"><SelectValue placeholder="Không chọn sản phẩm">{selectedRequestProduct?.name ?? 'Không chọn sản phẩm'}</SelectValue></SelectTrigger>
                                <SelectContent align="start">
                                  <SelectItem value="NO_PRODUCT">Không chọn sản phẩm</SelectItem>
                                  {activeLoanProducts.map((product) => <SelectItem key={product.id} value={product.id} label={product.name}>{product.name} · {product.code}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </label>}
                            <label className="grid gap-1 text-xs font-medium text-slate-700">Số tiền mong muốn (₫)
                              <CurrencyInput value={requestAmount} onValueChange={setRequestAmount} required={Boolean(selectedRequestProduct)} aria-invalid={Boolean(requestAmountError)} aria-describedby="request-amount-bounds request-amount-error" className={inputClass} />
                              <span id="request-amount-bounds" className="font-normal">{selectedRequestProduct ? formatLoanAmountBounds(selectedRequestProduct.minAmount, selectedRequestProduct.maxAmount) : 'Không bắt buộc nếu chưa chọn sản phẩm vay.'}</span>
                              <span id="request-amount-error" role="alert" className="min-h-4 font-normal text-xs text-red-600">{requestAmountError}</span>
                            </label>
                            <label className="grid gap-1 text-xs font-medium text-slate-700">Kỳ hạn mong muốn (tháng)
                              <input value={requestTermMonths} onChange={(event) => setRequestTermMonths(event.target.value)} type="number" min={selectedRequestProduct?.minTermMonths ?? 1} max={selectedRequestProduct?.maxTermMonths ?? 180} step="1" required={Boolean(selectedRequestProduct)} aria-invalid={Boolean(requestTermError)} aria-describedby="request-term-bounds request-term-error" className={inputClass} />
                              <span id="request-term-bounds" className="font-normal">{selectedRequestProduct ? `${selectedRequestProduct.minTermMonths}–${selectedRequestProduct.maxTermMonths} tháng` : '1–180 tháng; không bắt buộc nếu chưa chọn sản phẩm.'}</span>
                              <span id="request-term-error" role="alert" className="min-h-4 font-normal text-xs text-red-600">{requestTermError}</span>
                            </label>
                            <label className="grid gap-1 text-xs font-medium text-slate-700">Nội dung yêu cầu vay
                              <textarea id="loan-topic" value={topic} onChange={(event) => setTopic(event.target.value)} required={!requestProductId} minLength={2} maxLength={200} rows={3} placeholder="Mô tả nhu cầu vay" className={`${inputClass} min-h-20`} />
                            </label>
                            <label className="grid gap-1 text-xs font-medium text-slate-700">Ghi chú (không bắt buộc)
                              <textarea id="loan-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={4000} placeholder="Nhập ghi chú nếu có" className={`${inputClass} min-h-20`} />
                            </label>
                            {requestFormError && <p role="alert" className="text-sm text-red-700">{requestFormError}</p>}
                            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                              <Button type="button" variant="outline" onClick={() => setShowRequestForm(false)}>Hủy</Button>
                              <Button type="submit" disabled={saving} variant="default">{saving ? 'Đang ghi nhận…' : 'Ghi nhận yêu cầu'}</Button>
                            </div>
                          </form>
                        </DialogContent>
                      )}
                    </Dialog>
                  </div>

                  <section className="border-t border-slate-200 pt-4" aria-labelledby="contracts-heading">
                    <div className="flex items-center justify-between gap-3">
                      <h3 id="contracts-heading" className="font-semibold text-slate-950">Hợp đồng</h3>
                      {canManageContracts && <button type="button" onClick={() => {
                        setContractNumber(generatedContractNumber(contractProduct?.code));
                        setContractCustomFields([]);
                        setShowContractForm(true);
                      }} className="text-sm font-semibold text-teal-700 hover:underline">Tạo hợp đồng</button>}
                    </div>
                    <Dialog open={showContractForm} onOpenChange={(open) => {
                      if (!open) setContractDocument(null);
                      if (!open) setContractCustomFields([]);
                      setShowContractForm(open);
                    }}>
                      {canManageContracts && <DialogContent className="max-h-[85dvh] sm:max-w-2xl" closeLabel="Đóng">
                        <DialogHeader className="pr-10">
                          <DialogTitle>Tạo hợp đồng</DialogTitle>
                          <DialogDescription>Nhập thông tin hợp đồng cho khách hàng {selected.fullName}.</DialogDescription>
                        </DialogHeader>
                        <form onSubmit={createContract} className="grid gap-2">
                      {requests.length > 0 && <label className="grid gap-1 text-xs font-medium text-slate-700">Tạo từ yêu cầu vay
                        <Select value={contractLoanRequestId || 'NO_REQUEST'} onValueChange={(value) => {
                          if (typeof value !== 'string') return;
                          const requestId = value === 'NO_REQUEST' ? '' : value;
                          const loanRequest = requests.find((item) => item.id === requestId);
                          const nextProductId = requestId ? loanRequest?.productId ?? '' : contractProductId;
                          setContractLoanRequestId(requestId);
                          setContractProductId(nextProductId);
                          setContractNumber(generatedContractNumber(activeLoanProducts.find((product) => product.id === nextProductId)?.code));
                          if (!nextProductId) setLoanType('');
                          if (loanRequest?.requestedAmount) setContractLoanAmount(loanRequest.requestedAmount);
                          if (loanRequest?.requestedTermMonths) setTermMonths(String(loanRequest.requestedTermMonths));
                          setPackageName(loanRequest?.topic ?? '');
                          setLoanCalculation(null);
                        }}>
                          <SelectTrigger className="w-full bg-white">
                            <SelectValue placeholder="Không gắn yêu cầu">
                              {(value) => {
                                if (value === 'NO_REQUEST') return 'Không gắn yêu cầu';
                                const selectedRequest = requests.find((item) => item.id === value);
                                return selectedRequest
                                  ? `${selectedRequest.topic} · ${date(selectedRequest.createdAt)}`
                                  : 'Yêu cầu vay không khả dụng';
                              }}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent align="start"><SelectItem value="NO_REQUEST">Không gắn yêu cầu</SelectItem>{requests.map((item) => {
                            const requestLabel = `${item.topic} · ${date(item.createdAt)}`;
                            return <SelectItem key={item.id} value={item.id} label={requestLabel}>{requestLabel}</SelectItem>;
                          })}</SelectContent>
                        </Select>
                      </label>}
                      {canReadLoanProducts && <label className="grid gap-1 text-xs font-medium text-slate-700">Sản phẩm vay
                        <Select value={contractProductId || 'NO_PRODUCT'} onValueChange={(value) => {
                          if (typeof value !== 'string') return;
                          const nextProductId = value === 'NO_PRODUCT' ? '' : value;
                          setContractProductId(nextProductId);
                          setContractNumber(generatedContractNumber(activeLoanProducts.find((product) => product.id === nextProductId)?.code));
                          const nextProduct = activeLoanProducts.find((product) => product.id === nextProductId);
                          const nextLoanType = nextProduct ? `${nextProduct.name} ${nextProduct.loanType}` : loanType;
                          if (supportsPrincipalGrace(nextLoanType)) {
                            setPaymentMethod('PRINCIPAL_GRACE');
                          } else if (paymentMethod === 'PRINCIPAL_GRACE') {
                            setPaymentMethod('');
                            setPrincipalGraceMonths('');
                          }
                          if (!nextProductId) setLoanType('');
                          setLoanCalculation(null);
                        }}>
                          <SelectTrigger className="w-full bg-white"><SelectValue placeholder="Hợp đồng ngoài danh mục">{contractProduct?.name ?? 'Hợp đồng ngoài danh mục'}</SelectValue></SelectTrigger>
                          <SelectContent align="start"><SelectItem value="NO_PRODUCT">Hợp đồng ngoài danh mục</SelectItem>{activeLoanProducts.map((product) => <SelectItem key={product.id} value={product.id} label={product.name}>{product.name} · {product.code}</SelectItem>)}</SelectContent>
                        </Select>
                      </label>}
                      <label className="grid gap-1 text-xs font-medium text-slate-700" htmlFor="contract-number">Số hợp đồng
                        <input id="contract-number" value={contractNumber} onChange={(event) => setContractNumber(event.target.value)} readOnly={Boolean(contractProduct)} required minLength={2} maxLength={120} className={inputClass} />
                        <span className="font-normal text-slate-500">{contractProduct ? 'Mã sản phẩm và ngày tạo do hệ thống sinh.' : 'Tự điền theo mã CUS; có thể chỉnh sửa.'}</span>
                      </label>
                      {contractProduct ? <>
                        <label className="grid gap-1 text-xs font-medium text-slate-700">Số tiền khách vay (₫)
                          <CurrencyInput value={contractLoanAmount} onValueChange={(value) => { setContractLoanAmount(value); setLoanCalculation(null); }} required aria-invalid={Boolean(contractAmountError)} aria-describedby="contract-amount-bounds contract-amount-error" className={inputClass} />
                          <span id="contract-amount-bounds" className="font-normal">{formatLoanAmountBounds(contractProduct.minAmount, contractProduct.maxAmount)}</span>
                          <span id="contract-amount-error" role="alert" className="min-h-4 font-normal text-xs text-red-600">{contractAmountError}</span>
                        </label>
                        <label className="grid gap-1 text-xs font-medium text-slate-700">Kỳ hạn (tháng)
                          <input value={termMonths} onChange={(event) => { setTermMonths(event.target.value); setLoanCalculation(null); }} type="number" min={contractProduct.minTermMonths} max={contractProduct.maxTermMonths} step="1" required aria-invalid={Boolean(contractTermError)} aria-describedby="contract-term-bounds contract-term-error" className={inputClass} />
                          <span id="contract-term-bounds" className="font-normal">Điều kiện: {contractProduct.minTermMonths}–{contractProduct.maxTermMonths} tháng</span>
                          <span id="contract-term-error" role="alert" className="min-h-4 font-normal text-xs text-red-600">{contractTermError}</span>
                        </label>
                        {formulaInputsLoading && <p className="text-xs text-slate-600">Đang tải biến công thức…</p>}
                        {formulaInputsError && <p role="alert" className="text-xs text-red-700">{formulaInputsError}</p>}
                        {formulaVariables.map((variable) => <label key={variable.key} className="grid gap-1 text-xs font-medium text-slate-700">
                          {variable.label}
                          <input value={formulaInputs[variable.key] ?? ''} onChange={(event) => {
                            setFormulaInputs((current) => ({ ...current, [variable.key]: event.target.value }));
                            setLoanCalculation(null);
                          }} type="number" min={variable.min} max={variable.max} step="any" required aria-invalid={Boolean(formulaInputErrors[variable.key])} aria-describedby={`contract-formula-${variable.key}-bounds contract-formula-${variable.key}-error`} className={inputClass} />
                          <span id={`contract-formula-${variable.key}-bounds`} className="font-normal">Cho phép {variable.min}–{variable.max} · Mặc định {variable.defaultValue}</span>
                          <span id={`contract-formula-${variable.key}-error`} role="alert" className="min-h-4 font-normal text-xs text-red-600">{formulaInputErrors[variable.key]}</span>
                        </label>)}
                        <p className="text-xs text-slate-600">Thay đổi số tiền hoặc kỳ hạn sẽ làm kết quả tính trước đó mất hiệu lực.</p>
                        {loanCalculation && !currentLoanCalculation && <p role="status" className="text-xs text-amber-800">Đầu vào đã thay đổi. Hệ thống sẽ tính lại khi tạo hợp đồng.</p>}
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" disabled={saving || formulaInputsLoading || Boolean(formulaInputsError) || !contractLoanAmount || !termMonths || Boolean(contractAmountError) || Boolean(contractTermError) || hasFormulaInputErrors} onClick={() => void calculateContract()} className={secondaryButtonClass}>Tính lãi</button>
                          {currentLoanCalculation && <p role="status" className="text-xs tabular-nums text-slate-700">Phiên bản {currentLoanCalculation.formulaVersion} · Trả/tháng {formatMoney(currentLoanCalculation.outputs.monthlyPayment)} ₫ · Tổng lãi {formatMoney(currentLoanCalculation.outputs.interestAmount)} ₫</p>}
                        </div>
                      </> : <>
                        <label className="sr-only" htmlFor="package-name">Tên gói vay</label>
                        <input id="package-name" value={packageName} onChange={(event) => setPackageName(event.target.value)} required minLength={2} placeholder="Tên gói vay" className={inputClass} />
                        <label className="grid gap-1 text-xs font-medium text-slate-700">Loại khoản vay *
                          <Select value={loanType || undefined} onValueChange={(value) => {
                            if (typeof value !== 'string') return;
                            setLoanType(value);
                            if (supportsPrincipalGrace(`${packageName} ${value}`)) {
                              setPaymentMethod('PRINCIPAL_GRACE');
                            } else if (paymentMethod === 'PRINCIPAL_GRACE') {
                              setPaymentMethod('');
                              setPrincipalGraceMonths('');
                            }
                          }}>
                            <SelectTrigger className="w-full bg-white"><SelectValue placeholder="Chọn loại khoản vay" /></SelectTrigger>
                            <SelectContent align="start">{loanTypeOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                          </Select>
                        </label>
                        <label className="sr-only" htmlFor="term-months">Kỳ hạn tháng</label>
                        <input id="term-months" value={termMonths} onChange={(event) => { setTermMonths(event.target.value); setLoanCalculation(null); }} type="number" min="1" max="1200" placeholder="Kỳ hạn (tháng)" className={inputClass} />
                        <label className="grid gap-1 text-xs font-medium text-slate-700">Số tiền khách vay (₫)
                          <CurrencyInput value={contractLoanAmount} onValueChange={setContractLoanAmount} className={inputClass} />
                        </label>
                      </>}
                      {supportsPrincipalGrace(`${contractProduct?.name ?? packageName} ${contractProduct?.loanType ?? loanType}`) ? <div className="grid gap-2 text-xs font-medium text-slate-700">
                        <span>Phương thức thanh toán *</span>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800">Ân hạn gốc (BĐS / Hoàn vốn BĐS)</div>
                        <span>Thời gian ân hạn gốc *</span>
                        <div className="flex flex-wrap gap-4">
                          {[12, 24].map((months) => <label key={months} className="inline-flex items-center gap-2 font-normal"><input type="checkbox" checked={principalGraceMonths === String(months)} onChange={(event) => {
                            setPrincipalGraceMonths(event.target.checked ? String(months) : '');
                            setPaymentMethod('PRINCIPAL_GRACE');
                          }} />{months} tháng</label>)}
                        </div>
                      </div> : <label className="grid gap-1 text-xs font-medium text-slate-700">Phương thức thanh toán *
                        <select value={paymentMethod} onChange={(event) => {
                          const nextMethod = event.target.value;
                          setPaymentMethod(nextMethod);
                          if (nextMethod !== 'PRINCIPAL_GRACE') setPrincipalGraceMonths('');
                        }} required className={inputClass}>
                          <option value="">Chọn phương thức thanh toán</option>
                          {loanPaymentMethods.filter((method) => method.value !== 'PRINCIPAL_GRACE').map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
                        </select>
                      </label>}
                      <div className="grid gap-1">
                        <span className="text-xs font-medium text-slate-700">Tài liệu liên quan <span className="font-normal text-slate-500">(không bắt buộc)</span></span>
                        <label className="flex cursor-pointer flex-col items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center transition-colors hover:bg-slate-100">
                          <input
                            type="file"
                            accept={contractDocumentAccept}
                            disabled={saving}
                            className="sr-only"
                            aria-label="Chọn tài liệu liên quan đến hợp đồng"
                            onChange={(event) => {
                              const file = event.currentTarget.files?.[0] ?? null;
                              setError('');
                              setContractDocument(file);
                              event.currentTarget.value = '';
                            }}
                          />
                          <Upload aria-hidden="true" className="size-5 text-slate-500" />
                          <span className="mt-1 text-sm font-medium text-slate-800">{contractDocument ? 'Chọn tệp khác' : 'Chọn tài liệu đính kèm'}</span>
                          <span className="mt-1 text-xs text-slate-500">DOCX, PDF, PNG hoặc JPG · tối đa 25 MB</span>
                        </label>
                        {contractDocument && <div className="flex min-w-0 items-center gap-2 border-b border-slate-200 py-2">
                          <FileText aria-hidden="true" className="size-5 shrink-0 text-slate-500" />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800" title={contractDocument.name.length > 40 ? contractDocument.name : undefined}>{contractDocument.name}</span>
                          <span className="shrink-0 text-xs text-slate-500">{formatContractFileSize(contractDocument.size)}</span>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => {
                              setError('');
                              setContractDocument(null);
                            }}
                            aria-label={`Bỏ tệp ${contractDocument.name}`}
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          ><X aria-hidden="true" className="size-4" /></button>
                        </div>}
                        {contractDocumentError && <p role="alert" className="text-xs text-red-600">{contractDocumentError}</p>}
                      </div>
                      <div className="grid gap-2 border-t border-slate-200 pt-4">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium text-slate-700">Thông tin bổ sung</p>
                            <p className="mt-0.5 text-xs text-slate-500">Thêm các trường tùy chọn với tên và giá trị.</p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={saving || contractCustomFields.length >= 20}
                            onClick={() => setContractCustomFields((current) => [...current, { name: '', value: '' }])}
                          >
                            <Plus aria-hidden="true" />
                            Thêm trường
                          </Button>
                        </div>
                        {contractCustomFields.map((field, index) => (
                          <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] sm:items-end">
                            <label className="grid gap-1 text-xs font-medium text-slate-700" htmlFor={`contract-custom-name-${index}`}>
                              Tên trường
                              <Input
                                id={`contract-custom-name-${index}`}
                                value={field.name}
                                onChange={(event) => setContractCustomFields((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))}
                                maxLength={100}
                                disabled={saving}
                                placeholder="Ví dụ: Mã tài sản"
                                className="h-10 bg-white"
                              />
                            </label>
                            <label className="grid gap-1 text-xs font-medium text-slate-700" htmlFor={`contract-custom-value-${index}`}>
                              Giá trị
                              <Input
                                id={`contract-custom-value-${index}`}
                                value={field.value}
                                onChange={(event) => setContractCustomFields((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item))}
                                maxLength={2000}
                                disabled={saving}
                                placeholder="Nhập giá trị"
                                className="h-10 bg-white"
                              />
                            </label>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={saving}
                              onClick={() => setContractCustomFields((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                              aria-label={`Xóa trường bổ sung ${field.name || index + 1}`}
                              className="h-10 w-10 text-slate-500"
                            >
                              <Trash2 aria-hidden="true" />
                            </Button>
                          </div>
                        ))}
                      </div>
                      <label className="grid gap-1 border-t border-slate-200 pt-4 text-xs font-medium text-slate-700" htmlFor="contract-notes">Ghi chú <span className="font-normal text-slate-500">(không bắt buộc)</span>
                        <textarea id="contract-notes" value={contractNotes} onChange={(event) => setContractNotes(event.target.value)} maxLength={2000} rows={4} placeholder="Nhập ghi chú cho hợp đồng" className={inputClass} />
                      </label>
                          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <Button type="button" variant="outline" disabled={saving} onClick={() => setShowContractForm(false)}>Hủy</Button>
                          <Button type="submit" disabled={
                            saving ||
                            Boolean(contractDocumentError) ||
                            contractCustomFields.some((field) => !field.name.trim() && field.value.trim()) ||
                            new Set(contractCustomFields.map((field) => field.name.trim().toLocaleLowerCase('vi-VN')).filter(Boolean)).size !== contractCustomFields.map((field) => field.name.trim()).filter(Boolean).length ||
                            Boolean(contractProduct && (formulaInputsLoading || formulaInputsError))
                          }>
                              {saving ? 'Đang tạo…' : 'Tạo hợp đồng chờ duyệt'}
                            </Button>
                          </DialogFooter>
                        </form>
                      </DialogContent>}
                    </Dialog>
                    {contracts.length
                      ? <ul className="mt-2 space-y-2">
                        {contracts.map((item) => <li className="rounded-lg bg-slate-50 p-3 text-sm" key={item.id}>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-all font-medium text-slate-900">{item.contractNumber}</p>
                              <p className="mt-1 text-slate-600">{item.packageName}{item.termMonths ? ` · ${item.termMonths} tháng` : ''}</p>
                              {item.loanProduct && <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 rounded-md border border-slate-200 bg-white p-2 text-xs">
                                <div><dt className="text-slate-500">Mã gói</dt><dd className="mt-0.5 break-words font-medium text-slate-800">{item.loanProduct.code ?? item.packageCode ?? '—'}</dd></div>
                                <div><dt className="text-slate-500">Loại gói</dt><dd className="mt-0.5 break-words font-medium text-slate-800">{item.loanProduct.loanType ?? item.loanType ?? '—'}</dd></div>
                                <div><dt className="text-slate-500">Số tiền vay</dt><dd className="mt-0.5 font-medium text-slate-800">{item.loanAmount ? `${formatMoney(item.loanAmount)} ₫` : '—'}</dd></div>
                                <div><dt className="text-slate-500">Lãi suất năm</dt><dd className="mt-0.5 font-medium text-slate-800">{item.loanProduct.annualInterestRate ? `${Number(item.loanProduct.annualInterestRate).toLocaleString('vi-VN')}%` : '—'}</dd></div>
                                <div><dt className="text-slate-500">Giới hạn số tiền</dt><dd className="mt-0.5 break-words font-medium text-slate-800">{formatLoanAmountBounds(item.loanProduct.minAmount, item.loanProduct.maxAmount)}</dd></div>
                                <div><dt className="text-slate-500">Kỳ hạn gói</dt><dd className="mt-0.5 font-medium text-slate-800">{item.loanProduct.minTermMonths ?? '—'}–{item.loanProduct.maxTermMonths ?? '—'} tháng</dd></div>
                                {item.loanProduct.source && <div className="col-span-2"><dt className="text-slate-500">Nguồn sản phẩm</dt><dd className="mt-0.5 break-words font-medium text-slate-800">{item.loanProduct.source}</dd></div>}
                                {item.loanProduct.description && <div className="col-span-2"><dt className="text-slate-500">Mô tả gói</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-slate-700">{item.loanProduct.description}</dd></div>}
                              </dl>}
                              {item.monthlyPayment && <p className="mt-1 tabular-nums text-slate-600">Dự kiến {formatMoney(item.monthlyPayment)} ₫/tháng</p>}
                            </div>
                            <LoanContractStatusBadge status={item.status} />
                          </div>
                          {canReviewContracts && item.status === 'PENDING_REVIEW' && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button type="button" disabled={saving} onClick={() => void approve(item.id)} className={secondaryButtonClass}>Duyệt hợp đồng</button>
                              {rejectingContractId === item.id
                                ? <form onSubmit={rejectContract} className="mt-2 grid w-full gap-2">
                                  <label className="grid gap-1 text-xs font-medium text-slate-700">Lý do từ chối
                                    <textarea value={contractRejectionReason} onChange={(event) => setContractRejectionReason(event.target.value)} required minLength={2} maxLength={1000} rows={2} className={inputClass} />
                                  </label>
                                  <div className="flex gap-2">
                                    <button disabled={saving} className="rounded-lg border border-red-700 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50">Xác nhận từ chối</button>
                                    <button type="button" onClick={() => { setRejectingContractId(''); setContractRejectionReason(''); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Hủy</button>
                                  </div>
                                </form>
                                : <button type="button" disabled={saving} onClick={() => setRejectingContractId(item.id)} className="rounded-lg border border-red-700 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50">Từ chối</button>}
                            </div>
                          )}
                          <div className="mt-3">
                            <button
                              type="button"
                              className={secondaryButtonClass}
                              onClick={() => setViewingContract(item)}
                            >
                              Xem hồ sơ, tài liệu & lịch sử
                            </button>
                          </div>
                        </li>)}
                      </ul>
                      : <p className="mt-2 text-sm text-slate-600">Chưa có hợp đồng trong hồ sơ này.</p>}
                    <p className="mt-3 text-xs text-slate-500">Khi có ít nhất một hợp đồng được duyệt, khách hàng chuyển sang “Đã có khoản vay chuyển đổi”. Quản lý chi nhánh có thể hoàn tất hợp đồng tại màn Quản lý hợp đồng.</p>
                  </section>
                </>}
            </>
            : <div className="flex min-h-72 items-center justify-center text-center text-sm text-slate-600">
              <p>Chọn một khách hàng ở danh sách để xem hồ sơ, rà soát trùng và xử lý luồng vay.</p>
            </div>}
        </section>
      </div>
      <ContractDetailsDialog
        contract={viewingContract}
        customer={selected}
        accessToken={accessToken}
        request={request}
        canManageContracts={canManageContracts}
        canManageContractDocuments={canManageContractDocuments}
        maskCustomerPhone={customerPhoneReadOnly}
        onContractUpdated={(updated) => {
          setContracts((current) => current.map((item) => item.id === updated.id ? updated : item));
          setViewingContract(updated);
        }}
        onClose={() => setViewingContract(null)}
      />
    </main>
  );
}
