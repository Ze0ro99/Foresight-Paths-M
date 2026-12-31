'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ALERT_POLL_MS,
  ALERT_PREFS_KEY,
  ALERT_SEEN_KEY,
  normalizeAlertPrefs,
  selectNewAlerts,
} from '@/lib/alert-center.mjs';

type Prefs = { enabled: boolean; minSeverity: number };

function readPrefs(): Prefs {
  try {
    return normalizeAlertPrefs(JSON.parse(localStorage.getItem(ALERT_PREFS_KEY) ?? 'null'));
  } catch {
    return normalizeAlertPrefs(null);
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
  const [prefs, setPrefs] = useState<Prefs>(() =>
    typeof window === 'undefined' ? normalizeAlertPrefs(null) : readPrefs(),
  );
  const [permission, setPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default',
  );
  const [status, setStatus] = useState('');
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  const poll = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const res = await fetch('/api/global-sense/snapshot', {
        credentials: 'same-origin',
        cache: 'default',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { signals?: unknown };
      const signals = Array.isArray(data.signals) ? data.signals : [];
      const { alerts, nextSeen, primed } = selectNewAlerts(signals, readSeen(), prefsRef.current);
      localStorage.setItem(ALERT_SEEN_KEY, JSON.stringify(nextSeen));
      if (primed) {
        setStatus('تمت تهيئة التنبيهات على الأحداث الحالية دون إغراقك بها.');
        return;
      }
      for (const alert of alerts.slice(0, 3)) {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('Foresight Paths — حدث جديد', {
            body: `${alert.title}${alert.locationName ? ` — ${alert.locationName}` : ''}`,
          });
        }
      }
      if (alerts.length > 0) setStatus(`وصل ${alerts.length} تنبيه جديد.`);
    } catch {
      // Keep current state; next visible poll retries.
    }
  }, []);

  useEffect(() => {
    if (!prefs.enabled) return;
    const kickoff = setTimeout(() => void poll(), 0);
    const timer = setInterval(() => void poll(), ALERT_POLL_MS);
    return () => {
      clearTimeout(kickoff);
      clearInterval(timer);
    };
  }, [prefs.enabled, poll]);

  const save = (next: Prefs) => {
    setPrefs(next);
    localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(next));
  };

  const toggle = async () => {
    if (!prefs.enabled && 'Notification' in window && Notification.permission === 'default') {
      setPermission(await Notification.requestPermission());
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
        <span className="text-sm opacity-70">إذن المتصفح: {permission}</span>
      </div>
      {status ? <p className="mt-3 text-sm">{status}</p> : null}
    </section>
  );
}
