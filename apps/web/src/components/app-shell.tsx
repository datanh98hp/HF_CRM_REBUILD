'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  Building2,
  CalendarDays,
  LayoutDashboard,
  ChartNoAxesColumn,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  GitBranch,
  ScrollText,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PackageSearch,
  ShieldCheck,
  Tags,
  UserRound,
  UsersRound,
  Webhook,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { NotificationCenter } from '@/components/notification-center';

type AccessSection = 'dashboard' | 'customers' | 'customer-import' | 'customer-statuses' | 'products' | 'contracts' | 'loan-requests' | 'users' | 'branches' | 'roles' | 'audit' | 'webhooks' | 'plans' | 'catalog' | 'tasks' | 'task-calendar' | 'report-customers' | 'report-plans' | 'report-tasks' | 'report-summary' | 'report-loans' | null;
type ShellProps = {
  children: ReactNode;
  activeSection: AccessSection;
  canAccessDashboard: boolean;
  displayName: string;
  username: string;
  canReadUsers: boolean;
  canReadBranches: boolean;
  canReadRoles: boolean;
  canReadAudit: boolean;
  canReadWebhooks: boolean;
  canReadCustomers: boolean;
  canImportCustomers: boolean;
  canManageCustomerStatuses: boolean;
  canAccessPlans: boolean;
  canReadPlanCatalog: boolean;
  canReadTasks: boolean;
  canAccessProducts: boolean;
  canAccessContracts: boolean;
  canReadLoanRequests: boolean;
  canReadReports: boolean;
  busy: boolean;
  onNavigate: (section: AccessSection) => void;
  onLogout: () => void;
};

type NavItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  section?: AccessSection;
  disabled?: boolean;
};

const SIDEBAR_STORAGE_KEY = 'finance-crm.sidebar-expanded';

function initials(displayName: string) {
  return displayName.trim().slice(0, 1).toLocaleUpperCase('vi-VN') || 'N';
}

export function AppShell({
  children,
  activeSection,
  canAccessDashboard,
  displayName,
  username,
  canReadUsers,
  canReadBranches,
  canReadRoles,
  canReadAudit,
  canReadWebhooks,
  canReadCustomers,
  canImportCustomers,
  canManageCustomerStatuses,
  canAccessPlans,
  canReadPlanCatalog,
  canReadTasks,
  canAccessProducts,
  canAccessContracts,
  canReadLoanRequests,
  canReadReports,
  busy,
  onNavigate,
  onLogout,
}: ShellProps) {
  const [expanded, setExpanded] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<string[]>([]);

  useEffect(() => {
    const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored !== null) setExpanded(stored === 'true');
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  function toggleExpanded() {
    setExpanded((current) => {
      const next = !current;
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      return next;
    });
  }

  function navigate(section: AccessSection) {
    onNavigate(section);
    setMobileOpen(false);
  }

  const allGroups: { label: string; icon?: LucideIcon; items: NavItem[]; direct?: boolean }[] = [
    { label: 'Tổng quan', icon: LayoutDashboard, direct: true, items: canAccessDashboard ? [{ key: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard, section: 'dashboard' }] : [] },
    {
      label: 'Khách hàng & tư vấn',
      items: [
        ...(canReadCustomers ? [{ key: 'customers', label: 'Khách hàng', icon: UsersRound, section: 'customers' as const }] : []),
        ...(canImportCustomers ? [{ key: 'customer-import', label: 'Nhập khách hàng', icon: FileSpreadsheet, section: 'customer-import' as const }] : []),
      ],
    },
    {
      label: 'Sản phẩm & khoản vay',
      items: [
        ...(canAccessProducts ? [{ key: 'products', label: 'Sản phẩm vay', icon: PackageSearch, section: 'products' as const }] : []),
        ...(canAccessContracts ? [{ key: 'contracts', label: 'Quản lý Hợp đồng', icon: FileCheck2, section: 'contracts' as const }] : []),
        ...(canReadLoanRequests ? [{ key: 'loan-requests', label: 'Yêu cầu vay', icon: ClipboardList, section: 'loan-requests' as const }] : []),
      ],
    },
    {
      label: 'Công việc & KPI',
      items: [
        ...(canReadTasks ? [{ key: 'tasks', label: 'Công việc', icon: CheckSquare, section: 'tasks' as const }] : []),
        ...(canReadTasks ? [{ key: 'task-calendar', label: 'Lịch công việc', icon: CalendarDays, section: 'task-calendar' as const }] : []),
        ...(canAccessPlans ? [{ key: 'plans', label: 'Kế hoạch', icon: ChartNoAxesColumn, section: 'plans' as const }] : []),
        ...(canReadPlanCatalog ? [{ key: 'catalog', label: 'Danh mục KPI', icon: Tags, section: 'catalog' as const }] : []),
      ],
    },
    {
      label: 'Báo cáo',
      icon: ChartNoAxesColumn,
      items: canReadReports ? [
        { key: 'report-customers', label: 'Khách hàng', icon: UsersRound, section: 'report-customers' },
        { key: 'report-plans', label: 'Kế hoạch', icon: ChartNoAxesColumn, section: 'report-plans' },
        { key: 'report-tasks', label: 'Công việc', icon: CheckSquare, section: 'report-tasks' },
        { key: 'report-summary', label: 'Báo cáo tổng hợp', icon: ChartNoAxesColumn, section: 'report-summary' },
        { key: 'report-loans', label: 'Hợp đồng vay & sản phẩm vay', icon: FileCheck2, section: 'report-loans' },
      ] : [],
    },
    {
      label: 'Quản trị hệ thống',
      items: [
        ...(canReadUsers ? [{ key: 'users', label: 'Nhân viên', icon: UsersRound, section: 'users' as const }] : []),
        ...(canReadBranches ? [{ key: 'branches', label: 'Chi nhánh', icon: Building2, section: 'branches' as const }] : []),
        ...(canReadRoles ? [{ key: 'roles', label: 'Vai trò & quyền', icon: ShieldCheck, section: 'roles' as const }] : []),
        ...(canReadAudit ? [{ key: 'audit', label: 'Nhật ký hệ thống', icon: ScrollText, section: 'audit' as const }] : []),
        ...(canReadWebhooks ? [{ key: 'webhooks', label: 'Webhook', icon: Webhook, section: 'webhooks' as const }] : []),
        ...(canManageCustomerStatuses ? [{ key: 'customer-statuses', label: 'Quản lý trạng thái khách hàng', icon: GitBranch, section: 'customer-statuses' as const }] : []),
      ],
    },
    { label: 'Tài khoản', items: [{ key: 'profile', label: 'Hồ sơ của tôi', icon: UserRound, section: null }] },
  ];
  const groups = allGroups.filter((group) => group.items.length > 0);

  useEffect(() => {
    const activeGroup = groups.find((group) => group.items.some((item) => item.section === activeSection))?.label;
    if (activeGroup) setOpenGroups((current) => current.includes(activeGroup) ? current : [...current, activeGroup]);
  }, [activeSection]);

  const currentLabel = activeSection === 'dashboard'
    ? 'Dashboard'
    : activeSection === 'customers'
    ? 'Khách hàng'
    : activeSection === 'products'
      ? 'Sản phẩm vay'
    : activeSection === 'customer-import'
      ? 'Nhập khách hàng'
    : activeSection === 'customer-statuses'
      ? 'Quản lý trạng thái khách hàng'
    : activeSection === 'contracts'
      ? 'Quản lý Hợp đồng'
    : activeSection === 'loan-requests'
      ? 'Yêu cầu vay'
    : activeSection === 'users'
      ? 'Nhân viên'
      : activeSection === 'branches'
        ? 'Chi nhánh'
        : activeSection === 'roles'
          ? 'Vai trò & quyền'
          : activeSection === 'audit'
            ? 'Nhật ký hệ thống'
          : activeSection === 'webhooks'
            ? 'Webhook đầu vào'
          : activeSection === 'plans'
            ? 'Kế hoạch'
          : activeSection === 'catalog'
            ? 'Danh mục KPI'
          : activeSection === 'tasks'
            ? 'Công việc'
            : activeSection === 'task-calendar'
              ? 'Lịch công việc'
            : activeSection === 'report-customers'
              ? 'Báo cáo · Khách hàng'
              : activeSection === 'report-plans'
                ? 'Báo cáo · Kế hoạch'
                : activeSection === 'report-tasks'
                  ? 'Báo cáo · Công việc'
                : activeSection === 'report-summary'
                  ? 'Báo cáo tổng hợp'
                  : activeSection === 'report-loans'
                    ? 'Hợp đồng vay & sản phẩm vay'
          : 'Tài khoản của tôi';

  function renderSidebar(mobile = false) {
    return (
      <aside
        className={cn('crm-sidebar', expanded && 'is-expanded', mobile && 'is-mobile')}
        aria-label="Điều hướng chính"
      >
        <div className="crm-sidebar-brand">
          <span className="crm-brand-mark" aria-hidden="true">F</span>
          <span className="crm-brand-name">Finance CRM</span>
          {!mobile && (
            <Button
              className="crm-sidebar-toggle hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              variant="ghost"
              size="icon-sm"
              type="button"
              aria-label={expanded ? 'Thu gọn thanh điều hướng' : 'Mở rộng thanh điều hướng'}
              aria-pressed={expanded}
              onClick={toggleExpanded}
            >
              {expanded ? <PanelLeftClose /> : <PanelLeftOpen />}
            </Button>
          )}
          {mobile && (
            <Button
              className="crm-sidebar-toggle"
              variant="ghost"
              size="icon-sm"
              type="button"
              aria-label="Đóng menu điều hướng"
              onClick={() => setMobileOpen(false)}
            >
              <X />
            </Button>
          )}
        </div>
        <nav className="crm-nav">
          {groups.map((group) => group.items.length > 0 && (
            <div className="crm-nav-group" key={group.label}>
              {group.direct ? (
                <Button
                  className={cn('crm-nav-item crm-nav-top-level', activeSection === group.items[0].section && 'is-active')}
                  variant="ghost"
                  type="button"
                  title={group.label}
                  aria-current={activeSection === group.items[0].section ? 'page' : undefined}
                  onClick={() => navigate(group.items[0].section ?? null)}
                >
                  {(() => { const GroupIcon = group.icon ?? group.items[0].icon; return <GroupIcon aria-hidden="true" />; })()}
                  <span className="crm-nav-label">{group.label}</span>
                </Button>
              ) : (
              <>
              <Button className="crm-nav-heading" variant="ghost" type="button" aria-expanded={openGroups.includes(group.label)} onClick={() => setOpenGroups((current) => current.includes(group.label) ? current.filter((label) => label !== group.label) : [...current, group.label])}>
                {(() => { const GroupIcon = group.icon ?? group.items[0].icon; return <GroupIcon className="crm-nav-group-icon" aria-hidden="true" />; })()}
                <span>{group.label}</span><ChevronDown className="crm-nav-group-chevron" aria-hidden="true" />
              </Button>
              {(openGroups.includes(group.label) || !expanded) && group.items.map((item) => {
                const isActive = item.section === null
                  ? activeSection === null
                  : item.section !== undefined
                    ? activeSection === item.section
                    : false;
                const itemClass = cn(
                  'crm-nav-item',
                  isActive && 'is-active',
                  item.disabled && 'is-unavailable',
                );
                const Icon = item.icon;
                if (item.disabled) {
                  return (
                    <div className={itemClass} key={item.key} title={`${item.label} · Chưa triển khai`} aria-disabled="true">
                      <Icon aria-hidden="true" />
                      <span className="crm-nav-label">{item.label}</span>
                      <span className="crm-coming-soon">Sau</span>
                    </div>
                  );
                }
                return (
                  <Button
                    className={itemClass}
                    key={item.key}
                    variant="ghost"
                    type="button"
                    title={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => navigate(item.section ?? null)}
                  >
                    <Icon aria-hidden="true" />
                    <span className="crm-nav-label">{item.label}</span>
                  </Button>
                );
              })}
              </>
              )}
            </div>
          ))}
        </nav>
        <div className="crm-sidebar-user">
          <span className="crm-avatar" aria-hidden="true">{initials(displayName)}</span>
          <span className="crm-user-copy">
            <strong>{displayName}</strong>
            <small>@{username}</small>
          </span>
        </div>
      </aside>
    );
  }

  return (
    <div className={cn('crm-workspace', expanded && 'is-expanded')}>
      <div className="crm-desktop-sidebar">{renderSidebar()}</div>
      {mobileOpen && (
        <>
          <button
            className="crm-drawer-backdrop"
            type="button"
            aria-label="Đóng menu điều hướng"
            onClick={() => setMobileOpen(false)}
          />
          <div className="crm-mobile-sidebar">{renderSidebar(true)}</div>
        </>
      )}
      <div className="crm-workspace-main">
        <header className="crm-topbar">
          <Button
            className="crm-menu-toggle hover:bg-primary hover:text-primary-foreground aria-expanded:hover:!bg-primary aria-expanded:hover:!text-primary-foreground"
            variant="ghost"
            size="icon"
            type="button"
            aria-label={mobileOpen ? 'Đóng điều hướng' : expanded ? 'Thu gọn thanh điều hướng' : 'Mở rộng thanh điều hướng'}
            aria-expanded={mobileOpen || expanded}
            onClick={() => {
              if (window.matchMedia('(max-width: 760px)').matches) setMobileOpen(true);
              else toggleExpanded();
            }}
          >
            <Menu aria-hidden="true" />
          </Button>
          <div className="crm-breadcrumb" aria-label="Vị trí hiện tại">
            <span>Finance CRM</span>
            <ChevronRight aria-hidden="true" />
            <strong>{currentLabel}</strong>
          </div>
          <div className="crm-topbar-actions">
            <NotificationCenter />
            <span className="crm-topbar-user">
              <span className="crm-avatar small" aria-hidden="true">{initials(displayName)}</span>
              <span>{displayName}</span>
            </span>
            <Button className="crm-logout" variant="outline" type="button" onClick={onLogout} disabled={busy}>
              <LogOut aria-hidden="true" />
              <span>Đăng xuất</span>
            </Button>
          </div>
        </header>
        <main className="crm-page-content">{children}</main>
      </div>
    </div>
  );
}
