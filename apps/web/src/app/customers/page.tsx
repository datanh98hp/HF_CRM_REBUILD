import { Suspense } from 'react';
import { CustomersPage as CustomersRoute } from '@/components/customers-page';

export default function CustomersPage() {
  return (
    <Suspense fallback={<main className="loading-screen"><span className="spinner" aria-hidden="true" /><p>Đang tải dữ liệu khách hàng…</p></main>}>
      <CustomersRoute />
    </Suspense>
  );
}
