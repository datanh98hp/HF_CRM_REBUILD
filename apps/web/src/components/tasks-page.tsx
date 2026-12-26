'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Image as ImageIcon,
  ListFilter,
  Plus,
  Pencil,
  RotateCw,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Toast } from '@/components/ui/toast';
import { Textarea } from '@/components/ui/textarea';
import { WorkspaceLayout } from '@/components/workspace-layout';
import { useCrmSession } from '@/components/crm-session';
import type { ManagedUser } from '@/lib/crm-access';
import { downloadFile, request } from '@/lib/crm-api';

type PlanMetric = {
  id: string;
  name: string;
  unit: string;
  target: number;
};

type PlanBranch = { id: string; code: string; name: string };
type Plan = {
  id: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'ACTIVE' | 'REJECTED' | 'ARCHIVED';
  branches: PlanBranch[];
  metrics: PlanMetric[];
};

type Kpi = {
  metricId: string;
  name: string;
  unit: string;
  target: number | null;
  verifiedTotal: number;
  remaining: number | null;
  achievementRate: number | null;
};

type Person = { id: string; username: string; displayName: string };
type Verification = {
  id: string;
  status: 'VERIFIED' | 'NEEDS_INFO' | 'REJECTED';
  reason: string | null;
  createdAt: string;
  verifier: Person;
};
type TaskEvidenceFile = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: 'QUARANTINED' | 'AVAILABLE' | 'DELETION_PENDING' | 'REJECTED' | 'DELETED';
  scannedAt: string | null;
  expiresAt: string | null;
  legalHold: boolean;
  deletedAt: string | null;
};
type TaskResultEvidence = { id: string; file: TaskEvidenceFile };
type TaskResult = {
  id: string;
  revision: number;
  reportedValue: number;
  reportedUnit: string;
  narrative: string;
  occurredAt: string;
  createdAt: string;
  submittedBy: Person;
  verification: Verification | null;
  verificationStatus: 'PENDING_VERIFICATION' | 'VERIFIED' | 'NEEDS_INFO' | 'REJECTED';
  evidenceFiles: TaskResultEvidence[];
};
type TaskRecord = {
  id: string;
  taskId: string;
  planId: string;
  metricId: string;
  branchId: string;
  title: string;
  description: string | null;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  target: number | null;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  metric: Pick<PlanMetric, 'id' | 'name' | 'unit'>;
  branch: PlanBranch;
  assignee: Person;
  createdBy: Person;
  results: TaskResult[];
};

type TaskView = 'OPEN' | 'ALL';
type ReviewDecision = 'NEEDS_INFO' | 'REJECTED';

const ALL_BRANCHES = '__all__';
const ALL_ASSIGNEES = '';
const TASK_EVIDENCE_MAX_FILES = 5;
const TASK_EVIDENCE_MAX_FILE_SIZE = 10 * 1024 * 1024;
const TASK_EVIDENCE_MAX_TOTAL_SIZE = 25 * 1024 * 1024;

const verificationLabels: Record<string, string> = {
  NOT_SUBMITTED: 'Chưa nộp',
  PENDING_VERIFICATION: 'Chờ xác minh',
  VERIFIED: 'Đã xác minh',
  NEEDS_INFO: 'Cần bổ sung',
  REJECTED: 'Bị từ chối',
};

function formatNumber(value: number) {
  return value.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
}

function formatFileSize(sizeBytes: number) {
  if (sizeBytes >= 1024 * 1024) {
    return `${(sizeBytes / (1024 * 1024)).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;
  }
  return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
}

function evidenceFileIcon(fileName: string) {
  return /\.(jpe?g|png)$/i.test(fileName) ? ImageIcon : FileText;
}

function evidenceIsPreviewableImage(file: TaskEvidenceFile) {
  return file.mimeType === 'image/jpeg' || file.mimeType === 'image/png';
}

function evidenceNameParts(fileName: string) {
  if (fileName.length <= 40) return { prefix: fileName, suffix: '', truncated: false };
  const extensionIndex = fileName.lastIndexOf('.');
  const suffixStart = extensionIndex > fileName.length - 12 ? extensionIndex - 8 : fileName.length - 8;
  const suffix = fileName.slice(Math.max(0, suffixStart));
  const prefix = fileName.slice(0, Math.max(12, 40 - suffix.length));
  return { prefix, suffix, truncated: true };
}

function evidenceStatusLabel(file: TaskEvidenceFile) {
  if (file.deletedAt) return 'Đã xóa';
  if (file.scanStatus === 'DELETION_PENDING' || file.scanStatus === 'DELETED') return 'Đang xóa';
  if (file.scanStatus === 'QUARANTINED') return 'Đang cách ly để kiểm tra';
  if (file.scanStatus === 'REJECTED') return 'Không đạt kiểm tra bảo mật';
  if (file.expiresAt && Date.parse(file.expiresAt) <= Date.now() && !file.legalHold) return 'Hết hạn lưu trữ';
  return 'Đã quét';
}

function evidenceCanDownload(file: TaskEvidenceFile) {
  return file.scanStatus === 'AVAILABLE'
    && !file.deletedAt
    && (!file.expiresAt || Date.parse(file.expiresAt) > Date.now() || file.legalHold);
}

function evidenceCanBeAdminDeleted(file: TaskEvidenceFile) {
  return !file.deletedAt
    && (
      file.scanStatus === 'AVAILABLE' ||
      file.scanStatus === 'DELETION_PENDING' ||
      file.scanStatus === 'DELETED'
    );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

function dateTimeLocalValue(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function dateKey(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).formatToParts(value);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  return Date.UTC(year, month - 1, day);
}

function dueLabel(task: TaskRecord) {
  if (taskVerificationStatus(task) === 'VERIFIED') return 'Hoàn thành';
  if (!task.dueAt) return 'Chưa đặt hạn';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(task.dueAt));
}

function dueTone(label: string) {
  if (label === 'Hoàn thành') return 'text-emerald-700 dark:text-emerald-400';
  if (label.startsWith('Quá hạn')) return 'text-amber-700 dark:text-orange-400';
  return '';
}

function taskVerificationStatus(task: TaskRecord) {
  const latest = task.results[0];
  if (!latest) return task.status === 'COMPLETED' ? 'VERIFIED' : 'NOT_SUBMITTED';
  return latest.verification?.status ?? latest.verificationStatus;
}

function taskStatusLabel(task: TaskRecord) {
  return verificationLabels[taskVerificationStatus(task)] ?? task.status;
}

function StatusBadge({ task }: { task: TaskRecord }) {
  const status = taskVerificationStatus(task);
  const statusClass = status === 'VERIFIED'
    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300'
    : status === 'REJECTED'
      ? 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-300'
      : status === 'NEEDS_INFO' || status === 'PENDING_VERIFICATION'
        ? 'bg-amber-50 text-amber-900 dark:bg-amber-900/20 dark:text-amber-300'
        : 'bg-muted text-muted-foreground';

  return (
    <Badge variant="secondary" className={`h-6 shrink-0 gap-1.5 px-2 ${statusClass}`}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {taskStatusLabel(task)}
    </Badge>
  );
}

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

function withinPlanPeriod(date: string, plan: Plan) {
  const instant = Date.parse(date.length === 16 ? `${date}:00` : `${date}T23:59:59.999+07:00`);
  const periodEndExclusive = Date.parse(plan.periodEnd) + 86_400_000;
  return instant >= Date.parse(plan.periodStart) && instant < periodEndExclusive;
}

function KpiCard({ item, spanClass }: { item: Kpi; spanClass?: string }) {
  const rate = item.achievementRate;
  const progress = rate === null ? 0 : Math.min(100, Math.max(0, rate));

  return (
    <Card className={`gap-3 rounded-xl border-border p-4 sm:p-5 ${spanClass ?? ''}`}>
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{item.name}</p>
        <p className="mt-1 break-words text-lg font-semibold tabular-nums text-foreground sm:text-xl">
          {item.target === null
            ? `${formatNumber(item.verifiedTotal)} ${item.unit}`
            : `${formatNumber(item.verifiedTotal)} / ${formatNumber(item.target)} ${item.unit}`}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {item.target === null ? 'Chưa được giao mục tiêu cá nhân' : `${item.unit} · mục tiêu được giao`}
        </p>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        {...(rate !== null ? {
          role: 'progressbar',
          'aria-label': `Tiến độ ${item.name}`,
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': progress,
        } : { 'aria-hidden': true })}
      >
        {rate !== null && (
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
        )}
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>Đã xác minh</span>
        <strong className="tabular-nums text-foreground">
          {rate === null ? 'Chưa có mục tiêu' : `${formatNumber(rate)}%`}
        </strong>
      </div>
    </Card>
  );
}

function TaskQueue({
  tasks,
  selectedTaskId,
  loading,
  error,
  onSelect,
  onRetry,
}: {
  tasks: TaskRecord[];
  selectedTaskId: string | null;
  loading: boolean;
  error: string;
  onSelect: (taskId: string) => void;
  onRetry: () => void;
}) {
  const horizontalListRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const element = horizontalListRef.current;
    if (!element) return;

    const updateScrollState = () => {
      setCanScrollLeft(element.scrollLeft > 0);
      setCanScrollRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
    };
    updateScrollState();
    element.addEventListener('scroll', updateScrollState, { passive: true });
    const observer = new ResizeObserver(updateScrollState);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', updateScrollState);
      observer.disconnect();
    };
  }, [tasks.length]);

  function renderTaskButton(task: TaskRecord, horizontal = false) {
    const latest = task.results[0];
    const due = dueLabel(task);
    const selected = task.id === selectedTaskId;
    const overdue = task.status !== 'COMPLETED' && Boolean(task.dueAt) && new Date(task.dueAt!).getTime() < now;

    return (
      <button
        key={task.id}
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(task.id)}
        className={`group flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-3 text-left transition-colors ${overdue ? 'border-red-400 bg-red-50/50 hover:bg-red-50 dark:border-red-700 dark:bg-red-950/20 dark:hover:bg-red-950/30' : ''} ${
          horizontal ? 'w-[250px] shrink-0 sm:w-auto' : 'w-full'
        } ${
          selected && !overdue
            ? 'border-border bg-secondary text-foreground'
            : !overdue ? 'border-transparent bg-card text-foreground hover:bg-muted/70' : 'text-foreground'
        }`}
      >
        <span className="line-clamp-2 text-sm font-medium leading-5 text-pretty" title={task.title}>
          {task.title}
        </span>
        <span className="flex min-w-0 items-center justify-between gap-2">
          <StatusBadge task={task} />
          <span className="min-w-0 truncate text-xs tabular-nums text-muted-foreground" title={latest ? `${formatNumber(latest.reportedValue)} ${latest.reportedUnit}` : undefined}>
            {latest ? `${formatNumber(latest.reportedValue)} ${latest.reportedUnit}` : '—'}
          </span>
        </span>
        <span className="flex min-w-0 items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 truncate" title={task.assignee.displayName}>{task.assignee.displayName}</span>
          <span className={`inline-flex shrink-0 items-center gap-1 font-medium ${overdue ? 'text-red-700 dark:text-red-400' : dueTone(due)}`}>
            {overdue && <TriangleAlert size={13} aria-label="Quá giờ" />}
            {due}
          </span>
        </span>
      </button>
    );
  }

  if (loading) {
    return (
      <div className="grid gap-1 p-2" aria-busy="true">
        {[0, 1, 2].map((item) => (
          <div className="flex flex-col gap-3 rounded-xl p-3" key={item}>
            <Skeleton className="h-4 w-4/5" />
            <div className="flex justify-between gap-3">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-3 w-2/3" />
          </div>
        ))}
        <span className="sr-only" role="status">Đang tải hàng đợi công việc</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-4 py-8 text-center" role="alert">
        <div>
          <p className="text-sm font-medium text-red-700 dark:text-red-300">Không tải được hàng đợi công việc</p>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        </div>
        <Button variant="outline" type="button" onClick={onRetry}>
          <RotateCw aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  }

  if (tasks.length === 0) {
    return <p className="px-4 py-8 text-center text-sm text-muted-foreground">Không có công việc trong mục này.</p>;
  }

  const maskImage = canScrollLeft && canScrollRight
    ? 'linear-gradient(to right, transparent, black 32px, black calc(100% - 32px), transparent)'
    : canScrollLeft
      ? 'linear-gradient(to right, transparent, black 32px)'
      : canScrollRight
        ? 'linear-gradient(to left, transparent, black 32px)'
        : undefined;

  return (
    <>
      <div className="hidden gap-1 p-2 sm:grid">
        {tasks.map((task) => renderTaskButton(task))}
      </div>
      <div className="relative min-w-0 sm:hidden">
        <div
          ref={horizontalListRef}
          className="scrollbar-clean flex min-w-0 gap-2 overflow-x-auto px-3 py-3"
          style={{ maskImage, WebkitMaskImage: maskImage }}
          aria-label="Danh sách task"
        >
          {tasks.map((task) => renderTaskButton(task, true))}
        </div>
        {canScrollLeft && (
          <div className="pointer-events-none absolute inset-y-0 left-0 hidden items-center pl-1 [@media(any-pointer:fine)]:flex">
            <Button
              className="pointer-events-auto size-8 min-h-8 rounded-full border-border bg-card"
              variant="outline"
              size="icon-sm"
              type="button"
              aria-label="Cuộn danh sách task sang trái"
              onClick={() => horizontalListRef.current?.scrollBy({ left: -200, behavior: 'smooth' })}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
          </div>
        )}
        {canScrollRight && (
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden items-center pr-1 [@media(any-pointer:fine)]:flex">
            <Button
              className="pointer-events-auto size-8 min-h-8 rounded-full border-border bg-card"
              variant="outline"
              size="icon-sm"
              type="button"
              aria-label="Cuộn danh sách task sang phải"
              onClick={() => horizontalListRef.current?.scrollBy({ left: 200, behavior: 'smooth' })}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

export function TasksPage() {
  const { session, staff, can } = useCrmSession();
  const queryClient = useQueryClient();
  const accessToken = session?.accessToken;
  const canReadPlans = can('plans.read');
  const canManageTasks = can('tasks.manage');
  const canSubmitTasks = can('tasks.submit');
  const canVerifyTasks = can('tasks.verify');
  const canSelfVerifyTasks = Boolean(staff?.roles.some(
    ({ key, scope }) => ['ADMIN', 'OPERATOR'].includes(key) && scope.global,
  ));
  const canDeleteEvidence = Boolean(staff?.roles.some(
    ({ key, scope }) => key === 'ADMIN' && scope.global,
  ));
  const canReadKpi = can('kpi.read');
  const canReadUsers = can('users.read');
  const kpiScopes = staff?.permissions.find(({ key }) => key === 'kpi.read')?.scopes ?? [];
  const personalKpiOnly = kpiScopes.includes('ASSIGNED')
    && !kpiScopes.some((scope) => scope === 'BRANCH' || scope === 'ALL');

  const [plans, setPlans] = useState<Plan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [requestedTaskTarget, setRequestedTaskTarget] = useState('');
  const taskTargetResolvedRef = useRef(false);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plansError, setPlansError] = useState('');
  const [plansRequestVersion, setPlansRequestVersion] = useState(0);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [tasksError, setTasksError] = useState('');
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [loadingKpis, setLoadingKpis] = useState(false);
  const [kpiError, setKpiError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [taskView, setTaskView] = useState<TaskView>('OPEN');
  const [branchFilter, setBranchFilter] = useState(ALL_BRANCHES);
  const [assigneeFilter, setAssigneeFilter] = useState(ALL_ASSIGNEES);
  const [notice, setNotice] = useState('');
  const [assignableUsers, setAssignableUsers] = useState<ManagedUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [usersRequestVersion, setUsersRequestVersion] = useState(0);

  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskDialogMode, setTaskDialogMode] = useState<'CREATE' | 'EDIT'>('CREATE');
  const [taskEditAssignees, setTaskEditAssignees] = useState<Person[]>([]);
  const [loadingTaskEditContext, setLoadingTaskEditContext] = useState(false);
  const [taskCreating, setTaskCreating] = useState(false);
  const taskCreateSubmittingRef = useRef(false);
  const [taskFormError, setTaskFormError] = useState('');
  const [taskDraft, setTaskDraft] = useState({
    metricId: '',
    branchId: '',
    title: '',
    description: '',
    dueAt: '',
    assigneeIds: [] as string[],
    target: '',
  });
  const branchRecipients = useMemo(
    () => taskDialogMode === 'EDIT'
      ? taskEditAssignees
      : assignableUsers.filter((user) => user.roleGrants.some(
        ({ branch, role }) => branch?.id === taskDraft.branchId && role.key !== 'CUSTOMER',
      )),
    [assignableUsers, taskDialogMode, taskDraft.branchId, taskEditAssignees],
  );

  const [resultDialogOpen, setResultDialogOpen] = useState(false);
  const [resultSubmitting, setResultSubmitting] = useState(false);
  const [resultFormError, setResultFormError] = useState('');
  const [resultDraft, setResultDraft] = useState({ value: '', narrative: '', occurredAt: '' });
  const [selectedEvidenceFiles, setSelectedEvidenceFiles] = useState<File[]>([]);
  const [isDraggingEvidence, setIsDraggingEvidence] = useState(false);
  const [downloadingEvidenceId, setDownloadingEvidenceId] = useState<string | null>(null);
  const [evidenceDownloadError, setEvidenceDownloadError] = useState('');
  const [evidenceDeletionTarget, setEvidenceDeletionTarget] = useState<{
    resultId: string;
    file: TaskEvidenceFile;
  } | null>(null);
  const [deletingEvidenceId, setDeletingEvidenceId] = useState<string | null>(null);
  const [evidenceDeleteError, setEvidenceDeleteError] = useState('');
  const [previewEvidence, setPreviewEvidence] = useState<{
    resultId: string;
    file: TaskEvidenceFile;
  } | null>(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState<string | null>(null);
  const [evidencePreviewLoading, setEvidencePreviewLoading] = useState(false);
  const [evidencePreviewError, setEvidencePreviewError] = useState('');
  const [reviewDecision, setReviewDecision] = useState<ReviewDecision | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');

  const tasksQuery = useQuery({
    queryKey: ['plan-tasks', staff?.id, selectedPlanId],
    queryFn: () => {
      if (!accessToken || !selectedPlanId) throw new Error('Thiếu phiên đăng nhập hoặc kế hoạch.');
      return request<TaskRecord[]>(`/plans/${selectedPlanId}/tasks`, {}, accessToken);
    },
    enabled: Boolean(accessToken && selectedPlanId),
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 5_000,
  });

  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId) ?? null;
  const activePlans = plans.filter((plan) => plan.status === 'ACTIVE');
  const selectedMetric = selectedPlan?.metrics.find(({ id }) => id === taskDraft.metricId);
  const hideBranchFilter = Boolean(staff?.roles.some(({ key }) => key === 'AVISING'));
  const branchFilteredTasks = useMemo(
    () => tasks.filter((task) => hideBranchFilter || branchFilter === ALL_BRANCHES || task.branchId === branchFilter),
    [branchFilter, hideBranchFilter, tasks],
  );
  const assigneeOptions = useMemo(() => {
    const people = new Map<string, Person>();
    for (const task of branchFilteredTasks) people.set(task.assignee.id, task.assignee);
    return [...people.values()].sort((left, right) => left.displayName.localeCompare(right.displayName, 'vi'));
  }, [branchFilteredTasks]);
  const hideAssigneeFilter = Boolean(staff?.roles.some(({ key }) => key === 'AVISING'));
  const assigneeFilteredTasks = useMemo(
    () => branchFilteredTasks.filter((task) => hideAssigneeFilter || assigneeFilter === ALL_ASSIGNEES || task.assignee.id === assigneeFilter),
    [assigneeFilter, branchFilteredTasks, hideAssigneeFilter],
  );
  const openTaskCount = assigneeFilteredTasks.filter((task) => task.status !== 'COMPLETED').length;
  const visibleTasks = useMemo(() => {
    if (taskView === 'OPEN') return assigneeFilteredTasks.filter((task) => task.status !== 'COMPLETED');
    return assigneeFilteredTasks;
  }, [assigneeFilteredTasks, taskView]);
  const selectedTask = visibleTasks.find((task) => task.id === selectedTaskId) ?? null;
  const canEditSelectedTask = Boolean(selectedTask && (
    canManageTasks || selectedTask.createdBy.id === staff?.id ||
    staff?.roles.some(({ key, scope }) => ['ADMIN', 'OPERATOR'].includes(key) && scope.global)
  ));
  const canEditTaskAssignments = Boolean(selectedTask && (
    selectedTask.createdBy.id === staff?.id ||
    staff?.roles.some(({ key, scope }) => ['ADMIN', 'OPERATOR'].includes(key) && scope.global)
  ));
  const latestResult = selectedTask?.results[0] ?? null;
  const pendingVerification = Boolean(latestResult && !latestResult.verification);
  const canVerifySelected = Boolean(
    canVerifyTasks
    && latestResult
    && pendingVerification
    && (latestResult.submittedBy.id !== staff?.id || canSelfVerifyTasks),
  );
  const canSubmitSelected = Boolean(
    canSubmitTasks
    && selectedTask
    && (!latestResult || Boolean(latestResult.verification)),
  );
  const canCreateTask = Boolean(canManageTasks && selectedPlan?.status === 'ACTIVE');

  useEffect(() => {
    setRequestedTaskTarget(new URLSearchParams(window.location.search).get('taskId') ?? '');
  }, []);

  useEffect(() => {
    let active = true;
    setPlans([]);
    setSelectedPlanId('');
    setPlansError('');
    if (!accessToken || !canReadPlans) {
      setLoadingPlans(false);
      return () => { active = false; };
    }

    setLoadingPlans(true);
    void request<Plan[]>('/plans', {}, accessToken)
      .then((nextPlans) => {
        if (!active) return;
        const sorted = [...nextPlans].sort((a, b) =>
          b.periodStart.localeCompare(a.periodStart) || b.id.localeCompare(a.id),
        );
        setPlans(sorted);
        if (!taskTargetResolvedRef.current) {
          setSelectedPlanId(sorted.find((plan) => plan.status === 'ACTIVE')?.id ?? '');
        }
      })
      .catch((cause: unknown) => {
        if (active) setPlansError(errorMessage(cause, 'Không thể tải danh sách kế hoạch.'));
      })
      .finally(() => {
        if (active) setLoadingPlans(false);
      });

    return () => { active = false; };
  }, [accessToken, canReadPlans, plansRequestVersion]);

  useEffect(() => {
    if (!accessToken || !requestedTaskTarget) return;
    let active = true;
    taskTargetResolvedRef.current = false;
    void request<{ planId: string }>('/tasks/' + encodeURIComponent(requestedTaskTarget) + '/context', {}, accessToken)
      .then(({ planId }) => {
        if (!active) return;
        taskTargetResolvedRef.current = true;
        setTaskView('ALL');
        setSelectedPlanId(planId);
      })
      .catch((cause: unknown) => {
        if (active) setTasksError(errorMessage(cause, 'Không thể mở công việc được thông báo.'));
      });

    return () => { active = false; };
  }, [accessToken, requestedTaskTarget]);

  useEffect(() => {
    setLoadingTasks(tasksQuery.isLoading);
    if (!accessToken || !selectedPlanId) {
      setTasks([]);
      setSelectedTaskId(null);
      setTasksError('');
      return;
    }
    if (tasksQuery.error) setTasksError(errorMessage(tasksQuery.error, 'Không thể tải danh sách công việc.'));
    else setTasksError('');
    const nextTasks = tasksQuery.data;
    if (!nextTasks) return;
    setTasks(nextTasks);
    const firstTask = nextTasks.find((task) => task.status !== 'COMPLETED') ?? nextTasks[0];
    const linkedTask = nextTasks.find((task) =>
      task.id === requestedTaskTarget || task.taskId === requestedTaskTarget,
    );
    setSelectedTaskId((currentId) => linkedTask?.id ?? nextTasks.find((task) => task.id === currentId)?.id ?? firstTask?.id ?? null);
  }, [accessToken, requestedTaskTarget, selectedPlanId, tasksQuery.data, tasksQuery.error, tasksQuery.isLoading]);

  useEffect(() => {
    let active = true;
    setKpiError('');
    if (!accessToken || !selectedPlanId || !canReadKpi) {
      setLoadingKpis(false);
      return () => { active = false; };
    }
    setLoadingKpis(true);
    void request<Kpi[]>(`/plans/${selectedPlanId}/kpi?periodType=PLAN`, {}, accessToken)
      .then((nextKpis) => { if (active) setKpis(nextKpis); })
      .catch((cause: unknown) => {
        if (active) setKpiError(errorMessage(cause, 'Không thể tải KPI đã xác minh.'));
      })
      .finally(() => {
        if (active) setLoadingKpis(false);
      });
    return () => { active = false; };
  }, [accessToken, canReadKpi, refreshVersion, selectedPlanId]);

  useEffect(() => {
    setTaskView(requestedTaskTarget ? 'ALL' : 'OPEN');
    setBranchFilter(ALL_BRANCHES);
    setAssigneeFilter(ALL_ASSIGNEES);
    setNotice('');
  }, [requestedTaskTarget, selectedPlanId]);

  useEffect(() => {
    if (!previewEvidence || !accessToken) {
      setEvidencePreviewUrl(null);
      setEvidencePreviewLoading(false);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    setEvidencePreviewUrl(null);
    setEvidencePreviewError('');
    setEvidencePreviewLoading(true);
    void downloadFile(
      `/task-results/${previewEvidence.resultId}/evidence/${previewEvidence.file.id}`,
      accessToken,
    )
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        if (active) {
          objectUrl = url;
          setEvidencePreviewUrl(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch((cause: unknown) => {
        if (active) setEvidencePreviewError(errorMessage(cause, 'Không thể xem trước tệp minh chứng.'));
      })
      .finally(() => {
        if (active) setEvidencePreviewLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [accessToken, previewEvidence]);

  useEffect(() => {
    let active = true;
    setAssignableUsers([]);
    setUsersError('');
    if (!accessToken || !(canManageTasks || canEditSelectedTask) || !canReadUsers) {
      setLoadingUsers(false);
      return () => { active = false; };
    }

    setLoadingUsers(true);
    void request<ManagedUser[]>('/access/users', {}, accessToken)
      .then((users) => {
        if (active) {
          setAssignableUsers(users.filter((user) =>
            user.status === 'ACTIVE'
            && user.roleGrants.some(({ role }) => role.key !== 'CUSTOMER'),
          ));
        }
      })
      .catch((cause: unknown) => {
        if (active) setUsersError(errorMessage(cause, 'Không thể tải danh sách nhân viên.'));
      })
      .finally(() => {
        if (active) setLoadingUsers(false);
      });

    return () => { active = false; };
  }, [accessToken, canManageTasks, canEditSelectedTask, canReadUsers, usersRequestVersion]);

  useEffect(() => {
    if (!visibleTasks.length) {
      setSelectedTaskId(null);
      return;
    }
    if (!visibleTasks.some((task) => task.id === selectedTaskId)) {
      setSelectedTaskId(visibleTasks[0].id);
    }
  }, [selectedTaskId, visibleTasks]);

  useEffect(() => {
    setActionError('');
  }, [selectedTaskId]);

  function openTaskDialog() {
    setTaskDialogMode('CREATE');
    setTaskDraft({
      metricId: '',
      branchId: '',
      title: '',
      description: '',
      dueAt: '',
      assigneeIds: [],
      target: '',
    });
    setTaskFormError('');
    setTaskDialogOpen(true);
  }

  function openEditTaskDialog(task: TaskRecord) {
    setTaskDialogMode('EDIT');
    setTaskEditAssignees(tasks.filter((item) => item.taskId === task.taskId).map((item) => item.assignee));
    setTaskDraft({
      metricId: task.metric.id,
      branchId: task.branchId,
      title: task.title,
      description: task.description ?? '',
      dueAt: dateTimeLocalValue(task.dueAt),
      assigneeIds: tasks.filter((item) => item.taskId === task.taskId).map((item) => item.assignee.id),
      target: task.target === null ? '' : String(task.target),
    });
    setTaskFormError('');
    setTaskDialogOpen(true);
    const isTaskCreator = task.createdBy.id === staff?.id;
    const isAdmin = Boolean(staff?.roles.some(({ key, scope }) => ['ADMIN', 'OPERATOR'].includes(key) && scope.global));
    if (isTaskCreator || isAdmin) {
      setLoadingTaskEditContext(true);
      void request<{ assigneeIds: string[]; target: number | null; assignees: Person[] }>(
        `/tasks/${task.taskId}/edit-context`, {}, accessToken,
      ).then((context) => {
        setTaskEditAssignees(context.assignees);
        setTaskDraft((current) => ({
          ...current,
          assigneeIds: context.assigneeIds,
          target: context.target === null ? current.target : String(context.target),
        }));
      }).catch((cause) => {
        setTaskFormError(errorMessage(cause, 'Không thể tải danh sách người nhận.'));
      }).finally(() => setLoadingTaskEditContext(false));
    }
  }

  async function updateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !selectedTask || !canEditSelectedTask) {
      setTaskFormError('Bạn không có quyền sửa công việc này.');
      return;
    }
    const title = taskDraft.title.trim();
    if (title.length < 2 || title.length > 160) {
      setTaskFormError('Tên công việc cần có từ 2 đến 160 ký tự.');
      return;
    }
    if (taskDraft.dueAt && selectedPlan && !withinPlanPeriod(taskDraft.dueAt, selectedPlan)) {
      setTaskFormError('Hạn chót phải nằm trong kỳ của kế hoạch.');
      return;
    }
    if (canEditTaskAssignments) {
      const targetValue = Number(taskDraft.target);
      if (!taskDraft.assigneeIds.length || taskDraft.assigneeIds.length > 100 ||
        taskDraft.assigneeIds.some((id) => !branchRecipients.some((user) => user.id === id))) {
        setTaskFormError('Hãy chọn ít nhất một người nhận hợp lệ trong danh sách.');
        return;
      }
      if (!/^\d+(?:\.\d{1,3})?$/.test(taskDraft.target) || !Number.isFinite(targetValue) || targetValue < 0) {
        setTaskFormError('Chỉ tiêu phải là số không âm, tối đa 3 chữ số thập phân.');
        return;
      }
    }
    setTaskCreating(true);
    setTaskFormError('');
    try {
      const updated = await request<TaskRecord[]>(`/tasks/${selectedTask.taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          description: taskDraft.description,
          dueAt: taskDraft.dueAt ? new Date(taskDraft.dueAt).toISOString() : null,
          ...(canEditTaskAssignments ? {
            assigneeIds: taskDraft.assigneeIds,
            target: Number(taskDraft.target),
          } : {}),
        }),
      }, accessToken);
      setTasks((current) => [
        ...current.filter((item) => item.taskId !== selectedTask.taskId),
        ...updated,
      ]);
      const selectedReplacement = updated.find((item) => item.assignee.id === selectedTask.assignee.id) ?? updated[0];
      if (selectedReplacement) setSelectedTaskId(selectedReplacement.id);
      setTaskDialogOpen(false);
      setNotice('Đã cập nhật công việc.');
      refreshTaskData(true);
    } catch (cause) {
      setTaskFormError(errorMessage(cause, 'Không thể cập nhật công việc.'));
    } finally {
      setTaskCreating(false);
    }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (taskCreateSubmittingRef.current) return;
    if (!accessToken || !selectedPlan || !canManageTasks) {
      setTaskFormError('Bạn không có quyền tạo công việc trong kế hoạch này.');
      return;
    }
    const title = taskDraft.title.trim();
    if (title.length < 2 || title.length > 160) {
      setTaskFormError('Tên công việc cần có từ 2 đến 160 ký tự.');
      return;
    }
    if (!selectedPlan.metrics.some((metric) => metric.id === taskDraft.metricId)) {
      setTaskFormError('Hãy chọn một chỉ tiêu trong kế hoạch.');
      return;
    }
    if (!selectedPlan.branches.some((branch) => branch.id === taskDraft.branchId)) {
      setTaskFormError('Hãy chọn một chi nhánh trong kế hoạch.');
      return;
    }
    if (!canReadUsers) {
      setTaskFormError('Bạn cần quyền xem nhân viên để chọn người nhận công việc.');
      return;
    }
    if (!branchRecipients.length || !taskDraft.assigneeIds.length) {
      setTaskFormError('Hãy chọn ít nhất một nhân viên trong chi nhánh.');
      return;
    }
    if (taskDraft.assigneeIds.some((id) => !branchRecipients.some((user) => user.id === id))) {
      setTaskFormError('Danh sách người nhận không còn hợp lệ. Hãy chọn lại nhân viên.');
      return;
    }
    const targetValue = Number(taskDraft.target);
    if (!/^\d+(?:\.\d{1,3})?$/.test(taskDraft.target) || !Number.isFinite(targetValue) || targetValue < 0) {
      setTaskFormError('Chỉ tiêu giao phải là số không âm, tối đa 3 chữ số thập phân.');
      return;
    }
    if (taskDraft.description.trim().length > 2000) {
      setTaskFormError('Mô tả không được vượt quá 2.000 ký tự.');
      return;
    }
    if (taskDraft.dueAt && !withinPlanPeriod(taskDraft.dueAt, selectedPlan)) {
      setTaskFormError('Hạn chót phải nằm trong kỳ của kế hoạch.');
      return;
    }

    const uniqueAssigneeIds = [...new Set(taskDraft.assigneeIds)];
    if (!uniqueAssigneeIds.length || uniqueAssigneeIds.length > 100) {
      setTaskFormError('Danh sách người nhận không hợp lệ.');
      return;
    }

    taskCreateSubmittingRef.current = true;
    setTaskCreating(true);
    setTaskFormError('');
    try {
      const created = await request<TaskRecord[]>(`/plans/${selectedPlan.id}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          metricId: taskDraft.metricId,
          branchId: taskDraft.branchId,
          title,
          assigneeIds: uniqueAssigneeIds,
          target: targetValue,
          ...(taskDraft.description.trim() ? { description: taskDraft.description.trim() } : {}),
          ...(taskDraft.dueAt ? { dueAt: (taskDraft.dueAt.length === 16 ? new Date(taskDraft.dueAt) : new Date(`${taskDraft.dueAt}T23:59:59.999+07:00`)).toISOString() } : {}),
        }),
      }, accessToken);
      if (!created.length) throw new Error('Máy chủ không trả về danh sách công việc đã giao.');
      setSelectedTaskId(created[0].id);
      setTaskDialogOpen(false);
      setNotice(`Đã tạo công việc cho ${created.length} nhân viên.`);
      refreshTaskData(true);
    } catch (cause) {
      setTaskFormError(errorMessage(cause, 'Không thể tạo công việc.'));
    } finally {
      taskCreateSubmittingRef.current = false;
      setTaskCreating(false);
    }
  }

  function openResultDialog() {
    setResultDraft({ value: '', narrative: '', occurredAt: '' });
    setSelectedEvidenceFiles([]);
    setResultFormError('');
    setResultDialogOpen(true);
  }

  function addEvidenceFiles(fileList: FileList | File[]) {
    const newFiles = Array.from(fileList);
    if (newFiles.length === 0) return;
    if (selectedEvidenceFiles.length + newFiles.length > TASK_EVIDENCE_MAX_FILES) {
      setResultFormError(`Chỉ được nộp tối đa ${TASK_EVIDENCE_MAX_FILES} tệp minh chứng.`);
      return;
    }
    if (newFiles.some((file) => file.size === 0 || file.size > TASK_EVIDENCE_MAX_FILE_SIZE)) {
      setResultFormError('Mỗi tệp minh chứng phải lớn hơn 0 và không vượt quá 10 MB.');
      return;
    }
    if (newFiles.some((file) => !/\.(pdf|jpe?g|png)$/i.test(file.name))) {
      setResultFormError('Chỉ chấp nhận tệp PDF, JPG/JPEG hoặc PNG.');
      return;
    }
    const nextFiles = [...selectedEvidenceFiles, ...newFiles];
    if (nextFiles.reduce((total, file) => total + file.size, 0) > TASK_EVIDENCE_MAX_TOTAL_SIZE) {
      setResultFormError('Tổng dung lượng tệp minh chứng không được vượt quá 25 MB.');
      return;
    }
    setSelectedEvidenceFiles(nextFiles);
    setResultFormError('');
  }

  function removeEvidenceFile(index: number) {
    setSelectedEvidenceFiles((files) => files.filter((_, fileIndex) => fileIndex !== index));
  }

  async function submitResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !selectedTask || !canSubmitTasks) {
      setResultFormError('Bạn không có quyền nộp kết quả cho công việc này.');
      return;
    }
    const valueText = resultDraft.value.trim();
    const reportedValue = Number(valueText);
    if (!/^\d+(\.\d{1,3})?$/.test(valueText) || !Number.isFinite(reportedValue) || reportedValue > 9999999999999) {
      setResultFormError('Số thực đạt phải từ 0 đến 9.999.999.999.999, tối đa 3 chữ số thập phân.');
      return;
    }
    if (!resultDraft.narrative.trim() || resultDraft.narrative.trim().length > 4000) {
      setResultFormError('Nội dung giải trình cần có từ 1 đến 4.000 ký tự.');
      return;
    }
    if (!resultDraft.occurredAt || !selectedPlan || !withinPlanPeriod(resultDraft.occurredAt, selectedPlan)) {
      setResultFormError('Ngày thực hiện phải nằm trong kỳ của kế hoạch.');
      return;
    }

    setResultSubmitting(true);
    setResultFormError('');
    try {
      const formData = new FormData();
      formData.set('reportedValue', String(reportedValue));
      formData.set('reportedUnit', selectedTask.metric.unit);
      formData.set('narrative', resultDraft.narrative.trim());
      formData.set('occurredAt', new Date(`${resultDraft.occurredAt}T00:00:00.000Z`).toISOString());
      for (const file of selectedEvidenceFiles) {
        formData.append('evidenceFiles', file, file.name);
      }
      await request<TaskResult>(`/tasks/${selectedTask.id}/results`, {
        method: 'POST',
        body: formData,
      }, accessToken);
      setSelectedEvidenceFiles([]);
      setResultDialogOpen(false);
      setNotice('Đã nộp kết quả mới. Kết quả đang chờ xác minh.');
      refreshTaskData(true);
    } catch (cause) {
      setResultFormError(errorMessage(cause, 'Không thể nộp kết quả.'));
    } finally {
      setResultSubmitting(false);
    }
  }

  async function verifyResult(status: 'VERIFIED' | ReviewDecision, reason?: string) {
    if (!accessToken || !latestResult || !canVerifyTasks) {
      setActionError('Bạn không có quyền xác minh kết quả này.');
      return;
    }
    setReviewSubmitting(true);
    setActionError('');
    try {
      await request<Verification>(`/task-results/${latestResult.id}/verifications`, {
        method: 'POST',
        body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
      }, accessToken);
      setReviewDecision(null);
      setReviewReason('');
      setNotice(status === 'VERIFIED'
        ? 'Đã xác minh kết quả. KPI đã được cập nhật.'
        : status === 'NEEDS_INFO'
          ? 'Đã yêu cầu bổ sung kết quả.'
          : 'Đã từ chối kết quả.');
      refreshTaskData(true);
    } catch (cause) {
      setActionError(errorMessage(cause, 'Không thể cập nhật trạng thái xác minh.'));
    } finally {
      setReviewSubmitting(false);
    }
  }

  async function downloadEvidence(resultId: string, file: TaskEvidenceFile) {
    if (!accessToken || !evidenceCanDownload(file)) return;
    setDownloadingEvidenceId(file.id);
    setEvidenceDownloadError('');
    try {
      const blob = await downloadFile(
        `/task-results/${resultId}/evidence/${file.id}`,
        accessToken,
      );
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.originalName;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setEvidenceDownloadError(errorMessage(cause, 'Không thể tải tệp minh chứng.'));
    } finally {
      setDownloadingEvidenceId(null);
    }
  }

  async function deleteEvidence() {
    const target = evidenceDeletionTarget;
    if (!accessToken || !target || !canDeleteEvidence) return;

    setDeletingEvidenceId(target.file.id);
    setEvidenceDeleteError('');
    try {
      await request<{ deleted: boolean }>(
        `/task-results/${target.resultId}/evidence/${target.file.id}`,
        { method: 'DELETE' },
        accessToken,
      );
      setTasks((current) => current.map((task) => ({
        ...task,
        results: task.results.map((result) => ({
          ...result,
          evidenceFiles: result.evidenceFiles.filter(({ file }) => file.id !== target.file.id),
        })),
      })));
      setEvidenceDeletionTarget(null);
      setNotice('Đã xóa tệp minh chứng khỏi các kết quả đính kèm.');
      refreshTaskData(true);
    } catch (cause) {
      setEvidenceDeleteError(errorMessage(cause, 'Không thể xóa tệp minh chứng.'));
    } finally {
      setDeletingEvidenceId(null);
    }
  }

  function openReviewDialog(decision: ReviewDecision) {
    setReviewDecision(decision);
    setReviewReason('');
    setActionError('');
  }

  async function submitReviewReason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewDecision || !reviewReason.trim()) {
      setActionError('Hãy nhập lý do trước khi gửi quyết định.');
      return;
    }
    await verifyResult(reviewDecision, reviewReason.trim());
  }

  function refreshAll() {
    setNotice('');
    refreshTaskData();
  }

  function refreshTaskData(alreadyInvalidated = false) {
    if (!alreadyInvalidated) {
      void queryClient.invalidateQueries({ queryKey: ['plan-tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['task-calendar'] });
    }
    setRefreshVersion((current) => current + 1);
  }

  const metricSpanClass = (index: number) => {
    if (kpis.length <= 1) return '';
    const isLast = index === kpis.length - 1;
    if (isLast && kpis.length % 3 === 1) return 'col-span-2 md:col-span-2 xl:col-span-3';
    if (isLast && kpis.length % 2 === 1) return 'col-span-2 md:col-span-2 xl:col-span-1';
    return '';
  };

  return (
    <WorkspaceLayout activeSection="tasks" requiredPermission="tasks.read">
      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-col gap-5">
        <header className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-balance">Công việc</h1>
            <p className="mt-1 max-w-[55ch] text-sm text-pretty text-muted-foreground">
              Thực hiện task và theo dõi kết quả đã xác minh trong kế hoạch.
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-start">
            {canReadPlans && activePlans.length > 0 && (
              <div className="flex min-w-0 items-center gap-2">
                <Label id="task-plan-label" className="shrink-0">Kế hoạch</Label>
                <Select value={selectedPlanId} onValueChange={(value) => setSelectedPlanId(value ?? '')}>
                  <SelectTrigger className="data-[size=default]:h-auto min-h-10 w-full min-w-0 bg-card whitespace-normal *:data-[slot=select-value]:line-clamp-none sm:w-[min(42vw,520px)]" aria-labelledby="task-plan-label">
                    <CalendarDays aria-hidden="true" className="text-muted-foreground" />
                    <SelectValue className="min-w-0 whitespace-normal break-words" placeholder="Chọn kế hoạch">
                      {plans.find((plan) => plan.id === selectedPlanId)?.name}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {activePlans.map((plan) => (
                      <SelectItem key={plan.id} value={plan.id}>
                        {plan.name} · {formatDate(plan.periodStart)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </header>

        {!canReadPlans ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="alert">
            Màn công việc cần quyền <code>plans.read</code> để chọn kế hoạch. Hãy nhờ quản trị viên cấp quyền trong đúng phạm vi chi nhánh.
          </div>
        ) : plansError ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-4 py-8 text-center" role="alert">
            <div>
              <p className="text-sm font-medium text-red-700 dark:text-red-300">Không tải được kế hoạch</p>
              <p className="mt-1 text-sm text-muted-foreground">{plansError}</p>
            </div>
            <Button variant="outline" type="button" onClick={() => setPlansRequestVersion((value) => value + 1)}>
              <RotateCw aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        ) : loadingPlans ? (
          <Card className="gap-4 p-4 sm:p-5" aria-busy="true">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
            <span className="sr-only" role="status">Đang tải kế hoạch</span>
          </Card>
        ) : plans.length === 0 ? (
          <p className="rounded-xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            Chưa có kế hoạch nào trong phạm vi được cấp quyền.
          </p>
        ) : activePlans.length === 0 && !requestedTaskTarget ? (
          <p className="rounded-xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            Hiện chưa có kế hoạch nào đang thực hiện.
          </p>
        ) : selectedPlan ? (
          <>
            {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}
            {selectedPlan.status !== 'ACTIVE' && canManageTasks && (
              <p className="text-sm text-amber-800" role="status">
                Chỉ kế hoạch đang thực hiện mới nhận được công việc mới.
              </p>
            )}
            <section className="overflow-hidden rounded-xl border border-border bg-card" aria-label="Hàng đợi công việc và KPI">
              <header className="flex min-w-0 flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-balance">Hàng đợi công việc</h2>
                  <p className="mt-1 text-sm text-pretty text-muted-foreground">
                    {selectedPlan.name} · {openTaskCount} việc cần xử lý
                  </p>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    type="button"
                    aria-label="Tải lại công việc và KPI"
                    onClick={refreshAll}
                  >
                    <RotateCw aria-hidden="true" />
                  </Button>
                  {canManageTasks && (
                    <Button
                      className="min-h-10"
                      variant="outline"
                      type="button"
                      onClick={openTaskDialog}
                      disabled={!canCreateTask}
                    >
                      <Plus aria-hidden="true" />
                      Tạo task
                    </Button>
                  )}
                </div>
              </header>

              {canReadKpi && (
                <section
                  className="border-b border-border p-4 sm:p-5"
                  aria-label={personalKpiOnly ? 'KPI cá nhân' : 'KPI đã xác minh'}
                >
                  <div className="mb-4 space-y-1">
                    <h3 className="text-base font-semibold">
                      {personalKpiOnly ? 'KPI cá nhân' : 'KPI đã xác minh'}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {personalKpiOnly
                        ? 'Chỉ hiển thị kết quả và mục tiêu được giao cho bạn trong kỳ kế hoạch.'
                        : 'Chỉ tính kết quả đã được xác minh trong toàn kỳ kế hoạch.'}
                    </p>
                  </div>
                  {loadingKpis ? (
                    <div className="grid grid-cols-2 gap-3 xl:grid-cols-3" aria-busy="true">
                      {[0, 1, 2].map((item) => (
                        <Card className={`gap-3 p-4 ${item === 2 ? 'col-span-2 xl:col-span-1' : ''}`} key={item}>
                          <Skeleton className="h-4 w-2/3" />
                          <Skeleton className="h-6 w-4/5" />
                          <Skeleton className="h-2 w-full" />
                          <Skeleton className="h-3 w-1/2" />
                        </Card>
                      ))}
                      <span className="sr-only" role="status">Đang tải KPI đã xác minh</span>
                    </div>
                  ) : kpiError ? (
                    <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between" role="alert">
                      <div>
                        <p className="text-sm font-medium text-red-700 dark:text-red-300">Không tải được KPI đã xác minh</p>
                        <p className="mt-1 text-sm text-muted-foreground">{kpiError}</p>
                      </div>
                      <Button variant="outline" type="button" onClick={refreshAll}>
                        <RotateCw aria-hidden="true" />
                        Thử lại
                      </Button>
                    </div>
                  ) : kpis.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">Kế hoạch này chưa có chỉ tiêu KPI.</p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                        {kpis.map((item, index) => (
                          <KpiCard item={item} key={item.metricId} spanClass={metricSpanClass(index)} />
                        ))}
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">
                        Chỉ tính revision mới nhất đã xác minh.
                      </p>
                    </>
                  )}
                </section>
              )}

              <div className="flex min-w-0 flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="flex min-w-0 items-center gap-2" role="group" aria-label="Lọc trạng thái công việc">
                  <Button
                    className="min-h-9 rounded-lg px-3"
                    variant={taskView === 'OPEN' ? 'secondary' : 'ghost'}
                    type="button"
                    aria-pressed={taskView === 'OPEN'}
                    onClick={() => setTaskView('OPEN')}
                  >
                    Cần xử lý <span className="tabular-nums">{openTaskCount}</span>
                  </Button>
                  <Button
                    className="min-h-9 rounded-lg px-3"
                    variant={taskView === 'ALL' ? 'secondary' : 'ghost'}
                    type="button"
                    aria-pressed={taskView === 'ALL'}
                    onClick={() => setTaskView('ALL')}
                  >
                    Tất cả <span className="tabular-nums">{assigneeFilteredTasks.length}</span>
                  </Button>
                </div>
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  {!hideBranchFilter && (
                    <Select value={branchFilter} onValueChange={(value) => {
                      setBranchFilter(value ?? ALL_BRANCHES);
                      setAssigneeFilter(ALL_ASSIGNEES);
                    }}>
                      <SelectTrigger className="h-10 w-full bg-card sm:w-[190px]" aria-label="Lọc theo chi nhánh">
                        <ListFilter aria-hidden="true" className="text-muted-foreground" />
                        <SelectValue>
                          {branchFilter === ALL_BRANCHES
                            ? 'Lọc chi nhánh'
                            : selectedPlan.branches.find((branch) => branch.id === branchFilter)?.name ?? 'Lọc chi nhánh'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL_BRANCHES}>Tất cả chi nhánh</SelectItem>
                        {selectedPlan.branches.map((branch) => (
                          <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {!hideAssigneeFilter && (
                    <Combobox
                      className="w-full sm:w-[190px]"
                      value={assigneeFilter}
                      onValueChange={setAssigneeFilter}
                      ariaLabel="Người nhận"
                      placeholder="Tất cả người nhận"
                      searchPlaceholder="Tìm người nhận"
                      emptyMessage="Không tìm thấy người nhận."
                      options={assigneeOptions.map((person) => ({ value: person.id, label: person.displayName }))}
                    />
                  )}
                </div>
              </div>

              <div className="grid min-h-[32rem] min-w-0 grid-cols-1 lg:grid-cols-[minmax(16rem,0.9fr)_minmax(0,1.6fr)]">
                <aside className="min-w-0 border-b border-border lg:border-b-0 lg:border-r" aria-label="Danh sách task cần xử lý">
                  <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <h3 className="text-sm font-semibold">
                      {taskView === 'OPEN' ? 'Chờ bạn xử lý' : 'Tất cả công việc'}
                    </h3>
                    <span className="text-xs tabular-nums text-muted-foreground">{visibleTasks.length}</span>
                  </div>
                  <div className="max-h-[28rem] overflow-y-auto lg:max-h-[calc(100vh-25rem)]">
                    <TaskQueue
                      tasks={visibleTasks}
                      selectedTaskId={selectedTaskId}
                      loading={loadingTasks}
                      error={tasksError}
                      onSelect={setSelectedTaskId}
                      onRetry={refreshAll}
                    />
                  </div>
                </aside>

                <article className="min-w-0 p-4 sm:p-5" aria-label="Chi tiết công việc đang chọn">
                  {loadingTasks ? (
                    <div className="flex flex-col gap-4" aria-busy="true">
                      <Skeleton className="h-5 w-3/4" />
                      <Skeleton className="h-4 w-1/2" />
                      <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
                        {[0, 1, 2, 3, 4, 5].map((item) => <Skeleton className="h-14" key={item} />)}
                      </div>
                      <Skeleton className="h-28 w-full" />
                      <span className="sr-only" role="status">Đang tải chi tiết công việc</span>
                    </div>
                  ) : tasksError ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">Chi tiết sẽ hiển thị sau khi tải lại hàng đợi.</p>
                  ) : !selectedTask ? (
                    <div className="flex min-h-64 items-center justify-center text-center">
                      <p className="max-w-[35ch] text-sm text-muted-foreground">
                        {taskView === 'OPEN'
                          ? 'Không có công việc cần xử lý trong kế hoạch này.'
                          : 'Chọn một công việc trong hàng đợi để xem chi tiết.'}
                      </p>
                    </div>
                  ) : (
                    <div className="flex min-w-0 flex-col gap-5">
                      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-pretty">{selectedTask.title}</h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Cập nhật {formatDate(selectedTask.updatedAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {canEditSelectedTask && (
                            <Button type="button" size="sm" variant="outline" onClick={() => openEditTaskDialog(selectedTask)}>
                              <Pencil data-icon="inline-start" />
                              Chỉnh sửa
                            </Button>
                          )}
                          <StatusBadge task={selectedTask} />
                        </div>
                      </div>

                      {selectedTask.description && (
                        <p className="text-sm text-pretty text-muted-foreground">{selectedTask.description}</p>
                      )}

                      <dl className="grid grid-cols-2 gap-2 xl:grid-cols-3">
                        <div className="min-w-0 rounded-lg border border-border p-3">
                          <dt className="text-xs text-muted-foreground">Chỉ tiêu</dt>
                          <dd className="mt-1 break-words text-sm font-medium">{selectedTask.metric.name} · {selectedTask.metric.unit}</dd>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border p-3">
                          <dt className="text-xs text-muted-foreground">Chi nhánh</dt>
                          <dd className="mt-1 break-words text-sm font-medium">{selectedTask.branch.name}</dd>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border p-3">
                          <dt className="text-xs text-muted-foreground">Người nhận</dt>
                          <dd className="mt-1 break-words text-sm font-medium">{selectedTask.assignee.displayName}</dd>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border p-3">
                          <dt className="text-xs text-muted-foreground">Mục tiêu cá nhân</dt>
                          <dd className="mt-1 break-words text-sm font-medium">
                            {selectedTask.target === null
                              ? 'Chưa đặt'
                              : `${formatNumber(selectedTask.target)} ${selectedTask.metric.unit}`}
                          </dd>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border p-3">
                          <dt className="text-xs text-muted-foreground">Hạn chót</dt>
                          <dd className={`mt-1 text-sm font-medium ${dueTone(dueLabel(selectedTask))}`}>
                            {dueLabel(selectedTask)}
                          </dd>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border p-3">
                          <dt className="text-xs text-muted-foreground">Người tạo</dt>
                          <dd className="mt-1 break-words text-sm font-medium">{selectedTask.createdBy.displayName}</dd>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border p-3">
                          <dt className="text-xs text-muted-foreground">Kỳ kế hoạch</dt>
                          <dd className="mt-1 text-sm font-medium tabular-nums">
                            {formatDate(selectedPlan.periodStart)} – {formatDate(selectedPlan.periodEnd)}
                          </dd>
                        </div>
                      </dl>

                      <section className="min-w-0">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <h4 className="text-sm font-semibold">Kết quả mới nhất</h4>
                          {latestResult && <StatusBadge task={selectedTask} />}
                        </div>
                        {latestResult ? (
                          <div className="rounded-xl border border-border p-4">
                            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <p className="break-words text-lg font-semibold tabular-nums">
                                  {formatNumber(latestResult.reportedValue)} {latestResult.reportedUnit}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Thực hiện {formatDate(latestResult.occurredAt)} · nộp bởi {latestResult.submittedBy.displayName}
                                </p>
                              </div>
                              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                Revision {latestResult.revision}
                              </span>
                            </div>
                            <p className="mt-3 whitespace-pre-wrap break-words text-sm text-pretty text-muted-foreground">
                              {latestResult.narrative}
                            </p>
                            {latestResult.verification?.reason && (
                              <p className="mt-3 border-l-2 border-amber-500 pl-3 text-sm text-pretty text-amber-900 dark:text-amber-200">
                                {latestResult.verification.reason}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="rounded-xl border border-border px-4 py-6 text-center text-sm text-muted-foreground">
                            Chưa có kết quả được nộp.
                          </p>
                        )}
                      </section>

                      {(canSubmitSelected || canVerifySelected || (pendingVerification && latestResult?.submittedBy.id === staff?.id && canVerifyTasks)) && (
                        <section className="border-t border-border pt-4">
                          {actionError && <p className="mb-3 text-sm text-red-700 dark:text-red-300" role="alert">{actionError}</p>}
                          {pendingVerification && latestResult?.submittedBy.id === staff?.id && canVerifyTasks && !canSelfVerifyTasks && (
                            <p className="mb-3 text-sm text-muted-foreground" role="status">
                              Bạn không thể tự xác minh revision mình đã nộp.
                            </p>
                          )}
                          {canSubmitSelected && (
                            <Button variant="default" type="button" onClick={openResultDialog}>
                              <FileCheck2 aria-hidden="true" />
                              {!latestResult
                                ? 'Nộp kết quả'
                                : latestResult.verification?.status === 'NEEDS_INFO' || latestResult.verification?.status === 'REJECTED'
                                  ? 'Nộp lại kết quả'
                                  : 'Nộp bản điều chỉnh'}
                            </Button>
                          )}
                          {canVerifySelected && latestResult && (
                            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                              <Button
                                className="min-h-10"
                                variant="default"
                                type="button"
                                onClick={() => { void verifyResult('VERIFIED'); }}
                                disabled={reviewSubmitting}
                              >
                                <Check aria-hidden="true" />
                                Xác minh kết quả
                              </Button>
                              <Button
                                className="min-h-10"
                                variant="outline"
                                type="button"
                                onClick={() => openReviewDialog('NEEDS_INFO')}
                              >
                                Yêu cầu bổ sung
                              </Button>
                              <Button
                                className="min-h-10"
                                variant="destructive"
                                type="button"
                                onClick={() => openReviewDialog('REJECTED')}
                              >
                                Từ chối
                              </Button>
                            </div>
                          )}
                        </section>
                      )}

                      <section>
                        <h4 className="mb-3 text-sm font-semibold">Lịch sử kết quả</h4>
                        {canVerifyTasks && selectedTask.results.some(
                          (result) => result.evidenceFiles.some(({ file }) => file.expiresAt !== null),
                        ) && (
                          <p className="mb-3 text-xs text-muted-foreground">
                            Lưu ý xác minh: tệp minh chứng tự động xóa sau 31 ngày kể từ ngày kết thúc kỳ kế hoạch.
                          </p>
                        )}
                        {evidenceDownloadError && (
                          <p className="mb-3 text-sm text-red-700 dark:text-red-300" role="alert">
                            {evidenceDownloadError}
                          </p>
                        )}
                        {selectedTask.results.length === 0 ? (
                          <p className="text-sm text-muted-foreground">Lịch sử sẽ xuất hiện sau lần nộp kết quả đầu tiên.</p>
                        ) : (
                          <ol className="flex flex-col gap-3">
                            {selectedTask.results.map((result) => {
                              const visibleEvidenceFiles = result.evidenceFiles.filter(({ file }) =>
                                !file.deletedAt && (file.scanStatus !== 'DELETED' || canDeleteEvidence),
                              );
                              return (
                                <li className="flex min-w-0 gap-3 border-l-2 border-border pl-3" key={result.id}>
                                  <div className="min-w-0 flex-1">
                                  <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                                    <p className="text-sm font-medium">
                                      Revision {result.revision} · {verificationLabels[result.verification?.status ?? result.verificationStatus] ?? 'Chưa xác minh'}
                                    </p>
                                    <time className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                      {formatDate(result.verification?.createdAt ?? result.createdAt)}
                                    </time>
                                  </div>
                                  <p className="mt-1 text-sm text-pretty text-muted-foreground">
                                    {formatNumber(result.reportedValue)} {result.reportedUnit} · nộp bởi {result.submittedBy.displayName}
                                  </p>
                                  {visibleEvidenceFiles.length > 0 && (
                                    <ul className="mt-2 grid gap-2" aria-label={`Minh chứng revision ${result.revision}`}>
                                      {visibleEvidenceFiles.map(({ id, file }) => (
                                        <li className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-xs" key={id}>
                                          <FileCheck2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                          <span className="min-w-0 flex-1 break-words font-medium">{file.originalName}</span>
                                          <span className="text-muted-foreground">
                                            {evidenceStatusLabel(file)} · {formatFileSize(file.sizeBytes)}
                                          </span>
                                          {evidenceCanDownload(file) && evidenceIsPreviewableImage(file) && (
                                            <Button
                                              className="size-8"
                                              variant="outline"
                                              size="icon"
                                              type="button"
                                              aria-label={`Xem trước ${file.originalName}`}
                                              title="Xem trước"
                                              disabled={evidencePreviewLoading}
                                              onClick={() => setPreviewEvidence({ resultId: result.id, file })}
                                            >
                                              <Eye aria-hidden="true" />
                                            </Button>
                                          )}
                                          {evidenceCanDownload(file) && (
                                            <Button
                                              className="size-8"
                                              variant="outline"
                                              size="icon"
                                              type="button"
                                              aria-label={`Tải xuống ${file.originalName}`}
                                              title="Tải xuống"
                                              disabled={downloadingEvidenceId !== null}
                                              onClick={() => { void downloadEvidence(result.id, file); }}
                                            >
                                              {downloadingEvidenceId === file.id
                                                ? <RotateCw className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                                : <Download aria-hidden="true" />}
                                            </Button>
                                          )}
                                          {canDeleteEvidence && evidenceCanBeAdminDeleted(file) && (
                                            <Button
                                              className="size-8"
                                              variant="outline"
                                              size="icon"
                                              type="button"
                                              aria-label={`Xóa ${file.originalName}`}
                                              title="Xóa tệp minh chứng"
                                              disabled={deletingEvidenceId !== null}
                                              onClick={() => {
                                                setEvidenceDeleteError('');
                                                setEvidenceDeletionTarget({ resultId: result.id, file });
                                              }}
                                            >
                                              <Trash2 aria-hidden="true" />
                                            </Button>
                                          )}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  {result.verification?.reason && (
                                    <p className="mt-1 text-sm text-pretty text-muted-foreground">{result.verification.reason}</p>
                                  )}
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </section>

                    </div>
                  )}
                </article>
              </div>
            </section>
          </>
        ) : null}
      </div>

      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{taskDialogMode === 'EDIT' ? 'Chỉnh sửa công việc' : 'Tạo task'}</DialogTitle>
            <DialogDescription>
              {taskDialogMode === 'EDIT'
                ? 'Cập nhật tên công việc, hạn chót và mô tả.'
                : 'Một nội dung công việc sẽ được tạo thành nhiệm vụ riêng cho từng nhân viên được chọn.'}
            </DialogDescription>
          </DialogHeader>
          {taskDialogMode === 'EDIT' ? (
            <form className="flex flex-col gap-4" onSubmit={(event) => { void updateTask(event); }}>
              <div className="space-y-1.5">
                <Label htmlFor="task-title">Tên công việc <span className="text-red-600">*</span></Label>
                <Input id="task-title" className="h-11 bg-card text-base md:h-10 md:text-sm" value={taskDraft.title} maxLength={160} onChange={(event) => setTaskDraft((current) => ({ ...current, title: event.target.value }))} required />
              </div>
              {canEditTaskAssignments && (
                <>
                  <fieldset className="min-w-0 space-y-2" disabled={loadingTaskEditContext || taskCreating}>
                    <legend className="text-sm font-medium">Người nhận việc <span className="text-red-600">*</span></legend>
                    {loadingTaskEditContext ? (
                      <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground" role="status">Đang tải danh sách nhân viên…</p>
                    ) : taskEditAssignees.length === 0 ? (
                      <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">Không có nhân viên trong chi nhánh của công việc.</p>
                    ) : (
                      <div className="max-h-44 overflow-y-auto rounded-xl border border-border p-1 scrollbar-clean">
                        {taskEditAssignees.map((user) => (
                          <label key={user.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm hover:bg-muted">
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              checked={taskDraft.assigneeIds.includes(user.id)}
                              onChange={(event) => setTaskDraft((current) => ({
                                ...current,
                                assigneeIds: event.target.checked
                                  ? [...current.assigneeIds, user.id]
                                  : current.assigneeIds.filter((id) => id !== user.id),
                              }))}
                            />
                            <span className="min-w-0 truncate">{user.displayName} <span className="text-muted-foreground">@{user.username}</span></span>
                          </label>
                        ))}
                      </div>
                    )}
                  </fieldset>
                  <div className="space-y-1.5">
                    <Label htmlFor="task-edit-target">Chỉ tiêu cho mỗi người nhận <span className="text-red-600">*</span></Label>
                    <Input id="task-edit-target" type="number" min="0" max="9999999999999" step="0.001" className="h-11 bg-card text-base md:h-10 md:text-sm" value={taskDraft.target} onChange={(event) => setTaskDraft((current) => ({ ...current, target: event.target.value }))} required />
                    <p className="text-xs text-muted-foreground">Chỉ tiêu này được áp dụng riêng cho từng người nhận đã chọn.</p>
                  </div>
                </>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="task-due">Hạn chót (ngày, giờ, phút)</Label>
                <Input id="task-due" type="datetime-local" className="h-11 bg-card text-base md:h-10 md:text-sm" value={taskDraft.dueAt} onChange={(event) => setTaskDraft((current) => ({ ...current, dueAt: event.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="task-description">Mô tả</Label>
                <Textarea id="task-description" className="min-h-24 bg-card md:text-sm" value={taskDraft.description} maxLength={2000} onChange={(event) => setTaskDraft((current) => ({ ...current, description: event.target.value }))} />
              </div>
              {taskFormError && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{taskFormError}</p>}
              <DialogFooter>
                <Button className="min-h-11 md:min-h-10" variant="outline" type="button" onClick={() => setTaskDialogOpen(false)}>Hủy</Button>
                <Button className="min-h-11 md:min-h-10" type="submit" disabled={taskCreating}>{taskCreating ? 'Đang lưu…' : 'Lưu thay đổi'}</Button>
              </DialogFooter>
            </form>
          ) : (
          <form className="flex flex-col gap-4" onSubmit={(event) => { void createTask(event); }}>
            <div className="space-y-1.5">
              <Label htmlFor="task-title">Tên công việc <span className="text-red-600">*</span></Label>
              <Input
                id="task-title"
                className="h-11 bg-card text-base md:h-10 md:text-sm"
                value={taskDraft.title}
                maxLength={160}
                onChange={(event) => setTaskDraft((current) => ({ ...current, title: event.target.value }))}
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="task-metric">Chỉ tiêu <span className="text-red-600">*</span></Label>
                <Select value={taskDraft.metricId} onValueChange={(value) => setTaskDraft((current) => ({ ...current, metricId: value ?? '' }))}>
                  <SelectTrigger id="task-metric" className="h-11 w-full bg-card text-base md:h-10 md:text-sm">
                    <SelectValue placeholder="Chọn chỉ tiêu">{selectedMetric ? `${selectedMetric.name} · ${selectedMetric.unit}` : undefined}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {selectedPlan?.metrics.map((metric) => (
                      <SelectItem key={metric.id} value={metric.id}>{metric.name} · {metric.unit}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="task-branch">Chi nhánh <span className="text-red-600">*</span></Label>
                <Select value={taskDraft.branchId} onValueChange={(value) => setTaskDraft((current) => ({
                  ...current,
                  branchId: value ?? '',
                  assigneeIds: [],
                }))}>
                  <SelectTrigger id="task-branch" className="h-11 w-full bg-card text-base md:h-10 md:text-sm">
                    <SelectValue placeholder="Chọn chi nhánh">{selectedPlan?.branches.find((branch) => branch.id === taskDraft.branchId)?.name}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {selectedPlan?.branches.map((branch) => (
                      <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <fieldset className="min-w-0 space-y-2" disabled={!taskDraft.branchId || loadingUsers || taskCreating}>
              <legend className="flex w-full items-center justify-between gap-3 text-sm font-medium">
                <span>
                  Nhân viên nhận việc <span className="text-red-600">*</span>
                </span>
                <span className="text-xs font-normal tabular-nums text-muted-foreground">
                  {taskDraft.assigneeIds.length}/100 đã chọn
                </span>
              </legend>
              {!canReadUsers ? (
                <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground" role="alert">
                  Bạn cần quyền xem nhân viên để chọn người nhận.
                </p>
              ) : usersError ? (
                <div className="flex flex-col items-start gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between" role="alert">
                  <p className="text-sm text-muted-foreground">{usersError}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    className="shrink-0"
                    onClick={() => setUsersRequestVersion((current) => current + 1)}
                  >
                    Thử tải lại
                  </Button>
                </div>
              ) : loadingUsers ? (
                <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground" role="status">
                  Đang tải danh sách nhân viên…
                </p>
              ) : !taskDraft.branchId ? (
                <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">
                  Chọn chi nhánh trước để xem nhân viên có thể nhận việc.
                </p>
              ) : branchRecipients.length === 0 ? (
                <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">
                  Chi nhánh chưa có nhân viên phù hợp để giao việc.
                </p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-border">
                  <div className="flex min-h-11 items-center justify-between gap-3 border-b border-border px-3">
                    <p className="min-w-0 text-xs text-muted-foreground">
                      Chọn nhân viên trong chi nhánh này
                    </p>
                    {branchRecipients.length <= 100 && (
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        className="shrink-0"
                        onClick={() => setTaskDraft((current) => ({
                          ...current,
                          assigneeIds: current.assigneeIds.length === branchRecipients.length
                            ? []
                            : branchRecipients.map(({ id }) => id),
                        }))}
                      >
                        {taskDraft.assigneeIds.length === branchRecipients.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                      </Button>
                    )}
                  </div>
                  <div className="max-h-52 overflow-y-auto p-1 scrollbar-clean">
                    {branchRecipients.map((user) => {
                      const checked = taskDraft.assigneeIds.includes(user.id);
                      const selectionLimitReached = taskDraft.assigneeIds.length >= 100 && !checked;
                      return (
                        <label
                          key={user.id}
                          className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm transition-colors hover:bg-muted ${selectionLimitReached ? 'cursor-not-allowed opacity-50' : ''}`}
                        >
                          <span className="relative inline-flex size-5 shrink-0">
                            <input
                              type="checkbox"
                              className="peer absolute inset-0 size-5 cursor-pointer appearance-none rounded-md border-[1.5px] border-border-strong bg-card outline-hidden transition-colors not-checked:hover:border-foreground checked:border-primary checked:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
                              checked={checked}
                              disabled={selectionLimitReached}
                              onChange={(event) => {
                                const isChecked = event.target.checked;
                                setTaskDraft((current) => ({
                                  ...current,
                                  assigneeIds: isChecked
                                    ? [...current.assigneeIds, user.id]
                                    : current.assigneeIds.filter((id) => id !== user.id),
                                }));
                              }}
                            />
                            <Check
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 m-auto size-3.5 stroke-[3] text-primary-foreground opacity-0 peer-checked:opacity-100"
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{user.displayName}</span>
                            <span className="block truncate text-xs text-muted-foreground">@{user.username}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {branchRecipients.length > 100 && (
                    <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                      Mỗi lần giao tối đa 100 nhân viên.
                    </p>
                  )}
                </div>
              )}
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="task-target">
                Chỉ tiêu cho mỗi nhân viên
                {selectedMetric?.unit ? ` (${selectedMetric.unit})` : ''}
                {' '}<span className="text-red-600">*</span>
              </Label>
              <Input
                id="task-target"
                type="number"
                min="0"
                max="9999999999999"
                step="0.001"
                className="h-11 bg-card text-base md:h-10 md:text-sm"
                value={taskDraft.target}
                onChange={(event) => setTaskDraft((current) => ({ ...current, target: event.target.value }))}
                required
              />
              <p className="text-xs text-muted-foreground">
                Cùng một chỉ tiêu được áp dụng riêng cho từng nhân viên đã chọn.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-due">Hạn chót (ngày, giờ, phút)</Label>
              <Input
                id="task-due"
                type="datetime-local"
                className="h-11 bg-card text-base md:h-10 md:text-sm"
                value={taskDraft.dueAt}
                onChange={(event) => setTaskDraft((current) => ({ ...current, dueAt: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-description">Mô tả</Label>
              <Textarea
                id="task-description"
                className="min-h-24 bg-card text-base md:text-sm"
                value={taskDraft.description}
                maxLength={2000}
                onChange={(event) => setTaskDraft((current) => ({ ...current, description: event.target.value }))}
              />
            </div>
            <div className="min-h-5">
              {taskFormError && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{taskFormError}</p>}
            </div>
            <DialogFooter>
              <Button className="min-h-11 md:min-h-10" variant="outline" type="button" onClick={() => setTaskDialogOpen(false)}>
                Hủy
              </Button>
              <Button className="min-h-11 md:min-h-10" variant="default" type="submit" disabled={taskCreating}>
                {taskCreating && <RotateCw className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Tạo task
              </Button>
            </DialogFooter>
          </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={resultDialogOpen} onOpenChange={setResultDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {!latestResult
                ? 'Nộp kết quả'
                : latestResult.verification?.status === 'NEEDS_INFO' || latestResult.verification?.status === 'REJECTED'
                  ? 'Nộp lại kết quả'
                  : 'Nộp bản điều chỉnh'}
            </DialogTitle>
            <DialogDescription>
              Kết quả được lưu thành revision mới; đơn vị đo được cố định theo chỉ tiêu của task.
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={(event) => { void submitResult(event); }}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="result-value">Số thực đạt <span className="text-red-600">*</span></Label>
                <Input
                  id="result-value"
                  type="number"
                  min="0"
                  max="9999999999999"
                  step="0.001"
                  className="h-11 bg-card text-base md:h-10 md:text-sm"
                  value={resultDraft.value}
                  onChange={(event) => setResultDraft((current) => ({ ...current, value: event.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Đơn vị</Label>
                <p className="flex h-11 items-center rounded-lg border border-input bg-muted px-3 text-sm md:h-10">
                  {selectedTask?.metric.unit ?? '—'}
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="result-date">Ngày thực hiện <span className="text-red-600">*</span></Label>
              <Input
                id="result-date"
                type="date"
                className="h-11 bg-card text-base md:h-10 md:text-sm"
                value={resultDraft.occurredAt}
                onChange={(event) => setResultDraft((current) => ({ ...current, occurredAt: event.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="result-narrative">Giải trình <span className="text-red-600">*</span></Label>
              <Textarea
                id="result-narrative"
                className="min-h-28 bg-card text-base md:text-sm"
                value={resultDraft.narrative}
                maxLength={4000}
                onChange={(event) => setResultDraft((current) => ({ ...current, narrative: event.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Minh chứng</Label>
              <label
                className={`flex cursor-pointer flex-col items-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors sm:px-6 ${
                  isDraggingEvidence
                    ? 'border-foreground/40 bg-background'
                    : 'border-border-strong bg-background/60 hover:bg-background'
                }`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDraggingEvidence(true);
                }}
                onDragLeave={(event) => {
                  const nextTarget = event.relatedTarget;
                  if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
                    setIsDraggingEvidence(false);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDraggingEvidence(false);
                  addEvidenceFiles(event.dataTransfer.files);
                }}
              >
                <input
                  id="result-evidence-files"
                  className="peer sr-only"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  multiple
                  onChange={(event) => {
                    addEvidenceFiles(event.target.files ?? []);
                    event.target.value = '';
                  }}
                />
                <span className="flex flex-col items-center rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                  <Upload className="size-5 text-muted-foreground" aria-hidden="true" />
                  <span className="mt-2 hidden text-sm font-medium text-foreground [@media(hover:none)]:inline">
                    {isDraggingEvidence ? 'Thả tệp để nộp cùng kết quả' : 'Chọn tệp minh chứng'}
                  </span>
                  <span className="mt-2 hidden text-sm font-medium text-foreground [@media(hover:hover)]:inline">
                    {isDraggingEvidence ? 'Thả tệp để nộp cùng kết quả' : 'Kéo thả tài liệu vào đây'}
                  </span>
                  <span className="mt-1 text-pretty text-sm text-muted-foreground">
                    PDF, JPG/JPEG, PNG · tối đa 10 MB mỗi tệp, 5 tệp và 25 MB mỗi lần nộp
                  </span>
                  <span className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-card px-3 text-sm font-medium">
                    Chọn tệp
                  </span>
                </span>
              </label>
              {selectedEvidenceFiles.length > 0 && (
                <ul className="divide-y divide-border" aria-label="Tệp minh chứng đã chọn">
                  {selectedEvidenceFiles.map((file, index) => {
                    const FileIcon = evidenceFileIcon(file.name);
                    const name = evidenceNameParts(file.name);
                    return (
                      <li className="grid min-w-0 grid-cols-[20px_minmax(0,1fr)_32px] items-center gap-3 py-3" key={`${file.name}-${file.lastModified}-${index}`}>
                        <FileIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="flex min-w-0 items-baseline gap-2">
                            <p className="flex min-w-0 flex-1 text-sm font-medium" title={name.truncated ? file.name : undefined}>
                              <span className="truncate">{name.prefix}</span>
                              <span className="shrink-0">{name.suffix}</span>
                            </p>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {formatFileSize(file.size)}
                            </span>
                          </div>
                          <p className="mt-1 min-h-5 text-xs text-muted-foreground">Đang chờ nộp</p>
                        </div>
                        <Button
                          className="size-8"
                          variant="ghost"
                          size="icon"
                          type="button"
                          aria-label={`Bỏ tệp ${file.name}`}
                          onClick={() => removeEvidenceFile(index)}
                        >
                          <X aria-hidden="true" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="min-h-5">
              {resultFormError && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{resultFormError}</p>}
            </div>
            <DialogFooter>
              <Button className="min-h-11 md:min-h-10" variant="outline" type="button" onClick={() => setResultDialogOpen(false)}>
                Hủy
              </Button>
              <Button className="min-h-11 md:min-h-10" variant="default" type="submit" disabled={resultSubmitting}>
                {resultSubmitting && <RotateCw className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Nộp kết quả
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={previewEvidence !== null}
        onOpenChange={(open) => { if (!open) setPreviewEvidence(null); }}
      >
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Xem trước hình ảnh minh chứng</DialogTitle>
            <DialogDescription>{previewEvidence?.file.originalName}</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-48 items-center justify-center" aria-busy={evidencePreviewLoading}>
            {evidencePreviewLoading ? (
              <p className="text-sm text-muted-foreground" role="status">Đang tải hình ảnh…</p>
            ) : evidencePreviewError ? (
              <p className="text-sm text-red-700 dark:text-red-300" role="alert">{evidencePreviewError}</p>
            ) : evidencePreviewUrl && previewEvidence ? (
              <img
                src={evidencePreviewUrl}
                alt={`Bản xem trước: ${previewEvidence.file.originalName}`}
                className="max-h-[70dvh] max-w-full object-contain"
              />
            ) : (
              <p className="text-sm text-muted-foreground" role="status">Không có hình ảnh để xem trước.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={evidenceDeletionTarget !== null}
        onOpenChange={(open) => {
          if (!open && deletingEvidenceId === null) {
            setEvidenceDeletionTarget(null);
            setEvidenceDeleteError('');
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Xóa tệp minh chứng?</DialogTitle>
            <DialogDescription>
              Tệp “{evidenceDeletionTarget?.file.originalName}” sẽ bị xóa khỏi bộ lưu trữ và không thể xem hoặc tải xuống
              ở bất kỳ kết quả nào đang đính kèm tệp này. Thông tin kiểm toán vẫn được giữ lại.
            </DialogDescription>
          </DialogHeader>
          {evidenceDeleteError && (
            <p className="text-sm text-red-700 dark:text-red-300" role="alert">{evidenceDeleteError}</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              type="button"
              disabled={deletingEvidenceId !== null}
              onClick={() => setEvidenceDeletionTarget(null)}
            >
              Hủy
            </Button>
            <Button
              variant="destructive"
              type="button"
              disabled={deletingEvidenceId !== null}
              onClick={() => { void deleteEvidence(); }}
            >
              {deletingEvidenceId !== null && <RotateCw className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Xóa vĩnh viễn
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reviewDecision !== null} onOpenChange={(open) => { if (!open) setReviewDecision(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{reviewDecision === 'REJECTED' ? 'Từ chối kết quả' : 'Yêu cầu bổ sung'}</DialogTitle>
            <DialogDescription>
              Lý do được lưu trong lịch sử xác minh để người nhận biết nội dung cần xử lý.
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={(event) => { void submitReviewReason(event); }}>
            <div className="space-y-1.5">
              <Label htmlFor="review-reason">Lý do <span className="text-red-600">*</span></Label>
              <Textarea
                id="review-reason"
                className="min-h-24 bg-card text-base md:text-sm"
                value={reviewReason}
                maxLength={1000}
                onChange={(event) => setReviewReason(event.target.value)}
                required
              />
            </div>
            <div className="min-h-5">
              {actionError && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{actionError}</p>}
            </div>
            <DialogFooter>
              <Button className="min-h-11 md:min-h-10" variant="outline" type="button" onClick={() => setReviewDecision(null)}>
                Hủy
              </Button>
              <Button
                className="min-h-11 md:min-h-10"
                variant={reviewDecision === 'REJECTED' ? 'destructive' : 'default'}
                type="submit"
                disabled={reviewSubmitting}
              >
                {reviewSubmitting && <RotateCw className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Gửi quyết định
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </WorkspaceLayout>
  );
}
