'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { buildGuideReply } from '@/lib/guide-assistant.mjs';

type Message = { id: number; role: 'assistant' | 'user'; text: string; locale: string; source?: string };
type AssistantMode = 'workers_ai' | 'gemini' | 'local_fallback';

const LABELS: Record<string, {
  title: string; subtitle: string; placeholder: string; send: string; clear: string;
  local: string; connected: string; workersAi: string; thinking: string; privacy: string;
}> = {
  en: {
    title: 'Obsidian AI Brain · Foresight assistant',
    subtitle: 'A multilingual guide with a verified read-only 4D snapshot during Neural 4D handoff or model mode.',
    placeholder: 'Ask Obsidian AI Brain about the app or its 4D observatory…',
    send: 'Send', clear: 'Clear conversation', local: 'Local guide · AI gated', connected: 'Gemini · 4D snapshot', workersAi: 'Cloudflare Workers AI · 4D snapshot', thinking: 'Checking the guide…',
    privacy: 'When enabled, your redacted question and limited aggregate 4D metadata are processed by Cloudflare Workers AI. Cloudflare states that standard stateless inference does not retain prompts or responses after processing and does not use them to train models. The Gemini alternative remains separately gated. Do not submit personal, wallet, payment or confidential data.',
  },
  ar: {
    title: 'Obsidian AI Brain · مساعد Foresight',
    subtitle: 'مرشد متعدد اللغات يتيح لقطة 4D موثّقة للقراءة فقط عند الانتقال من Neural 4D أو عند تفعيل النموذج.',
    placeholder: 'اسأل Obsidian AI Brain عن التطبيق أو مرصد 4D…',
    send: 'إرسال', clear: 'مسح المحادثة', local: 'المرشد المحلي · الذكاء الاصطناعي مقيّد', connected: 'Gemini · بيانات 4D', workersAi: 'Cloudflare Workers AI · بيانات 4D', thinking: 'يجري التحقق من الإجابة…',
    privacy: 'عند التفعيل تُعالج سؤالك بعد تنقيح الأنماط الحساسة وبيانات 4D الإجمالية المحدودة عبر Cloudflare Workers AI. توضح Cloudflare أن الاستدلال القياسي غير المعتمد على التخزين لا يحتفظ بالمطالبات أو الردود بعد المعالجة ولا يستخدمها لتدريب النماذج. يظل بديل Gemini خاضعًا لبوابة منفصلة. لا ترسل بيانات شخصية أو محفظة أو مدفوعات أو بيانات سرية.',
  },
  fr: {
    title: 'Obsidian AI Brain · Assistant Foresight',
    subtitle: 'Guide multilingue avec instantané 4D vérifié en lecture seule lors du passage depuis Neural 4D ou du mode IA.',
    placeholder: 'Interrogez Obsidian AI Brain sur l’application ou l’observatoire 4D…',
    send: 'Envoyer', clear: 'Effacer la conversation', local: 'Guide local · IA verrouillée', connected: 'Gemini · instantané 4D', workersAi: 'Cloudflare Workers AI · instantané 4D', thinking: 'Vérification…',
    privacy: 'Lorsque cette fonction est activée, la question expurgée et les métadonnées 4D agrégées sont traitées par Cloudflare Workers AI. Cloudflare indique que l’inférence standard sans état ne conserve pas les entrées ni les réponses après traitement et ne les utilise pas pour entraîner des modèles. Gemini reste soumis à une validation distincte. Ne transmettez aucune donnée personnelle, financière ou de portefeuille.',
  },
  id: {
    title: 'Obsidian AI Brain · Asisten Foresight',
    subtitle: 'Panduan multibahasa dengan snapshot 4D terverifikasi hanya-baca saat masuk dari Neural 4D atau mode AI.',
    placeholder: 'Tanyakan tentang aplikasi atau observatorium 4D…',
    send: 'Kirim', clear: 'Hapus percakapan', local: 'Panduan lokal · AI terkunci', connected: 'Gemini · snapshot 4D', workersAi: 'Cloudflare Workers AI · snapshot 4D', thinking: 'Memeriksa…',
    privacy: 'Saat aktif, pertanyaan yang telah disamarkan dan metadata 4D agregat diproses oleh Cloudflare Workers AI. Cloudflare menyatakan inferensi standar tanpa status tidak menyimpan prompt atau respons setelah diproses dan tidak menggunakannya untuk melatih model. Gemini tetap memerlukan persetujuan terpisah. Jangan kirim data pribadi, dompet, pembayaran, atau rahasia.',
  },
  vi: {
    title: 'Obsidian AI Brain · Trợ lý Foresight',
    subtitle: 'Hướng dẫn đa ngôn ngữ với ảnh chụp 4D đã xác minh, chỉ đọc khi chuyển từ Neural 4D hoặc bật chế độ AI.',
    placeholder: 'Hỏi Obsidian AI Brain về ứng dụng hoặc đài quan sát 4D…',
    send: 'Gửi', clear: 'Xóa cuộc trò chuyện', local: 'Hướng dẫn cục bộ · AI bị khóa', connected: 'Gemini · ảnh chụp 4D', workersAi: 'Cloudflare Workers AI · ảnh chụp 4D', thinking: 'Đang kiểm tra…',
    privacy: 'Khi bật, câu hỏi đã được lọc và siêu dữ liệu 4D tổng hợp được xử lý bởi Cloudflare Workers AI. Cloudflare cho biết suy luận tiêu chuẩn không trạng thái không lưu giữ prompt hoặc phản hồi sau khi xử lý và không dùng chúng để huấn luyện mô hình. Gemini vẫn cần phê duyệt riêng. Không gửi dữ liệu cá nhân, ví, thanh toán hoặc bí mật.',
  },
};

const SUGGESTIONS: Record<string, string[]> = {
  en: ['How do evidence labels work?', 'How does the 4D engine use Pi Mainnet telemetry?', 'What can Hermes do?', 'Which features are draft-only?'],
  ar: ['كيف تعمل تصنيفات الأدلة؟', 'كيف يستخدم محرك 4D بيانات Pi Mainnet؟', 'ما الذي يستطيع Hermes فعله؟', 'ما الميزات التي ما زالت مسودات؟'],
  fr: ['Comment fonctionnent les niveaux de preuve ?', 'Comment le moteur 4D utilise-t-il Pi Mainnet ?', 'Que peut faire Hermes ?', 'Quelles fonctions restent des brouillons ?'],
  id: ['Bagaimana label bukti bekerja?', 'Bagaimana mesin 4D memakai telemetri Pi Mainnet?', 'Apa yang dapat dilakukan Hermes?', 'Fitur mana yang masih berupa draf?'],
  vi: ['Nhãn bằng chứng hoạt động thế nào?', 'Động cơ 4D dùng dữ liệu Pi Mainnet ra sao?', 'Hermes có thể làm gì?', 'Tính năng nào vẫn chỉ là bản nháp?'],
};

const NEURAL4D_STARTER_QUESTION = 'حلّل حالة مرصد 4D الحالية للشبكة النشطة. وضّح حداثة المصادر، أساس نبض سجل Pi، مؤشر Rnext بوصفه تقديرًا إرشاديًا، حالة Hermes، الفجوات، وما إذا كانت أي حلول مجرد مسودات. ميّز القياسات الفعلية عن المؤشرات البديلة، ولا تفترض قيمًا غير متاحة.';

export default function UserGuideAssistant() {
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState(() => searchParams.get('from') === 'neural4d' ? NEURAL4D_STARTER_QUESTION : '');
  const [counter, setCounter] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<AssistantMode>('local_fallback');
  const [include4DSnapshot, setInclude4DSnapshot] = useState(() => searchParams.get('from') === 'neural4d');

  const currentLocale = useMemo(() => messages.at(-1)?.locale || 'ar', [messages]);
  const labels = LABELS[currentLocale] || LABELS.en;

  async function send(value = draft) {
    const text = value.trim();
    if (!text || busy) return;
    setBusy(true);
    const nextId = counter + 1;
    setCounter(nextId + 2);
    setDraft('');
    try {
      const response = await fetch('/api/abu-saiden', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ question: text, include4DSnapshot }),
        signal: AbortSignal.timeout(26_000),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload || typeof payload.answer !== 'string' || !payload.answer.trim()) {
        throw new Error('assistant_unavailable');
      }
      const answerMode: AssistantMode = payload.mode === 'workers_ai' ? 'workers_ai' : payload.mode === 'gemini' ? 'gemini' : 'local_fallback';
      const locale = typeof payload.locale === 'string' && LABELS[payload.locale] ? payload.locale : 'en';
      setMode(answerMode);
      setMessages((existing) => [
        ...existing,
        { id: nextId, role: 'user', text, locale },
        {
          id: nextId + 1, role: 'assistant', text: payload.answer.trim(), locale,
          source: answerMode === 'workers_ai'
            ? 'Obsidian AI Brain · Cloudflare Workers AI · 4D ' + (payload.fourDSnapshotStatus || 'unavailable')
            : answerMode === 'gemini'
              ? 'Obsidian AI Brain · Gemini · 4D ' + (payload.fourDSnapshotStatus || 'unavailable')
              : payload.fourDSnapshotStatus && payload.fourDSnapshotStatus !== 'not_loaded'
                ? 'Obsidian AI Brain · local guide · 4D ' + payload.fourDSnapshotStatus
                : 'Obsidian AI Brain · local guide',
        },
      ]);
    } catch {
      const fallback = buildGuideReply(text);
      setMode('local_fallback');
      setMessages((existing) => [
        ...existing,
        { id: nextId, role: 'user', text, locale: fallback.locale },
        { id: nextId + 1, role: 'assistant', text: fallback.answer, locale: fallback.locale, source: 'Obsidian AI Brain · offline fallback' },
      ]);
    } finally {
      setInclude4DSnapshot(false);
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send();
  }
  const statusLabel = busy ? labels.thinking : mode === 'workers_ai' ? labels.workersAi : mode === 'gemini' ? labels.connected : labels.local;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-6 px-4 py-10 text-white sm:px-6">
      <header className="space-y-3">
        <Link href="/" className="inline-flex min-h-11 items-center text-sm text-violet-300 hover:text-violet-200">← Foresight Paths</Link>
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-violet-300">Obsidian AI Brain · Multilingual · 4D aware</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{labels.title}</h1>
        <p className="max-w-2xl text-sm leading-6 text-slate-300">{labels.subtitle}</p>
        <p role="status" aria-live="polite" className="inline-flex rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300">{statusLabel}</p>
      </header>
      <section aria-label="Conversation" aria-busy={busy} className="flex min-h-[420px] flex-col gap-4 rounded-2xl border border-white/10 bg-[#11111b] p-4 sm:p-6">
        {messages.length === 0 ? (
          <div className="space-y-4">
            <div className="max-w-2xl rounded-2xl rounded-tl-sm bg-violet-950/70 p-4 text-sm leading-7 text-violet-50">{buildGuideReply('مرحبا').answer}</div>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.ar.map((suggestion) => (
                <button key={suggestion} type="button" disabled={busy} onClick={() => void send(suggestion)} className="inline-flex min-h-11 items-center rounded-full border border-white/10 px-3 py-2 text-left text-xs text-slate-300 hover:border-violet-400/60 hover:text-white disabled:opacity-50">{suggestion}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((message) => (
              <div key={message.id} className={message.role === 'user' ? 'ml-auto max-w-[90%] rounded-2xl rounded-tr-sm bg-white/10 p-4 text-sm leading-7 text-white' : 'max-w-[95%] rounded-2xl rounded-tl-sm bg-violet-950/70 p-4 text-sm leading-7 text-violet-50'}>
                <p className="mb-1 text-[10px] uppercase tracking-wider text-slate-400">{message.role === 'user' ? 'You' : message.source} · {message.locale.toUpperCase()}</p>
                <p dir={message.locale === 'ar' ? 'rtl' : 'auto'}>{message.text}</p>
              </div>
            ))}
          </div>
        )}
        {busy && <p className="text-sm text-violet-200" role="status">{labels.thinking}</p>}
      </section>
      <div className="flex flex-wrap gap-2">
        {(SUGGESTIONS[currentLocale] || SUGGESTIONS.ar).map((suggestion) => (
          <button key={suggestion} type="button" disabled={busy} onClick={() => void send(suggestion)} className="inline-flex min-h-11 items-center rounded-full border border-white/10 px-3 py-2 text-left text-xs text-slate-300 hover:border-violet-400/60 hover:text-white disabled:opacity-50">{suggestion}</button>
        ))}
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <label className="sr-only" htmlFor="guide-question">Question</label>
        <input id="guide-question" value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy} maxLength={1200} placeholder={labels.placeholder} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#11111b] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-400 disabled:opacity-60" />
        <button type="submit" disabled={!draft.trim() || busy} className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40">{busy ? '…' : labels.send}</button>
      </form>
      <div className="flex justify-between text-xs text-slate-500">
        <span>English · العربية · Français · Bahasa Indonesia · Tiếng Việt</span>
        <button type="button" onClick={() => { setMessages([]); setDraft(''); setMode('local_fallback'); }} disabled={busy} className="hover:text-slate-300 disabled:opacity-50">{labels.clear}</button>
      </div>
      <p className="text-xs leading-5 text-slate-500">{labels.privacy}</p>
      <p className="text-xs leading-5 text-slate-500">This assistant is informational, not a live financial advisor or source-verification engine. It never makes payments, runs agents, signs contracts or deploys software.</p>
    </main>
  );
}
