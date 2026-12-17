import type { Metadata } from 'next';
import './styles.css';
import { Geist } from 'next/font/google';
import { cn } from '@/lib/utils';
import { CrmSessionProvider } from '@/components/crm-session';
import { QueryProvider } from '@/components/query-provider';

const geist = Geist({ subsets: ['latin', 'latin-ext'], variable: '--font-geist' });

export const metadata: Metadata = {
  title: 'Finance CRM',
  description: 'CRM nội bộ cho đội ngũ tư vấn tài chính',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={cn('font-sans', geist.variable)}>
      <body><QueryProvider><CrmSessionProvider>{children}</CrmSessionProvider></QueryProvider></body>
    </html>
  );
}
