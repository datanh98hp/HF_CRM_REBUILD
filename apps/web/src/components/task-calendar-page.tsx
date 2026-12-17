'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, TriangleAlert } from 'lucide-react';
import { CalendarDays, ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { WorkspaceLayout } from '@/components/workspace-layout';
import { useCrmSession } from '@/components/crm-session';
import { request } from '@/lib/crm-api';

type CalendarTask = {
  id: string;
  planId: string;
  planName: string;
  title: string;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  verificationStatus: 'NOT_SUBMITTED' | 'PENDING_VERIFICATION' | 'VERIFIED' | 'NEEDS_INFO' | 'REJECTED';
  dueAt: string;
  branch: { name: string };
  assignee: { displayName: string };
};

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const ALL_PLANS = '__all__';
const DAY_MS = 86_400_000;
type CalendarTaskGroup = { title: string; tasks: CalendarTask[] };

function dateKey(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  return `${year}-${month}-${day}`;
}

function parseDateKey(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function startOfDay(date: Date) {
  return parseDateKey(dateKey(date));
}

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function monday(date: Date) {
  const result = startOfDay(date);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function formatDate(date: Date, withYear = false) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

function isComplete(task: CalendarTask) {
  return task.status === 'COMPLETED' || task.verificationStatus === 'VERIFIED';
}

function rawStatusLabel(task: CalendarTask) {
  const labels: Record<CalendarTask['verificationStatus'], string> = {
    NOT_SUBMITTED: task.status === 'IN_PROGRESS' ? 'Đang làm' : 'Chưa nộp',
    PENDING_VERIFICATION: 'Chờ xác minh',
    VERIFIED: 'Đã xác minh',
    NEEDS_INFO: 'Cần bổ sung',
    REJECTED: 'Bị từ chối',
  };
  return labels[task.verificationStatus];
}

function displayStatus(task: CalendarTask, today: string) {
  const due = dateKey(new Date(task.dueAt));
  const isOverdue = !isComplete(task) && due < today;
  if (isOverdue) return `Quá hạn · ${rawStatusLabel(task)}`;
  if (due === today && !isComplete(task)) return `Hạn hôm nay · ${rawStatusLabel(task)}`;
  return rawStatusLabel(task);
}

function errorText(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Không thể tải lịch công việc.';
}

function StatusBadge({ task, today }: { task: CalendarTask; today: string }) {
  const due = dateKey(new Date(task.dueAt));
  const overdue = !isComplete(task) && due < today;
  const dueSoon = !isComplete(task) && due >= today
    && due <= dateKey(addDays(parseDateKey(today), 7));
  const tone = overdue
    ? 'border-destructive/20 bg-destructive/10 text-destructive'
    : dueSoon
      ? 'border-amber-700/20 bg-amber-50 text-amber-900 dark:border-amber-300/20 dark:bg-amber-900/20 dark:text-amber-300'
      : task.verificationStatus === 'VERIFIED'
        ? 'border-emerald-700/20 bg-emerald-50 text-emerald-900 dark:border-emerald-300/20 dark:bg-emerald-900/20 dark:text-emerald-300'
        : 'border-border bg-muted text-muted-foreground';
  return <Badge variant="outline" className={`h-6 max-w-full gap-1.5 px-2 font-medium ${tone}`}>
    <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
    <span className="truncate">{displayStatus(task, today)}</span>
  </Badge>;
}

function TaskDetails({ task, today }: { task: CalendarTask; today: string }) {
  return <div className="min-w-0">
    <h3 className="break-words text-sm font-semibold text-foreground">{task.title}</h3>
    <div className="mt-2"><StatusBadge task={task} today={today} /></div>
    <dl className="mt-4 grid gap-3 text-sm">
      <div className="flex items-start justify-between gap-4">
        <dt className="shrink-0 text-muted-foreground">Hạn hoàn thành</dt>
        <dd className="text-right font-medium text-foreground">{formatDate(parseDateKey(dateKey(new Date(task.dueAt))), true)}</dd>
      </div>
      <div className="flex items-start justify-between gap-4">
        <dt className="shrink-0 text-muted-foreground">Người thực hiện</dt>
        <dd className="break-words text-right font-medium text-foreground">{task.assignee.displayName}</dd>
      </div>
      <div className="flex items-start justify-between gap-4">
        <dt className="shrink-0 text-muted-foreground">Kế hoạch</dt>
        <dd className="break-words text-right font-medium text-foreground">{task.planName}</dd>
      </div>
      <div className="flex items-start justify-between gap-4">
        <dt className="shrink-0 text-muted-foreground">Chi nhánh</dt>
        <dd className="break-words text-right font-medium text-foreground">{task.branch.name}</dd>
      </div>
    </dl>
    <a className="mt-4 inline-flex min-h-8 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline" href="/tasks">Mở công việc</a>
  </div>;
}

function TaskCalendar() {
  const { session, staff } = useCrmSession();
  const [tasks, setTasks] = useState<CalendarTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [view, setView] = useState<'month' | 'week'>('month');
  const [planFilter, setPlanFilter] = useState(ALL_PLANS);
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [expandedDateKey, setExpandedDateKey] = useState<string | null>(null);
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const token = session?.accessToken;
  const today = dateKey(new Date());
  const tasksQuery = useQuery({
    queryKey: ['task-calendar', staff?.id],
    queryFn: () => {
      if (!token) throw new Error('Phiên đăng nhập đã hết hạn.');
      return request<CalendarTask[]>('/tasks/calendar', {}, token);
    },
    enabled: Boolean(token),
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 5_000,
  });
  const refreshAll = () => { void tasksQuery.refetch(); };

  useEffect(() => {
    setLoading(tasksQuery.isLoading);
    if (!token) {
      setTasks([]);
      setError('');
      return;
    }
    if (tasksQuery.error) setError(errorText(tasksQuery.error));
    else setError('');
    if (tasksQuery.data) setTasks(tasksQuery.data);
  }, [tasksQuery.data, tasksQuery.error, tasksQuery.isLoading, token]);

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 760px)');
    const closeOnDesktop = () => {
      if (!mobileViewport.matches) setDetailDialogOpen(false);
    };
    mobileViewport.addEventListener('change', closeOnDesktop);
    return () => mobileViewport.removeEventListener('change', closeOnDesktop);
  }, []);

  const plans = useMemo(() => {
    const byId = new Map<string, string>();
    for (const task of tasks) byId.set(task.planId, task.planName);
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [tasks]);
  const visibleTasks = useMemo(
    () => tasks.filter((task) => planFilter === ALL_PLANS || task.planId === planFilter),
    [planFilter, tasks],
  );
  const dateTasks = useMemo(() => {
    const grouped = new Map<string, Map<string, CalendarTaskGroup>>();
    for (const task of visibleTasks) {
      const day = dateKey(new Date(task.dueAt));
      const groups = grouped.get(day) ?? new Map<string, CalendarTaskGroup>();
      const titleKey = task.title.trim().toLocaleLowerCase('vi-VN');
      const group = groups.get(titleKey) ?? { title: task.title, tasks: [] };
      group.tasks.push(task);
      groups.set(titleKey, group);
      grouped.set(day, groups);
    }
    return new Map([...grouped].map(([day, groups]) => [day, [...groups.values()]]));
  }, [visibleTasks]);
  const selectedTask = tasks.find((task) => task.id === selectedTaskId)
    ?? dateTasks.get(dateKey(selectedDate))?.[0]?.tasks[0]
    ?? null;
  const overdueTasks = tasks.filter(
    (task) => !isComplete(task) && dateKey(new Date(task.dueAt)) < today,
  );
  const upcomingTasks = tasks.filter((task) => {
    if (isComplete(task)) return false;
    const due = dateKey(new Date(task.dueAt));
    return due >= today && due <= dateKey(addDays(parseDateKey(today), 7));
  });

  function chooseTask(task: CalendarTask, fromCalendar = false) {
    const dueDate = parseDateKey(dateKey(new Date(task.dueAt)));
    setSelectedDate(dueDate);
    setMonthCursor(new Date(dueDate.getFullYear(), dueDate.getMonth(), 1));
    setSelectedTaskId(task.id);
    if (fromCalendar && window.matchMedia('(max-width: 760px)').matches) {
      setDetailDialogOpen(true);
    }
  }

  function changePeriod(amount: number) {
    if (view === 'month') {
      const next = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + amount, 1);
      setMonthCursor(next);
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      setSelectedDate(new Date(next.getFullYear(), next.getMonth(), Math.min(selectedDate.getDate(), lastDay)));
      setExpandedDateKey(null);
      return;
    }
    setSelectedDate((current) => addDays(current, amount * 7));
    setExpandedDateKey(null);
  }

  function chooseDate(date: Date) {
    setSelectedDate(date);
    setExpandedDateKey(null);
    if (date.getMonth() !== monthCursor.getMonth() || date.getFullYear() !== monthCursor.getFullYear()) {
      setMonthCursor(new Date(date.getFullYear(), date.getMonth(), 1));
    }
    setSelectedTaskId(dateTasks.get(dateKey(date))?.[0]?.tasks[0]?.id ?? '');
  }

  const periodLabel = view === 'month'
    ? new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric' }).format(monthCursor)
    : `${formatDate(monday(selectedDate))} – ${formatDate(addDays(monday(selectedDate), 6), true)}`;
  const monthStartKey = dateKey(new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1));
  const monthEndKey = dateKey(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0));
  const displayedCount = [...dateTasks].reduce((count, [day, groups]) => {
    if (view === 'month') return day >= monthStartKey && day <= monthEndKey ? count + groups.length : count;
    const start = dateKey(monday(selectedDate));
    const end = dateKey(addDays(monday(selectedDate), 6));
    return day >= start && day <= end ? count + groups.length : count;
  }, 0);
  const calendarDates = useMemo(() => {
    if (view === 'week') {
      return Array.from({ length: 7 }, (_, index) => addDays(monday(selectedDate), index));
    }
    const first = monday(new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1));
    const last = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0);
    const end = addDays(last, 6 - ((last.getDay() + 6) % 7));
    const length = Math.round((end.getTime() - first.getTime()) / DAY_MS) + 1;
    return Array.from({ length }, (_, index) => addDays(first, index));
  }, [monthCursor, selectedDate, view]);

  function renderTaskEvent(group: CalendarTaskGroup) {
    const task = group.tasks[0];
    const due = dateKey(new Date(task.dueAt));
    const overdue = !isComplete(task) && due < today;
    const dueSoon = !isComplete(task) && due >= today
      && due <= dateKey(addDays(parseDateKey(today), 7));
    const selected = group.tasks.some((entry) => selectedTask?.id === entry.id);
    const assignees = [...new Map(group.tasks.map((entry) => [entry.assignee.displayName, entry.assignee.displayName])).values()];
    return <button
      key={`${task.title.toLocaleLowerCase('vi-VN')}:${task.planId}`}
      type="button"
      className={`group/event mt-1 flex w-full min-w-0 flex-col items-start gap-0.5 overflow-hidden rounded-md border border-border border-l-[3px] px-1.5 py-1 text-left text-xs leading-tight transition-colors hover:bg-muted ${overdue ? 'border-l-destructive bg-destructive/5' : dueSoon ? 'border-l-amber-700 bg-amber-50/70 dark:border-l-amber-300 dark:bg-amber-900/10' : isComplete(task) ? 'border-l-emerald-700 bg-emerald-50/70 dark:border-l-emerald-300 dark:bg-emerald-900/10' : 'border-l-primary bg-muted/50'} ${selected ? 'ring-1 ring-primary/40' : ''}`}
      onClick={() => chooseTask(task, true)}
      aria-pressed={selected}
      title={`${group.title} · ${assignees.join(', ')} · ${task.planName}`}
    >
      <span className="line-clamp-2 w-full break-words font-medium text-foreground">{group.title}</span>
      <span className="flex w-full flex-wrap gap-1">{group.tasks.map((entry) => {
        const overdue = !isComplete(entry) && due < today;
        const approved = entry.verificationStatus === 'VERIFIED';
        const notSubmitted = entry.verificationStatus === 'NOT_SUBMITTED';
        const Icon = overdue ? TriangleAlert : approved ? CheckCircle2 : notSubmitted ? AlertTriangle : null;
        const tone = overdue
          ? 'border-red-600 bg-red-50 text-red-800 dark:border-red-400 dark:bg-red-950/30 dark:text-red-300'
          : approved
            ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-950/30 dark:text-emerald-300'
            : notSubmitted
              ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-950/30 dark:text-amber-300'
              : 'border-border bg-muted text-muted-foreground';
        return <Badge key={entry.id} variant="outline" title={`${entry.assignee.displayName}: ${displayStatus(entry, today)}`} className={`h-auto max-w-full whitespace-normal break-words px-1.5 py-0.5 text-[10px] font-normal ${tone}`}>
          {Icon && <Icon aria-hidden="true" />}
          <span className="break-words">{entry.assignee.displayName}</span>
        </Badge>;
      })}</span>
    </button>;
  }

  function renderCalendarGrid() {
    return <div className={`grid grid-cols-7 ${view === 'week' ? 'min-w-[42rem] md:min-w-0' : ''}`}>
        {calendarDates.map((date) => {
          const key = dateKey(date);
          const entries = dateTasks.get(key) ?? [];
          const isOutsideMonth = date.getMonth() !== monthCursor.getMonth();
          const isToday = key === today;
          const isSelected = key === dateKey(selectedDate);
          return <div
            key={key}
            className={`min-h-[6.25rem] min-w-0 border-b border-r border-border p-1 sm:min-h-28 sm:p-1.5 ${isOutsideMonth && view === 'month' ? 'bg-muted/40' : 'bg-card'} ${isToday ? 'bg-primary/[0.04]' : ''} ${isSelected ? 'relative z-[1] ring-2 ring-inset ring-primary/60' : ''} ${view === 'week' ? 'min-h-64' : ''}`}
          >
            <div className="mb-1 flex items-center justify-between gap-1">
              <button
                type="button"
                className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-medium hover:bg-muted ${isToday ? 'font-semibold text-primary' : 'text-foreground'} ${isSelected ? 'bg-primary text-primary-foreground hover:bg-primary' : ''}`}
                onClick={() => chooseDate(date)}
                aria-label={`Chọn ngày ${formatDate(date, true)}`}
                aria-pressed={isSelected}
              >
                {date.getDate()}
              </button>
          {entries.length > 1 && <span className="truncate text-xs text-muted-foreground">{entries.length} việc</span>}
            </div>
            <div className="flex min-w-0 flex-col">
              {entries.slice(0, view === 'week' ? 5 : expandedDateKey === key ? undefined : 2).map(renderTaskEvent)}
              {view === 'month' && entries.length > 2 && expandedDateKey !== key && (
                <button
                  type="button"
                  className="mt-1 truncate px-1 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
                  onClick={() => { chooseDate(date); setExpandedDateKey(key); }}
                >
                  +{entries.length - 2} việc khác
                </button>
              )}
              {view === 'month' && expandedDateKey === key && entries.length > 2 && (
                <button type="button" className="mt-1 px-1 text-left text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => setExpandedDateKey(null)}>
                  Thu gọn
                </button>
              )}
            </div>
          </div>;
        })}
      </div>
  }

  function renderTaskList(entries: CalendarTask[], emptyText: string) {
    if (!entries.length) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
    return <ul className="divide-y divide-border">
      {entries.map((task) => {
        const dueDate = parseDateKey(dateKey(new Date(task.dueAt)));
        const overdue = !isComplete(task) && dateKey(dueDate) < today;
        return <li key={task.id}>
          <button
            type="button"
            className="flex w-full min-w-0 items-start gap-3 px-1 py-3 text-left hover:bg-muted/60"
            onClick={() => chooseTask(task)}
          >
            <span className={`w-12 shrink-0 pt-0.5 text-xs leading-5 ${overdue ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>
              {formatDate(dueDate)}
              <span className="block">{overdue ? 'Quá hạn' : new Intl.DateTimeFormat('vi-VN', { weekday: 'short' }).format(dueDate)}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 block text-sm font-medium text-foreground">{task.title}</span>
              <span className="mt-1 block truncate text-xs text-muted-foreground">{task.assignee.displayName} · {task.planName}</span>
            </span>
          </button>
        </li>;
      })}
    </ul>;
  }

  return <WorkspaceLayout activeSection="task-calendar" requiredPermission="tasks.read">
    <div className="mx-auto flex w-full max-w-[1500px] min-w-0 flex-col gap-5 p-4 sm:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-foreground">Lịch công việc</h1>
        <p className="text-sm text-muted-foreground">Theo dõi hạn công việc trong các kế hoạch bạn có quyền xem.</p>
      </header>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)]">
        <Card className="min-w-0 gap-0 overflow-hidden rounded-xl py-0">
          <header className="flex flex-col gap-3 border-b border-border p-4 sm:p-5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">{view === 'month' ? 'Lịch tháng' : 'Lịch tuần'}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{view === 'month' ? 'Công việc theo ngày đến hạn' : 'Tuần bắt đầu từ Thứ Hai'}</p>
              </div>
              <span className="text-sm text-muted-foreground">{displayedCount} công việc</span>
            </div>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <Button variant="outline" size="icon-sm" type="button" aria-label="Khoảng thời gian trước" onClick={() => changePeriod(-1)}>
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <Button variant="outline" size="icon-sm" type="button" aria-label="Về hôm nay" onClick={() => {
                  const now = startOfDay(new Date());
                  setSelectedDate(now);
                  setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                }}>
                  <CalendarDays aria-hidden="true" />
                </Button>
                <Button variant="outline" size="icon-sm" type="button" aria-label="Khoảng thời gian tiếp theo" onClick={() => changePeriod(1)}>
                  <ChevronRight aria-hidden="true" />
                </Button>
                <span className="ml-1 min-w-0 truncate text-sm font-medium capitalize text-foreground" aria-live="polite">{periodLabel}</span>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
                  <Select value={planFilter} onValueChange={(value) => {
                    setPlanFilter(value ?? ALL_PLANS);
                    setSelectedTaskId('');
                  }}>
                    <SelectTrigger className="h-10 w-full bg-card text-sm">
                      <SelectValue placeholder="Tất cả kế hoạch">
                        {planFilter === ALL_PLANS ? 'Tất cả kế hoạch' : plans.find((plan) => plan.id === planFilter)?.name}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_PLANS}>Tất cả kế hoạch</SelectItem>
                      {plans.map((plan) => <SelectItem key={plan.id} value={plan.id}>{plan.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex shrink-0 rounded-lg border border-border p-0.5" role="group" aria-label="Chế độ lịch">
                  <Button variant={view === 'month' ? 'secondary' : 'ghost'} size="sm" type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>Tháng</Button>
                  <Button variant={view === 'week' ? 'secondary' : 'ghost'} size="sm" type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}>Tuần</Button>
                </div>
              </div>
            </div>
          </header>

          {loading ? <div className="space-y-3 p-4 sm:p-5" aria-label="Đang tải lịch công việc">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-72 w-full" />
          </div> : error ? <div className="flex flex-col items-center gap-3 px-4 py-10 text-center" role="alert">
            <div>
              <p className="text-sm font-medium text-destructive">Không tải được lịch công việc</p>
              <p className="mt-1 text-sm text-muted-foreground">{error}</p>
            </div>
            <Button variant="outline" type="button" onClick={refreshAll}>
              <RotateCw aria-hidden="true" />
              Thử lại
            </Button>
          </div> : visibleTasks.length === 0 ? <p className="px-4 py-10 text-center text-sm text-muted-foreground sm:px-5">
            {tasks.length ? 'Không có công việc có hạn trong kế hoạch này.' : 'Chưa có công việc có hạn trong các kế hoạch bạn có quyền xem.'}
          </p> : <div className="overflow-hidden">
            <div className={view === 'week' ? 'overflow-x-auto' : ''}>
              <div className={view === 'week' ? 'min-w-[42rem] md:min-w-0' : ''}>
                <div className="grid grid-cols-7 border-b border-border bg-muted/40">
                  {WEEKDAYS.map((day) => <div key={day} className="py-2 text-center text-xs font-medium text-muted-foreground">{day}</div>)}
                </div>
                {renderCalendarGrid()}
              </div>
            </div>
          </div>}
        </Card>

        <aside className="flex min-w-0 flex-col gap-4">
          <Card className="min-w-0 gap-0 rounded-xl p-4 sm:p-5">
            <header className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-foreground">Sắp đến hạn</h2>
              <span className="min-w-0 text-right text-xs text-muted-foreground">Tất cả kế hoạch · 7 ngày</span>
            </header>
            <div className="mb-3 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border p-3">
                <span className="block text-lg font-semibold text-destructive">{overdueTasks.length}</span>
                <span className="mt-1 block text-xs text-muted-foreground">Quá hạn</span>
              </div>
              <div className="rounded-lg border border-border p-3">
                <span className="block text-lg font-semibold text-foreground">{upcomingTasks.length}</span>
                <span className="mt-1 block text-xs text-muted-foreground">Sắp đến hạn</span>
              </div>
            </div>
            {loading ? <div className="space-y-3 py-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div> : error
              ? <p className="py-4 text-sm text-muted-foreground">Không tải được danh sách nhắc hạn.</p>
              : <div className="max-h-[28rem] overflow-y-auto">
                {renderTaskList(overdueTasks, 'Không có công việc quá hạn.')}
                {upcomingTasks.length > 0 && <div className="mt-1 border-t border-border pt-1">{renderTaskList(upcomingTasks, '')}</div>}
                {upcomingTasks.length === 0 && <p className="py-3 text-sm text-muted-foreground">Không có công việc đến hạn trong 7 ngày tới.</p>}
              </div>}
          </Card>

          <Card className="min-w-0 gap-0 rounded-xl p-4 sm:p-5">
            <header className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-foreground">Chi tiết công việc</h2>
            </header>
            {loading ? <div className="space-y-3 py-2"><Skeleton className="h-5 w-3/4" /><Skeleton className="h-4 w-1/2" /></div>
              : error ? <p className="py-3 text-sm text-muted-foreground">Chi tiết sẽ hiển thị sau khi tải được lịch.</p>
                : selectedTask ? <div className="min-w-0">
                  <TaskDetails task={selectedTask} today={today} />
                </div> : <p className="py-4 text-sm text-muted-foreground">Chọn một công việc trên lịch để xem chi tiết.</p>}
          </Card>
        </aside>
      </div>

      <Dialog open={detailDialogOpen} onOpenChange={setDetailDialogOpen}>
        <DialogContent className="max-[760px]:max-w-[calc(100%-2rem)]" closeLabel="Đóng">
          <DialogHeader className="pr-10">
            <DialogTitle>Chi tiết công việc</DialogTitle>
            <DialogDescription>Thông tin hạn hoàn thành, người thực hiện và kế hoạch.</DialogDescription>
          </DialogHeader>
          {selectedTask && <TaskDetails task={selectedTask} today={today} />}
        </DialogContent>
      </Dialog>
    </div>
  </WorkspaceLayout>;
}

export function TaskCalendarPage() {
  return <TaskCalendar />;
}
