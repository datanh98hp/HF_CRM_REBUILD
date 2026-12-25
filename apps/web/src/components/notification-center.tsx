'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bell, Check, CheckCheck, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCrmSession } from '@/components/crm-session';
import { apiUrl, request, SESSION_EXPIRED_EVENT } from '@/lib/crm-api';
import { useApiMutationVersion } from '@/hooks/use-api-mutation-version';

type NotificationItem = {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  branchId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
};

function notificationTarget(item: NotificationItem) {
  const targetId = item.targetId ? encodeURIComponent(item.targetId) : null;
  if (!targetId) {
    if (item.targetType === 'customer-import-batch') {
      return { href: '/customers/import', label: 'Mở nhập khách hàng' };
    }
    if (item.targetType === 'plan-metric-catalog') {
      return { href: '/plans/catalog', label: 'Mở danh mục kế hoạch' };
    }
    if (item.targetType === 'customer_status' || item.targetType === 'customer_status_workflow') {
      return { href: '/customers/statuses', label: 'Mở trạng thái khách hàng' };
    }
    return null;
  }
  if (item.targetType === 'customer') {
    return { href: `/customers?customerId=${targetId}`, label: 'Mở khách hàng' };
  }
  if (item.targetType === 'loan_contract') {
    return { href: `/loan-contracts?contractId=${targetId}`, label: 'Mở hợp đồng' };
  }
  if (item.targetType === 'plan') {
    return { href: `/plans?planId=${targetId}`, label: 'Mở kế hoạch' };
  }
  if (item.targetType === 'task' || item.targetType === 'task-result' || item.targetType === 'task-evidence-file') {
    return { href: `/tasks?taskId=${targetId}`, label: 'Mở công việc' };
  }
  if (item.targetType === 'branch') {
    return { href: `/branches?branchId=${targetId}`, label: 'Mở chi nhánh' };
  }
  if (item.targetType === 'user') {
    return { href: `/staff?userId=${targetId}`, label: 'Mở nhân viên' };
  }
  if (item.targetType === 'role') {
    return { href: `/roles?roleId=${targetId}`, label: 'Mở phân quyền' };
  }
  if (item.targetType === 'loan_product') {
    return { href: `/loan-products?productId=${targetId}`, label: 'Mở sản phẩm vay' };
  }
  if (item.targetType === 'customer-import-batch') {
    return { href: `/customers/import?batchId=${targetId}`, label: 'Mở lô nhập khách hàng' };
  }
  if (item.targetType === 'plan-metric-catalog') {
    return { href: `/plans/catalog?metricId=${targetId}`, label: 'Mở danh mục kế hoạch' };
  }
  if (item.targetType === 'customer_status' || item.targetType === 'customer_status_workflow') {
    return { href: `/customers/statuses?statusId=${targetId}`, label: 'Mở trạng thái khách hàng' };
  }
  return null;
}

export function NotificationCenter() {
  const { session } = useCrmSession();
  const apiMutationVersion = useApiMutationVersion();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [listLoaded, setListLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [markingReadIds, setMarkingReadIds] = useState<Set<string>>(new Set());
  const seenEventIds = useRef(new Set<string>());
  const streamController = useRef<AbortController | null>(null);
  const notificationCenterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !notificationCenterRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [open]);

  useEffect(() => {
    if (!session) {
      setItems([]);
      setUnreadCount(0);
      setListLoaded(false);
      seenEventIds.current.clear();
      return;
    }
    let active = true;
    setListLoaded(false);
    void request<{ items: NotificationItem[]; unreadCount: number; setting: { enabled: boolean } }>('/notifications', {}, session.accessToken)
      .then((value) => {
        if (!active) return;
        seenEventIds.current = new Set(value.items.map((item) => item.id));
        setItems(value.items);
        setUnreadCount(value.unreadCount);
        setEnabled(value.setting.enabled);
      })
      .catch(() => {
        if (active) setErrorMessage('Không thể tải danh sách thông báo.');
      })
      .finally(() => {
        if (active) setListLoaded(true);
      });
    return () => { active = false; };
  }, [apiMutationVersion, session]);

  useEffect(() => {
    if (!session || !enabled || !listLoaded) {
      streamController.current?.abort();
      streamController.current = null;
      return;
    }

    const controller = new AbortController();
    streamController.current = controller;
    let retryTimer: number | undefined;
    let retryDelay = 1_000;
    let accessToken = session.accessToken;
    const waitToRetry = () => new Promise<void>((resolve) => {
      const onAbort = () => {
        if (retryTimer !== undefined) window.clearTimeout(retryTimer);
        resolve();
      };
      retryTimer = window.setTimeout(() => {
        controller.signal.removeEventListener('abort', onAbort);
        resolve();
      }, retryDelay);
      controller.signal.addEventListener('abort', onAbort, { once: true });
      retryDelay = Math.min(retryDelay * 2, 30_000);
    });
    const connect = async () => {
      while (!controller.signal.aborted) {
        try {
          const response = await fetch(apiUrl('/notifications/stream'), {
            headers: { Authorization: `Bearer ${accessToken}` },
            credentials: 'include',
            signal: controller.signal,
          });
          if (response.status === 401) {
            try {
              const refreshed = await request<{ accessToken: string }>('/auth/refresh', { method: 'POST' });
              accessToken = refreshed.accessToken;
              continue;
            } catch {
              window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
              setErrorMessage('Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.');
              await waitToRetry();
              continue;
            }
          }
          if (!response.ok || !response.body) {
            throw new Error('Không thể kết nối luồng thông báo.');
          }
          setErrorMessage('');
          retryDelay = 1_000;
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!controller.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let separator = buffer.indexOf('\n\n');
            while (separator >= 0) {
              const chunk = buffer.slice(0, separator);
              buffer = buffer.slice(separator + 2);
              const dataLine = chunk.split('\n').find((line) => line.startsWith('data:'));
              if (dataLine) {
                try {
                  const event = JSON.parse(dataLine.slice(5).trim()) as NotificationItem;
                  if (!seenEventIds.current.has(event.id)) {
                    seenEventIds.current.add(event.id);
                    if (!event.readAt) {
                      setItems((current) => [event, ...current]
                        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
                        .slice(0, 10));
                      setUnreadCount((current) => current + 1);
                    }
                    if ('Notification' in window && Notification.permission === 'granted') {
                      new Notification(event.title, { body: event.body, tag: event.id });
                    }
                  }
                } catch {
                  // Ignore malformed stream events.
                }
              }
              separator = buffer.indexOf('\n\n');
            }
          }
          if (!controller.signal.aborted) throw new Error('Luồng thông báo đã ngắt kết nối.');
        } catch {
          if (controller.signal.aborted) return;
          setErrorMessage('Mất kết nối thông báo, đang thử kết nối lại.');
          await waitToRetry();
        }
      }
    };
    void connect();
    return () => {
      controller.abort();
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [enabled, listLoaded, session]);

  async function markAllRead() {
    if (!session) return;
    try {
      await request('/notifications/read-all', { method: 'POST' }, session.accessToken);
      setUnreadCount(0);
      setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
    } catch {
      setErrorMessage('Không thể đánh dấu thông báo đã đọc.');
    }
  }

  async function markOneRead(item: NotificationItem) {
    if (!session || item.readAt || markingReadIds.has(item.id)) return;
    setMarkingReadIds((current) => new Set(current).add(item.id));
    try {
      await request(`/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' }, session.accessToken);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setUnreadCount((current) => Math.max(0, current - 1));
      setErrorMessage('');
    } catch {
      setErrorMessage('Không thể đánh dấu thông báo đã đọc.');
    } finally {
      setMarkingReadIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  }

  async function toggleEnabled() {
    if (!session) return;
    const next = !enabled;
    if (next && 'Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
    setEnabled(next);
    try {
      const value = await request<{ enabled: boolean }>('/notifications/setting', {
        method: 'PUT',
        body: JSON.stringify({ enabled: next }),
      }, session.accessToken);
      setEnabled(value.enabled);
      setErrorMessage('');
    } catch {
      setEnabled(!next);
      setErrorMessage('Không thể cập nhật cài đặt thông báo.');
    }
  }

  function formatTime(value: string) {
    return new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(value));
  }

  const visibleItems = items
    .filter((item) => !item.readAt)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 10);

  return (
    <div className="notification-center" ref={notificationCenterRef}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="notification-button"
        aria-label={unreadCount ? `Thông báo, ${unreadCount} chưa đọc` : 'Thông báo'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell aria-hidden="true" />
        {unreadCount > 0 && <span className="notification-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </Button>
      {open && (
        <section className="notification-panel" aria-label="Thông báo">
          <header>
            <strong>Thông báo</strong>
            <button type="button" className="notification-mark-all" onClick={() => void markAllRead()} disabled={unreadCount === 0}>
              <CheckCheck aria-hidden="true" /> Đã đọc
            </button>
          </header>
          <label className="notification-setting">
            <span><Settings aria-hidden="true" /> Nhận thông báo thao tác</span>
            <input type="checkbox" checked={enabled} onChange={() => void toggleEnabled()} />
          </label>
          {errorMessage ? <p className="notification-error" role="status">{errorMessage}</p> : null}
          <div className="notification-list">
            {visibleItems.length ? visibleItems.map((item) => {
              const target = notificationTarget(item);
              return (
                <article className={!item.readAt ? 'unread' : ''} key={item.id}>
                  <div className="notification-item-row">
                    {target ? (
                    <Link
                      className="notification-item-link"
                      href={target.href}
                      aria-label={`${target.label}: ${item.targetId}`}
                      onClick={() => {
                        setOpen(false);
                        void markOneRead(item);
                      }}
                    >
                      <strong>{item.title}</strong>
                      <p>{item.body}</p>
                      <time dateTime={item.createdAt}>{formatTime(item.createdAt)}</time>
                      <span className="notification-item-target">
                        {target.label}<ArrowUpRight aria-hidden="true" />
                      </span>
                    </Link>
                    ) : (
                      <div className="notification-item-copy">
                        <strong>{item.title}</strong>
                        <p>{item.body}</p>
                        <time dateTime={item.createdAt}>{formatTime(item.createdAt)}</time>
                      </div>
                    )}
                    {!item.readAt && (
                      <button
                        type="button"
                        className="notification-mark-one"
                        aria-label={`Đánh dấu đã đọc: ${item.title}`}
                        title="Đánh dấu đã đọc"
                        disabled={markingReadIds.has(item.id)}
                        onClick={() => void markOneRead(item)}
                      >
                        <Check aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            }) : <p className="notification-empty">Không có thông báo chưa đọc.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
