'use client';

import React from 'react';
import { Activity, AlertTriangle, Bot, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import {
  AGENT_CAPABILITIES,
  deriveHermesReadiness,
  HERMES_PAIRING_STEP_IDS,
  type HermesReadinessState,
} from '@/lib/hermes-readiness.mjs';

type Device = { status: string; last_seen_at: string | null };

const STATE_COPY: Record<HermesReadinessState, { ar: [string, string]; en: [string, string]; tone: string }> = {
  signed_out: {
    ar: ['غير مسجّل الدخول', 'سجّل الدخول بهوية Pi من الشريط العلوي، وتأكد أن Premium فعّال، قبل إنشاء رمز اقتران. أدوات MCP العامة للقراءة فقط تعمل دون اقتران.'],
    en: ['Not signed in', 'Sign in with Pi from the app header and make sure Premium is active before creating a pairing code. The public read-only MCP tools work without pairing.'],
    tone: 'border-white/10 bg-black/20 text-slate-200',
  },
  checking: {
    ar: ['جارٍ التحقق من حالة الجهاز…', 'انتظر لحظة؛ لا تعتبر الجهاز متصلاً أو غير مقترن قبل ظهور النتيجة.'],
    en: ['Checking device status…', 'Wait a moment; do not treat the device as connected or unpaired until the result appears.'],
    tone: 'border-white/10 bg-black/20 text-slate-200',
  },
  unavailable: {
    ar: ['تعذر التحقق من حالة الاقتران', 'هذا لا يعني أن الجهاز غير مقترن. حدّث مساحة العمل وحاول مجدداً قبل إنشاء رمز جديد أو إلغاء أي جهاز.'],
    en: ['Pairing status could not be checked', 'This does not mean the device is unpaired. Refresh the workbench and try again before creating a new code or revoking any device.'],
    tone: 'border-amber-300/25 bg-amber-950/20 text-amber-100',
  },
  unpaired: {
    ar: ['لا يوجد جهاز Hermes مقترن بعد', 'الاقتران اختياري ويُظهر نبض جهازك هنا فقط. اتبع الخطوات بالأسفل عندما تكون أمام جهازك الذي عليه Pi Desktop.'],
    en: ['No Hermes device is paired yet', 'Pairing is optional and only shows your device heartbeat here. Follow the steps below when you are at the device running Pi Desktop.'],
    tone: 'border-cyan-300/20 bg-cyan-950/20 text-cyan-50',
  },
  waiting_heartbeat: {
    ar: ['الجهاز مقترن وبانتظار أول نبضة', 'أعد تشغيل حزمة Hermes في SoloHost وانتظر حتى 5 دقائق ثم حدّث هذه الصفحة. لا تنشئ رمزاً جديداً قبل انتهاء هذه المهلة.'],
    en: ['Device paired, waiting for its first heartbeat', 'Restart the Hermes package in SoloHost, wait up to 5 minutes, then refresh this page. Do not create a new code before that wait ends.'],
    tone: 'border-amber-300/25 bg-amber-950/20 text-amber-100',
  },
  live: {
    ar: ['جهاز Hermes يرسل نبضاً حديثاً', 'النبض يثبت أن الجهاز حي فقط؛ لا يمنح مكافآت ولا يفعّل تنفيذاً عن بُعد. امسح رمز الاقتران من إعدادات SoloHost إن لم تكن مسحته.'],
    en: ['Your Hermes device is sending a fresh heartbeat', 'A heartbeat only proves the device is alive; it grants no rewards and enables no remote execution. Clear the pairing code from SoloHost settings if you have not already.'],
    tone: 'border-emerald-400/25 bg-emerald-950/20 text-emerald-50',
  },
  stale: {
    ar: ['النبض قديم — الجهاز غير مؤكد الاتصال', 'تحقق أولاً أن الجهاز يعمل وأن Pi Desktop وSoloHost وحزمة Hermes شغالة، ثم انتظر نبضة جديدة (كل 5 دقائق). لا تعيد الاقتران قبل هذا الفحص.'],
    en: ['Heartbeat is stale — connection not confirmed', 'First check the device is on and Pi Desktop, SoloHost, and the Hermes package are running, then wait for a new heartbeat (every 5 minutes). Do not re-pair before this check.'],
    tone: 'border-amber-300/25 bg-amber-950/20 text-amber-100',
  },
};

const STEP_COPY: Record<string, { ar: string; en: string }> = {
  sign_in_pi_and_premium: {
    ar: 'افتح Foresight Paths داخل Pi Browser وسجّل الدخول، وتأكد أن Premium فعّال (الاقتران داخل مساحة عمل Premium).',
    en: 'Open Foresight Paths in Pi Browser, sign in, and make sure Premium is active (pairing lives in the Premium workbench).',
  },
  create_one_time_code: {
    ar: 'أنشئ رمز اقتران من الزر بالأسفل. الرمز لمرة واحدة وينتهي بعد 30 دقيقة، والحد الأقصى 3 أجهزة نشطة. لا تشارك الرمز مع أحد.',
    en: 'Create a pairing code with the button below. It is single-use, expires after 30 minutes, and at most 3 active devices are allowed. Never share the code.',
  },
  enter_code_in_solohost: {
    ar: 'على جهازك: Pi Desktop ثم SoloHost ثم إعدادات حزمة Hermes، أدخل الرمز والمفتاح العام لخدمة بيانات Foresight فقط (يبدأ بـ sb_publishable_). لا تدخل أبداً مفتاحاً سرياً أو service_role أو عبارة محفظة Pi.',
    en: 'On your device: Pi Desktop, then SoloHost, then the Hermes package settings. Enter the code and the Foresight data-service public key only (it starts with sb_publishable_). Never enter a secret key, a service_role key, or a Pi wallet passphrase.',
  },
  restart_solohost_app: {
    ar: 'احفظ الإعدادات وأعد تشغيل حزمة Hermes داخل SoloHost حتى تلتقط الرمز.',
    en: 'Save the settings and restart the Hermes package in SoloHost so it picks up the code.',
  },
  wait_for_heartbeat: {
    ar: 'انتظر أول نبضة موقّعة (ترسل كل 5 دقائق) ثم حدّث هذه الصفحة. تُعدّ الحالة حية إذا كان عمر النبضة 11 دقيقة أو أقل.',
    en: 'Wait for the first signed heartbeat (sent every 5 minutes), then refresh this page. The state counts as live when the heartbeat is 11 minutes old or less.',
  },
  clear_code_after_pairing: {
    ar: 'بعد نجاح الاقتران امسح الرمز من إعدادات SoloHost. المفتاح الخاص للجهاز يبقى داخل جهازك ولا يغادره.',
    en: 'After pairing succeeds, clear the code from SoloHost settings. The device private key stays on your device and never leaves it.',
  },
};

export default function HermesReadinessPanel({
  locale,
  signedIn,
  checking,
  devices,
}: {
  locale: AppLocale;
  signedIn: boolean;
  checking: boolean;
  // null = status request failed (unknown), [] = checked, none paired.
  devices: Device[] | null;
}) {
  const ar = locale === 'ar';
  const readiness = deriveHermesReadiness({
    signedIn,
    checking: signedIn && checking,
    statusKnown: devices !== null,
    devices: devices ?? [],
  });
  const [title, detail] = STATE_COPY[readiness.state][ar ? 'ar' : 'en'];
  const caps = AGENT_CAPABILITIES;

  const cards = [
    {
      title: ar ? 'يعمل الآن: MCP للقراءة فقط' : 'Works now: read-only MCP',
      body: ar
        ? `${caps.mcpReadOnly.toolCount} أدوات بيانات عامة للقراءة فقط يستخدمها Hermes دون اقتران ودون تسجيل دخول. لا كتابة ولا تنفيذ ولا توقيع.`
        : `${caps.mcpReadOnly.toolCount} public read-only data tools Hermes can use without pairing or sign-in. No writes, execution, or signing.`,
      ok: true,
    },
    {
      title: ar ? 'يعمل الآن: وكيل AI داخل التطبيق' : 'Works now: in-app AI agent',
      body: ar
        ? 'وكلاء محفوظون بطلبك داخل مساحة العمل، تحليلاتهم قراءة فقط ومحاكاة. لا تغييرات خارجية ولا تحويلات ولا تنفيذ عقود.'
        : 'Saved agents you trigger in the workbench; their analyses are read-only simulations. No external changes, transfers, or contract execution.',
      ok: true,
    },
    {
      title: ar ? 'حزمة Hermes في SoloHost: جاهزة، غير منشورة' : 'Hermes SoloHost package: ready, not published',
      body: ar
        ? `تعريف حزمة بحدود موارد صارمة (${caps.hermesPackage.memoryMiB}MB رام، ${caps.hermesPackage.cpus} CPU، منفذ محلي فقط ${caps.hermesPackage.loopbackPort}) وحزمة عامل حسابات (${caps.computeWorkerPackage.memoryMiB}MB). الصورة المثبتة حالياً ضمن ثغرات منشورة، فلا تُثبّت ولا تُرقّى عشوائياً؛ أي إصدار أحدث يُختبر أولاً على جهاز منفصل.`
        : `A package definition with strict resource caps (${caps.hermesPackage.memoryMiB}MB RAM, ${caps.hermesPackage.cpus} CPU, loopback-only port ${caps.hermesPackage.loopbackPort}) plus a compute-worker package (${caps.computeWorkerPackage.memoryMiB}MB). The currently pinned image is under published vulnerabilities, so do not install or blindly upgrade it; any newer build is tested on a separate device first.`,
      ok: false,
    },
    {
      title: ar ? 'Atlantis: داخل SoloHost، غير متصل بـForesight' : 'Atlantis: inside SoloHost, not connected to Foresight',
      body: ar
        ? 'بحسب إفادة صاحب الجهاز، Atlantis وHermes وأداة AI موجودة داخل SoloHost في Pi Desktop. لا يوجد اتصال مثبت بين Atlantis وهذا التطبيق: بوابة SoloHost عن بُعد غير مثبتة/غير موثقة وتحتاج TUNNEL_URL على جهازك، وهي خطوة شخصية منك. لا نعرض أي حالة اتصال لـAtlantis هنا لأنها غير مثبتة.'
        : 'Per the device owner, Atlantis, Hermes, and an AI tool live inside SoloHost in Pi Desktop. No verified connection exists between Atlantis and this app: the SoloHost remote gateway is not installed/verified and needs TUNNEL_URL on your device, a step only you can take. We show no Atlantis connection state here because none is proven.',
      ok: false,
    },
  ];

  return (
    <div className="mb-4 space-y-3">
      <div role="status" className={'flex items-start gap-3 rounded-lg border p-3 ' + STATE_COPY[readiness.state].tone}>
        {readiness.state === 'live'
          ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          : readiness.state === 'unavailable' || readiness.state === 'stale'
            ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            : <Activity className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />}
        <div className="min-w-0">
          <p className="text-sm font-bold">{title}</p>
          <p className="mt-1 text-[11px] leading-5 opacity-90">{detail}</p>
          {readiness.paired && (
            <p className="mt-1 text-[11px] tabular-nums opacity-80">
              {ar ? 'الأجهزة النشطة' : 'Active devices'}: {readiness.activeDeviceCount}/{readiness.maxActiveDevices}
              {readiness.heartbeatAgeSeconds !== null && (
                <> · {ar ? 'عمر آخر نبضة' : 'Last heartbeat age'}: {Math.floor(readiness.heartbeatAgeSeconds / 60)} {ar ? 'دقيقة' : 'min'}</>
              )}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {cards.map((card) => (
          <div key={card.title} className="rounded-lg border border-white/10 bg-black/20 p-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-white">
              {card.ok
                ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                : <Bot className="h-4 w-4 shrink-0 text-amber-200" aria-hidden="true" />}
              {card.title}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-400">{card.body}</p>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-white/10 bg-black/20 p-3">
        <p className="text-xs font-semibold text-white">{ar ? 'خطوات الاقتران بالترتيب' : 'Pairing steps, in order'}</p>
        <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-[11px] leading-5 text-slate-300">
          {HERMES_PAIRING_STEP_IDS.map((id) => (
            <li key={id}>{STEP_COPY[id][ar ? 'ar' : 'en']}</li>
          ))}
        </ol>
        <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-200" aria-hidden="true" />
          {ar
            ? 'حدود الأمان ثابتة: التنفيذ عن بُعد معطّل، والنبض للاتصال فقط بلا مكافآت، ولا توقيع ولا دفع ولا A2U ولا x402 ولا بيع Link Sentinel عبر هذا الربط. إن انتهى الرمز أنشئ واحداً جديداً؛ وإن فشل التحقق حدّث الصفحة قبل أي قرار.'
            : 'Safety limits are fixed: remote execution stays disabled, heartbeats report liveness only with no rewards, and this link enables no signing, payment, A2U, x402, or Link Sentinel sale. If a code expires, create a new one; if a check fails, refresh before deciding anything.'}
        </p>
      </div>
    </div>
  );
}
