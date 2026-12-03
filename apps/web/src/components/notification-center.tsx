'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bell, CheckCheck, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCrmSession } from '@/components/crm-session';
import { apiBaseUrl, request, SESSION_EXPIRED_EVENT } from '@/lib/crm-api';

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
  if (!item.targetId) return null;
  if (item.targetType === 'customer') {
    return { href: `/customers?customerId=${encodeURIComponent(item.targetId)}`, label: 'Mở khách hàng' };
  }
  if (item.targetType === 'loan_contract') {
    return { href: `/loan-contracts?contractId=${encodeURIComponent(item.targetId)}`, label: 'Mở hợp đồng' };
  }
  return null;
}

export function NotificationCenter() {
  const { session } = useCrmSession();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [listLoaded, setListLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const seenEventIds = useRef(new Set<string>());
  const streamController = useRef<AbortController | null>(null);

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
  }, [session]);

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
          const response = await fetch(`${apiBaseUrl()}/api/v1/notifications/stream`, {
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
    <div className="notification-center">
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
                  <strong>{item.title}</strong>
                  <p>{item.body}</p>
                  <time dateTime={item.createdAt}>{formatTime(item.createdAt)}</time>
                  {target && (
                    <Link
                      className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-md text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      href={target.href}
                      aria-label={`${target.label}: ${item.targetId}`}
                      onClick={() => setOpen(false)}
                    >
                      {target.label}
                      <ArrowUpRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  )}
                </article>
              );
            }) : <p className="notification-empty">Không có thông báo chưa đọc.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
