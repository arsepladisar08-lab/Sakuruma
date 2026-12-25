// Native PWA Web Push & Notification Manager for Sakuruma (Zero-cost, no app store fees)
import { IS_SUPABASE_ENABLED, supabase } from './supabaseClient.ts';

export interface NotificationStatusInfo {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  hasPushSubscription: boolean;
  vapidConfigured: boolean;
}

const REMINDER_PREF_KEY = 'sakuruma_pwa_reminder_pref_v1';

export interface PwaReminderPref {
  notifySharedExpense: boolean;
  notifyInboxDraft: boolean;
  dailyCheckinHour: number; // e.g. 20 (20:00 WIB)
}

export function loadPwaReminderPref(): PwaReminderPref {
  try {
    const raw = window.localStorage.getItem(REMINDER_PREF_KEY);
    if (!raw) {
      return { notifySharedExpense: true, notifyInboxDraft: true, dailyCheckinHour: 20 };
    }
    const parsed = JSON.parse(raw) as Partial<PwaReminderPref>;
    return {
      notifySharedExpense: parsed.notifySharedExpense ?? true,
      notifyInboxDraft: parsed.notifyInboxDraft ?? true,
      dailyCheckinHour:
        typeof parsed.dailyCheckinHour === 'number' && parsed.dailyCheckinHour >= 6 && parsed.dailyCheckinHour <= 23
          ? parsed.dailyCheckinHour
          : 20,
    };
  } catch {
    return { notifySharedExpense: true, notifyInboxDraft: true, dailyCheckinHour: 20 };
  }
}

export function savePwaReminderPref(pref: PwaReminderPref): void {
  try {
    window.localStorage.setItem(REMINDER_PREF_KEY, JSON.stringify(pref));
  } catch {
    // ignore quota error
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getPwaNotificationStatus(): Promise<NotificationStatusInfo> {
  const supported = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
  const vapidKey = (
    (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_VAPID_PUBLIC_KEY : '') || ''
  ).trim();
  if (!supported) {
    return { supported: false, permission: 'unsupported', hasPushSubscription: false, vapidConfigured: Boolean(vapidKey) };
  }
  let hasPushSubscription = false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg?.pushManager) {
      const sub = await reg.pushManager.getSubscription();
      hasPushSubscription = Boolean(sub);
    }
  } catch {
    hasPushSubscription = false;
  }
  return {
    supported: true,
    permission: Notification.permission,
    hasPushSubscription,
    vapidConfigured: Boolean(vapidKey),
  };
}

export async function enablePwaNotifications(familyId?: string | null): Promise<{
  ok: boolean;
  message: string;
  pushRegistered: boolean;
}> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, message: 'Browser ini belum mendukung notifikasi PWA.', pushRegistered: false };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      message: 'Izin notifikasi ditolak. Aktifkan lewat pengaturan situs di browser Anda.',
      pushRegistered: false,
    };
  }

  let pushRegistered = false;
  const vapidKey = (
    (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_VAPID_PUBLIC_KEY : '') || ''
  ).trim();

  try {
    const reg = await navigator.serviceWorker.ready;
    if (vapidKey && reg.pushManager) {
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const appKey = urlBase64ToUint8Array(vapidKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appKey.buffer as ArrayBuffer,
        });
      }
      const subJson = sub.toJSON();
      if (IS_SUPABASE_ENABLED && subJson.endpoint && subJson.keys?.p256dh && subJson.keys?.auth) {
        const { data: userRes } = await supabase.auth.getUser();
        const uid = userRes?.user?.id;
        if (uid) {
          await supabase.from('push_subscriptions').upsert(
            {
              user_id: uid,
              family_id: familyId || null,
              endpoint: subJson.endpoint,
              p256dh: subJson.keys.p256dh,
              auth_secret: subJson.keys.auth,
              user_agent: navigator.userAgent.slice(0, 180),
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'endpoint' }
          );
          pushRegistered = true;
        }
      }
    }

    // Tampilkan notifikasi uji coba langsung dari Service Worker
    await reg.showNotification('Notifikasi Sakuruma Aktif', {
      body: 'Pengingat kas keluarga, antrean Inbox Draft, dan aktivitas pasangan siap diterima di perangkat ini.',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: 'sakuruma-welcome-notif',
      data: { url: '/inbox' },
    });
  } catch {
    // Fallback Notification API standar
    new Notification('Notifikasi Sakuruma Aktif', {
      body: 'Pengingat keuangan keluarga siap digunakan di perangkat ini.',
      icon: '/pwa-192x192.png',
    });
  }

  return {
    ok: true,
    pushRegistered,
    message: pushRegistered
      ? 'Notifikasi PWA & langganan Web Push keluarga berhasil diaktifkan.'
      : 'Notifikasi PWA lokal aktif! (Tambahkan VITE_VAPID_PUBLIC_KEY untuk push lintas perangkat).',
  };
}

export async function sendTestPwaNotification(title: string, body: string, targetUrl = '/'): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: 'sakuruma-test',
      data: { url: targetUrl },
    });
    return true;
  } catch {
    new Notification(title, { body, icon: '/pwa-192x192.png' });
    return true;
  }
}
