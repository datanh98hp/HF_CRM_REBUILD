'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { useCrmSession } from '@/components/crm-session';

type Section = 'customers' | 'customer-import' | 'customer-statuses' | 'products' | 'contracts' | 'users' | 'branches' | 'roles' | 'audit' | 'plans' | 'catalog' | 'tasks' | 'task-calendar' | 'report-customers' | 'report-plans' | 'report-summary' | 'report-loans' | null;
const sectionPaths: Record<Exclude<Section, null>, string> = {
  customers: '/customers',
  'customer-import': '/customers/import',
  'customer-statuses': '/customers/statuses',
  products: '/loan-products',
  contracts: '/loan-contracts',
  users: '/staff',
  branches: '/branches',
  roles: '/roles',
  audit: '/audit',
  plans: '/plans',
  catalog: '/plans/catalog',
  tasks: '/tasks',
  'task-calendar': '/tasks/calendar',
  'report-customers': '/reports/customers',
  'report-plans': '/reports/plans',
  'report-summary': '/reports/summary',
  'report-loans': '/reports/loans',
};

export function WorkspaceLayout({
  activeSection,
  requiredPermission,
  requiredRole,
  children,
}: {
  activeSection: Section;
  requiredPermission?: string | string[];
  requiredRole?: string | string[];
  children: ReactNode;
}) {
  const router = useRouter();
  const { session, staff, loading, busy, can, logout, setError, setNotice } = useCrmSession();
  const hasRequiredRole = !requiredRole || Boolean(staff?.roles.some(
    (role) => (Array.isArray(requiredRole) ? requiredRole.includes(role.key) : role.key === requiredRole)
      && role.scope.global,
  ));
  const allowed = hasRequiredRole && (!requiredPermission || (
    Array.isArray(requiredPermission)
      ? requiredPermission.some((permission) => can(permission))
      : can(requiredPermission)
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
      displayName={staff.displayName}
      username={staff.username}
      canReadUsers={can('users.read') || can('users.manage')}
      canReadBranches={can('branches.read') || can('branches.manage')}
      canReadRoles={can('roles.read') || can('roles.manage')}
      canReadAudit={can('audit.read')}
      canReadCustomers={can('customers.read')}
      canImportCustomers={can('customers.import')}
      canManageCustomerStatuses={Boolean(
        can('customer-statuses.manage')
        && staff?.roles.some((role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global),
      )}
      canAccessPlans={can('plans.read') || can('plans.manage') || can('plans.approve')}
      canReadPlanCatalog={can('plans.catalog.manage')}
      canReadTasks={
        can('tasks.read')
        || can('tasks.manage')
        || can('tasks.submit')
        || can('tasks.verify')
      }
      canAccessProducts={
        can('loan-products.read')
        || can('loan-products.manage')
        || can('loan-products.publish')
        || can('loan-products.formula.manage')
      }
      canAccessContracts={
        can('loan-contracts.read')
        || can('loan-contracts.manage')
        || can('loan-contracts.review')
        || can('loan-contracts.status.manage')
        || can('loan-contracts.ingest')
      }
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
