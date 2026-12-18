'use client';

import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, GripVertical, Plus, Save, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Toast } from '@/components/ui/toast';
import { CustomerStatusColorPicker } from '@/components/customer-status-color-picker';
import { useCrmSession } from '@/components/crm-session';
import { WorkspaceLayout } from '@/components/workspace-layout';
import { request } from '@/lib/crm-api';
import { useApiMutationVersion } from '@/hooks/use-api-mutation-version';
import {
  customerStatusColorClass,
  customerStatusColorHex,
  customerStatusColorStyle,
  customerStatusColorSwatches,
} from '@/lib/customer-status-styles';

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
type CustomerStatusTransition = { fromCode: string; toCode: string; requiresReason: boolean };
type CustomerStatusWorkflow = { isEnforced: boolean; transitions: CustomerStatusTransition[] };

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

export function CustomerStatusCatalogPage() {
  const { session, staff, can } = useCrmSession();
  const apiMutationVersion = useApiMutationVersion();
  const accessToken = session?.accessToken;
  const canManageStatuses = Boolean(
    can('customer-statuses.manage')
    && staff?.roles.some((role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global),
  );
  const [statuses, setStatuses] = useState<CustomerStatusDefinition[]>([]);
  const [workflow, setWorkflow] = useState<CustomerStatusWorkflow>({ isEnforced: false, transitions: [] });
  const [workflowDraft, setWorkflowDraft] = useState<CustomerStatusWorkflow>({ isEnforced: false, transitions: [] });
  const [transitionFrom, setTransitionFrom] = useState('');
  const [transitionTo, setTransitionTo] = useState('');
  const [selectedTransition, setSelectedTransition] = useState<string | null>(null);
  const [savingWorkflow, setSavingWorkflow] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [requestedStatusId, setRequestedStatusId] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>('gray');
  const [isActive, setIsActive] = useState(true);
  const [creating, setCreating] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draggedCode, setDraggedCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedStatus = useMemo(
    () => statuses.find((status) => status.code === selectedCode) ?? null,
    [selectedCode, statuses],
  );
  const activeStatuses = useMemo(() => statuses.filter((status) => status.isActive), [statuses]);
  const inactiveStatuses = useMemo(() => statuses.filter((status) => !status.isActive), [statuses]);
  const savedColors = useMemo(
    () => Array.from(new Set([
      ...statuses.map((status) => customerStatusColorHex(status.color)),
      ...customerStatusColorSwatches,
    ])).slice(0, 16),
    [statuses],
  );

  useEffect(() => {
    setRequestedStatusId(new URLSearchParams(window.location.search).get('statusId') ?? '');
  }, []);

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 767px)');
    const updateViewport = () => {
      setIsMobile(mobileViewport.matches);
      if (!mobileViewport.matches) setDetailDialogOpen(false);
    };
    updateViewport();
    mobileViewport.addEventListener('change', updateViewport);
    return () => mobileViewport.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    let active = true;
    if (!accessToken || !canManageStatuses) {
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setError('');
    void Promise.all([
      request<CustomerStatusDefinition[]>('/customer-statuses', {}, accessToken),
      request<CustomerStatusWorkflow>('/customer-statuses/transitions', {}, accessToken),
    ])
      .then(([items, savedWorkflow]) => {
        if (!active) return;
        const ordered = [...items].sort((left, right) => left.sortOrder - right.sortOrder);
        setStatuses(ordered);
        setSelectedCode((current) => current && ordered.some(({ code }) => code === current)
          ? current
          : ordered[0]?.code ?? null);
        setWorkflow(savedWorkflow);
        setWorkflowDraft(savedWorkflow);
        setTransitionFrom(ordered.find((status) => status.isActive)?.code ?? '');
        setTransitionTo(ordered.find((status) => status.isActive && status.code !== ordered[0]?.code)?.code ?? '');
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause, 'Không thể tải quy trình trạng thái khách hàng.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [accessToken, apiMutationVersion, canManageStatuses]);

  useEffect(() => {
    if (!requestedStatusId || !statuses.some(({ code }) => code === requestedStatusId)) return;
    setSelectedCode(requestedStatusId);
    if (isMobile) setDetailDialogOpen(true);
  }, [isMobile, requestedStatusId, statuses]);

  useEffect(() => {
    if (creating) return;
    setName(selectedStatus?.name ?? '');
    setColor(selectedStatus?.color ?? 'gray');
    setIsActive(selectedStatus?.isActive ?? true);
    setConfirmingDelete(false);
  }, [creating, selectedStatus]);

  async function reloadStatuses() {
    if (!accessToken) return;
    const items = await request<CustomerStatusDefinition[]>('/customer-statuses', {}, accessToken);
    const ordered = [...items].sort((left, right) => left.sortOrder - right.sortOrder);
    setStatuses(ordered);
    setTransitionFrom((current) => ordered.some(({ code }) => code === current)
      ? current
      : ordered[0]?.code ?? '');
    setTransitionTo((current) => ordered.some(({ code, isActive }) => code === current && isActive)
      ? current
      : ordered.find(({ isActive }) => isActive && ordered[0]?.code !== current)?.code ?? '');
    setSelectedCode((current) => current && ordered.some(({ code }) => code === current)
      ? current
      : ordered[0]?.code ?? null);
    const savedWorkflow = await request<CustomerStatusWorkflow>('/customer-statuses/transitions', {}, accessToken);
    setWorkflow(savedWorkflow);
    setWorkflowDraft(savedWorkflow);
  }

  function transitionKey(transition: CustomerStatusTransition) {
    return `${transition.fromCode}:${transition.toCode}`;
  }

  function addTransition() {
    if (!transitionFrom || !transitionTo || transitionFrom === transitionTo) return;
    const next = { fromCode: transitionFrom, toCode: transitionTo, requiresReason: false };
    setWorkflowDraft((current) => current.transitions.some((item) => transitionKey(item) === transitionKey(next))
      ? current
      : { ...current, transitions: [...current.transitions, next] });
    setSelectedTransition(transitionKey(next));
  }

  function updateTransition(patch: Partial<CustomerStatusTransition>) {
    if (!selectedTransition) return;
    setWorkflowDraft((current) => ({
      ...current,
      transitions: current.transitions.map((item) => transitionKey(item) === selectedTransition ? { ...item, ...patch } : item),
    }));
  }

  async function saveWorkflow() {
    if (!accessToken || !canManageStatuses) return;
    setSavingWorkflow(true);
    setError('');
    setNotice('');
    try {
      const saved = await request<CustomerStatusWorkflow>('/customer-statuses/workflow', {
        method: 'PUT',
        body: JSON.stringify(workflowDraft),
      }, accessToken);
      setWorkflow(saved);
      setWorkflowDraft(saved);
      setNotice(saved.isEnforced ? 'Đã lưu và bật quy tắc chuyển trạng thái.' : 'Đã lưu sơ đồ; quy tắc chưa được bật.');
    } catch (cause) {
      setError(errorMessage(cause, 'Không thể lưu sơ đồ chuyển trạng thái.'));
    } finally {
      setSavingWorkflow(false);
    }
  }

  async function retryLoadingStatuses() {
    setLoading(true);
    setError('');
    try {
      await reloadStatuses();
    } catch (cause) {
      setError(errorMessage(cause, 'Không thể tải quy trình trạng thái khách hàng.'));
    } finally {
      setLoading(false);
    }
  }

  function startCreate() {
    setCreating(true);
    setSelectedCode(null);
    setName('');
    setColor('gray');
    setIsActive(true);
    setError('');
    setNotice('');
    setDetailDialogOpen(isMobile);
  }

  function selectStatus(status: CustomerStatusDefinition) {
    setCreating(false);
    setSelectedCode(status.code);
    setError('');
    setNotice('');
    setDetailDialogOpen(isMobile);
  }

  async function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !canManageStatuses) {
      setError('Chỉ ADMIN hoặc OPERATOR toàn hệ thống được quản lý trạng thái khách hàng.');
      return;
    }
    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setError('Tên trạng thái cần từ 2 đến 120 ký tự.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await request<CustomerStatusDefinition>(
        creating ? '/customer-statuses' : `/customer-statuses/${encodeURIComponent(selectedCode ?? '')}`,
        {
          method: creating ? 'POST' : 'PATCH',
          body: JSON.stringify({ name: trimmedName, color, isActive }),
        },
        accessToken,
      );
      await reloadStatuses();
      setCreating(false);
      setSelectedCode(saved.code);
      setNotice(creating ? 'Đã thêm trạng thái vào danh mục.' : 'Đã cập nhật trạng thái.');
    } catch (cause) {
      setError(errorMessage(cause, 'Không thể lưu trạng thái khách hàng.'));
    } finally {
      setSaving(false);
    }
  }

  async function deleteStatus() {
    if (!accessToken || !selectedStatus || selectedStatus.isSystem || selectedStatus.usageCount > 0) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await request(`/customer-statuses/${encodeURIComponent(selectedStatus.code)}`, { method: 'DELETE' }, accessToken);
      setStatuses((current) => current.filter(({ code }) => code !== selectedStatus.code));
      setSelectedCode((current) => current === selectedStatus.code
        ? statuses.find(({ code }) => code !== current)?.code ?? null
        : current);
      setCreating(false);
      setConfirmingDelete(false);
      setNotice('Đã xóa trạng thái chưa được sử dụng.');
    } catch (cause) {
      setError(errorMessage(cause, 'Không thể xóa trạng thái khách hàng.'));
      try {
        await reloadStatuses();
      } catch (reloadCause) {
        setError(`${errorMessage(cause, 'Không thể xóa trạng thái khách hàng.')} ${errorMessage(reloadCause, 'Không thể tải lại danh mục.')}`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function persistOrder(ordered: CustomerStatusDefinition[]) {
    if (!accessToken || savingOrder) return;
    const previous = statuses;
    setStatuses(ordered);
    setSavingOrder(true);
    setError('');
    setNotice('');
    try {
      await request<CustomerStatusDefinition[]>('/customer-statuses/order', {
        method: 'PUT',
        body: JSON.stringify({ codes: ordered.map(({ code }) => code) }),
      }, accessToken);
      await reloadStatuses();
      setNotice('Đã cập nhật thứ tự quy trình.');
    } catch (cause) {
      setStatuses(previous);
      setError(errorMessage(cause, 'Không thể sắp xếp lại trạng thái.'));
    } finally {
      setSavingOrder(false);
      setDraggedCode(null);
    }
  }

  function moveStatus(code: string, offset: number) {
    const active = [...activeStatuses];
    const from = active.findIndex((status) => status.code === code);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= active.length) return;
    const [status] = active.splice(from, 1);
    active.splice(to, 0, status);
    const ordered = [...active, ...inactiveStatuses];
    void persistOrder(ordered);
  }

  function dropStatus(event: DragEvent<HTMLLIElement>, targetCode: string) {
    event.preventDefault();
    if (!draggedCode || draggedCode === targetCode) return;
    const active = [...activeStatuses];
    const from = active.findIndex((status) => status.code === draggedCode);
    const to = active.findIndex((status) => status.code === targetCode);
    if (from < 0 || to < 0) return;
    const [status] = active.splice(from, 1);
    active.splice(to, 0, status);
    const ordered = [...active, ...inactiveStatuses];
    void persistOrder(ordered);
  }

  async function addToWorkflow(status: CustomerStatusDefinition) {
    if (!accessToken || !canManageStatuses) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await request(`/customer-statuses/${encodeURIComponent(status.code)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: true }),
      }, accessToken);
      await reloadStatuses();
      setSelectedCode(status.code);
      setDetailDialogOpen(isMobile);
      setNotice(`Đã thêm ${status.name} vào quy trình.`);
    } catch (cause) {
      setError(errorMessage(cause, 'Không thể thêm trạng thái vào quy trình.'));
    } finally {
      setSaving(false);
    }
  }

  function renderStatusEditor(idPrefix: string, inDialog = false) {
    const codeId = `${idPrefix}-status-code`;
    const nameId = `${idPrefix}-status-name`;
    const colorId = `${idPrefix}-status-color`;
    const participationId = `${idPrefix}-status-participation`;

    return (
      <>
        {!inDialog && (
          <CardHeader className="border-b">
            <CardTitle className="text-base">{creating ? 'Thêm trạng thái' : 'Chỉnh sửa trạng thái'}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {creating ? 'Trạng thái mới sẽ được thêm vào quy trình theo lựa chọn bên dưới.' : 'Tên trạng thái được hiển thị trong hồ sơ khách hàng và báo cáo.'}
            </p>
          </CardHeader>
        )}
        <CardContent className={`space-y-5 ${inDialog ? 'p-0' : 'p-4 sm:p-5'}`}>
          {creating || selectedStatus ? (
            <form className="space-y-4" onSubmit={(event) => void saveStatus(event)}>
              {selectedStatus && !creating && (
                <div className="space-y-1">
                  <Label htmlFor={codeId}>Mã trạng thái</Label>
                  <Input id={codeId} value={selectedStatus.code} readOnly className="h-11 bg-muted text-base md:h-10 md:text-sm" />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor={nameId}>Tên trạng thái</Label>
                <Input
                  id={nameId}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="h-11 bg-background text-base md:h-10 md:text-sm"
                  minLength={2}
                  maxLength={120}
                  required
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1">
                <Label id={`${colorId}-label`}>Màu nhãn</Label>
                <CustomerStatusColorPicker
                  id={colorId}
                  value={color}
                  savedColors={savedColors}
                  onChange={setColor}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={participationId}>Tham gia quy trình</Label>
                <Select
                  value={isActive ? 'active' : 'inactive'}
                  disabled={selectedStatus?.isSystem}
                  onValueChange={(value) => {
                    if (typeof value === 'string') setIsActive(value === 'active');
                  }}
                >
                  <SelectTrigger id={participationId} className="h-11 w-full bg-background text-base md:h-10 md:text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value="active">Đang tham gia quy trình</SelectItem>
                    <SelectItem value="inactive">Chưa tham gia quy trình</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground">
                  {selectedStatus?.isSystem
                    ? 'Trạng thái chuyển đổi bắt buộc luôn nằm trong quy trình.'
                    : 'Chỉ trạng thái đang tham gia mới có thể được chọn cho khách hàng.'}
                </p>
              </div>
              {selectedStatus && !creating && (
                <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                  <p className="font-medium">Đang gắn với {selectedStatus.customerCount} khách hàng</p>
                  <p className="mt-1 text-muted-foreground">
                    {selectedStatus.historyCount} lần xuất hiện trong lịch sử. Có thể ẩn nhưng không thể xóa trạng thái đã dùng.
                  </p>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="min-h-11 md:min-h-10" disabled={saving || savingOrder}>
                  <Save data-icon="inline-start" />
                  {saving ? 'Đang lưu…' : creating ? 'Thêm vào danh mục' : 'Lưu thay đổi'}
                </Button>
                {creating && (
                  <Button type="button" variant="outline" className="min-h-11 md:min-h-10" onClick={() => {
                    setCreating(false);
                    setSelectedCode(statuses[0]?.code ?? null);
                    if (isMobile) setDetailDialogOpen(false);
                  }}>
                    Hủy
                  </Button>
                )}
              </div>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Chọn một trạng thái trong danh sách để chỉnh sửa, hoặc thêm trạng thái mới.
            </p>
          )}

          {selectedStatus && !creating && (
            <div className="border-t pt-4">
              {selectedStatus.isSystem ? (
                <p className="text-sm text-muted-foreground">
                  Trạng thái này do hệ thống quản lý và không thể ẩn hoặc xóa.
                </p>
              ) : selectedStatus.usageCount > 0 ? (
                <Button type="button" variant="outline" disabled title="Trạng thái đã được sử dụng; có thể ẩn thay vì xóa.">
                  <Trash2 data-icon="inline-start" />
                  Không thể xóa trạng thái đã dùng
                </Button>
              ) : confirmingDelete ? (
                <div className="space-y-3">
                  <p className="text-sm text-destructive">Xóa vĩnh viễn trạng thái chưa được sử dụng?</p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 hover:text-rose-700 md:min-h-10"
                      disabled={saving}
                      onClick={() => void deleteStatus()}
                    >
                      Xác nhận xóa
                    </Button>
                    <Button type="button" variant="outline" className="min-h-11 md:min-h-10" onClick={() => setConfirmingDelete(false)}>
                      Hủy
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 hover:text-rose-700 md:min-h-10"
                  onClick={() => setConfirmingDelete(true)}
                >
                  <Trash2 data-icon="inline-start" />
                  Xóa trạng thái
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </>
    );
  }

  return (
    <WorkspaceLayout
      activeSection="customer-statuses"
      requiredPermission="customer-statuses.manage"
      requiredRole={['ADMIN', 'OPERATOR']}
    >
      <section className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold">Quản lý trạng thái khách hàng</h1>
            <p className="text-sm text-muted-foreground">
              Sắp xếp trạng thái hiển thị; các nhánh chuyển đổi được cấu hình riêng trong sơ đồ bên dưới.
            </p>
          </div>
          <Button type="button" variant="outline" className="h-10 min-h-10 px-3" onClick={startCreate} disabled={!canManageStatuses || saving || savingOrder}>
            <Plus data-icon="inline-start" />
            Thêm trạng thái
          </Button>
        </div>

        {error && !detailDialogOpen && (statuses.length > 0 || loading || creating) && (
          <Toast message={error} variant="error" onDismiss={() => setError('')} />
        )}
        {notice && !detailDialogOpen && <Toast message={notice} onDismiss={() => setNotice('')} />}
        {!canManageStatuses && !loading && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
            Danh mục này chỉ dành cho ADMIN hoặc OPERATOR toàn hệ thống.
          </p>
        )}

        <Card className="min-w-0">
          <CardHeader className="border-b">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle className="text-base">Sơ đồ chuyển đổi</CardTitle>
                <p className="text-sm text-muted-foreground">Nối các trạng thái được phép chuyển và đặt yêu cầu ghi chú cho từng nhánh.</p>
                <p className="text-xs font-medium text-amber-700" role="status">
                  {JSON.stringify(workflowDraft) === JSON.stringify(workflow) ? 'Đã lưu' : 'Có thay đổi chưa lưu'}
                </p>
              </div>
              <Button type="button" className="min-h-10" onClick={() => void saveWorkflow()} disabled={savingWorkflow || saving || savingOrder}>
                <Save data-icon="inline-start" />
                {savingWorkflow ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid min-w-0 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap gap-2 rounded-xl border border-dashed bg-muted/20 p-4" aria-label="Các trạng thái trong sơ đồ">
                {statuses.map((status) => (
                  <span key={status.code} className={`inline-flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm font-medium shadow-sm ${status.isActive ? '' : 'opacity-60'}`}>
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: customerStatusColorHex(status.color) }} />
                    {status.name}
                    {status.code === 'CONVERTED' && <span className="text-xs text-muted-foreground">Kết thúc</span>}
                    {!status.isActive && <span className="text-xs text-muted-foreground">Ngừng dùng</span>}
                  </span>
                ))}
                {statuses.length === 0 && <p className="text-sm text-muted-foreground">Thêm trạng thái để bắt đầu thiết kế.</p>}
              </div>

              <div className="space-y-2" aria-label="Các kết nối chuyển trạng thái">
                <h3 className="text-sm font-semibold">Quy tắc chuyển đổi · {workflowDraft.transitions.length}</h3>
                {workflowDraft.transitions.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Chưa có kết nối. Tạo kết nối bên dưới để mô tả các nhánh.</p>
                ) : workflowDraft.transitions.map((transition, index) => {
                  const from = statuses.find(({ code }) => code === transition.fromCode);
                  const to = statuses.find(({ code }) => code === transition.toCode);
                  const key = transitionKey(transition);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedTransition(key)}
                      aria-pressed={selectedTransition === key}
                      className={`flex min-h-12 w-full flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${selectedTransition === key ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600/20' : 'bg-background hover:bg-muted/40'}`}
                    >
                      <span className="mr-1 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                      <Badge variant="outline" className={from ? customerStatusColorClass(from.color) : ''} style={from ? customerStatusColorStyle(from.color) : undefined}>{from?.name ?? transition.fromCode}</Badge>
                      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-teal-700" />
                      <Badge variant="outline" className={to ? customerStatusColorClass(to.color) : ''} style={to ? customerStatusColorStyle(to.color) : undefined}>{to?.name ?? transition.toCode}</Badge>
                      <span className="ml-auto text-xs text-muted-foreground">{transition.requiresReason ? 'Cần ghi chú' : 'Không bắt buộc'}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] sm:items-end">
                <div className="grid gap-1">
                  <Label htmlFor="workflow-transition-from" className="text-xs text-muted-foreground">Từ trạng thái</Label>
                  <Select value={transitionFrom} onValueChange={(value) => { if (typeof value === 'string') setTransitionFrom(value); }}>
                    <SelectTrigger id="workflow-transition-from" className="h-10 bg-background text-sm"><SelectValue placeholder="Chọn trạng thái" /></SelectTrigger>
                    <SelectContent>{statuses.map((status) => <SelectItem key={status.code} value={status.code}>{status.name}{status.isActive ? '' : ' · Đã ngừng dùng'}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <ArrowRight aria-hidden="true" className="hidden size-4 text-muted-foreground sm:block" />
                <div className="grid gap-1">
                  <Label htmlFor="workflow-transition-to" className="text-xs text-muted-foreground">Đến trạng thái</Label>
                  <Select value={transitionTo} onValueChange={(value) => { if (typeof value === 'string') setTransitionTo(value); }}>
                    <SelectTrigger id="workflow-transition-to" className="h-10 bg-background text-sm"><SelectValue placeholder="Chọn trạng thái" /></SelectTrigger>
                    <SelectContent>{activeStatuses.filter((status) => status.code !== transitionFrom).map((status) => <SelectItem key={status.code} value={status.code}>{status.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <Button type="button" variant="outline" className="min-h-10" disabled={!transitionFrom || !transitionTo || transitionFrom === transitionTo} onClick={addTransition}>
                  <Plus data-icon="inline-start" /> Thêm kết nối
                </Button>
              </div>
            </div>

            <aside className="space-y-4 rounded-xl border p-4" aria-label="Thiết lập quy tắc chuyển đổi">
              <h3 className="font-semibold">Quy tắc chuyển đổi</h3>
              {(() => {
                const selected = workflowDraft.transitions.find((transition) => transitionKey(transition) === selectedTransition);
                const from = statuses.find(({ code }) => code === selected?.fromCode);
                const to = statuses.find(({ code }) => code === selected?.toCode);
                return selected ? (
                  <>
                    <p className="text-sm text-muted-foreground">{from?.name ?? selected.fromCode} <ArrowRight aria-hidden="true" className="inline size-3" /> {to?.name ?? selected.toCode}</p>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span>Bắt buộc ghi chú khi chuyển</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={selected.requiresReason}
                        aria-label="Bắt buộc ghi chú khi chuyển"
                        onClick={() => updateTransition({ requiresReason: !selected.requiresReason })}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${selected.requiresReason ? 'bg-teal-700' : 'bg-slate-300'}`}
                      >
                        <span className={`inline-block size-4 rounded-full bg-white shadow-sm transition-transform ${selected.requiresReason ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">Nhân viên cần nhập lý do hoặc thông tin trao đổi trước khi chuyển khách hàng.</p>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-10 w-full border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-700"
                      onClick={() => {
                        setWorkflowDraft((current) => ({ ...current, transitions: current.transitions.filter((item) => transitionKey(item) !== selectedTransition) }));
                        setSelectedTransition(null);
                      }}
                    >
                      <Trash2 data-icon="inline-start" /> Xóa kết nối
                    </Button>
                  </>
                ) : <p className="text-sm text-muted-foreground">Chọn một kết nối để chỉnh quy tắc, hoặc tạo kết nối mới.</p>;
              })()}
              <div className="border-t pt-4">
                <div className="flex items-center justify-between gap-3 text-sm font-medium">
                  <span>Thực thi quy tắc khi cập nhật khách hàng</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={workflowDraft.isEnforced}
                    aria-label="Thực thi quy tắc khi cập nhật khách hàng"
                    onClick={() => setWorkflowDraft((current) => ({ ...current, isEnforced: !current.isEnforced }))}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${workflowDraft.isEnforced ? 'bg-teal-700' : 'bg-slate-300'}`}
                  >
                    <span className={`inline-block size-4 rounded-full bg-white shadow-sm transition-transform ${workflowDraft.isEnforced ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {workflowDraft.isEnforced ? 'API sẽ chỉ chấp nhận các nhánh đã cấu hình.' : 'Đang ở chế độ cấu hình; nhân viên vẫn chuyển trạng thái như hiện tại.'}
                </p>
              </div>
            </aside>
          </CardContent>
          <div className="border-t px-4 py-3 text-xs text-muted-foreground">
            Trạng thái hiện tại của khách hàng không thay đổi khi lưu sơ đồ. Cấu hình chỉ áp dụng cho những lần chuyển tiếp theo.
          </div>
        </Card>

        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
          <Card className="min-w-0">
            <CardHeader className="border-b">
              <CardTitle className="text-base">Quy trình trạng thái</CardTitle>
              <p className="text-sm text-muted-foreground">
                Kéo thả hoặc dùng nút mũi tên để sắp xếp.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <p className="p-5 text-sm text-muted-foreground" role="status">Đang tải trạng thái…</p>
              ) : error && statuses.length === 0 ? (
                <div className="space-y-3 p-5 text-sm">
                  <p className="text-destructive">Không tải được quy trình trạng thái khách hàng.</p>
                  <Button type="button" variant="outline" className="h-10 min-h-10" onClick={() => void retryLoadingStatuses()}>
                    Thử lại
                  </Button>
                </div>
              ) : activeStatuses.length === 0 ? (
                <p className="p-5 text-sm text-muted-foreground">Chưa có trạng thái nào trong quy trình.</p>
              ) : (
                <ol className="divide-y">
                  {activeStatuses.map((status, index) => (
                    <li
                      key={status.code}
                      draggable={!savingOrder && !saving}
                      onDragStart={() => setDraggedCode(status.code)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => dropStatus(event, status.code)}
                      onDragEnd={() => setDraggedCode(null)}
                      className={`flex min-w-0 items-center gap-2 p-3 sm:gap-3 ${selectedCode === status.code ? 'bg-muted/50' : 'bg-background'}`}
                    >
                      <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden="true" />
                      <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                      <button
                        type="button"
                        onClick={() => selectStatus(status)}
                        aria-pressed={selectedCode === status.code && !creating}
                        className="min-w-0 flex-1 text-left focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <Badge
                          variant="outline"
                          className={`max-w-full truncate text-xs ${customerStatusColorClass(status.color)}`}
                          style={customerStatusColorStyle(status.color)}
                        >
                          {status.name}
                        </Badge>
                      </button>
                      {status.isSystem && <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">Hệ thống</Badge>}
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {status.customerCount} khách
                      </span>
                      <div className="flex shrink-0 items-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Chuyển ${status.name} lên`}
                          className="size-11 md:size-10"
                          disabled={index === 0 || savingOrder || saving}
                          onClick={() => moveStatus(status.code, -1)}
                        >
                          <ArrowUp aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Chuyển ${status.name} xuống`}
                          className="size-11 md:size-10"
                          disabled={index === activeStatuses.length - 1 || savingOrder || saving}
                          onClick={() => moveStatus(status.code, 1)}
                        >
                          <ArrowDown aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {!loading && !(error && statuses.length === 0) && inactiveStatuses.length > 0 && (
                <section className="border-t">
                  <h3 className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                    Chưa tham gia quy trình · {inactiveStatuses.length}
                  </h3>
                  <ul className="divide-y">
                    {inactiveStatuses.map((status) => (
                      <li key={status.code} className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => selectStatus(status)}
                          aria-pressed={selectedCode === status.code && !creating}
                          className="min-w-0 flex-1 text-left focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <Badge
                            variant="outline"
                            className={`max-w-full truncate text-xs ${customerStatusColorClass(status.color)}`}
                            style={customerStatusColorStyle(status.color)}
                          >
                            {status.name}
                          </Badge>
                        </button>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{status.customerCount} khách</span>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 shrink-0 px-3 md:min-h-9"
                          disabled={saving || savingOrder}
                          aria-label={`Thêm ${status.name} vào quy trình`}
                          onClick={() => void addToWorkflow(status)}
                        >
                          +
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </CardContent>
          </Card>

          <Card className="hidden min-w-0 md:block">
            {renderStatusEditor('desktop')}
          </Card>
        </div>

        <Dialog
          open={isMobile && detailDialogOpen}
          disablePointerDismissal
          onOpenChange={(open, details) => {
            if (open || details.reason === 'close-press') setDetailDialogOpen(open);
          }}
        >
          <DialogContent className="md:hidden" closeLabel="Đóng">
            <DialogHeader className="pr-10">
              <DialogTitle>{creating ? 'Thêm trạng thái' : 'Chi tiết trạng thái'}</DialogTitle>
              <DialogDescription>
                {creating ? 'Trạng thái mới sẽ được thêm vào quy trình theo lựa chọn bên dưới.' : 'Xem và chỉnh sửa thông tin trạng thái khách hàng.'}
              </DialogDescription>
            </DialogHeader>
            {error && <Toast message={error} variant="error" onDismiss={() => setError('')} />}
            {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}
            {renderStatusEditor('mobile', true)}
            <DialogClose render={<Button type="button" variant="outline" className="min-h-11 w-full" />}>
              Thoát
            </DialogClose>
          </DialogContent>
        </Dialog>
      </section>
    </WorkspaceLayout>
  );
}
