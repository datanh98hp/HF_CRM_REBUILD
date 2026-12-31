'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCrmSession } from '@/components/crm-session';
import { WorkspaceLayout } from '@/components/workspace-layout';
import { ExpandableText } from '@/components/expandable-text';
import { request } from '@/lib/crm-api';
import { formatVndAmount } from '@/lib/currency';
import { useApiMutationVersion } from '@/hooks/use-api-mutation-version';

type LoanRequest = {
  id: string;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  productId: string | null;
  productName: string | null;
  requestedAmount: string | null;
  requestedTermMonths: number | null;
  topic: string;
  notes: string | null;
  status: 'OPEN' | 'CLOSED' | 'CANCELLED';
  source: 'CUSTOMER' | 'ADVISING';
  canManageStatus: boolean;
  createdAt: string;
};

type LoanRequestStatusFilter = 'ALL' | LoanRequest['status'];
type LoanRequestSourceFilter = 'ALL' | LoanRequest['source'];

type LoanRequestPage = {
  items: LoanRequest[];
  page: number;
  pageSize: number;
  total: number;
};

type ApiRequest = <T>(path: string, options?: RequestInit, accessToken?: string) => Promise<T>;

const pageSizeOptions = [10, 20, 50, 100] as const;
const MASKED_CUSTOMER_PHONE = '0xxxxxxxxx';
const statusLabels: Record<LoanRequest['status'], string> = {
  OPEN: 'Đang mở',
  CLOSED: 'Đã đóng',
  CANCELLED: 'Đã hủy',
};
const statusFilterLabels: Record<LoanRequestStatusFilter, string> = {
  ALL: 'Tất cả trạng thái',
  ...statusLabels,
};
const sourceLabels: Record<LoanRequest['source'], string> = {
  CUSTOMER: 'Khách hàng gửi',
  ADVISING: 'Nhân viên ghi nhận',
};
const sourceFilterLabels: Record<LoanRequestSourceFilter, string> = {
  ALL: 'Tất cả nguồn',
  ...sourceLabels,
};
const statusBadgeClasses: Record<LoanRequest['status'], string> = {
  OPEN: 'bg-emerald-50 text-emerald-800',
  CLOSED: 'bg-red-50 text-red-800',
  CANCELLED: 'bg-rose-50 text-rose-800',
};

function formatCreatedAt(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

function visiblePages(page: number, pageCount: number) {
  return [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter((value) => value >= 1 && value <= pageCount)
    .sort((left, right) => left - right);
}

export function LoanRequestsPage() {
  const { session, can, staff } = useCrmSession();
  const maskCustomerPhone = Boolean(staff?.roles.some(({ key }) => key === 'ADVISING' || key === 'MANAGE'));
  if (!session) {
    return <main className="loading-screen"><span className="spinner" aria-hidden="true" /><p>Đang tải yêu cầu vay…</p></main>;
  }

  return (
    <WorkspaceLayout activeSection="loan-requests" requiredPermission="loan-requests.read">
      <LoanRequestsWorkspace
        accessToken={session.accessToken}
        apiRequest={request}
        canManage={can('loan-requests.manage')}
        maskCustomerPhone={maskCustomerPhone}
      />
    </WorkspaceLayout>
  );
}

function LoanRequestsWorkspace({
  accessToken,
  apiRequest,
  canManage,
  maskCustomerPhone,
}: {
  accessToken: string;
  apiRequest: ApiRequest;
  canManage: boolean;
  maskCustomerPhone: boolean;
}) {
  const apiMutationVersion = useApiMutationVersion();
  const [items, setItems] = useState<LoanRequest[]>([]);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<LoanRequestStatusFilter>('ALL');
  const [sourceFilter, setSourceFilter] = useState<LoanRequestSourceFilter>('ALL');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set());
  const [reloadVersion, setReloadVersion] = useState(0);
  const requestVersion = useRef(0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pages = visiblePages(page, pageCount);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchText.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const version = ++requestVersion.current;
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (search) query.set('search', search);
    if (statusFilter !== 'ALL') query.set('status', statusFilter);
    if (sourceFilter !== 'ALL') query.set('source', sourceFilter);
    setLoading(true);
    setError('');

    void apiRequest<LoanRequestPage>(`/loan-requests?${query}`, {}, accessToken)
      .then((result) => {
        if (version !== requestVersion.current) return;
        setItems(result.items);
        setTotal(result.total);
        const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
        if (page > lastPage) setPage(lastPage);
      })
      .catch((cause: unknown) => {
        if (version === requestVersion.current) {
          setError(cause instanceof Error ? cause.message : 'Không thể tải danh sách yêu cầu vay.');
        }
      })
      .finally(() => {
        if (version === requestVersion.current) setLoading(false);
      });

    return () => { requestVersion.current += 1; };
  }, [accessToken, apiMutationVersion, apiRequest, page, pageSize, reloadVersion, search, sourceFilter, statusFilter]);

  async function changeStatus(item: LoanRequest, status: LoanRequest['status']) {
    setSavingIds((current) => new Set(current).add(item.id));
    setError('');
    try {
      await apiRequest(`/loan-requests/${item.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, accessToken);
      setReloadVersion((current) => current + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật trạng thái yêu cầu vay.');
    } finally {
      setSavingIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  }

  function updateStatusFilter(value: string | null) {
    if (value !== 'ALL' && value !== 'OPEN' && value !== 'CLOSED' && value !== 'CANCELLED') return;
    setStatusFilter(value);
    setPage(1);
  }

  function updateSourceFilter(value: string | null) {
    if (value !== 'ALL' && value !== 'CUSTOMER' && value !== 'ADVISING') return;
    setSourceFilter(value);
    setPage(1);
  }

  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Yêu cầu vay</h1>
        <p className="mt-1 text-sm text-slate-600">Theo dõi và cập nhật các yêu cầu vay trong phạm vi được cấp.</p>
      </header>

      <section aria-label="Tìm kiếm và lọc yêu cầu vay" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-[minmax(0,1fr)_minmax(170px,0.42fr)_minmax(170px,0.42fr)]">
        <div className="grid min-w-0 gap-1.5 text-sm font-medium text-slate-800">
          <label htmlFor="loan-request-search">Tìm yêu cầu vay</label>
          <span className="relative">
            <Input
              id="loan-request-search"
              aria-label="Tìm theo khách hàng, nội dung hoặc số điện thoại"
              className="h-10 bg-white pr-9"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Tên khách hàng, nội dung, SĐT"
              maxLength={120}
            />
            {searchText && (
              <button
                type="button"
                aria-label="Xóa nội dung tìm kiếm"
                className="absolute inset-y-0 right-1 inline-flex w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                onClick={() => setSearchText('')}
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            )}
          </span>
        </div>

        <div className="grid min-w-0 gap-1.5 text-sm font-medium text-slate-800">
          <span id="loan-request-status-filter-label">Trạng thái</span>
          <Select value={statusFilter} onValueChange={updateStatusFilter}>
            <SelectTrigger aria-labelledby="loan-request-status-filter-label" className="h-10 w-full bg-white"><SelectValue>{statusFilterLabels[statusFilter]}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tất cả trạng thái</SelectItem>
              <SelectItem value="OPEN">Đang mở</SelectItem>
              <SelectItem value="CLOSED">Đã đóng</SelectItem>
              <SelectItem value="CANCELLED">Đã hủy</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid min-w-0 gap-1.5 text-sm font-medium text-slate-800">
          <span id="loan-request-source-filter-label">Nguồn yêu cầu</span>
          <Select value={sourceFilter} onValueChange={updateSourceFilter}>
            <SelectTrigger aria-labelledby="loan-request-source-filter-label" className="h-10 w-full bg-white"><SelectValue>{sourceFilterLabels[sourceFilter]}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tất cả nguồn</SelectItem>
              <SelectItem value="CUSTOMER">Khách hàng gửi</SelectItem>
              <SelectItem value="ADVISING">Nhân viên ghi nhận</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      <section aria-label="Danh sách yêu cầu vay" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Danh sách yêu cầu vay</h2>
            <p className="mt-1 text-xs text-slate-600">{total} yêu cầu trong phạm vi được cấp</p>
          </div>
          <span className="text-xs text-slate-500">Mới nhất trước</span>
        </div>

        {error && (
          <div role="alert" className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
            <span>{error}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => setReloadVersion((current) => current + 1)}>
              <RefreshCw aria-hidden="true" className="size-4" /> Thử lại
            </Button>
          </div>
        )}

        {loading ? (
          <div className="grid gap-3 p-4 sm:grid-cols-2" aria-label="Đang tải yêu cầu vay">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-60 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">{error ? 'Không tải được dữ liệu.' : 'Không tìm thấy yêu cầu vay.'}</p>
            <p className="mt-1 text-sm text-slate-600">{error ? 'Hãy kiểm tra kết nối rồi thử lại.' : 'Thử đổi từ khóa hoặc bộ lọc để xem thêm kết quả.'}</p>
          </div>
        ) : (
          <div className="grid auto-rows-fr items-stretch gap-3 p-4 sm:grid-cols-2">
            {items.map((item) => {
              const isSaving = savingIds.has(item.id);
              const productOrTopic = item.productName || item.topic || 'Chưa có nội dung';
              return (
                <article key={item.id} className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4">
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <h3 className="min-w-0 truncate text-sm font-semibold text-slate-900" title={item.customerName ?? ''}>{item.customerName || 'Chưa gắn khách hàng'}</h3>
                      {canManage && item.canManageStatus ? (
                        <Select
                          value={item.status}
                          disabled={isSaving}
                          onValueChange={(value) => {
                            if (value === 'OPEN' || value === 'CLOSED' || value === 'CANCELLED') {
                              if (value !== item.status) void changeStatus(item, value);
                            }
                          }}
                        >
                          <SelectTrigger
                            aria-label={`Trạng thái yêu cầu của ${item.customerName}`}
                            className={`h-7 min-w-[90px] max-w-[48%] px-2 py-1 text-xs ${statusBadgeClasses[item.status]}`}
                          >
                            <SelectValue className="min-w-0 truncate">{statusLabels[item.status]}</SelectValue>
                          </SelectTrigger>
                          <SelectContent align="end">
                            <SelectItem value="OPEN">Đang mở</SelectItem>
                            <SelectItem value="CLOSED">Đã đóng</SelectItem>
                            <SelectItem value="CANCELLED">Đã hủy</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge className={statusBadgeClasses[item.status]}>{statusLabels[item.status]}</Badge>
                      )}
                    </div>
                    <p className="text-sm text-slate-600 italic font-semibold">Yêu cầu:</p>
                    <ExpandableText id={`loan-request-topic-${item.id}`} text={productOrTopic} className="mt-1 text-xs leading-4 text-slate-600" />
                    {item.notes && (
                      <div className="mt-1">
                        <p className="text-sm text-slate-600 italic font-semibold">Ghi chú: </p>
                        <ExpandableText id={`loan-request-notes-${item.id}`} text={`${item.notes}`} className="mt-1 text-xs leading-4 text-slate-600" />
                      </div>
                    )}
                  </div>

                  <div className="mt-auto">
                    <p className="mt-2 text-base font-semibold tabular-nums text-slate-950">{formatVndAmount(item.requestedAmount, true)}</p>

                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-200 pt-2 text-xs">
                      <div className="min-w-0">
                        <dt className="text-slate-500">Kỳ hạn</dt>
                        <dd className="mt-0.5 truncate text-slate-800">{item.requestedTermMonths ? `${item.requestedTermMonths} tháng` : '—'}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-slate-500">Nguồn</dt>
                        <dd className="mt-0.5 truncate text-slate-800">{sourceLabels[item.source]}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-slate-500">Ngày tạo</dt>
                        <dd className="mt-0.5 text-slate-800">{formatCreatedAt(item.createdAt)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-slate-500">Điện thoại</dt>
                        <dd className="mt-0.5 truncate text-slate-800" title={maskCustomerPhone ? MASKED_CUSTOMER_PHONE : item.customerPhone ?? ''}>{maskCustomerPhone ? MASKED_CUSTOMER_PHONE : item.customerPhone || '—'}</dd>
                      </div>
                    </dl>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
          <p className="text-xs tabular-nums text-slate-600">Hiển thị {start}–{end} trong {total} yêu cầu</p>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="loan-request-page-size" className="text-xs text-slate-600">Mỗi trang</label>
            <Select value={String(pageSize)} onValueChange={(value) => {
              if (typeof value === 'string') {
                setPageSize(Number(value));
                setPage(1);
              }
            }}>
              <SelectTrigger id="loan-request-page-size" className="h-9 w-[4.5rem] bg-white"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                {pageSizeOptions.map((option) => <SelectItem key={option} value={String(option)}>{option}</SelectItem>)}
              </SelectContent>
            </Select>
            <nav aria-label="Phân trang yêu cầu vay" className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon-sm" aria-label="Trang trước" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                <ChevronLeft aria-hidden="true" />
              </Button>
              {pages.map((number, index) => {
                const previous = pages[index - 1];
                return (
                  <span key={number} className="flex items-center gap-1">
                    {previous !== undefined && number - previous > 1 && <span aria-hidden="true" className="px-1 text-xs text-slate-500">…</span>}
                    <Button type="button" variant={number === page ? 'secondary' : 'outline'} size="icon-sm" aria-current={number === page ? 'page' : undefined} disabled={loading} onClick={() => setPage(number)}>
                      {number}
                    </Button>
                  </span>
                );
              })}
              <Button type="button" variant="outline" size="icon-sm" aria-label="Trang sau" disabled={page >= pageCount || loading} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>
                <ChevronRight aria-hidden="true" />
              </Button>
            </nav>
          </div>
        </footer>
      </section>
    </div>
  );
}
