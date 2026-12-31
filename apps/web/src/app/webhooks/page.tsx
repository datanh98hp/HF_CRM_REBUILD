import { WorkspaceLayout } from '@/components/workspace-layout';
import { WebhooksPage } from '@/components/webhooks-page';

export default function Page() {
  return <WorkspaceLayout activeSection="webhooks" requiredPermission={['webhooks.read', 'roles.manage']}><WebhooksPage /></WorkspaceLayout>;
}
