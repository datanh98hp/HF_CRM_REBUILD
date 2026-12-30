'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, Eye, File as FileIcon, FileImage, FileText, History, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogOverlay, DialogPopup, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { AccordionItem } from '@/components/ui/accordion';
import { Toast } from '@/components/ui/toast';
import { WorkspaceLayout } from '@/components/workspace-layout';
import { useCrmSession } from '@/components/crm-session';
import { downloadFile, request } from '@/lib/crm-api';
import { formatVndAmount } from '@/lib/currency';
import { loanPaymentMethodLabel, loanPaymentMethods } from '@/lib/loan-payment-method';
import { loanContractHistorySummary } from '@/lib/loan-contract-history';
import {
  LoanContractStatusBadge,
  loanContractStatusOptions,
} from '@/lib/loan-contract-status';
import { useSearchParams } from 'next/navigation';
import { useApiMutationVersion } from '@/hooks/use-api-mutation-version';

type Contract = {
  id: string;
  customerId: string;
  customerName?: string;
  branchId: string;
  branchName?: string;
  canReview?: boolean;
  canComplete?: boolean;
  contractNumber: string;
  version: number;
  contractType: string;
  notes: string | null;
  customFields?: Array<{ name: string; value: string }>;
  packageCode: string | null;
  packageName: string;
  packageVersion: string | null;
  loanType: string | null;
  termMonths: number | null;
  paymentMethod: string | null;
  principalGraceMonths: number | null;
  loanAmount: string | null;
  annualInterestRate: string | null;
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
  createdBy: { displayName: string; username: string } | null;
};

type ContractPage = { items: Contract[]; pageSize: number; nextCursor: string | null };
type ContractRequest = <T>(path: string, options?: RequestInit, accessToken?: string) => Promise<T>;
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
  afterState: { status?: string; reason?: string; fileName?: string; deletedAt?: string } | null;
  changedBy: { displayName: string; username: string | null } | null;
  createdAt: string;
};

const pageSizeOptions = [10, 20, 50, 100] as const;
const contractDocumentAccept = '.docx,.pdf,.png,.jpg,.jpeg';

function formatDate(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

function formatMoney(value: string | null) {
  return formatVndAmount(value, true);
}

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

function formatLoanAmountBounds(minAmount: string | null, maxAmount: string | null) {
  if (minAmount && maxAmount) return `${formatMoney(minAmount)}–${formatMoney(maxAmount)}`;
  if (minAmount) return `Từ ${formatMoney(minAmount)}`;
  if (maxAmount) return `Đến ${formatMoney(maxAmount)}`;
  return 'Không giới hạn theo số tiền';
}

function formatLoanTermBounds(minTermMonths: number | null, maxTermMonths: number | null, contractTermMonths: number | null, hasProductSnapshot: boolean) {
  if (minTermMonths !== null && maxTermMonths !== null) return `${minTermMonths}–${maxTermMonths} tháng`;
  if (minTermMonths !== null) return `Từ ${minTermMonths} tháng`;
  if (maxTermMonths !== null) return `Đến ${maxTermMonths} tháng`;
  if (hasProductSnapshot) return 'Không giới hạn theo kỳ hạn';
  if (contractTermMonths !== null) return `${contractTermMonths} tháng (kỳ hạn hợp đồng)`;
  return 'Chưa lưu trong hồ sơ này';
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${new Intl.NumberFormat('vi-VN').format(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))} MB`;
}

function documentIcon(mimeType: string) {
  if (mimeType.startsWith('image/')) return FileImage;
  if (mimeType === 'application/pdf' || mimeType.includes('wordprocessingml')) return FileText;
  return FileIcon;
}

export function LoanContractsPage() {
  const { session, staff, can } = useCrmSession();
  if (!session) return <main className="loading-screen"><span className="spinner" aria-hidden="true" /><p>Đang tải hợp đồng…</p></main>;
  const isGlobalAdmin = Boolean(staff?.roles.some(
    (role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global,
  ));

  return (
    <WorkspaceLayout activeSection="contracts" requiredPermission="loan-contracts.read">
      <ContractWorkspace
        accessToken={session.accessToken}
        request={request}
        canReview={can('loan-contracts.review')}
        canManageContracts={can('loan-contracts.manage')}
        canManageDocuments={isGlobalAdmin}
        canUploadDocuments={can('loan-contracts.manage') || isGlobalAdmin}
      />
    </WorkspaceLayout>
  );
}

function ContractWorkspace({
  accessToken,
  request: apiRequest,
  canReview,
  canManageContracts,
  canManageDocuments,
  canUploadDocuments,
}: {
  accessToken: string;
  request: ContractRequest;
  canReview: boolean;
  canManageContracts: boolean;
  canManageDocuments: boolean;
  canUploadDocuments: boolean;
}) {
  const apiMutationVersion = useApiMutationVersion();
  const searchParams = useSearchParams();
  const requestedContractId = searchParams.get('contractId');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [pageSize, setPageSize] = useState<number>(20);
  const [pageCursors, setPageCursors] = useState<Array<string | undefined>>([undefined]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [contractTypes, setContractTypes] = useState<Array<{ code: string; name: string }>>([
    { code: 'UNCLASSIFIED', name: 'Chưa phân loại' },
  ]);
  const [documents, setDocuments] = useState<ContractDocument[]>([]);
  const [history, setHistory] = useState<ContractHistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [documentsError, setDocumentsError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [completionReason, setCompletionReason] = useState('');
  const [completing, setCompleting] = useState(false);
  const [editingContract, setEditingContract] = useState(false);
  const [editContractNumber, setEditContractNumber] = useState('');
  const [editContractType, setEditContractType] = useState('UNCLASSIFIED');
  const [editPackageName, setEditPackageName] = useState('');
  const [editLoanType, setEditLoanType] = useState('');
  const [editLoanAmount, setEditLoanAmount] = useState('');
  const [editTermMonths, setEditTermMonths] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState('');
  const [editPrincipalGraceMonths, setEditPrincipalGraceMonths] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCustomFields, setEditCustomFields] = useState<Array<{ name: string; value: string }>>([]);
  const [isMobileLayout, setIsMobileLayout] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [dialogContainer, setDialogContainer] = useState<HTMLDivElement | null>(null);
  const [documentBusy, setDocumentBusy] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ContractDocument | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const requestVersion = useRef(0);
  const detailRequestVersion = useRef(0);
  const cursor = pageCursors.at(-1);
  const selected = contracts.find((contract) => contract.id === selectedId) ?? null;
  const canGoBack = pageCursors.length > 1;

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 1279px)');
    const updateLayout = () => setIsMobileLayout(mediaQuery.matches);
    updateLayout();
    mediaQuery.addEventListener('change', updateLayout);
    return () => mediaQuery.removeEventListener('change', updateLayout);
  }, []);

  useEffect(() => {
    if (!canManageContracts) return;
    void apiRequest<Array<{ code: string; name: string }>>('/loan-contracts/types', {}, accessToken)
      .then(setContractTypes)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Không thể tải danh sách loại hợp đồng.'));
  }, [accessToken, apiRequest, canManageContracts, setError]);

  useEffect(() => {
    if (!isMobileLayout) setMobileDetailOpen(false);
  }, [isMobileLayout]);

  useEffect(() => {
    setEditingContract(false);
  }, [selectedId]);

  useEffect(() => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    const query = new URLSearchParams();
    if (requestedContractId) {
      query.set('contractId', requestedContractId);
    } else {
      if (statusFilter !== 'ALL') query.set('status', statusFilter);
      if (searchFilter) query.set('search', searchFilter);
    }
    query.set('pageSize', String(pageSize));
    if (cursor) query.set('cursor', cursor);
    void apiRequest<ContractPage>(`/loan-contracts?${query.toString()}`, {}, accessToken)
      .then((result) => {
        if (version !== requestVersion.current) return;
        setContracts(result.items);
        setNextCursor(result.nextCursor);
        setSelectedId((current) => {
          const requested = requestedContractId
            ? result.items.find((contract) => contract.id === requestedContractId)?.id
            : undefined;
          if (requested) {
            if (isMobileLayout) setMobileDetailOpen(true);
            return requested;
          }
          return result.items.some((contract) => contract.id === current)
            ? current
            : result.items[0]?.id ?? '';
        });
      })
      .catch((cause: unknown) => {
        if (version === requestVersion.current) setError(cause instanceof Error ? cause.message : 'Không thể tải danh sách hợp đồng.');
      })
      .finally(() => {
        if (version === requestVersion.current) setLoading(false);
      });
    return () => { requestVersion.current += 1; };
  }, [accessToken, apiMutationVersion, apiRequest, cursor, isMobileLayout, pageSize, reloadVersion, requestedContractId, searchFilter, statusFilter]);

  useEffect(() => {
    if (!selectedId) {
      setDocuments([]);
      setHistory([]);
      setDocumentsError('');
      setHistoryError('');
      setDocumentsLoading(false);
      setHistoryLoading(false);
      return;
    }

    const version = ++detailRequestVersion.current;
    setDocumentsLoading(true);
    setHistoryLoading(true);
    setDocumentsError('');
    setHistoryError('');
    void apiRequest<ContractDocument[]>(`/loan-contracts/${selectedId}/documents`, {}, accessToken)
      .then((result) => { if (version === detailRequestVersion.current) setDocuments(result); })
      .catch((cause: unknown) => {
        if (version === detailRequestVersion.current) setDocumentsError(cause instanceof Error ? cause.message : 'Không thể tải tài liệu hợp đồng.');
      })
      .finally(() => { if (version === detailRequestVersion.current) setDocumentsLoading(false); });
    void apiRequest<{ items: ContractHistoryItem[] }>(`/loan-contracts/${selectedId}/history`, {}, accessToken)
      .then((result) => { if (version === detailRequestVersion.current) setHistory(result.items); })
      .catch((cause: unknown) => {
        if (version === detailRequestVersion.current) setHistoryError(cause instanceof Error ? cause.message : 'Không thể tải lịch sử hợp đồng.');
      })
      .finally(() => { if (version === detailRequestVersion.current) setHistoryLoading(false); });
    return () => { detailRequestVersion.current += 1; };
  }, [accessToken, apiMutationVersion, apiRequest, reloadVersion, selectedId]);

  function changeStatusFilter(value: string) {
    setStatusFilter(value);
    setPageCursors([undefined]);
    setSelectedId('');
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchFilter(searchText.trim());
    setPageCursors([undefined]);
    setSelectedId('');
  }

  function changePageSize(value: string) {
    const nextPageSize = pageSizeOptions.find((option) => String(option) === value);
    if (nextPageSize === undefined) return;
    setPageSize(nextPageSize);
    setPageCursors([undefined]);
    setSelectedId('');
  }

  async function approveSelected() {
    if (!selected) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/loan-contracts/${selected.id}/approve`, { method: 'POST' }, accessToken);
      setNotice('Đã duyệt hợp đồng và chuyển trạng thái khách hàng sang “Đã có khoản vay chuyển đổi”. Quản lý chi nhánh có thể xác nhận hoàn tất tại đây.');
      setReloadVersion((version) => version + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể duyệt hợp đồng.');
    } finally {
      setSaving(false);
    }
  }

  async function updateContractType(value: string): Promise<boolean> {
    if (!selected || !canManageContracts || value === selected.contractType) return false;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await apiRequest<Contract>(`/loan-contracts/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ version: selected.version, contractType: value }),
      }, accessToken);
      setContracts((current) => current.map((contract) => contract.id === updated.id
        ? { ...contract, ...updated }
        : contract));
      setNotice('Đã cập nhật loại hợp đồng.');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật loại hợp đồng.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  function startEditingContract() {
    if (!selected || !canManageContracts || !['PENDING_REVIEW', 'REJECTED'].includes(selected.status)) return;
    setEditContractNumber(selected.contractNumber);
    setEditContractType(selected.contractType ?? 'UNCLASSIFIED');
    setEditPackageName(selected.packageName);
    setEditLoanType(selected.loanType ?? '');
    setEditLoanAmount(selected.loanAmount ?? '');
    setEditTermMonths(selected.termMonths === null ? '' : String(selected.termMonths));
    setEditPaymentMethod(selected.paymentMethod ?? '');
    setEditPrincipalGraceMonths(selected.principalGraceMonths === null ? '' : String(selected.principalGraceMonths));
    setEditNotes(selected.notes ?? '');
    setEditCustomFields((selected.customFields ?? []).map((field) => ({ name: field.name, value: field.value })));
    setError('');
    setEditingContract(true);
  }

  async function saveContractChanges(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !canManageContracts) return;
    if (!editPackageName.trim() || !editLoanType.trim()) {
      setError('Vui lòng nhập tên gói vay và loại khoản vay.');
      return;
    }
    const names = editCustomFields.map((field) => field.name.trim()).filter(Boolean);
    if (editCustomFields.some((field) => !field.name.trim() && field.value.trim())) {
      setError('Vui lòng nhập tên cho từng trường thông tin bổ sung.');
      return;
    }
    if (new Set(names.map((name) => name.toLocaleLowerCase('vi-VN'))).size !== names.length) {
      setError('Tên các trường thông tin bổ sung không được trùng nhau.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await apiRequest<Contract>(`/loan-contracts/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          version: selected.version,
          contractNumber: selected.loanProduct ? undefined : editContractNumber.trim(),
          contractType: editContractType,
          packageName: editPackageName.trim(),
          loanType: editLoanType.trim(),
          loanAmount: editLoanAmount.trim() || null,
          termMonths: editTermMonths ? Number(editTermMonths) : null,
          paymentMethod: editPaymentMethod || null,
          principalGraceMonths: editPaymentMethod === 'PRINCIPAL_GRACE' ? Number(editPrincipalGraceMonths) || null : null,
          notes: editNotes.trim(),
          customFields: editCustomFields
            .map((field) => ({ name: field.name.trim(), value: field.value.trim() }))
            .filter((field) => field.name),
        }),
      }, accessToken);
      setContracts((current) => current.map((contract) => contract.id === updated.id
        ? { ...contract, ...updated }
        : contract));
      setEditingContract(false);
      setNotice('Đã cập nhật thông tin hợp đồng.');
      setReloadVersion((version) => version + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật hợp đồng.');
    } finally {
      setSaving(false);
    }
  }

  async function rejectSelected(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || rejectReason.trim().length < 2) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/loan-contracts/${selected.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() }),
      }, accessToken);
      setRejectReason('');
      setRejecting(false);
      setNotice('Đã từ chối hợp đồng và lưu lý do.');
      setReloadVersion((version) => version + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể từ chối hợp đồng.');
    } finally {
      setSaving(false);
    }
  }

  async function completeSelected(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || completionReason.trim().length < 2) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/loan-contracts/${selected.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ reason: completionReason.trim() }),
      }, accessToken);
      setCompletionReason('');
      setCompleting(false);
      setNotice('Đã hoàn tất hợp đồng và lưu lý do xác nhận.');
      setReloadVersion((version) => version + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể hoàn tất hợp đồng.');
    } finally {
      setSaving(false);
    }
  }

  async function uploadDocuments(files: FileList | null) {
    if (!selected || !files?.length) return;
    const selectedFiles = Array.from(files);
    setDocumentBusy('upload');
    setDocumentsError('');
    setNotice('');
    try {
      for (const file of selectedFiles) {
        const body = new FormData();
        body.append('file', file);
        await apiRequest<ContractDocument>(`/loan-contracts/${selected.id}/documents`, { method: 'POST', body }, accessToken);
      }
      setNotice(`Đã thêm ${selectedFiles.length} tài liệu vào hợp đồng.`);
      setReloadVersion((version) => version + 1);
    } catch (cause) {
      setDocumentsError(cause instanceof Error ? cause.message : 'Không thể tải tài liệu lên.');
    } finally {
      setDocumentBusy('');
    }
  }

  async function replaceDocument(documentId: string, file: File | undefined) {
    if (!selected || !file) return;
    setDocumentBusy(documentId);
    setDocumentsError('');
    setNotice('');
    try {
      const body = new FormData();
      body.append('file', file);
      await apiRequest<ContractDocument>(`/loan-contracts/${selected.id}/documents/${documentId}`, { method: 'PUT', body }, accessToken);
      setNotice('Đã cập nhật tài liệu hợp đồng.');
      setReloadVersion((version) => version + 1);
    } catch (cause) {
      setDocumentsError(cause instanceof Error ? cause.message : 'Không thể cập nhật tài liệu.');
    } finally {
      setDocumentBusy('');
    }
  }

  async function deleteDocument() {
    if (!selected || !deleteTarget) return;
    setDocumentBusy(deleteTarget.id);
    setDocumentsError('');
    setNotice('');
    try {
      await apiRequest(`/loan-contracts/${selected.id}/documents/${deleteTarget.id}`, { method: 'DELETE' }, accessToken);
      setNotice(`Đã xóa mềm tài liệu “${deleteTarget.fileName}”.`);
      setDeleteTarget(null);
      setReloadVersion((version) => version + 1);
    } catch (cause) {
      setDocumentsError(cause instanceof Error ? cause.message : 'Không thể xóa tài liệu.');
    } finally {
      setDocumentBusy('');
    }
  }

  async function downloadDocument(document: ContractDocument) {
    setDocumentBusy(document.id);
    setDocumentsError('');
    try {
      const blob = await downloadFile(document.downloadPath, accessToken);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = document.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setDocumentsError(cause instanceof Error ? cause.message : 'Không thể tải tài liệu xuống.');
    } finally {
      setDocumentBusy('');
    }
  }

  async function openDocumentInNewTab(document: ContractDocument) {
    const previewWindow = window.open('', '_blank');
    if (!previewWindow) {
      setDocumentsError('Trình duyệt đã chặn tab mới. Hãy cho phép mở tab để xem tài liệu.');
      return;
    }

    previewWindow.opener = null;
    setDocumentBusy(document.id);
    setDocumentsError('');
    try {
      const blob = await downloadFile(document.downloadPath, accessToken);
      const objectUrl = URL.createObjectURL(blob);
      previewWindow.location.replace(objectUrl);
      const releaseWhenClosed = () => {
        if (previewWindow.closed) URL.revokeObjectURL(objectUrl);
        else window.setTimeout(releaseWhenClosed, 1000);
      };
      window.setTimeout(releaseWhenClosed, 1000);
    } catch (cause) {
      previewWindow.close();
      setDocumentsError(cause instanceof Error ? cause.message : 'Không thể mở tài liệu trong tab mới.');
    } finally {
      setDocumentBusy('');
    }
  }

  return (
    <main className="w-full min-w-0">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-950">Quản lý Hợp đồng</h1>
          <p className="mt-1 text-sm text-slate-600">Theo dõi hồ sơ và xử lý hợp đồng trong phạm vi được cấp.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => setReloadVersion((version) => version + 1)} disabled={loading}>
          <RefreshCw aria-hidden="true" /> Làm mới
        </Button>
      </header>

      {error && <Toast message={error} variant="error" onDismiss={() => setError('')} />}
      {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}

      <section className="mb-4 grid min-w-0 grid-cols-1 items-end gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] sm:p-4 xl:w-[65%]" aria-label="Bộ lọc hợp đồng">
        <form onSubmit={submitSearch} className="grid min-w-0 gap-1.5">
          <label htmlFor="contract-search" className="text-sm font-medium text-slate-800">Tìm hồ sơ hợp đồng</label>
          <div className="flex min-w-0 gap-2">
            <Input id="contract-search" value={searchText} onChange={(event) => setSearchText(event.target.value)} maxLength={120} placeholder="Mã hồ sơ, họ tên, CCCD hoặc số điện thoại" className="h-10 min-w-0 flex-1 bg-white" />
            <Button type="submit" variant="outline" className="h-10 shrink-0" aria-label="Tìm hợp đồng"><Search aria-hidden="true" />Tìm</Button>
          </div>
        </form>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="contract-status-filter" className="text-sm font-medium text-slate-800">Trạng thái</label>
          <Select
            value={statusFilter}
            itemToStringLabel={(value) => loanContractStatusOptions.find(([optionValue]) => optionValue === value)?.[1]
              ?? (typeof value === 'string' ? value : '')}
            onValueChange={(value) => { if (typeof value === 'string') changeStatusFilter(value); }}
          >
            <SelectTrigger id="contract-status-filter" className="h-10 w-full bg-white data-[size=default]:h-10"><SelectValue /></SelectTrigger>
            <SelectContent align="start">
              {loanContractStatusOptions.map(([value, label]) => <SelectItem key={value} value={value} label={label}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </section>

      <div ref={setDialogContainer} className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(20rem,0.7fr)]">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white" aria-labelledby="contract-list-heading">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <div>
              <h2 id="contract-list-heading" className="font-semibold text-slate-950">Danh sách hợp đồng</h2>
              <p className="text-xs text-slate-500">Tối đa {pageSize} hồ sơ mỗi trang</p>
            </div>
            <span className="text-sm tabular-nums text-slate-600">Trang {pageCursors.length}</span>
          </div>
          {loading
            ? <p className="p-5 text-sm text-slate-600">Đang tải hợp đồng…</p>
            : contracts.length === 0
              ? <div className="p-8 text-center">
                <p className="font-medium text-slate-800">Không có hợp đồng phù hợp</p>
                <p className="mt-1 text-sm text-slate-600">Thử chọn trạng thái khác hoặc kiểm tra phạm vi quyền của bạn.</p>
              </div>
              : <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Hợp đồng / Khách hàng</th>
                      <th className="px-4 py-3">Khoản vay</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Ngày tạo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contracts.map((contract) => (
                      <tr key={contract.id} className={`cursor-pointer border-t border-slate-100 hover:bg-teal-50 ${selectedId === contract.id ? 'bg-teal-50' : ''}`} onClick={() => { setSelectedId(contract.id); if (isMobileLayout) setMobileDetailOpen(true); }}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-950">{contract.contractNumber}</p>
                          <div className="mt-1"><ContractTypeBadge type={contract.contractType} /></div>
                          {contract.notes && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{contract.notes}</p>}
                          <p className="mt-0.5 text-xs text-slate-600">{contract.customerName ?? `Khách hàng ${contract.customerId.slice(0, 8)}`}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-800">{contract.packageName}</p>
                          <p className="mt-0.5 text-xs tabular-nums text-slate-600">{formatMoney(contract.loanAmount)}</p>
                        </td>
                        <td className="px-4 py-3"><LoanContractStatusBadge status={contract.status} /></td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{formatDate(contract.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
          <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="grid min-w-40 gap-1.5">
                <label htmlFor="contract-page-size" className="text-sm font-medium text-slate-800">Số hợp đồng mỗi trang</label>
                <Select value={String(pageSize)} onValueChange={(value) => { if (typeof value === 'string') changePageSize(value); }}>
                  <SelectTrigger id="contract-page-size" className="h-10 w-full bg-white data-[size=default]:h-10"><SelectValue /></SelectTrigger>
                  <SelectContent align="start">
                    {pageSizeOptions.map((value) => <SelectItem key={value} value={String(value)} label={`${value} hợp đồng`}>{value} hợp đồng</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-sm text-slate-600 sm:pb-2" aria-live="polite">{loading ? 'Đang tải…' : `${contracts.length} hợp đồng trong trang này`}</p>
            </div>
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <Button type="button" variant="outline" size="sm" disabled={!canGoBack || loading} onClick={() => { setPageCursors((pages) => pages.slice(0, -1)); setSelectedId(''); }}>
                <ChevronLeft aria-hidden="true" /> Trang trước
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) { setPageCursors((pages) => [...pages, nextCursor]); setSelectedId(''); } }}>
                Trang sau <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </div>
        </section>

        <Dialog
          open={isMobileLayout ? mobileDetailOpen : true}
          modal={isMobileLayout}
          disablePointerDismissal
          onOpenChange={(open, eventDetails) => {
            if (open || eventDetails.reason === 'close-press') setMobileDetailOpen(open);
          }}
        >
          <DialogPortal container={dialogContainer ?? undefined} className="contents">
            <DialogOverlay className={isMobileLayout && mobileDetailOpen ? 'max-xl:block xl:hidden' : 'hidden'} />
            <DialogPopup
              role={isMobileLayout ? 'dialog' : 'region'}
              aria-modal={isMobileLayout || undefined}
              aria-labelledby={isMobileLayout ? 'mobile-contract-detail-title' : 'contract-detail-heading'}
              initialFocus={isMobileLayout ? true : false}
              className={`min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-start-2 xl:row-start-1 max-xl:fixed max-xl:inset-x-0 max-xl:bottom-0 max-xl:top-auto max-xl:z-50 max-xl:flex max-xl:h-[92dvh] max-xl:max-h-[92dvh] max-xl:w-full max-xl:max-w-none max-xl:translate-x-0 max-xl:translate-y-0 max-xl:flex-col max-xl:gap-0 max-xl:overflow-hidden max-xl:rounded-t-2xl max-xl:rounded-b-none max-xl:border-b-0 max-xl:p-0 max-xl:shadow-xl ${mobileDetailOpen ? '' : 'max-xl:hidden'}`}
            >
            <div className="hidden h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 max-xl:flex">
              <DialogTitle id="mobile-contract-detail-title" className="text-sm font-semibold">Chi tiết hợp đồng</DialogTitle>
              <DialogClose
                render={<Button type="button" variant="outline" className="h-9 px-3" />}
              >
                Đóng
              </DialogClose>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain max-xl:p-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <p className="text-xs font-medium uppercase text-slate-500">Chi tiết</p>
              <h2 id="contract-detail-heading" className="mt-1 break-words text-lg font-semibold text-slate-950">{selected?.contractNumber ?? 'Chọn một hợp đồng'}</h2>
            </div>
            {selected && canManageContracts && ['PENDING_REVIEW', 'REJECTED'].includes(selected.status) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving}
                onClick={startEditingContract}
              >
                Cập nhật
              </Button>
            )}
          </div>
          {!selected
            ? <p className="py-6 text-sm text-slate-600">Chọn hồ sơ trong danh sách để xem thông tin và thao tác khả dụng.</p>
            : <>
              <dl className="grid gap-3 py-4 text-sm sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                <div><dt className="text-xs text-slate-500">Khách hàng</dt><dd className="mt-1 font-medium text-slate-900">{selected.customerName ?? `Mã ${selected.customerId.slice(0, 8)}`}</dd></div>
                <div><dt className="text-xs text-slate-500">Gói vay</dt><dd className="mt-1 font-medium text-slate-900">{selected.packageName}{selected.packageVersion ? ` · v${selected.packageVersion}` : ''}</dd></div>
                <div><dt className="text-xs text-slate-500">Phân loại hợp đồng</dt><dd className="mt-1">{canManageContracts && ['PENDING_REVIEW', 'REJECTED'].includes(selected.status) ? <Select value={selected.contractType} itemToStringLabel={(value) => contractTypes.find((type) => type.code === value)?.name ?? contractTypeLabel(String(value))} onValueChange={(value) => { if (typeof value === 'string') void updateContractType(value); }}>
                  <SelectTrigger className="h-8 w-fit min-w-40 bg-white text-xs" aria-label="Loại hợp đồng" disabled={saving}><SelectValue /></SelectTrigger>
                  <SelectContent align="start">{Array.from(new Map([...contractTypes, { code: selected.contractType, name: contractTypeLabel(selected.contractType) }].map((type) => [type.code, type])).values()).map((type) => <SelectItem key={type.code} value={type.code} label={type.name}>{type.name}</SelectItem>)}</SelectContent>
                </Select> : <ContractTypeBadge type={selected.contractType} />}</dd></div>
                <div><dt className="text-xs text-slate-500">Số tiền vay</dt><dd className="mt-1 tabular-nums font-medium text-slate-900">{formatMoney(selected.loanAmount)}</dd></div>
                <div><dt className="text-xs text-slate-500">Khoản trả/tháng</dt><dd className="mt-1 tabular-nums font-medium text-slate-900">{formatMoney(selected.monthlyPayment)}</dd></div>
                <div><dt className="text-xs text-slate-500">Kỳ hạn</dt><dd className="mt-1 font-medium text-slate-900">{selected.termMonths ? `${selected.termMonths} tháng` : '—'}</dd></div>
                <div><dt className="text-xs text-slate-500">Phương thức thanh toán</dt><dd className="mt-1 font-medium text-slate-900">{loanPaymentMethodLabel(selected.paymentMethod, selected.principalGraceMonths)}</dd></div>
                <div><dt className="text-xs text-slate-500">Ngày tạo</dt><dd className="mt-1 font-medium text-slate-900">{formatDate(selected.createdAt)}</dd></div>
                <div><dt className="text-xs text-slate-500">Người tạo hợp đồng</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.createdBy?.displayName ?? '—'}{selected.createdBy?.username ? <span className="ml-1 text-xs font-normal text-slate-500">@{selected.createdBy.username}</span> : null}</dd></div>
                <div><dt className="text-xs text-slate-500">Chi nhánh</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.branchName ?? '—'}</dd></div>
                <div><dt className="text-xs text-slate-500">Trạng thái</dt><dd className="mt-1"><LoanContractStatusBadge status={selected.status} /></dd></div>
                <div className="sm:col-span-2 xl:col-span-1 2xl:col-span-2"><dt className="text-xs text-slate-500">Ghi chú</dt><dd className="mt-1 whitespace-pre-wrap break-words font-medium text-slate-900">{selected.notes || '—'}</dd></div>
              </dl>
              {(selected.customFields ?? []).length > 0 && (
                <section className="mb-4 rounded-xl border border-teal-200 bg-teal-50/40 p-4" aria-labelledby="contract-detail-custom-fields-heading">
                  <div className="flex items-center justify-between gap-3">
                    <h3 id="contract-detail-custom-fields-heading" className="font-semibold text-slate-900">Thông tin bổ sung</h3>
                    <span className="rounded-full border border-teal-200 bg-white px-2 py-0.5 text-xs font-medium text-teal-700">
                      {(selected.customFields ?? []).length} trường
                    </span>
                  </div>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(selected.customFields ?? []).map((field) => (
                      <div key={field.name} className="rounded-lg border border-teal-100 bg-white px-3 py-2.5">
                        <dt className="text-xs font-medium text-slate-500">{field.name}</dt>
                        <dd className="mt-1 break-words text-sm font-semibold text-slate-900">{field.value || '—'}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
              <section className="border-t border-slate-200 py-4" aria-labelledby="contract-product-heading">
                <AccordionItem title="Chi tiết gói vay" headingLevel={3}>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-3">
                  <div><dt className="text-xs text-slate-500">Mã gói</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.loanProduct?.code ?? selected.packageCode ?? '—'}</dd></div>
                  <div><dt className="text-xs text-slate-500">Tên gói</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.loanProduct?.name ?? selected.packageName}</dd></div>
                  <div><dt className="text-xs text-slate-500">Loại gói</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.loanProduct?.loanType ?? selected.loanType ?? '—'}</dd></div>
                  <div><dt className="text-xs text-slate-500">Lãi suất năm</dt><dd className="mt-1 font-medium text-slate-900">{(selected.loanProduct?.annualInterestRate ?? selected.annualInterestRate) !== null ? `${Number(selected.loanProduct?.annualInterestRate ?? selected.annualInterestRate).toLocaleString('vi-VN')}%` : '—'}</dd></div>
                  <div><dt className="text-xs text-slate-500">Giới hạn số tiền</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.loanProduct ? formatLoanAmountBounds(selected.loanProduct.minAmount, selected.loanProduct.maxAmount) : 'Chưa lưu trong hồ sơ này'}</dd></div>
                  <div><dt className="text-xs text-slate-500">Kỳ hạn gói</dt><dd className="mt-1 font-medium text-slate-900">{formatLoanTermBounds(selected.loanProduct?.minTermMonths ?? null, selected.loanProduct?.maxTermMonths ?? null, selected.termMonths, Boolean(selected.loanProduct))}</dd></div>
                  {selected.loanProduct?.source && <div className="col-span-2"><dt className="text-xs text-slate-500">Nguồn sản phẩm</dt><dd className="mt-1 break-words font-medium text-slate-900">{selected.loanProduct.source}</dd></div>}
                  {selected.loanProduct?.description && <div className="col-span-2"><dt className="text-xs text-slate-500">Mô tả gói</dt><dd className="mt-1 whitespace-pre-wrap break-words text-slate-700">{selected.loanProduct.description}</dd></div>}
                </dl>
                {!selected.loanProduct && <p className="mt-3 text-xs text-slate-500">Hồ sơ hợp đồng này chưa lưu bản chụp chi tiết gói vay.</p>}
                </AccordionItem>
              </section>
              {selected.status === 'PENDING_REVIEW' && canReview && selected.canReview
                ? rejecting
                  ? <form onSubmit={rejectSelected} className="grid gap-3 border-t border-slate-200 pt-4">
                    <label htmlFor="contract-reject-reason" className="text-sm font-medium text-slate-800">Lý do từ chối</label>
                    <Textarea id="contract-reject-reason" value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} minLength={2} maxLength={1000} required placeholder="Nhập lý do để lưu vào lịch sử hợp đồng" />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" variant="destructive" disabled={saving || rejectReason.trim().length < 2}><X aria-hidden="true" /> Xác nhận từ chối</Button>
                      <Button type="button" variant="outline" disabled={saving} onClick={() => { setRejecting(false); setRejectReason(''); }}>Hủy</Button>
                    </div>
                  </form>
                  : <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
                    <Button type="button" disabled={saving} onClick={() => void approveSelected()}><Check aria-hidden="true" /> Duyệt hợp đồng</Button>
                    <Button type="button" variant="outline" disabled={saving} onClick={() => setRejecting(true)}><X aria-hidden="true" /> Từ chối</Button>
                  </div>
                : ['APPROVED', 'AWAITING_CUSTOMER_CONFIRMATION'].includes(selected.status) && selected.canComplete
                  ? completing
                    ? <form onSubmit={completeSelected} className="grid gap-3 border-t border-slate-200 pt-4">
                      <label htmlFor="contract-completion-reason" className="text-sm font-medium text-slate-800">Lý do hoàn tất hợp đồng</label>
                      <Textarea id="contract-completion-reason" value={completionReason} onChange={(event) => setCompletionReason(event.target.value)} minLength={2} maxLength={1000} required placeholder="Ghi lý do/xác nhận để lưu vào lịch sử hợp đồng" />
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" disabled={saving || completionReason.trim().length < 2}><Check aria-hidden="true" /> Xác nhận hoàn tất</Button>
                        <Button type="button" variant="outline" disabled={saving} onClick={() => { setCompleting(false); setCompletionReason(''); }}>Hủy</Button>
                      </div>
                    </form>
                    : <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
                      <Button type="button" disabled={saving} onClick={() => setCompleting(true)}><Check aria-hidden="true" /> Hoàn tất hợp đồng</Button>
                    </div>
                  : <div className="border-t border-slate-200 pt-4 text-sm text-slate-600">
                  {selected.status === 'PENDING_REVIEW'
                    ? selected.canReview === false
                      ? 'Bạn không có quyền duyệt hợp đồng này. Admin/Operator có thể duyệt toàn hệ thống; Manager chỉ duyệt tại chi nhánh được phân công và không thể tự duyệt hợp đồng do mình tạo.'
                      : 'Hợp đồng đang chờ Admin, Operator hoặc Quản lý chi nhánh được phân công duyệt.'
                    : selected.status === 'APPROVED'
                      ? 'Đã duyệt; khách hàng đã chuyển sang “Đã có khoản vay chuyển đổi”. Quản lý chi nhánh có thể xác nhận hoàn tất tại đây.'
                      : selected.status === 'AWAITING_CUSTOMER_CONFIRMATION'
                        ? 'Trạng thái chờ xác nhận OTP cũ; quản lý chi nhánh có thể hoàn tất hợp đồng tại đây.'
                        : selected.status === 'COMPLETED'
                          ? `Hoàn tất${selected.completedAt ? ` · ${formatDate(selected.completedAt)}` : ''}.`
                          : 'Không có thao tác cần xử lý ở trạng thái này.'}
                </div>}
              <section className="mt-5 border-t border-slate-200 pt-4" aria-labelledby="contract-documents-heading">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 id="contract-documents-heading" className="font-semibold text-slate-900">Tài liệu liên quan</h3>
                    <p className="mt-1 text-xs text-slate-500">DOCX, PDF, PNG, JPG · Tối đa 25 MB mỗi tệp</p>
                  </div>
                  {canUploadDocuments && <label className={`${buttonVariants({ variant: 'outline' })} cursor-pointer`}>
                    <Upload aria-hidden="true" />
                    Thêm tài liệu
                    <input
                      type="file"
                      multiple
                      accept={contractDocumentAccept}
                      disabled={Boolean(documentBusy)}
                      className="sr-only"
                      aria-label="Thêm tài liệu liên quan đến hợp đồng"
                      onChange={(event) => {
                        void uploadDocuments(event.currentTarget.files);
                        event.currentTarget.value = '';
                      }}
                    />
                  </label>}
                </div>
                {documentsError && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{documentsError}</p>}
                {documentsLoading && documents.length === 0
                  ? <p className="py-4 text-sm text-slate-600">Đang tải tài liệu…</p>
                  : documents.length === 0
                    ? <p className="py-4 text-sm text-slate-600">Chưa có tài liệu liên quan.</p>
                    : <ul className="mt-3 divide-y divide-slate-200">
                      {documents.map((document) => {
                        const Icon = documentIcon(document.mimeType);
                        return <li key={document.id} className="flex min-w-0 items-center gap-2 py-3">
                          <Icon aria-hidden="true" className="size-5 shrink-0 text-slate-500" />
                          <div className="min-w-0 flex-1">
                            <p className="break-all text-sm font-medium text-slate-900">{document.fileName}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{formatFileSize(document.sizeBytes)} · {formatDate(document.createdAt)}</p>
                            {document.uploadedBy && <p className="text-xs text-slate-500">{document.uploadedBy.displayName} · {document.uploadedBy.username}</p>}
                          </div>
                          <div className="flex shrink-0 items-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Mở ${document.fileName} trong tab mới`}
                              title={`Mở ${document.fileName} trong tab mới`}
                              disabled={Boolean(documentBusy)}
                              onClick={() => void openDocumentInNewTab(document)}
                            ><Eye aria-hidden="true" /></Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Tải xuống ${document.fileName}`}
                              title={`Tải xuống ${document.fileName}`}
                              disabled={Boolean(documentBusy)}
                              onClick={() => void downloadDocument(document)}
                            ><Download aria-hidden="true" /></Button>
                            {canManageDocuments && <>
                              <label className={`${buttonVariants({ variant: 'ghost', size: 'icon' })} cursor-pointer`} aria-label={`Thay thế ${document.fileName}`} title={`Thay thế ${document.fileName}`}>
                                <Upload aria-hidden="true" />
                                <input
                                  type="file"
                                  accept={contractDocumentAccept}
                                  disabled={Boolean(documentBusy)}
                                  className="sr-only"
                                  aria-label={`Chọn tệp thay thế cho ${document.fileName}`}
                                  onChange={(event) => {
                                    void replaceDocument(document.id, event.currentTarget.files?.[0]);
                                    event.currentTarget.value = '';
                                  }}
                                />
                              </label>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-destructive"
                                aria-label={`Xóa ${document.fileName}`}
                                title={`Xóa ${document.fileName}`}
                                disabled={Boolean(documentBusy)}
                                onClick={() => setDeleteTarget(document)}
                              ><Trash2 aria-hidden="true" /></Button>
                            </>}
                          </div>
                        </li>;
                      })}
                    </ul>}
              </section>
              <section className="mt-5 border-t border-slate-200 pt-4">
                <AccordionItem title="Lịch sử thay đổi" headingLevel={3}>
                <div className="flex items-start gap-2">
                  <History aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-500" />
                  <p className="text-xs text-slate-500">Ghi lại trạng thái và các lần thêm, cập nhật hoặc xóa tài liệu.</p>
                </div>
                {historyError && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{historyError}</p>}
                {historyLoading && history.length === 0
                  ? <p className="py-4 text-sm text-slate-600">Đang tải lịch sử…</p>
                  : history.length === 0
                    ? <p className="py-4 text-sm text-slate-600">Chưa có thay đổi được ghi nhận.</p>
                    : <ol className="mt-3 space-y-3">
                      {history.map((item) => <li key={item.id} className="border-l-2 border-slate-200 pl-3">
                        <p className="break-words text-sm text-slate-800">{loanContractHistorySummary(item)}</p>
                        <p className="mt-1 text-xs text-slate-500">{item.changedBy?.displayName ?? 'Tài khoản đã xóa'}{item.changedBy?.username ? ` · ${item.changedBy.username}` : ''} · {formatDate(item.createdAt)}</p>
                      </li>)}
                    </ol>}
                </AccordionItem>
              </section>
            </>}
            </div>
            </DialogPopup>
          </DialogPortal>
        </Dialog>
      </div>
      <p className="mt-4 text-xs text-slate-500">Admin và Operator được duyệt toàn hệ thống. Manager chỉ duyệt tại chi nhánh được phân công và không thể tự duyệt hợp đồng do mình tạo.</p>
      {selected && (
        <Dialog open={editingContract} onOpenChange={(open) => { if (!open && !saving) setEditingContract(false); }}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] sm:max-w-3xl" closeLabel="Đóng form cập nhật hợp đồng">
            <DialogHeader>
              <DialogTitle>Cập nhật hợp đồng {selected.contractNumber}</DialogTitle>
              <DialogDescription>Chỉnh sửa thông tin hồ sơ, ghi chú và các trường bổ sung của hợp đồng.</DialogDescription>
            </DialogHeader>
            <form onSubmit={saveContractChanges} className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Số hợp đồng
                  <Input
                    value={editContractNumber}
                    onChange={(event) => setEditContractNumber(event.target.value)}
                    readOnly={Boolean(selected.loanProduct)}
                    required
                    minLength={2}
                    maxLength={120}
                    className="h-10 bg-white"
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Phân loại hợp đồng
                  <select value={editContractType} onChange={(event) => setEditContractType(event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">
                    {contractTypes.map((type) => <option key={type.code} value={type.code}>{type.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Tên gói vay
                  <Input value={editPackageName} onChange={(event) => setEditPackageName(event.target.value)} required minLength={2} maxLength={200} className="h-10 bg-white" />
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Loại khoản vay
                  <Input value={editLoanType} onChange={(event) => setEditLoanType(event.target.value)} required minLength={2} maxLength={120} className="h-10 bg-white" />
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Số tiền vay (₫)
                  <Input value={editLoanAmount} onChange={(event) => setEditLoanAmount(event.target.value)} className="h-10 bg-white" />
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Kỳ hạn (tháng)
                  <Input type="number" min={1} max={1200} value={editTermMonths} onChange={(event) => setEditTermMonths(event.target.value)} className="h-10 bg-white" />
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700 sm:col-span-2">
                  Phương thức thanh toán
                  <select value={editPaymentMethod} onChange={(event) => setEditPaymentMethod(event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">
                    <option value="">Chọn phương thức thanh toán</option>
                    {loanPaymentMethods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
                  </select>
                </label>
                {editPaymentMethod === 'PRINCIPAL_GRACE' && (
                  <label className="grid gap-1 text-xs font-medium text-slate-700 sm:col-span-2">
                    Thời gian ân hạn gốc
                    <select value={editPrincipalGraceMonths} onChange={(event) => setEditPrincipalGraceMonths(event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">
                      <option value="">Chọn thời gian ân hạn</option>
                      <option value="12">12 tháng</option>
                      <option value="24">24 tháng</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="grid gap-2 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-700">Thông tin bổ sung</p>
                    <p className="mt-0.5 text-xs text-slate-500">Cập nhật hoặc thêm các trường tùy chỉnh.</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" disabled={saving || editCustomFields.length >= 20} onClick={() => setEditCustomFields((current) => [...current, { name: '', value: '' }])}>
                    <Plus aria-hidden="true" />
                    Thêm trường
                  </Button>
                </div>
                {editCustomFields.map((field, index) => (
                  <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] sm:items-end">
                    <label className="grid gap-1 text-xs font-medium text-slate-700">
                      Tên trường
                      <Input value={field.name} onChange={(event) => setEditCustomFields((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} maxLength={100} className="h-10 bg-white" />
                    </label>
                    <label className="grid gap-1 text-xs font-medium text-slate-700">
                      Giá trị
                      <Input value={field.value} onChange={(event) => setEditCustomFields((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item))} maxLength={2000} className="h-10 bg-white" />
                    </label>
                    <Button type="button" variant="ghost" size="icon" onClick={() => setEditCustomFields((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Xóa trường bổ sung ${field.name || index + 1}`} className="h-10 w-10 text-slate-500">
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>

              <label className="grid gap-1 border-t border-slate-200 pt-3 text-xs font-medium text-slate-700">
                Ghi chú <span className="font-normal text-slate-500">(không bắt buộc)</span>
                <Textarea value={editNotes} onChange={(event) => setEditNotes(event.target.value)} maxLength={2000} rows={4} placeholder="Nhập ghi chú cho hợp đồng" />
              </label>
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={saving} onClick={() => setEditingContract(false)}>Hủy</Button>
                <Button type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu cập nhật'}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !documentBusy) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-md" closeLabel="Đóng">
          <DialogHeader>
            <DialogTitle>Xóa tài liệu hợp đồng?</DialogTitle>
            <DialogDescription>
              {deleteTarget ? `Tài liệu “${deleteTarget.fileName}” sẽ bị ẩn khỏi danh sách. Đây là xóa mềm; thao tác được ghi vào lịch sử hợp đồng.` : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={Boolean(documentBusy)} onClick={() => setDeleteTarget(null)}>Hủy</Button>
            <Button type="button" variant="destructive" disabled={Boolean(documentBusy)} onClick={() => void deleteDocument()}>
              {documentBusy === deleteTarget?.id ? 'Đang xóa…' : 'Xóa tài liệu'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
