'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, CalendarCheck2, FilePlus2, HeartHandshake, RefreshCw, CalendarDays, ClipboardList, Clock3, UsersRound, BriefcaseBusiness, CirclePlay, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { WorkspaceLayout } from '@/components/workspace-layout';
import { useCrmSession } from '@/components/crm-session';
import { request } from '@/lib/crm-api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useApiMutationVersion } from '@/hooks/use-api-mutation-version';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type DashboardData = {
  date: string;
  taskStats: { asOf: string; inProgress: number; overdue: number; inProgressTasks: DashboardTaskSummary[]; overdueTasks: DashboardTaskSummary[] };
  careToday: number;
  contractsToday: number;
  loanRequestsToday: number;
  recentLoanRequests: DashboardLoanRequest[];
  customerStatuses: { code: string; name: string; color: string; count: number }[];
  tasksToday: { id: string; title: string; dueAt: string | null; planName: string; status: string; assignee: string }[];
  tasksNext7Days: { id: string; title: string; dueAt: string | null; planName: string; status: string; assignee: string }[];
  available: { customers: boolean; contracts: boolean; loanRequests: boolean; tasks: boolean };
};

type DashboardTaskSummary = { id: string; title: string; dueAt: string | null; planName: string; assignees: string[] };
type DashboardLoanRequest = { id: string; topic: string; notes: string | null; status: string; source: string; requestedAmount: string | null; requestedTermMonths: number | null; createdAt: string; customerName: string | null; productName: string | null; branchName: string };
const colors = ['#176b87', '#18a999', '#e6a23c', '#7066d3', '#df6f55', '#4299a1', '#78909c'];
const taskStatus: Record<string, string> = { TODO: 'Chưa thực hiện', IN_PROGRESS: 'Đang làm', COMPLETED: 'Hoàn thành' };

function StatusChart({ statuses }: { statuses: DashboardData['customerStatuses'] }) {
  const total = statuses.reduce((sum, item) => sum + item.count, 0);
  let offset = 0;
  const gradient = statuses.length
    ? statuses.map((item, index) => {
      const start = offset;
      offset += total ? item.count / total * 100 : 0;
      return `${item.color || colors[index % colors.length]} ${start}% ${offset}%`;
    }).join(', ')
    : '#e5e7eb 0% 100%';
  return (
    <div className="dashboard-status-chart">
      <div className="dashboard-donut" style={{ background: `conic-gradient(${gradient})` }} aria-label={`Tổng cộng ${total} hồ sơ`}>
        <div className="dashboard-donut-center"><strong>{total}</strong><span>hồ sơ</span></div>
      </div>
      <div className="dashboard-status-legend">
        {statuses.map((item, index) => <div className="dashboard-legend-row" key={item.code}>
          <span className="dashboard-legend-dot" style={{ background: item.color || colors[index % colors.length] }} />
          <span>{item.name}</span><strong>{item.count}</strong>
        </div>)}
        {!statuses.length && <p className="text-sm text-muted-foreground">Chưa có danh mục trạng thái.</p>}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const router = useRouter();
  const { session, can } = useCrmSession();
  const apiMutationVersion = useApiMutationVersion();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [taskListType, setTaskListType] = useState<'inProgress' | 'overdue' | null>(null);
  const [selectedLoanRequest, setSelectedLoanRequest] = useState<DashboardLoanRequest | null>(null);
  const canReadCustomers = can('customers.read');
  const canReadContracts = can('loan-contracts.read');
  const canReadLoanRequests = can('loan-requests.read');
  const canReadTasks = can('tasks.read');
  const canSubmitTasks = can('tasks.submit');
  const dateLabel = useMemo(() => data ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(`${data.date}T12:00:00+07:00`)) : '', [data]);
  const taskStatsUpdatedLabel = useMemo(() => {
    if (!data?.taskStats) return '';
    const dateTime = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
    return `Cập nhật đến ${dateTime.format(new Date(data.taskStats.asOf))}`;
  }, [data]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const upcomingTaskGroups = useMemo(() => {
    const groups = new Map<string, { title: string; entries: DashboardData['tasksNext7Days'] }>();
    for (const task of data?.tasksNext7Days ?? []) {
      if (task.status === 'COMPLETED') continue;
      const key = task.title.trim().toLocaleLowerCase('vi-VN');
      const group = groups.get(key) ?? { title: task.title, entries: [] };
      group.entries.push(task);
      groups.set(key, group);
    }
    return [...groups.values()]
      .sort((left, right) => {
        const leftDue = left.entries.map((task) => task.dueAt).filter((value): value is string => Boolean(value)).sort()[0];
        const rightDue = right.entries.map((task) => task.dueAt).filter((value): value is string => Boolean(value)).sort()[0];
        if (!leftDue) return rightDue ? 1 : 0;
        if (!rightDue) return -1;
        return leftDue.localeCompare(rightDue);
      })
      .slice(0, 5);
  }, [data]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoading(true);
    request<DashboardData>('/dashboard', {}, session.accessToken)
      .then((result) => { if (active) { setData(result); setError(''); } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Không thể tải dữ liệu dashboard.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [apiMutationVersion, session, version]);

  const stats = [
    { label: 'Khách hàng đã chăm sóc', value: data?.careToday, icon: HeartHandshake, hint: 'Lượt cập nhật chăm sóc hôm nay', enabled: canReadCustomers },
    { label: 'Hợp đồng được tạo', value: data?.contractsToday, icon: FilePlus2, hint: 'Hợp đồng trong ngày hôm nay', enabled: canReadContracts },
    { label: 'Số lượng yêu cầu', value: data?.loanRequestsToday, icon: ClipboardList, hint: 'Yêu cầu được tạo hôm nay', enabled: canReadLoanRequests },
    { label: 'Task đang thực hiện', value: data?.taskStats.inProgress, icon: CirclePlay, hint: taskStatsUpdatedLabel, enabled: canReadTasks, listType: 'inProgress' as const },
    { label: 'Task quá hạn', value: data?.taskStats.overdue, icon: TriangleAlert, hint: taskStatsUpdatedLabel, enabled: canReadTasks, listType: 'overdue' as const },
  ].filter((item) => item.enabled);

  return <WorkspaceLayout activeSection="dashboard" requiredPermission={['customers.read', 'loan-contracts.read', 'tasks.read']}>
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div><p className="dashboard-eyebrow">TỔNG QUAN CÔNG VIỆC</p><h1>Dashboard</h1><p>{dateLabel || 'Đang tải ngày làm việc…'} · Số liệu theo phạm vi được phân quyền</p></div>
        <Button variant="outline" onClick={() => setVersion((current) => current + 1)} disabled={loading}><RefreshCw size={16} className={loading ? 'dashboard-spin' : ''} /> Cập nhật</Button>
      </div>
      {error && <div className="dashboard-error" role="alert">{error}</div>}
      <div className="dashboard-stat-grid">
        {stats.map((stat) => <Card className="dashboard-stat-card" key={stat.label}>
          <CardContent><span className="dashboard-stat-icon"><stat.icon size={20} /></span><p>{stat.label}</p><strong>{loading ? '—' : stat.value ?? 0}</strong><small>{stat.hint}</small>{'listType' in stat && stat.listType && <button type="button" className="dashboard-stat-link" onClick={() => setTaskListType(stat.listType!)} disabled={loading || !stat.value}>Xem danh sách</button>}</CardContent>
        </Card>)}
        {!stats.length && <Card className="dashboard-stat-card"><CardContent><p>Dữ liệu tổng quan</p><strong>—</strong><small>Liên hệ quản trị viên để được cấp quyền xem dữ liệu.</small></CardContent></Card>}
      </div>
      <div className="dashboard-main-grid dashboard-work-grid">
        {canReadTasks && <Card className="dashboard-panel"><CardHeader><div className="dashboard-panel-title"><span><CalendarCheck2 size={19} /></span><div><CardTitle>Kế hoạch & lịch công việc hôm nay</CardTitle><p>{data?.tasksToday.length ?? 0} công việc được giao trong ngày</p></div></div></CardHeader><CardContent>
          {loading ? <div className="dashboard-task-skeleton" /> : data?.tasksToday.length ? <div className="dashboard-task-list">{data.tasksToday.map((task) => {
            const overdue = task.status !== 'COMPLETED' && Boolean(task.dueAt) && new Date(task.dueAt!).getTime() < now;
            return <div className={`dashboard-task-row${overdue ? ' dashboard-task-row-overdue' : ''}`} key={task.id}><span className={`dashboard-task-time${overdue ? ' dashboard-task-time-overdue' : ''}`}>{overdue && <TriangleAlert size={14} aria-label="Quá giờ" />}{task.dueAt ? new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(task.dueAt)) : 'Cả ngày'}</span><div className="dashboard-task-info"><strong>{task.title}</strong><span>{task.planName} · {task.assignee}</span></div><button type="button" className="dashboard-task-open-button" onClick={() => router.push(`/tasks?taskId=${encodeURIComponent(task.id)}`)}>Xem chi tiết</button></div>;
          })}</div> : <div className="dashboard-empty"><CalendarCheck2 size={28} /><p>Hôm nay chưa có công việc được giao.</p></div>}
          <button className="dashboard-link" onClick={() => router.push('/tasks/calendar')}>Mở lịch công việc <ArrowRight size={15} /></button>
        </CardContent></Card>}
      {canReadTasks && <Card className="dashboard-panel dashboard-upcoming-panel"><CardHeader><div className="dashboard-panel-title"><span><CalendarDays size={19} /></span><div><CardTitle>Công việc cần làm trong 7 ngày tới</CardTitle><p>Hiển thị tối đa 5 công việc gần đến hạn nhất, theo phạm vi được giao</p></div></div></CardHeader><CardContent>
        {loading ? <div className="dashboard-task-skeleton" /> : upcomingTaskGroups.length ? <div className="dashboard-task-list">{upcomingTaskGroups.map((group) => {
          const dueTimes = group.entries.map((task) => task.dueAt).filter((value): value is string => Boolean(value));
          const earliestDue = dueTimes.sort((left, right) => left.localeCompare(right))[0];
          const earliestTask = [...group.entries].sort((left, right) => (left.dueAt ?? '').localeCompare(right.dueAt ?? ''))[0];
          const assignees = [...new Set(group.entries.map((task) => task.assignee))];
          const plans = [...new Set(group.entries.map((task) => task.planName))];
          return <article className="dashboard-task-group" key={group.title.toLocaleLowerCase('vi-VN')}>
            <div className="dashboard-task-group-details">
              <h3 title={group.title}>{group.title}</h3>
              <p className="dashboard-task-meta"><UsersRound size={14} /><span>{assignees.join(', ')}</span></p>
              <p className="dashboard-task-meta"><BriefcaseBusiness size={14} /><span title={plans.join(', ')}>{plans.join(', ')}</span></p>
            </div>
            <div className="dashboard-task-group-due">
              <span className="dashboard-task-group-time"><Clock3 size={15} aria-hidden="true" /><span>{earliestDue ? new Intl.DateTimeFormat('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(earliestDue)) : 'Chưa hạn'}</span></span>
              {canSubmitTasks && <button type="button" className="dashboard-task-result-link" onClick={() => router.push(`/tasks?taskId=${encodeURIComponent(earliestTask.id)}`)}>Gửi kết quả</button>}
            </div>
          </article>;
        })}</div> : <div className="dashboard-empty"><CalendarDays size={28} /><p>Không có công việc cần làm trong 7 ngày tới.</p></div>}
        <button className="dashboard-link" onClick={() => router.push('/tasks/calendar')}>Mở lịch công việc <ArrowRight size={15} /></button>
      </CardContent></Card>}
      </div>
      <div className="dashboard-bottom-grid">
      {canReadCustomers && <Card className="dashboard-panel dashboard-status-panel"><CardHeader><div className="dashboard-panel-title"><span><Activity size={19} /></span><div><CardTitle>Hồ sơ theo trạng thái</CardTitle><p>Phân bố khách hàng trong phạm vi được giao</p></div></div></CardHeader><CardContent>{loading ? <div className="dashboard-chart-placeholder" /> : data && <StatusChart statuses={data.customerStatuses} />}</CardContent></Card>}
      {canReadLoanRequests && <Card className="dashboard-panel dashboard-recent-loans"><CardHeader><div className="dashboard-panel-title"><span><ClipboardList size={19} /></span><div><CardTitle>Yêu cầu vay gần nhất</CardTitle><p>5 yêu cầu được tạo gần đây trong phạm vi được giao</p></div></div></CardHeader><CardContent>
        {loading ? <div className="dashboard-task-skeleton" /> : data?.recentLoanRequests.length ? <div className="dashboard-recent-loan-list">{data.recentLoanRequests.map((item) => <article className="dashboard-recent-loan-row" key={item.id}><div className="dashboard-recent-loan-main"><strong>{item.customerName || 'Chưa gắn khách hàng'}</strong><span>{item.productName || item.topic}</span><small>{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(item.createdAt))} · {item.branchName}</small></div><div className="dashboard-recent-loan-side"><strong>{item.requestedAmount ? `${Number(item.requestedAmount).toLocaleString('vi-VN')} ₫` : 'Chưa có số tiền'}</strong><span>{item.status === 'OPEN' ? 'Đang mở' : item.status === 'CLOSED' ? 'Đã đóng' : 'Đã hủy'}</span></div><button type="button" className="dashboard-task-result-link" onClick={() => setSelectedLoanRequest(item)}>Xem chi tiết</button></article>)}</div> : <div className="dashboard-empty"><ClipboardList size={28} /><p>Chưa có yêu cầu vay.</p></div>}
        {data?.recentLoanRequests.length ? <button type="button" className="dashboard-link" onClick={() => router.push('/loan-requests')}>Mở danh sách yêu cầu vay <ArrowRight size={15} /></button> : null}
      </CardContent></Card>}
      </div>
      <Dialog open={selectedLoanRequest !== null} onOpenChange={(open) => { if (!open) setSelectedLoanRequest(null); }}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>Chi tiết yêu cầu vay</DialogTitle><DialogDescription>Thông tin yêu cầu và khách hàng.</DialogDescription></DialogHeader>
          {selectedLoanRequest && <dl className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">{[
            ['Khách hàng', selectedLoanRequest.customerName], ['Nội dung yêu cầu', selectedLoanRequest.productName || selectedLoanRequest.topic],
            ['Trạng thái', selectedLoanRequest.status === 'OPEN' ? 'Đang mở' : selectedLoanRequest.status === 'CLOSED' ? 'Đã đóng' : 'Đã hủy'],
            ['Số tiền đề nghị', selectedLoanRequest.requestedAmount ? `${Number(selectedLoanRequest.requestedAmount).toLocaleString('vi-VN')} ₫` : 'Chưa có'],
            ['Kỳ hạn', selectedLoanRequest.requestedTermMonths ? `${selectedLoanRequest.requestedTermMonths} tháng` : 'Chưa có'],
            ['Nguồn', selectedLoanRequest.source === 'CUSTOMER' ? 'Khách hàng gửi' : 'Nhân viên ghi nhận'],
            ['Chi nhánh', selectedLoanRequest.branchName], ['Ngày tạo', new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(selectedLoanRequest.createdAt))],
          ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{value}</dd></div>)}<div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Ghi chú</dt><dd className="mt-1 whitespace-pre-wrap text-sm">{selectedLoanRequest.notes || 'Không có ghi chú'}</dd></div></dl>}
        </DialogContent>
      </Dialog>
      <Dialog open={taskListType !== null} onOpenChange={(open) => { if (!open) setTaskListType(null); }}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{taskListType === 'overdue' ? 'Task quá hạn' : 'Task đang thực hiện'}</DialogTitle><DialogDescription>{taskListType === 'overdue' ? 'Danh sách task chưa hoàn thành và đã quá hạn.' : 'Danh sách task có người được giao đang thực hiện.'}</DialogDescription></DialogHeader>
          <div className="grid gap-2">{(taskListType === 'overdue' ? data?.taskStats.overdueTasks : data?.taskStats.inProgressTasks)?.map((task) => <button key={task.id} type="button" className="rounded-lg border p-3 text-left hover:bg-muted" onClick={() => { setTaskListType(null); router.push(`/tasks?taskId=${encodeURIComponent(task.id)}`); }}><strong className="block">{task.title}</strong><span className="text-muted-foreground">{task.planName} · {task.assignees.join(', ') || 'Chưa có người thực hiện'} · {task.dueAt ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(task.dueAt)) : 'Chưa đặt hạn'}</span></button>)}{!(taskListType === 'overdue' ? data?.taskStats.overdueTasks : data?.taskStats.inProgressTasks)?.length && <p className="py-4 text-center text-muted-foreground">Không có task.</p>}</div>
        </DialogContent>
      </Dialog>
      {!loading && data && !data.available.customers && !data.available.contracts && !data.available.loanRequests && !data.available.tasks && <p className="dashboard-no-scope">Tài khoản hiện chưa có phạm vi dữ liệu cho Dashboard.</p>}
    </div>
  </WorkspaceLayout>;
}

