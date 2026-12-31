'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { BookOpen, Coins, ExternalLink, KeyRound, RefreshCw, ShieldCheck, Waves } from 'lucide-react';
import PortalFrame from '@/components/PortalFrame';
import { isRtlLocale, getServerLocaleSnapshot, getStoredLocaleSnapshot, subscribeToLocale } from '@/lib/i18n';
import { normalizePiMainnetHeartbeat } from '@/lib/obsidian/pi-mainnet-heartbeat.mjs';
import { PI_OFFICIAL_DOCS, isValidFeePreviewAmount, maskValidationKey, validationKeyFingerprint } from '@/lib/pi-dev-tools.mjs';

type Heartbeat = {
  status: string;
  ledgerSequence: number | null;
  lastLedgerClosedAt: string | null;
  activityCount15m: number | null;
  sourceMode?: string;
};

type FeePreview = {
  quote?: Record<string, unknown>;
  networkFee?: Record<string, unknown>;
  note?: string;
};

const COPY = {
  en: {
    title: 'Pi Developer Tools',
    subtitle: 'Public, read-only checks any Pi developer can use: domain validation key, Mainnet heartbeat, fee preview and official documentation. No secrets are requested or shown.',
    eyebrow: 'PI NETWORK · DEVELOPER TOOLS',
    validationTitle: 'Domain validation key',
    validationHelp: 'Pi fetches /validation-key.txt to verify domain ownership. This check confirms the key is served; it is shown masked, never in full.',
    validationOk: 'Served correctly',
    validationMissing: 'Not served (404) — Pi domain verification will fail until it is configured.',
    validationError: 'Check failed — try again.',
    length: 'Length',
    fingerprint: 'SHA-256 fingerprint (first 8 bytes)',
    networkTitle: 'Pi Mainnet status',
    networkHelp: 'Public heartbeat from the app’s read-only network endpoint.',
    ledger: 'Latest ledger',
    closedAt: 'Ledger closed at',
    activity: 'Operations · last 15 min',
    status: 'Status',
    unavailable: 'Unavailable right now — nothing is guessed.',
    feeTitle: 'Fee preview',
    feeHelp: 'Preview platform + network fees for an amount. Preview only: no payment, transfer or entitlement is created.',
    amount: 'Amount (Pi)',
    preview: 'Preview fees',
    amountInvalid: 'Enter a positive Pi amount with up to 7 decimal places.',
    feeFailed: 'Fee preview unavailable right now.',
    docsTitle: 'Official Pi documentation',
    docsHelp: 'Links go to developers.minepi.com, the official Pi developer portal.',
    sdkTitle: 'Pi SDK in this browser',
    sdkPresent: 'window.Pi detected — this looks like Pi Browser.',
    sdkAbsent: 'window.Pi not detected — open this page inside Pi Browser to use the Pi SDK.',
    refresh: 'Refresh checks',
    checking: 'Checking…',
  },
  ar: {
    title: 'أدوات مطوّري Pi',
    subtitle: 'فحوصات عامة للقراءة فقط لأي مطوّر Pi: مفتاح التحقق من النطاق، نبض الشبكة الرئيسية، معاينة الرسوم، والوثائق الرسمية. لا تُطلب ولا تُعرض أي أسرار.',
    eyebrow: 'PI NETWORK · أدوات المطوّرين',
    validationTitle: 'مفتاح التحقق من النطاق',
    validationHelp: 'يجلب Pi ملف /validation-key.txt للتحقق من ملكية النطاق. هذا الفحص يؤكد أن المفتاح يُقدَّم فعلاً، ويُعرض مقنّعاً لا كاملاً أبداً.',
    validationOk: 'يُقدَّم بشكل صحيح',
    validationMissing: 'غير مقدَّم (404) — سيفشل تحقق Pi من النطاق حتى يُضبط.',
    validationError: 'فشل الفحص — حاول مجدداً.',
    length: 'الطول',
    fingerprint: 'بصمة SHA-256 (أول 8 بايتات)',
    networkTitle: 'حالة شبكة Pi الرئيسية',
    networkHelp: 'نبض عام من نقطة الشبكة للقراءة فقط في التطبيق.',
    ledger: 'آخر دفتر (Ledger)',
    closedAt: 'أُغلق الدفتر في',
    activity: 'العمليات · آخر 15 دقيقة',
    status: 'الحالة',
    unavailable: 'غير متاح حالياً — لا يُخمَّن شيء.',
    feeTitle: 'معاينة الرسوم',
    feeHelp: 'عاين رسوم المنصة والشبكة لمبلغ معين. معاينة فقط: لا يُنشأ أي دفع أو تحويل أو استحقاق.',
    amount: 'المبلغ (Pi)',
    preview: 'معاينة الرسوم',
    amountInvalid: 'أدخل مبلغ Pi موجباً بحد أقصى 7 خانات عشرية.',
    feeFailed: 'معاينة الرسوم غير متاحة حالياً.',
    docsTitle: 'وثائق Pi الرسمية',
    docsHelp: 'الروابط تذهب إلى developers.minepi.com، بوابة مطوّري Pi الرسمية.',
    sdkTitle: 'Pi SDK في هذا المتصفح',
    sdkPresent: 'تم رصد window.Pi — يبدو أن هذا متصفح Pi.',
    sdkAbsent: 'لم يُرصد window.Pi — افتح هذه الصفحة داخل متصفح Pi لاستخدام Pi SDK.',
    refresh: 'تحديث الفحوصات',
    checking: 'جارٍ الفحص…',
  },
} as const;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.06] py-2 last:border-0">
      <span className="text-[11px] text-slate-400">{label}</span>
      <span className="break-all font-mono text-xs font-semibold text-slate-100">{value}</span>
    </div>
  );
}

export default function PiDevTools() {
  const locale = useSyncExternalStore(subscribeToLocale, getStoredLocaleSnapshot, getServerLocaleSnapshot);
  const copy = COPY[locale === 'ar' ? 'ar' : 'en'];
  const rtl = isRtlLocale(locale);
  const [busy, setBusy] = useState(true);
  const [validation, setValidation] = useState<{ state: 'unknown' | 'ok' | 'missing' | 'error'; preview?: string; length?: number; fingerprint?: string | null }>({ state: 'unknown' });
  const [heartbeat, setHeartbeat] = useState<Heartbeat | null>(null);
  const sdkPresent = useSyncExternalStore(
    () => () => undefined,
    () => 'Pi' in window,
    () => null,
  );
  const [amount, setAmount] = useState('1');
  const [fee, setFee] = useState<FeePreview | null>(null);
  const [feeError, setFeeError] = useState('');

  const runChecks = useCallback(async () => {
    const [validationResult, heartbeatResult] = await Promise.allSettled([
      fetch('/validation-key.txt', { cache: 'no-store', signal: AbortSignal.timeout(7000) }),
      fetch('/api/pi/mainnet-heartbeat', { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) }),
    ]);
    if (validationResult.status === 'fulfilled') {
      const response = validationResult.value;
      if (response.ok) {
        const text = await response.text().catch(() => '');
        const masked = maskValidationKey(text);
        setValidation(masked
          ? { state: 'ok', preview: masked.preview, length: masked.length, fingerprint: await validationKeyFingerprint(text).catch(() => null) }
          : { state: 'error' });
      } else {
        setValidation({ state: response.status === 404 ? 'missing' : 'error' });
      }
    } else {
      setValidation({ state: 'error' });
    }
    if (heartbeatResult.status === 'fulfilled' && heartbeatResult.value.ok) {
      const payload: unknown = await heartbeatResult.value.json().catch(() => null);
      setHeartbeat(normalizePiMainnetHeartbeat(payload) as Heartbeat);
    } else {
      setHeartbeat(null);
    }
    setBusy(false);
  }, []);

  useEffect(() => { queueMicrotask(() => { void runChecks(); }); }, [runChecks]);

  async function previewFees() {
    setFeeError('');
    setFee(null);
    if (!isValidFeePreviewAmount(amount)) { setFeeError(copy.amountInvalid); return; }
    try {
      const response = await fetch('/api/fees/quote', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ amountPi: amount.trim() }),
        signal: AbortSignal.timeout(7000),
      });
      const payload = await response.json().catch(() => null) as FeePreview & { ok?: boolean } | null;
      if (!response.ok || !payload || payload.ok !== true) throw new Error('fee preview failed');
      setFee(payload);
    } catch {
      setFeeError(copy.feeFailed);
    }
  }

  const card = 'rounded-2xl border border-white/10 bg-[#0B1020] p-4 sm:p-5';
  const feeRows: Array<[string, unknown]> = fee ? [
    ['amountPi', fee.quote?.amountPi],
    ['platformFeePi', fee.quote?.platformFeePi ?? fee.quote?.feePi],
    ['netAmountPi', fee.quote?.netAmountPi],
    ['feeRatePercent', fee.quote?.feeRatePercent],
    ['networkFeePi (estimate)', fee.networkFee?.estimatePi],
    ['baseFeePi', fee.networkFee?.baseFeePi],
    ['totalUserOutlayPi', fee.networkFee?.totalUserOutlayPi],
    ['lastLedger', fee.networkFee?.lastLedger],
  ] : [];

  return (
    <PortalFrame locale={locale} portalId="pi-dev-tools" title={copy.title} description={copy.subtitle}>
      <section dir={rtl ? 'rtl' : 'ltr'} className="space-y-4 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">{copy.eyebrow}</p>
          <button type="button" onClick={() => { setBusy(true); void runChecks(); }} disabled={busy}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-cyan-300/25 px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/[0.06] disabled:opacity-40">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />{busy ? copy.checking : copy.refresh}
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <article className={card}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white"><KeyRound className="h-4 w-4 text-cyan-300" aria-hidden="true" />{copy.validationTitle}</h2>
            <p className="mt-2 text-xs leading-6 text-slate-400">{copy.validationHelp}</p>
            <div className="mt-3">
              <Row label={copy.status} value={validation.state === 'ok' ? copy.validationOk : validation.state === 'missing' ? copy.validationMissing : validation.state === 'error' ? copy.validationError : copy.checking} />
              {validation.state === 'ok' && validation.preview ? <Row label="validation-key.txt" value={validation.preview} /> : null}
              {validation.state === 'ok' && validation.length ? <Row label={copy.length} value={String(validation.length)} /> : null}
              {validation.state === 'ok' && validation.fingerprint ? <Row label={copy.fingerprint} value={validation.fingerprint} /> : null}
            </div>
          </article>

          <article className={card}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white"><Waves className="h-4 w-4 text-emerald-300" aria-hidden="true" />{copy.networkTitle}</h2>
            <p className="mt-2 text-xs leading-6 text-slate-400">{copy.networkHelp}</p>
            <div className="mt-3">
              {heartbeat && heartbeat.status !== 'unavailable' ? (
                <>
                  <Row label={copy.status} value={heartbeat.status + (heartbeat.sourceMode ? ' · ' + heartbeat.sourceMode : '')} />
                  <Row label={copy.ledger} value={heartbeat.ledgerSequence !== null ? String(heartbeat.ledgerSequence) : '—'} />
                  <Row label={copy.closedAt} value={heartbeat.lastLedgerClosedAt ?? '—'} />
                  <Row label={copy.activity} value={heartbeat.activityCount15m !== null ? String(heartbeat.activityCount15m) : '—'} />
                </>
              ) : <p className="py-2 text-xs text-slate-400">{busy ? copy.checking : copy.unavailable}</p>}
            </div>
            <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
              {sdkPresent === null ? copy.checking : sdkPresent ? copy.sdkPresent : copy.sdkAbsent}
            </p>
          </article>

          <article className={card}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white"><Coins className="h-4 w-4 text-amber-300" aria-hidden="true" />{copy.feeTitle}</h2>
            <p className="mt-2 text-xs leading-6 text-slate-400">{copy.feeHelp}</p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-[160px] flex-1 text-xs text-slate-300">{copy.amount}
                <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal"
                  className="mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-cyan-300/50" />
              </label>
              <button type="button" onClick={() => void previewFees()}
                className="min-h-11 rounded-xl bg-cyan-600 px-4 text-xs font-bold text-white hover:bg-cyan-500">{copy.preview}</button>
            </div>
            {feeError ? <p role="status" className="mt-3 text-xs text-rose-200">{feeError}</p> : null}
            {fee ? (
              <div className="mt-3">
                {feeRows.filter(([, value]) => value !== undefined && value !== null).map(([label, value]) => (
                  <Row key={label} label={label} value={String(value)} />
                ))}
                {typeof fee.networkFee?.note === 'string' ? <p className="mt-2 text-[11px] leading-5 text-slate-500">{fee.networkFee.note}</p> : null}
                {fee.note ? <p className="mt-1 text-[11px] leading-5 text-slate-500">{fee.note}</p> : null}
              </div>
            ) : null}
          </article>

          <article className={card}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white"><BookOpen className="h-4 w-4 text-violet-300" aria-hidden="true" />{copy.docsTitle}</h2>
            <p className="mt-2 text-xs leading-6 text-slate-400">{copy.docsHelp}</p>
            <ul className="mt-3 space-y-1.5">
              {PI_OFFICIAL_DOCS.map((doc) => (
                <li key={doc.id}>
                  <a href={doc.url} target="_blank" rel="noopener noreferrer"
                    className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.05]">
                    {doc.label}
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </section>
    </PortalFrame>
  );
}
