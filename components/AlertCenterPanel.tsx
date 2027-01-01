'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ALERT_POLL_MS,
  ALERT_PREFS_KEY,
  ALERT_PRIMED_KEY,
  ALERT_SEEN_KEY,
  DEFAULT_ALERT_PREFS,
  normalizeAlertPrefs,
  selectNewAlerts,
} from '@/lib/alert-center.mjs';
import { useVisibilityPolling } from '@/lib/use-visibility-polling';

type Prefs = { enabled: boolean; minSeverity: number };

const PREFS_UPDATED_EVENT = 'foresight-paths:alert-prefs-updated';
const PERMISSION_UPDATED_EVENT = 'foresight-paths:alert-permission-updated';

function readPrefs(): Prefs {
  try {
    return normalizeAlertPrefs(JSON.parse(localStorage.getItem(ALERT_PREFS_KEY) ?? 'null'));
  } catch {
    return normalizeAlertPrefs(null);
  }
}

// Hydration contract (React #418 root fix): the first client render must
// match the server HTML, so stored preferences and Notification.permission
// are read through useSyncExternalStore with a deterministic server
// snapshot. React swaps in the real device values immediately after
// hydration; initializing useState from localStorage/Notification instead
// made the client's first render differ from the server's whenever the
// user had saved prefs or a non-default permission.
function getPrefsSnapshot(): string {
  return JSON.stringify(readPrefs());
}

function getServerPrefsSnapshot(): string {
  return JSON.stringify(DEFAULT_ALERT_PREFS);
}

function subscribeToPrefs(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(PREFS_UPDATED_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(PREFS_UPDATED_EVENT, onChange);
  };
}

function getPermissionSnapshot(): string {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

function getServerPermissionSnapshot(): string {
  return 'default';
}

function subscribeToPermission(onChange: () => void) {
  window.addEventListener(PERMISSION_UPDATED_EVENT, onChange);
  return () => window.removeEventListener(PERMISSION_UPDATED_EVENT, onChange);
}

function readPrimed(): boolean {
  try {
    return localStorage.getItem(ALERT_PRIMED_KEY) === '1';
  } catch {
    return false;
  }
}

function readSeen(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ALERT_SEEN_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export default function AlertCenterPanel() {
  const prefsSnapshot = useSyncExternalStore(
    subscribeToPrefs,
    getPrefsSnapshot,
    getServerPrefsSnapshot,
  );
  const prefs = JSON.parse(prefsSnapshot) as Prefs;
  const permission = useSyncExternalStore(
    subscribeToPermission,
    getPermissionSnapshot,
    getServerPermissionSnapshot,
  );
  const [status, setStatus] = useState('');
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  const poll = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/global-sense/snapshot', {
        credentials: 'same-origin',
        cache: 'default',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { signals?: unknown };
      const signals = Array.isArray(data.signals) ? data.signals : [];
      const { alerts, nextSeen, primed, nextPrimed } = selectNewAlerts(
        signals, readSeen(), prefsRef.current, { primed: readPrimed() },
      );
      localStorage.setItem(ALERT_SEEN_KEY, JSON.stringify(nextSeen));
      if (nextPrimed) localStorage.setItem(ALERT_PRIMED_KEY, '1');
      if (primed) {
        setStatus('تمت تهيئة التنبيهات على الأحداث الحالية دون إغراقك بها.');
        return true;
      }
      const notify = (title: string, body: string) => {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(title, { body });
        }
      };
      for (const alert of alerts.slice(0, 3)) {
        notify('Foresight Paths — حدث جديد',
          `${alert.title}${alert.locationName ? ` — ${alert.locationName}` : ''}`);
      }
      // The remainder is summarized with titles, never silently marked
      // seen without any notification.
      const remainder = alerts.slice(3);
      if (remainder.length > 0) {
        notify(`Foresight Paths — ${remainder.length} حدث جديد آخر`,
          remainder.map((alert) => alert.title).join(' · ').slice(0, 300));
      }
      if (alerts.length > 0) {
        setStatus(`وصل ${alerts.length} تنبيه جديد: ${alerts.map((alert) => alert.title).join(' · ')}`);
      }
      return true;
    } catch {
      // Keep current state; the poller retries with bounded backoff.
      return false;
    }
  }, []);

  // Pauses while hidden/offline (no snapshot requests from a background
  // tab) and catches up immediately on return when a poll is due.
  useVisibilityPolling(poll, ALERT_POLL_MS, { enabled: prefs.enabled });

  const save = (next: Prefs) => {
    try {
      localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(next));
    } catch {
      // Storage restricted: the toggle still notifies subscribers below,
      // and readPrefs falls back to defaults on the next snapshot.
    }
    window.dispatchEvent(new Event(PREFS_UPDATED_EVENT));
  };

  const toggle = async () => {
    if (!prefs.enabled && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
      window.dispatchEvent(new Event(PERMISSION_UPDATED_EVENT));
    }
    save({ ...prefs, enabled: !prefs.enabled });
  };

  return (
    <section aria-label="مركز التنبيهات" className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="text-lg font-semibold">مركز التنبيهات المحلي</h2>
      <p className="mt-2 text-sm opacity-80">
        تنبيهات متصفح اختيارية لأحداث المخاطر الجديدة فوق حد الشدة الذي تختاره،
        تعمل فقط أثناء فتح التطبيق في هذا المتصفح. لا يوجد خادم إشعارات دفع،
        ولا تُرسل بياناتك لأي جهة.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => void toggle()}
          className="min-h-[44px] rounded-xl bg-emerald-500/20 px-5 py-2 font-medium"
        >
          {prefs.enabled ? 'إيقاف التنبيهات' : 'تفعيل التنبيهات'}
        </button>
        <label className="flex items-center gap-2 text-sm">
          حد الشدة الأدنى
          <input
            type="number"
            min={0}
            max={10}
            step={0.5}
            value={prefs.minSeverity}
            onChange={(e) => save({ ...prefs, minSeverity: Number(e.target.value) })}
            className="min-h-[44px] w-20 rounded-lg bg-black/30 px-2"
          />
        </label>
        <span className="text-sm opacity-70">إذن إشعارات المتصفح: {permission === 'granted' ? 'مسموح' : permission === 'denied' ? 'محظور من إعدادات المتصفح' : permission === 'unsupported' ? 'غير مدعوم في هذا المتصفح' : 'لم يُطلب بعد'}</span>
      </div>
      {status ? <p className="mt-3 text-sm">{status}</p> : null}
    </section>
  );
}
