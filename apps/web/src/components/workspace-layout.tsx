'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { useCrmSession } from '@/components/crm-session';
import type { PermissionScope } from '@/components/crm-session';

type Section = 'dashboard' | 'customers' | 'customer-import' | 'customer-statuses' | 'products' | 'contracts' | 'loan-requests' | 'users' | 'branches' | 'roles' | 'audit' | 'webhooks' | 'plans' | 'catalog' | 'tasks' | 'task-calendar' | 'report-customers' | 'report-plans' | 'report-tasks' | 'report-summary' | 'report-loans' | null;
const sectionPaths: Record<Exclude<Section, null>, string> = {
  customers: '/customers',
  dashboard: '/dashboard',
  'customer-import': '/customers/import',
  'customer-statuses': '/customers/statuses',
  products: '/loan-products',
  contracts: '/loan-contracts',
  'loan-requests': '/loan-requests',
  users: '/staff',
  branches: '/branches',
  roles: '/roles',
  audit: '/audit',
  webhooks: '/webhooks',
  plans: '/plans',
  catalog: '/plans/catalog',
  tasks: '/tasks',
  'task-calendar': '/tasks/calendar',
  'report-customers': '/reports/customers',
  'report-plans': '/reports/plans',
  'report-tasks': '/reports/tasks',
  'report-summary': '/reports/summary',
  'report-loans': '/reports/loans',
};

export function WorkspaceLayout({
  activeSection,
  requiredPermission,
  requiredPermissionScope,
  requiredPermissionScopes,
  requiredRole,
  children,
}: {
  activeSection: Section;
  requiredPermission?: string | string[];
  requiredPermissionScope?: PermissionScope;
  requiredPermissionScopes?: PermissionScope[];
  requiredRole?: string | string[];
  children: ReactNode;
}) {
  const router = useRouter();
  const { session, staff, loading, busy, can, logout, setError, setNotice } = useCrmSession();
  const hasRequiredRole = !requiredRole || Boolean(staff?.roles.some(
    (role) => (Array.isArray(requiredRole) ? requiredRole.includes(role.key) : role.key === requiredRole)
      && role.scope.global,
  ));
  const permissions = requiredPermission
    ? Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission]
    : [];
  const scopes = requiredPermissionScopes ?? [requiredPermissionScope];
  const allowed = hasRequiredRole && (!requiredPermission || permissions.some((permission) =>
    scopes.some((scope) => can(permission, scope)),
  ));

  useEffect(() => {
    if (loading || !session || !staff || allowed) return;
    router.replace('/profile');
  }, [allowed, loading, router, session, staff]);

  if (loading || !session || !staff || !allowed) {
    return (
      <main className="loading-screen">
        <span className="spinner" aria-hidden="true" />
        <p>{loading ? 'Đang khôi phục phiên làm việc…' : 'Đang kiểm tra quyền truy cập…'}</p>
      </main>
    );
  }

  return (
    <AppShell
      activeSection={activeSection}
      canAccessDashboard={can('customers.read') || can('loan-contracts.read') || can('tasks.read')}
      displayName={staff.displayName}
      username={staff.username}
      canReadUsers={can('users.read')}
      canReadBranches={can('branches.read')}
      canReadRoles={can('roles.read', 'ALL')}
      canReadAudit={can('audit.read')}
      canReadWebhooks={can('webhooks.read') || can('roles.manage')}
      canReadCustomers={can('customers.read')}
      canImportCustomers={can('customers.import', 'BRANCH') || can('customers.import', 'ALL')}
      canManageCustomerStatuses={Boolean(
        can('customer-statuses.manage')
        && staff?.roles.some((role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global),
      )}
      canAccessPlans={can('plans.read')}
      canReadPlanCatalog={can('plans.read')}
      canReadTasks={can('tasks.read')}
      canAccessProducts={can('loan-products.read')}
      canAccessContracts={can('loan-contracts.read')}
      canReadLoanRequests={can('loan-requests.read')}
      canReadReports={can('reports.read')}
      busy={busy}
      onNavigate={(section) => {
        setError('');
        setNotice('');
        router.push(section ? sectionPaths[section] : '/profile');
      }}
      onLogout={() => { void logout(); }}
    >
      {children}
    </AppShell>
  );
}
