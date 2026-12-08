'use client';

import { useMemo, useState } from 'react';
import type { AppLocale } from '@/lib/types';
import { getCyberDefensePlaybooks } from '@/lib/cyber-defense-playbooks.mjs';

export default function CyberDefensePlaybooks({ locale }: { locale: AppLocale }) {
  const copy = getCyberDefensePlaybooks(locale);
  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState('');
  const total = useMemo(() => copy.stages.reduce((sum, stage) => sum + stage.tasks.length, 0), [copy]);
  const done = Object.values(completed).filter(Boolean).length;

  const toggle = (key: string) => {
    setCompleted((current) => ({ ...current, [key]: !current[key] }));
    setMessage('');
  };

  const copyChecklist = async () => {
    const content = copy.stages.map((stage) => [
      stage.title,
      stage.objective,
      ...stage.tasks.map((task, index) => `${completed[`${stage.id}-${index}`] ? '[x]' : '[ ]'} ${task}`),
      `Exit: ${stage.exit}`,
    ].join('\n')).join('\n\n');
    try {
      await navigator.clipboard.writeText(content);
      setMessage(copy.copied);
    } catch {
      setMessage(copy.copyFailed);
    }
  };

  return (
    <section aria-labelledby="cyber-defense-playbooks-title" dir={locale === 'ar' ? 'rtl' : 'ltr'} className="mx-4 my-4 rounded-2xl border border-cyan-300/20 bg-[#0B1220] p-4 shadow-xl md:mx-6 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="cyber-defense-playbooks-title" className="text-lg font-bold text-white">{copy.title}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-white/60">{copy.description}</p>
        </div>
        <button type="button" onClick={() => void copyChecklist()} className="rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/15">
          {copy.copy}
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-3">
        <p className="text-xs leading-5 text-amber-100/90">{copy.safety}</p>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-xs text-white/65">
        <span>{copy.progress}</span>
        <span className="font-semibold tabular-nums text-cyan-100">{done}/{total}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-cyan-300 transition-all" style={{ width: total ? `${Math.min(100, (done / total) * 100)}%` : '0%' }} />
      </div>

      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {copy.stages.map((stage) => (
          <article key={stage.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
            <h3 className="text-sm font-bold text-white">{stage.title}</h3>
            <p className="mt-2 text-xs leading-5 text-cyan-100/80">{stage.objective}</p>
            <p className="mt-2 text-[11px] leading-5 text-white/45">{stage.when}</p>
            <ul className="mt-3 space-y-2">
              {stage.tasks.map((task, index) => {
                const key = `${stage.id}-${index}`;
                return (
                  <li key={key}>
                    <label className="flex cursor-pointer items-start gap-2 text-xs leading-5 text-white/75">
                      <input type="checkbox" checked={Boolean(completed[key])} onChange={() => toggle(key)} className="mt-1 h-3.5 w-3.5 shrink-0 accent-cyan-300" />
                      <span className={completed[key] ? 'text-white/40 line-through' : ''}>{task}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 rounded-lg border border-emerald-300/10 bg-emerald-300/[0.04] p-2">
              <p className="text-[10px] font-semibold text-emerald-100">{locale === 'ar' ? 'شرط إغلاق المرحلة' : 'Stage exit criteria'}</p>
              <p className="mt-1 text-[11px] leading-5 text-white/60">{stage.exit}</p>
            </div>
          </article>
        ))}
      </div>
      {message && <p role="status" className="mt-3 text-xs text-cyan-100/80">{message}</p>}
    </section>
  );
}
