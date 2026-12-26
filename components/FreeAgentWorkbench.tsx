'use client';

import { useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from 'react';
import { Activity, Bot, Download, Plus, Play, Trash2, Upload } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import type { FreeAgentProfile } from '@/lib/free-agent-workbench.mjs';
import {
  FREE_AGENT_TEMPLATES,
  MAX_FREE_AGENT_PROFILES,
  createLocalFreeAgent,
  exportLocalFreeAgentBackup,
  getLocalFreeAgentsSnapshot,
  getServerFreeAgentsSnapshot,
  parseLocalFreeAgentBackup,
  runLocalFreeAgentSimulation,
  subscribeLocalFreeAgents,
  writeLocalFreeAgents,
} from '@/lib/free-agent-workbench.mjs';

type FreeRun = {
  run: {
    id: string;
    run_status: string;
    execution_mode: string;
    created_at: string;
  };
  result: {
    status?: string;
    summary?: string;
    findings?: Array<{
      title?: string;
      detail?: string;
      sourceUrl?: string | null;
      evidenceClass?: string;
      observedAt?: string | null;
    }>;
    recommendations?: string[];
    limits?: string[];
    coverage?: {
      recordsReviewed?: number;
      missingSources?: string[];
      connectedExpectedSources?: string[];
    };
    datasetCounts?: Record<string, number>;
    riskScore?: number | null;
    forecast?: unknown;
    missionNote?: string;
  };
};

export default function FreeAgentWorkbench({ locale }: { locale: AppLocale }) {
  const ar = locale === 'ar';
  const profiles: FreeAgentProfile[] = useSyncExternalStore(
    subscribeLocalFreeAgents,
    getLocalFreeAgentsSnapshot,
    getServerFreeAgentsSnapshot,
  );
  const [selectedId, setSelectedId] = useState('');
  const [templateKey, setTemplateKey] = useState('news-source-verifier');
  const [name, setName] = useState('');
  const [mission, setMission] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [runResult, setRunResult] = useState<FreeRun | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const activeSelectedId = profiles.some((profile) => profile.id === selectedId)
    ? selectedId
    : profiles[0]?.id ?? '';
  const selected = useMemo(
    () => profiles.find((profile) => profile.id === activeSelectedId) ?? null,
    [profiles, activeSelectedId],
  );
  const selectedTemplate = selected
    ? FREE_AGENT_TEMPLATES.find((template) => template.template_key === selected.templateKey)
    : null;

  function createProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setRunResult(null);
    if (profiles.length >= MAX_FREE_AGENT_PROFILES) {
      setError(ar
        ? 'وصلت إلى الحد الأقصى وهو 20 ملف وكيل محلياً. احذف ملفاً قبل إنشاء آخر.'
        : 'You reached the 20-profile local limit. Remove a profile before creating another.');
      return;
    }
    try {
      const profile = createLocalFreeAgent({ templateKey, name, mission });
      writeLocalFreeAgents([profile, ...profiles]);
      setSelectedId(profile.id);
      setName('');
      setMission('');
      setNotice(ar ? 'تم حفظ ملف الوكيل على هذا المتصفح فقط.' : 'Agent profile saved in this browser only.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this local profile.');
    }
  }

  function removeProfile(profileId: string) {
    setError('');
    setNotice('');
    setRunResult(null);
    try {
      const next = writeLocalFreeAgents(profiles.filter((profile) => profile.id !== profileId));
      setSelectedId(next[0]?.id ?? '');
      setNotice(ar ? 'تم حذف الملف المحلي من هذا المتصفح.' : 'Local profile removed from this browser.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove this local profile.');
    }
  }

  function exportBackup() {
    setError('');
    setNotice('');
    try {
      const serialized = exportLocalFreeAgentBackup(profiles);
      const blob = new Blob([serialized], { type: 'application/json' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = 'foresight-free-agents-' + new Date().toISOString().slice(0, 10) + '.json';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setNotice(ar
        ? 'تم تنزيل نسخة احتياطية من ملفات الوكلاء المحلية.'
        : 'A backup of your local agent profiles was downloaded.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not export the local agent backup.');
    }
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    setRunResult(null);
    if (file.size > 96 * 1024) {
      setError(ar ? 'حجم النسخة الاحتياطية يتجاوز 96 كيلوبايت.' : 'The backup exceeds the 96 KiB size limit.');
      return;
    }
    try {
      const restored = parseLocalFreeAgentBackup(await file.text());
      const confirmed = window.confirm(ar
        ? 'سيتم استبدال ملفات الوكلاء المحلية الحالية بالنسخة المحددة. هل تريد المتابعة؟'
        : 'This will replace the local agent profiles in this browser with the selected backup. Continue?');
      if (!confirmed) return;
      writeLocalFreeAgents(restored);
      setSelectedId(restored[0]?.id ?? '');
      setNotice(ar
        ? 'تمت استعادة ' + restored.length + ' ملف وكيل محلياً على هذا المتصفح.'
        : 'Restored ' + restored.length + ' local agent profile(s) in this browser.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not restore the local agent backup.');
    }
  }

  async function runSelected() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    setRunResult(null);
    try {
      const result = await runLocalFreeAgentSimulation(selected, locale);
      setRunResult(result as FreeRun);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The local simulation could not run.');
    } finally {
      setBusy(false);
    }
  }

  const statusLabel = (status?: string) => {
    if (!status) return ar ? 'غير معروف' : 'Unknown';
    const labels: Record<string, [string, string]> = {
      ok: ['متاح', 'Available'],
      partial: ['جزئي', 'Partial'],
      unavailable: ['غير متاح', 'Unavailable'],
      empty: ['لا توجد سجلات', 'No records'],
    };
    return labels[status]?.[ar ? 0 : 1] ?? status;
  };

  return (
    <section
      id="free-local-agent-workbench"
      aria-labelledby="free-local-agent-workbench-title"
      className="mx-4 my-4 rounded-2xl border border-emerald-300/20 bg-[#091711] p-4 shadow-xl md:mx-6 md:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-emerald-200">
            <Activity className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="free-local-agent-workbench-title" className="text-lg font-bold text-white">
                {ar ? 'مختبر الوكلاء المجاني المحلي' : 'Free Local Agent Workbench'}
              </h2>
              <span className="rounded-full border border-emerald-300/25 px-2 py-1 text-[10px] font-semibold text-emerald-200">
                {ar ? 'مجاني · دون اشتراك' : 'Free · no subscription'}
              </span>
            </div>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-white/65">
              {ar
                ? 'أنشئ ملفات وكلاء وشغّل تحليلات حتمية للقراءة فقط على بيانات Mainnet العامة المتاحة. لا يلزم دفع أو اشتراك أو تسجيل دخول.'
                : 'Create agent profiles and run deterministic read-only analysis against available public Mainnet data. No payment, subscription, or sign-in is required.'}
            </p>
          </div>
        </div>
        <div className="text-right text-[10px] leading-5 text-emerald-100/60">
          <div>{ar ? 'التخزين: هذا المتصفح' : 'Storage: this browser'}</div>
          <div>{profiles.length}/{MAX_FREE_AGENT_PROFILES} {ar ? 'ملفاً محلياً' : 'local profiles'}</div>
        </div>
      </header>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <form onSubmit={createProfile} className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Plus className="h-4 w-4 text-emerald-200" />
            {ar ? 'إنشاء وكيل مجاني' : 'Create a free agent'}
          </h3>
          <label className="block text-xs text-slate-300">
            {ar ? 'القالب المعتمد' : 'Approved template'}
            <select
              value={templateKey}
              onChange={(event) => setTemplateKey(event.target.value)}
              disabled={busy}
              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {FREE_AGENT_TEMPLATES.map((template) => (
                <option key={template.template_key} value={template.template_key}>
                  {ar ? ({
                    'cyber-threat-watch': 'مراقبة التهديدات السيبرانية',
                    'global-disaster-watch': 'مراقبة الكوارث العالمية',
                    'news-source-verifier': 'مراجعة مصادر الأخبار',
                    'public-health-watch': 'مراقبة الصحة العامة',
                    'space-anomaly-observer': 'مراجعة الرصد الفضائي',
                    'financial-distress-watch': 'مؤشرات الضغوط المالية',
                    'global-news-trend-watch': 'اتجاهات الأخبار العالمية',
                    'source-freshness-auditor': 'تدقيق حداثة المصادر',
                  } as Record<string, string>)[template.template_key] : template.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-slate-300">
            {ar ? 'اسم الوكيل' : 'Agent name'}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
              disabled={busy}
              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white"
              placeholder={ar ? 'مثال: محلل الأخبار' : 'e.g. News analyst'}
            />
          </label>
          <label className="block text-xs text-slate-300">
            {ar ? 'المهمة / ملاحظات الملف' : 'Mission / profile notes'}
            <textarea
              value={mission}
              onChange={(event) => setMission(event.target.value)}
              minLength={5}
              maxLength={1200}
              required
              rows={3}
              disabled={busy}
              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white"
              placeholder={ar ? 'اكتب الغرض من هذا الملف...' : 'Describe the purpose of this profile...'}
            />
          </label>
          <p className="text-[10px] leading-5 text-slate-400">
            {ar
              ? 'المهمة تحفظ كملاحظات للملف فقط؛ التشغيل يستخدم منطق القالب المحدد ولا ينفذ نص المهمة أو يستدعي نموذج ذكاء اصطناعي.'
              : 'Mission text is saved as profile notes only. Runs use the fixed reviewed template and do not execute mission text or call an AI model.'}
          </p>
          <button
            type="submit"
            disabled={busy || profiles.length >= MAX_FREE_AGENT_PROFILES}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            {ar ? 'حفظ على هذا الجهاز' : 'Save on this device'}
          </button>
        </form>

        <div className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
              <Bot className="h-4 w-4 text-emerald-200" />
              {ar ? 'ملفاتك المحلية' : 'Your local profiles'}
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportBackup}
                disabled={busy || profiles.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-[10px] font-semibold text-slate-200 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                {ar ? 'تصدير نسخة' : 'Export backup'}
              </button>
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-[10px] font-semibold text-slate-200 disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                {ar ? 'استعادة نسخة' : 'Import backup'}
              </button>
              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                onChange={(event) => void importBackup(event)}
                className="hidden"
                aria-label={ar ? 'اختر نسخة احتياطية للوكلاء' : 'Choose agent backup file'}
              />
            </div>
          </div>
          {profiles.length === 0 && (
            <p className="rounded-lg border border-dashed border-white/10 p-4 text-xs leading-5 text-slate-400">
              {ar ? 'أنشئ أول وكيل؛ سيُحفظ في هذا المتصفح فقط.' : 'Create your first agent. It will be saved in this browser only.'}
            </p>
          )}
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {profiles.map((profile) => {
              const template = FREE_AGENT_TEMPLATES.find((item) => item.template_key === profile.templateKey);
              const active = selectedId === profile.id;
              return (
                <div
                  key={profile.id}
                  className={'flex items-start gap-2 rounded-lg border p-3 ' + (active ? 'border-emerald-300/40 bg-emerald-300/[0.06]' : 'border-white/10 bg-slate-950/60')}
                >
                  <button
                    type="button"
                    onClick={() => { setSelectedId(profile.id); setRunResult(null); setError(''); }}
                    className="min-w-0 flex-1 text-left"
                    aria-pressed={active}
                  >
                    <span className="block truncate text-xs font-semibold text-white">{profile.name}</span>
                    <span className="mt-1 block text-[10px] text-slate-400">{template?.name ?? profile.templateKey}</span>
                    <span className="mt-1 block line-clamp-2 text-[10px] leading-4 text-slate-500">{profile.mission}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeProfile(profile.id)}
                    disabled={busy}
                    aria-label={ar ? 'حذف ملف الوكيل' : 'Remove agent profile'}
                    className="rounded-md p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-200 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => void runSelected()}
            disabled={!selected || busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-700 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            <Play className="h-4 w-4" />
            {busy
              ? (ar ? 'جارٍ تحليل البيانات العامة...' : 'Analyzing public data...')
              : (ar ? 'تشغيل محاكاة مجانية' : 'Run free simulation')}
          </button>
          {selectedTemplate && <p className="text-[10px] leading-5 text-slate-400">{selectedTemplate.safety_notes}</p>}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-xs text-rose-200">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-xs text-emerald-100">{notice}</p>}

      {runResult && (
        <div className="mt-4 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.035] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">{ar ? 'نتيجة المحاكاة المحلية' : 'Local simulation result'}</h3>
            <span className="rounded-full border border-cyan-300/20 px-2 py-1 text-[10px] text-cyan-100">
              {statusLabel(runResult.result.status)}
            </span>
          </div>
          <p className="mt-2 text-xs leading-6 text-slate-200">{runResult.result.summary}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(runResult.result.datasetCounts ?? {}).map(([key, count]) => (
              <div key={key} className="rounded-lg border border-white/10 bg-black/20 p-2">
                <div className="text-[10px] text-slate-500">{key.toUpperCase()}</div>
                <div className="mt-1 text-sm font-semibold tabular-nums text-white">{count}</div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            {ar ? 'السجلات التي راجعها القالب:' : 'Records reviewed by the template:'} {runResult.result.coverage?.recordsReviewed ?? 0}
            {' · '}{ar ? 'درجة المخاطر:' : 'Risk score:'} {runResult.result.riskScore ?? (ar ? 'غير معايرة' : 'not calibrated')}
          </p>
          {runResult.result.findings?.length ? (
            <div className="mt-3 space-y-2">
              {runResult.result.findings.map((finding, index) => (
                <article key={index} className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <h4 className="text-xs font-semibold text-white">{finding.title ?? (ar ? 'نتيجة' : 'Finding')}</h4>
                  {finding.detail && <p className="mt-1 text-[11px] leading-5 text-slate-300">{finding.detail}</p>}
                  {finding.evidenceClass && <p className="mt-1 text-[10px] text-slate-500">{finding.evidenceClass}</p>}
                  {finding.sourceUrl?.startsWith('https://') && (
                    <a href={finding.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] text-cyan-200 underline">
                      {ar ? 'فتح المصدر' : 'Open source'}
                    </a>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">{ar ? 'لا توجد نتائج كافية؛ عدم وجود نتيجة لا يعني عدم وجود خطر.' : 'There is not enough data for a finding; no finding does not mean no risk.'}</p>
          )}
          {runResult.result.recommendations?.length ? (
            <div className="mt-3">
              <h4 className="text-xs font-semibold text-white">{ar ? 'خطوات المراجعة المقترحة' : 'Suggested review steps'}</h4>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-5 text-slate-300">
                {runResult.result.recommendations.slice(0, 5).map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
          ) : null}
          <p className="mt-3 border-t border-white/10 pt-3 text-[10px] leading-5 text-slate-500">
            {ar
              ? 'وضع القراءة فقط: لا كتابة في السحابة، ولا تنفيذ خارجي، ولا توقيع أو تحويل أو منح استحقاقات. المصدر هو لقطة البيانات العامة المتاحة وقد تكون جزئية؛ والتحديث الدوري للذاكرة العامة لا يزال متوقفاً.'
              : 'Read-only mode: no cloud writes, external execution, signing, transfers, or entitlement grants. Input is the available public-cache snapshot and may be partial; automatic public-cache refresh remains paused.'}
          </p>
        </div>
      )}

      <p className="mt-4 rounded-lg border border-cyan-300/15 bg-cyan-300/[0.035] p-3 text-[10px] leading-5 text-cyan-100/75">
        {ar
          ? 'النسخ الاحتياطي: يمكنك تصدير أو استعادة ملفات الوكلاء من ملف JSON دون استخدام السحابة. الاستعادة تستبدل الملفات المحلية الحالية بعد تأكيدك.'
          : 'Backup: export or restore agent profiles with a JSON file without cloud storage. Restoring replaces the current local profiles after your confirmation.'}
      </p>
      <p className="mt-4 rounded-lg border border-amber-300/15 bg-amber-300/[0.035] p-3 text-[10px] leading-5 text-amber-100/80">
        {ar
          ? 'الخصوصية: الأسماء والمهام محفوظة في localStorage على هذا الجهاز وليست مشفرة تلقائياً. لا تضع كلمات مرور أو مفاتيح أو عبارات استرداد أو معلومات دفع في الملفات.'
          : 'Privacy: names and missions are stored in this device’s localStorage and are not automatically encrypted. Do not enter passwords, keys, recovery phrases, or payment details.'}
      </p>
    </section>
  );
}
