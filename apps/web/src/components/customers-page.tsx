'use client';

import Link from 'next/link';
import { FileSpreadsheet } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { buttonVariants } from '@/components/ui/button';
import { CustomerWorkspace } from '@/components/customer-workspace';
import { WorkspaceLayout } from '@/components/workspace-layout';
import { request } from '@/lib/crm-api';
import { useCrmSession } from '@/components/crm-session';

export function CustomersPage() {
  const { session, staff, can } = useCrmSession();
  const searchParams = useSearchParams();
  const targetCustomerId = searchParams.get('customerId');
  if (!session) return <main className="loading-screen"><span className="spinner" aria-hidden="true" /><p>Đang tải dữ liệu khách hàng…</p></main>;

  return (
    <WorkspaceLayout activeSection="customers" requiredPermission="customers.read">
      {(can('customers.import', 'BRANCH') || can('customers.import', 'ALL')) && (
        <div className="mb-4 flex justify-end">
          <Link
            href="/customers/import"
            className={buttonVariants({ variant: 'outline', className: 'h-10 min-h-10 w-full rounded-xl px-4 sm:w-auto' })}
          >
            <FileSpreadsheet aria-hidden="true" />
            Nhập khách hàng
          </Link>
        </div>
      )}
      <CustomerWorkspace
        accessToken={session.accessToken}
        request={request}
        targetCustomerId={targetCustomerId}
        canManageCustomers={can('customers.manage')}
        canDeleteCustomers={Boolean(staff?.roles.some((role) =>
          ['ADMIN', 'OPERATOR'].includes(role.key.toUpperCase())
            && (role.scope?.global === true || role.scope?.branch === undefined),
        ))}
        canChangeCustomerBranch={Boolean(staff?.permissions.some((item) => item.key === 'customers.manage' && item.scopes.includes('ALL')))}
        canAssignCustomers={can('customers.assign')}
        canReviewDuplicates={can('customers.duplicates.review')}
        canReadUsers={can('users.read')}
        canReadBranches={can('branches.read')}
        canViewCustomerBranch={Boolean(staff?.roles.some((role) => role.key === 'ADMIN' || role.key === 'OPERATOR'))}
        canManageRequests={can('loan-requests.manage')}
        canManageContracts={can('loan-contracts.manage')}
        canManageContractDocuments={Boolean(
          staff?.roles.some((role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global),
        )}
        canReviewContracts={can('loan-contracts.review')}
        canReadLoanProducts={can('loan-products.read') || can('loan-products.manage')}
      />
    </WorkspaceLayout>
  );
}
