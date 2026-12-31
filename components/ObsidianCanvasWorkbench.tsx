'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Cloud, Download, FileJson, FileText, FolderOpen, Network, Plus, RefreshCw, Save, Search, ShieldCheck, Trash2, Upload } from 'lucide-react';
import PortalFrame from '@/components/PortalFrame';
import { isRtlLocale, getServerLocaleSnapshot, getStoredLocaleSnapshot, subscribeToLocale } from '@/lib/i18n';
import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';
import {
  buildMarkdownNote,
  buildVaultCanvas,
  createLocalVaultNoteId,
  normalizeVaultNote,
  parseMarkdownNote,
  parseVaultBackup,
  serializeVaultBackup,
  persistLocalVaultNotes,
  readLocalVaultNotes,
  removeLocalVaultNote,
  getLocalVaultNotesSnapshot,
  getServerLocalVaultNotesSnapshot,
  subscribeToLocalVaultNotes,
} from '@/lib/obsidian/pioneer-vault.mjs';
import { validateJsonCanvas } from '@/lib/obsidian/json-canvas.mjs';
import { encryptLocalVaultBackup, decryptLocalVaultBackup } from '@/lib/obsidian/local-vault-crypto.mjs';
import { AUTO_SYNC_PREF_KEY, buildAutoSyncNotes, mergeAutoSyncNotes } from '@/lib/obsidian/auto-sync.mjs';
import { derivePiLedgerPulse, normalizePiMainnetHeartbeat } from '@/lib/obsidian/pi-mainnet-heartbeat.mjs';

type VaultNote = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  sourceUrl: string;
  createdAt: string;
  updatedAt: string;
};
type Draft = { title: string; body: string; tags: string; sourceUrl: string };
type CanvasNode = {
  id: string; type: 'text' | 'file' | 'link' | 'group';
  x: number; y: number; width: number; height: number;
  text?: string; file?: string; url?: string; label?: string; color?: string;
};
type CanvasEdge = { id: string; fromNode: string; toNode: string; label?: string };
type CanvasDoc = { nodes: CanvasNode[]; edges: CanvasEdge[] };

const EMPTY_DRAFT: Draft = { title: '', body: '', tags: '', sourceUrl: '' };
const COPY = withLocaleTreeFallback({
  en: {
    title: 'PioneerVault — Obsidian Brain',
    subtitle: 'A private, local-first knowledge workspace for Foresight notes, source evidence and linked Canvas maps.',
    eyebrow: 'FORESIGHT · LOCAL KNOWLEDGE LAYER',
    newNote: 'New note', search: 'Search notes and evidence', allTags: 'All tags',
    notes: 'Notes', nodes: 'Canvas nodes', links: 'Knowledge links',
    local: 'Local-only vault', stored: 'Saved on this device', tabOnly: 'Saved for this tab only; browser storage is unavailable.',
    titleLabel: 'Note title', bodyLabel: 'Markdown content', tagsLabel: 'Tags (comma separated)',
    sourceLabel: 'Source URL (optional)', save: 'Save note', delete: 'Delete note',
    exportNote: 'Export .md', importFiles: 'Import files', backup: 'Export vault backup',
    encryptedBackup: 'Export encrypted backup', backupPassphrase: 'Backup passphrase',
    backupPassphraseHelp: 'Use 12–256 characters. This passphrase is not saved or sent anywhere; keep it safe because it cannot be recovered.',
    backupPassphraseRequired: 'Enter a passphrase of at least 12 characters before encrypting or restoring.',
    encryptedBackupReady: 'Encrypted PioneerVault backup exported. Keep the passphrase separately.',
    importedEncryptedBackup: 'Encrypted PioneerVault backup decrypted and merged locally.',
    encryptedBackupHelp: 'Creates an encrypted file in this browser. The passphrase never leaves this device.',
    cloudTitle: 'Optional encrypted cloud backup',
    cloudHelp: 'Manual backup only. Your notes are encrypted in this browser before upload and are available only after you sign in with Pi. The passphrase and readable notes never leave this browser. One backup per account (up to 1.5 MB). Each new upload replaces the previous backup, so download an older copy first if you want to keep it. For larger vaults, use the local encrypted export.',
    cloudCheck: 'Check cloud copy',
    cloudUpload: 'Upload encrypted copy',
    cloudDownload: 'Download encrypted copy',
    cloudRestore: 'Restore to this device',
    cloudRestoreConfirm: 'Merge the decrypted cloud copy into this device? Existing local notes stay in place; duplicate note IDs are remapped.',
    cloudRestored: 'Encrypted cloud copy decrypted and merged into this device.',
    cloudDelete: 'Delete cloud copy',
    cloudDeleteConfirm: 'Permanently delete this encrypted cloud copy for your current Pi account? Your local vault will not be changed.',
    cloudDeleted: 'Encrypted cloud copy deleted. Your local vault is unchanged.',
    cloudDisabled: 'Encrypted cloud backup is currently unavailable. Your local encrypted export remains available.',
    cloudSignIn: 'Sign in with Pi to access your private encrypted cloud copy.',
    cloudNoCopy: 'No encrypted cloud copy has been saved for this Pi account yet.',
    cloudUploaded: 'Encrypted cloud copy saved successfully.',
    cloudDownloaded: 'Encrypted cloud copy downloaded. Use Import files on another device and enter the same passphrase.',
    cloudConflict: 'The cloud copy changed on another device. Check its status and retry so a newer copy is not overwritten.',
    cloudStorageLimit: 'The available cloud backup space has reached its limit. Your previous backup is unchanged; use the local encrypted export.',
    cloudUnavailable: 'The encrypted cloud copy is temporarily unavailable. Your local vault is unchanged.',
    cloudPrivacy: 'Your passphrase and readable notes stay in this browser. Only the encrypted backup is uploaded when you choose to do so; backups are manual and do not update automatically.',
    buildGraph: 'Build knowledge graph', notesView: 'Notes', canvasView: 'Canvas graph',
    emptyNotes: 'No notes yet. Create your first note or import Markdown.',
    selectNote: 'Select a note or create a new one to begin editing.',
    preview: 'Knowledge graph preview', connections: 'Explicit connections',
    noConnections: 'No explicit wiki links or source links in this Canvas.',
    noGraph: 'Create a note to build the first graph.',
    importedMarkdown: 'Markdown note imported locally.',
    importedBackup: 'Vault backup merged locally.',
    importedCanvas: 'Canvas validated and opened locally.',
    saved: 'Note saved in PioneerVault.',
    deleted: 'Note removed from this device.',
    graphReady: 'Knowledge graph built from saved notes and explicit [[wikilinks]].',
    backupReady: 'PioneerVault backup exported.',
    importFailed: 'Import failed validation. Nothing was uploaded or executed.',
    titleRequired: 'Enter a title before saving.',
    safeNotice: 'Imported Markdown is shown as text. HTML, scripts, embeds and plugin instructions are never executed.',
    noSource: 'No source URL supplied',
    openSource: 'Open source',
    exportBlocked: 'The file could not be validated for export.',
    sourceInvalid: 'Source URL must be a valid HTTP(S) address without credentials.',
    importedCount: 'Imported notes',
    backupHelp: 'Portable JSON backup; it contains only notes saved in this browser vault.',
    privacy: 'Your vault stays in browser storage on this device unless you choose to create or upload an encrypted backup.',
    autoSyncTitle: 'Auto-sync engine',
    autoSyncHelp: 'On open (and every 10 minutes while open) PioneerVault collects the current news, disaster sensing and Pi Mainnet heartbeat into linked local notes. Summaries use deterministic rules — counts, tallies, keyword frequency, freshness. No AI model, paid or free, produces them, and your own notes are never overwritten.',
    autoSyncOn: 'Auto-sync on', autoSyncOff: 'Auto-sync off', autoSyncNow: 'Sync now',
    autoSyncing: 'Syncing…', autoSyncNever: 'Not synced yet in this session.',
    autoSyncDone: 'Last synced', autoSyncFailed: 'Auto-sync could not reach the public feeds; existing notes are unchanged.',
  },
  ar: {
    title: 'PioneerVault — عقل Obsidian',
    subtitle: 'مساحة معرفة خاصة ومحلية لملاحظات Foresight والأدلة المصدرية وخرائط Canvas المترابطة.',
    eyebrow: 'FORESIGHT · طبقة المعرفة المحلية',
    newNote: 'ملاحظة جديدة', search: 'ابحث في الملاحظات والأدلة', allTags: 'كل الوسوم',
    notes: 'الملاحظات', nodes: 'عُقد Canvas', links: 'روابط المعرفة',
    local: 'خزنة محلية فقط', stored: 'محفوظ على هذا الجهاز', tabOnly: 'حُفظ لهذه الصفحة فقط؛ تخزين المتصفح غير متاح.',
    titleLabel: 'عنوان الملاحظة', bodyLabel: 'محتوى Markdown', tagsLabel: 'الوسوم (مفصولة بفواصل)',
    sourceLabel: 'رابط المصدر (اختياري)', save: 'حفظ الملاحظة', delete: 'حذف الملاحظة',
    exportNote: 'تصدير .md', importFiles: 'استيراد ملفات', backup: 'نسخة احتياطية للخزنة',
    encryptedBackup: 'تصدير نسخة مشفّرة', backupPassphrase: 'عبارة مرور النسخة الاحتياطية',
    backupPassphraseHelp: 'استخدم 12–256 حرفاً. لا تُحفظ عبارة المرور ولا تُرسل إلى أي خادم؛ احتفظ بها بأمان لأنها لا يمكن استعادتها.',
    backupPassphraseRequired: 'أدخل عبارة مرور لا تقل عن 12 حرفاً قبل التشفير أو الاستعادة.',
    encryptedBackupReady: 'تم تصدير نسخة PioneerVault مشفّرة. احتفظ بعبارة المرور بشكل منفصل.',
    importedEncryptedBackup: 'تم فك تشفير نسخة PioneerVault ودمجها محلياً.',
    encryptedBackupHelp: 'ينشئ ملفاً مشفّراً داخل هذا المتصفح. لا تغادر عبارة المرور هذا الجهاز.',
    cloudTitle: 'نسخة احتياطية سحابية مشفّرة اختيارية',
    cloudHelp: 'نسخ احتياطي يدوي فقط. تُشفّر ملاحظاتك داخل هذا المتصفح قبل رفعها، ولا يمكن الوصول إليها إلا بعد تسجيل الدخول عبر Pi. لا تغادر عبارة المرور أو الملاحظات المقروءة هذا المتصفح. نسخة واحدة لكل حساب (حتى 1.5 ميغابايت). يستبدل كل رفع النسخة السابقة، لذا نزّل النسخة القديمة أولاً إن أردت الاحتفاظ بها. استخدم التصدير المحلي المشفّر للخزن الأكبر.',
    cloudCheck: 'فحص النسخة السحابية',
    cloudUpload: 'رفع النسخة المشفّرة',
    cloudDownload: 'تنزيل النسخة المشفّرة',
    cloudRestore: 'استعادة إلى هذا الجهاز',
    cloudRestoreConfirm: 'هل تريد دمج النسخة السحابية بعد فك تشفيرها في هذا الجهاز؟ ستبقى الملاحظات المحلية الحالية كما هي، وستُغيّر معرفات الملاحظات المتكررة.',
    cloudRestored: 'تم فك تشفير النسخة السحابية ودمجها في هذا الجهاز.',
    cloudDelete: 'حذف النسخة السحابية',
    cloudDeleteConfirm: 'هل تريد حذف النسخة السحابية المشفّرة نهائياً من حساب Pi الحالي؟ لن تتغير الخزنة المحلية.',
    cloudDeleted: 'تم حذف النسخة السحابية المشفّرة. لم تتغير الخزنة المحلية.',
    cloudDisabled: 'النسخ الاحتياطي السحابي المشفّر غير متاح حالياً. يظل التصدير المحلي المشفّر متاحاً.',
    cloudSignIn: 'سجّل الدخول عبر Pi للوصول إلى نسختك السحابية المشفّرة الخاصة.',
    cloudNoCopy: 'لا توجد نسخة سحابية مشفّرة محفوظة لهذا الحساب حتى الآن.',
    cloudUploaded: 'تم حفظ النسخة السحابية المشفّرة بنجاح.',
    cloudDownloaded: 'تم تنزيل النسخة المشفّرة. استخدم «استيراد ملفات» على الجهاز الآخر وأدخل عبارة المرور نفسها.',
    cloudConflict: 'تغيّرت النسخة السحابية من جهاز آخر. افحص الحالة وأعد المحاولة حتى لا تستبدل نسخة أحدث.',
    cloudStorageLimit: 'تم بلوغ الحد المتاح للنسخ الاحتياطي السحابي. لم تتغير نسختك السابقة؛ استخدم التصدير المحلي المشفّر.',
    cloudUnavailable: 'النسخة السحابية المشفّرة غير متاحة مؤقتاً. لم تتغير خزنتك المحلية.',
    cloudPrivacy: 'تبقى عبارة المرور والملاحظات المقروءة داخل هذا المتصفح. لا تُرفع إلا النسخة المشفّرة عندما تختار ذلك؛ والنسخ يدوي ولا يتحدّث تلقائياً.',
    buildGraph: 'إنشاء خريطة المعرفة', notesView: 'الملاحظات', canvasView: 'رسم Canvas',
    emptyNotes: 'لا توجد ملاحظات بعد. أنشئ أول ملاحظة أو استورد ملف Markdown.',
    selectNote: 'اختر ملاحظة أو أنشئ واحدة جديدة لبدء التحرير.',
    preview: 'معاينة رسم المعرفة', connections: 'الروابط الصريحة',
    noConnections: 'لا توجد روابط Wikilinks أو روابط مصادر صريحة في هذا الرسم.',
    noGraph: 'أنشئ ملاحظة لبناء أول رسم معرفي.',
    importedMarkdown: 'تم استيراد ملاحظة Markdown محلياً.',
    importedBackup: 'تم دمج النسخة الاحتياطية محلياً.',
    importedCanvas: 'تم التحقق من Canvas وفتحه محلياً.',
    saved: 'تم حفظ الملاحظة في PioneerVault.',
    deleted: 'تم حذف الملاحظة من هذا الجهاز.',
    graphReady: 'تم بناء الرسم من الملاحظات المحفوظة وروابط [[wikilinks]] الصريحة.',
    backupReady: 'تم تصدير نسخة PioneerVault الاحتياطية.',
    importFailed: 'فشل التحقق من الملف. لم يتم رفعه أو تنفيذ محتواه.',
    titleRequired: 'أدخل عنواناً قبل الحفظ.',
    safeNotice: 'يُعرض Markdown المستورد كنص فقط. لا يتم تنفيذ HTML أو البرامج النصية أو التضمينات أو تعليمات الإضافات.',
    noSource: 'لم يُضف رابط مصدر',
    openSource: 'فتح المصدر',
    exportBlocked: 'تعذر التحقق من الملف المطلوب تصديره.',
    sourceInvalid: 'يجب أن يكون رابط المصدر HTTP(S) صالحاً دون بيانات اعتماد.',
    importedCount: 'ملاحظات مستوردة',
    backupHelp: 'نسخة JSON قابلة للنقل؛ تحتوي فقط على الملاحظات المحفوظة في خزنة هذا المتصفح.',
    privacy: 'تبقى خزنتك في مساحة المتصفح على هذا الجهاز، ما لم تختر إنشاء نسخة احتياطية مشفّرة أو رفعها.',
    autoSyncTitle: 'محرك المزامنة التلقائية',
    autoSyncHelp: 'عند الفتح (وكل 10 دقائق أثناء الفتح) يجمع PioneerVault الأخبار الحالية ورصد الكوارث ونبض شبكة Pi الرئيسية في ملاحظات محلية مترابطة. الملخصات بقواعد حتمية — عدّ وتصنيف وتكرار كلمات وحداثة — ولا ينتجها أي نموذج AI مدفوع أو مجاني، وملاحظاتك الخاصة لا تُستبدل أبداً.',
    autoSyncOn: 'المزامنة التلقائية مفعّلة', autoSyncOff: 'المزامنة التلقائية متوقفة', autoSyncNow: 'زامن الآن',
    autoSyncing: 'جارٍ المزامنة…', autoSyncNever: 'لم تتم مزامنة بعد في هذه الجلسة.',
    autoSyncDone: 'آخر مزامنة', autoSyncFailed: 'تعذّر وصول المزامنة التلقائية إلى الخلاصات العامة؛ ملاحظاتك الحالية دون تغيير.',
  },
});

function downloadText(fileName: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function parseCanvas(value: unknown): CanvasDoc {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Canvas root must be an object.');
  const root = value as Record<string, unknown>;
  if (!Array.isArray(root.nodes) || !Array.isArray(root.edges)) throw new TypeError('Canvas must contain nodes[] and edges[].');
  const result = validateJsonCanvas(value);
  if (!result.valid) throw new TypeError(result.errors.slice(0, 5).join(' '));
  return value as CanvasDoc;
}

export default function ObsidianCanvasWorkbench() {
  const locale = useSyncExternalStore(subscribeToLocale, getStoredLocaleSnapshot, getServerLocaleSnapshot);
  const copy = COPY[locale];
  const vaultSnapshot = useSyncExternalStore(
    subscribeToLocalVaultNotes,
    getLocalVaultNotesSnapshot,
    getServerLocalVaultNotesSnapshot,
  );
  const notes = JSON.parse(vaultSnapshot) as VaultNote[];
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [mode, setMode] = useState<'notes' | 'canvas'>('notes');
  const [canvas, setCanvas] = useState<CanvasDoc>({ nodes: [], edges: [] });
  const [notice, setNotice] = useState('');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [cloudRevision, setCloudRevision] = useState(0);
  const [cloudExists, setCloudExists] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudState, setCloudState] = useState<'unknown' | 'ready' | 'missing' | 'disabled' | 'error'>('unknown');
  const autoSyncEnabled = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener('storage', onStoreChange);
      window.addEventListener('foresight-paths:autosync-pref', onStoreChange);
      return () => {
        window.removeEventListener('storage', onStoreChange);
        window.removeEventListener('foresight-paths:autosync-pref', onStoreChange);
      };
    },
    () => {
      try { return window.localStorage.getItem(AUTO_SYNC_PREF_KEY) !== 'off'; } catch { return true; }
    },
    () => true,
  );
  const [autoSyncBusy, setAutoSyncBusy] = useState(false);
  const [autoSyncAt, setAutoSyncAt] = useState<string | null>(null);
  const [autoSyncError, setAutoSyncError] = useState(false);
  const autoSyncBusyRef = useRef(false);
  const previousHeartbeatRef = useRef<unknown>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const runAutoSync = useCallback(async () => {
    if (autoSyncBusyRef.current) return;
    autoSyncBusyRef.current = true;
    setAutoSyncBusy(true);
    try {
      const fetchJson = async (url: string) => {
        const response = await fetch(url, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(9000),
        });
        if (!response.ok) throw new Error(url + ' failed');
        return response.json() as Promise<unknown>;
      };
      const [newsResult, heartbeatResult] = await Promise.allSettled([
        fetchJson('/api/news'),
        fetchJson('/api/pi/mainnet-heartbeat'),
      ]);
      if (newsResult.status === 'rejected' && heartbeatResult.status === 'rejected') {
        throw new Error('auto-sync feeds unavailable');
      }
      let heartbeat: unknown = null;
      if (heartbeatResult.status === 'fulfilled') {
        const normalized = normalizePiMainnetHeartbeat(heartbeatResult.value);
        const pulse = derivePiLedgerPulse(previousHeartbeatRef.current, normalized);
        previousHeartbeatRef.current = normalized;
        heartbeat = pulse ? { ...normalized, ...pulse } : normalized;
      }
      const autoNotes = buildAutoSyncNotes({
        newsPayload: newsResult.status === 'fulfilled' ? newsResult.value : null,
        heartbeat,
        now: new Date(),
      });
      // Merge against the freshest vault snapshot so notes saved in another
      // tab during the fetch are preserved; user notes are never replaced.
      const merged = mergeAutoSyncNotes(readLocalVaultNotes(), autoNotes);
      persistLocalVaultNotes(merged.notes);
      setAutoSyncAt(new Date().toISOString());
      setAutoSyncError(false);
    } catch {
      setAutoSyncError(true);
    } finally {
      autoSyncBusyRef.current = false;
      setAutoSyncBusy(false);
    }
  }, []);

  // Auto-sync on open, then every 10 minutes while the vault stays open and
  // visible. The preference is local-only; turning it off stops all fetching.
  useEffect(() => {
    if (!autoSyncEnabled) return;
    queueMicrotask(() => { void runAutoSync(); });
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runAutoSync();
    }, 600_000);
    return () => window.clearInterval(timer);
  }, [autoSyncEnabled, runAutoSync]);

  function toggleAutoSync() {
    const next = !autoSyncEnabled;
    try {
      window.localStorage.setItem(AUTO_SYNC_PREF_KEY, next ? 'on' : 'off');
    } catch { /* preference applies to this tab only */ }
    window.dispatchEvent(new Event('foresight-paths:autosync-pref'));
  }

  const visibleNotes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return notes.filter((note) => {
      const matchesTag = tagFilter === 'all' || note.tags.includes(tagFilter);
      const haystack = [note.title, note.body, ...note.tags].join(' ').toLowerCase();
      return matchesTag && (!query || haystack.includes(query));
    });
  }, [notes, search, tagFilter]);
  const allTags = useMemo(() => [...new Set(notes.flatMap((note) => note.tags))].sort(), [notes]);
  const selectedNote = notes.find((note) => note.id === activeId) || null;

  function chooseNote(note: VaultNote) {
    setActiveId(note.id);
    setDraft({ title: note.title, body: note.body, tags: note.tags.join(', '), sourceUrl: note.sourceUrl });
    setMode('notes');
  }

  function startNewNote() {
    setActiveId('__new__');
    setDraft(EMPTY_DRAFT);
    setMode('notes');
  }

  function saveNote() {
    if (!draft.title.trim()) { setNotice(copy.titleRequired); return; }
    try {
      const oldNote = notes.find((note) => note.id === activeId);
      const now = new Date().toISOString();
      const updated = normalizeVaultNote({
        id: activeId && activeId !== '__new__' ? activeId : createLocalVaultNoteId(),
        title: draft.title,
        body: draft.body,
        tags: draft.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        sourceUrl: draft.sourceUrl.trim(),
        createdAt: oldNote?.createdAt || now,
        updatedAt: now,
      });
      const result = persistLocalVaultNotes([updated, ...notes.filter((note) => note.id !== updated.id)]);
      setActiveId(updated.id);
      setDraft({ title: updated.title, body: updated.body, tags: updated.tags.join(', '), sourceUrl: updated.sourceUrl });
      setNotice(result.persisted ? copy.saved : copy.tabOnly);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.importFailed);
    }
  }

  function deleteNote() {
    if (!activeId || activeId === '__new__') return;
    const result = removeLocalVaultNote(activeId);
    setActiveId(null);
    setDraft(EMPTY_DRAFT);
    setNotice(result.persisted ? copy.deleted : copy.tabOnly);
  }

  function exportMarkdown() {
    try {
      const now = new Date().toISOString();
      const note = normalizeVaultNote({
        id: activeId && activeId !== '__new__' ? activeId : createLocalVaultNoteId(),
        title: draft.title,
        body: draft.body,
        tags: draft.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        sourceUrl: draft.sourceUrl.trim(),
        createdAt: selectedNote?.createdAt || now,
        updatedAt: now,
      });
      const fileName = note.title.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60) || 'pioneervault-note';
      downloadText(fileName + '.md', buildMarkdownNote(note), 'text/markdown;charset=utf-8');
      setNotice(copy.exportNote);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.exportBlocked);
    }
  }

  function exportBackup() {
    try {
      downloadText('pioneervault-backup.json', serializeVaultBackup(notes), 'application/json;charset=utf-8');
      setNotice(copy.backupReady);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.exportBlocked);
    }
  }

  async function exportEncryptedBackup() {
    if (backupPassphrase.length < 12 || backupPassphrase.length > 256) {
      setNotice(copy.backupPassphraseRequired);
      return;
    }
    try {
      const envelope = await encryptLocalVaultBackup(notes, backupPassphrase);
      downloadText('pioneervault-encrypted-backup.json', JSON.stringify(envelope, null, 2), 'application/json;charset=utf-8');
      setNotice(copy.encryptedBackupReady);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.exportBlocked);
    } finally {
      setBackupPassphrase('');
    }
  }

  function buildGraph() {
    try {
      setCanvas(buildVaultCanvas(notes));
      setMode('canvas');
      setNotice(copy.graphReady);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.noGraph);
    }
  }

  async function readCloudBackup(includeEnvelope = false) {
    const url = includeEnvelope ? '/api/obsidian/d1-sync?includeEnvelope=1' : '/api/obsidian/d1-sync';
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok || !payload || payload.ok !== true) {
      const code = typeof payload?.code === 'string' ? payload.code : '';
      const message = response.status === 401 ? copy.cloudSignIn
        : code === 'PI_OBSIDIAN_D1_SYNC_DISABLED' ? copy.cloudDisabled
        : code === 'D1_CLOUD_STORAGE_CEILING' ? copy.cloudStorageLimit
        : response.status === 409 ? copy.cloudConflict
        : copy.cloudUnavailable;
      throw new Error(message);
    }
    return payload;
  }

  async function checkCloudBackup() {
    setCloudBusy(true);
    try {
      const status = await readCloudBackup(false);
      const revision = Number(status.revision);
      setCloudRevision(Number.isSafeInteger(revision) && revision >= 0 ? revision : 0);
      setCloudExists(status.hasCloudCopy === true);
      setCloudState(status.hasCloudCopy === true ? 'ready' : 'missing');
      setNotice(status.hasCloudCopy === true
        ? copy.cloudTitle + ' · revision ' + revision
        : copy.cloudNoCopy);
    } catch (error) {
      const message = error instanceof Error ? error.message : copy.cloudUnavailable;
      setCloudState(message === copy.cloudDisabled ? 'disabled' : 'error');
      setNotice(message);
    } finally {
      setCloudBusy(false);
    }
  }

  async function uploadEncryptedCloudBackup() {
    if (!notes.length || backupPassphrase.length < 12 || backupPassphrase.length > 256) {
      setNotice(copy.backupPassphraseRequired);
      return;
    }
    setCloudBusy(true);
    try {
      const status = await readCloudBackup(false);
      const expectedRevision = Number(status.revision);
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw new Error(copy.cloudUnavailable);
      }
      const envelope = await encryptLocalVaultBackup(notes, backupPassphrase);
      const response = await fetch('/api/obsidian/d1-sync', {
        method: 'PUT',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ expectedRevision, envelope }),
      });
      const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok || !payload || payload.ok !== true) {
        if (response.status === 409) {
          if (Number.isSafeInteger(Number(payload?.currentRevision))) {
            setCloudRevision(Number(payload?.currentRevision));
          }
          setCloudState('error');
          throw new Error(copy.cloudConflict);
        }
        if (payload?.code === 'D1_CLOUD_STORAGE_CEILING') throw new Error(copy.cloudStorageLimit);
        if (payload?.code === 'PI_OBSIDIAN_D1_SYNC_DISABLED') {
          setCloudState('disabled');
          throw new Error(copy.cloudDisabled);
        }
        if (response.status === 401) throw new Error(copy.cloudSignIn);
        throw new Error(copy.cloudUnavailable);
      }
      const revision = Number(payload.revision);
      setCloudRevision(Number.isSafeInteger(revision) ? revision : expectedRevision + 1);
      setCloudExists(true);
      setCloudState('ready');
      setNotice(copy.cloudUploaded + ' · revision ' + String(revision));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.cloudUnavailable);
    } finally {
      setBackupPassphrase('');
      setCloudBusy(false);
    }
  }

  function downloadEncryptedCloudFile(envelope: unknown) {
    const content = JSON.stringify(envelope, null, 2);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'pioneervault-d1-encrypted-cloud-copy.json';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  async function downloadEncryptedCloudBackup() {
    setCloudBusy(true);
    try {
      const payload = await readCloudBackup(true);
      if (payload.hasCloudCopy !== true || !payload.envelope) {
        setCloudRevision(0);
        setCloudExists(false);
        setCloudState('missing');
        setNotice(copy.cloudNoCopy);
        return;
      }
      const revision = Number(payload.revision);
      if (!Number.isSafeInteger(revision) || revision < 1) throw new Error(copy.cloudUnavailable);
      downloadEncryptedCloudFile(payload.envelope);
      setCloudRevision(revision);
      setCloudExists(true);
      setCloudState('ready');
      setNotice(copy.cloudDownloaded);
    } catch (error) {
      const message = error instanceof Error ? error.message : copy.cloudUnavailable;
      setCloudState(message === copy.cloudDisabled ? 'disabled' : 'error');
      setNotice(message);
    } finally {
      setCloudBusy(false);
    }
  }

  async function restoreEncryptedCloudBackup() {
    if (backupPassphrase.length < 12 || backupPassphrase.length > 256) {
      setNotice(copy.backupPassphraseRequired);
      return;
    }
    setCloudBusy(true);
    try {
      const payload = await readCloudBackup(true);
      if (payload.hasCloudCopy !== true || !payload.envelope) {
        setCloudRevision(0);
        setCloudExists(false);
        setCloudState('missing');
        setNotice(copy.cloudNoCopy);
        return;
      }
      const revision = Number(payload.revision);
      if (!Number.isSafeInteger(revision) || revision < 1) {
        throw new Error(copy.cloudUnavailable);
      }

      // Decrypt entirely in this browser; no passphrase or plaintext is sent to D1.
      const restored = await decryptLocalVaultBackup(payload.envelope, backupPassphrase);
      if (!restored || !Array.isArray(restored.notes)) {
        throw new Error(copy.importFailed);
      }
      if (!window.confirm(copy.cloudRestoreConfirm)) return;

      const occupied = new Set(notes.map((note) => note.id));
      const imported = restored.notes.map((note) => {
        if (!occupied.has(note.id)) {
          occupied.add(note.id);
          return note;
        }
        const replacement = { ...note, id: createLocalVaultNoteId() };
        occupied.add(replacement.id);
        return replacement;
      });
      const result = persistLocalVaultNotes([...imported, ...notes]);
      const first = imported[0];
      if (first) chooseNote(first);
      setMode('notes');
      setCloudRevision(revision);
      setCloudExists(true);
      setCloudState('ready');
      setNotice(result.persisted
        ? copy.cloudRestored + ' (' + imported.length + ')'
        : copy.tabOnly);
    } catch (error) {
      const message = error instanceof Error ? error.message : copy.cloudUnavailable;
      setCloudState(message === copy.cloudDisabled ? 'disabled' : 'error');
      setNotice(message);
    } finally {
      setBackupPassphrase('');
      setCloudBusy(false);
    }
  }

  async function deleteEncryptedCloudBackup() {
    setCloudBusy(true);
    try {
      const current = await readCloudBackup(false);
      const expectedRevision = Number(current.revision);
      if (current.hasCloudCopy !== true) {
        setCloudExists(false);
        setCloudRevision(0);
        setCloudState('missing');
        setNotice(copy.cloudNoCopy);
        return;
      }
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
        throw new Error(copy.cloudUnavailable);
      }
      if (!window.confirm(copy.cloudDeleteConfirm)) return;
      const response = await fetch('/api/obsidian/d1-sync', {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ expectedRevision }),
      });
      const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok || !payload || payload.ok !== true) {
        if (response.status === 409) {
          const currentRevision = Number(payload?.currentRevision);
          if (Number.isSafeInteger(currentRevision) && currentRevision > 0) {
            setCloudRevision(currentRevision);
            setCloudExists(true);
            setCloudState('ready');
          }
          throw new Error(copy.cloudConflict);
        }
        if (response.status === 401) throw new Error(copy.cloudSignIn);
        if (payload?.code === 'PI_OBSIDIAN_D1_SYNC_DISABLED') throw new Error(copy.cloudDisabled);
        throw new Error(copy.cloudUnavailable);
      }
      setCloudExists(false);
      setCloudRevision(0);
      setCloudState('missing');
      setNotice(copy.cloudDeleted);
    } catch (error) {
      const message = error instanceof Error ? error.message : copy.cloudUnavailable;
      setCloudState(message === copy.cloudDisabled ? 'disabled' : 'error');
      setNotice(message);
    } finally {
      setCloudBusy(false);
    }
  }

  async function importFile(file?: File) {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.md') && !lowerName.endsWith('.canvas') && !lowerName.endsWith('.json')) {
      setBackupPassphrase('');
      setNotice(copy.importFailed);
      return;
    }
    if (file.size > 1536 * 1024) {
      setBackupPassphrase('');
      setNotice('File exceeds the 1.5 MiB local import limit.');
      return;
    }
    try {
      const source = await file.text();
      if (lowerName.endsWith('.md')) {
        const imported = parseMarkdownNote(source, file.name, createLocalVaultNoteId());
        const result = persistLocalVaultNotes([imported, ...notes]);
        setActiveId(imported.id);
        setDraft({ title: imported.title, body: imported.body, tags: imported.tags.join(', '), sourceUrl: imported.sourceUrl });
        setMode('notes');
        setNotice(result.persisted ? copy.importedMarkdown : copy.tabOnly);
      } else {
        const parsed: unknown = JSON.parse(source);
        if (lowerName.endsWith('.json') && parsed && typeof parsed === 'object'
            && !Array.isArray(parsed) && 'ciphertext' in parsed && 'salt' in parsed && 'iv' in parsed) {
          if (backupPassphrase.length < 12 || backupPassphrase.length > 256) {
            throw new TypeError(copy.backupPassphraseRequired);
          }
          const backup = await decryptLocalVaultBackup(parsed, backupPassphrase);
          const occupied = new Set(notes.map((note) => note.id));
          const imported = backup.notes.map((note) => {
            if (!occupied.has(note.id)) { occupied.add(note.id); return note; }
            const replacement = { ...note, id: createLocalVaultNoteId() };
            occupied.add(replacement.id);
            return replacement;
          });
          const result = persistLocalVaultNotes([...imported, ...notes]);
          const first = imported[0];
          if (first) chooseNote(first);
          setNotice(result.persisted ? copy.importedEncryptedBackup + ' (' + imported.length + ')' : copy.tabOnly);
        } else if (lowerName.endsWith('.json') && parsed && typeof parsed === 'object'
            && (parsed as Record<string, unknown>).format === 'foresight-pioneervault') {
          const backup = parseVaultBackup(source);
          const occupied = new Set(notes.map((note) => note.id));
          const imported = backup.notes.map((note) => {
            if (!occupied.has(note.id)) { occupied.add(note.id); return note; }
            const replacement = { ...note, id: createLocalVaultNoteId() };
            occupied.add(replacement.id);
            return replacement;
          });
          const result = persistLocalVaultNotes([...imported, ...notes]);
          const first = imported[0];
          if (first) chooseNote(first);
          setNotice(result.persisted ? copy.importedBackup + ' (' + imported.length + ')' : copy.tabOnly);
        } else {
          const checked = parseCanvas(parsed);
          setCanvas(checked);
          setMode('canvas');
          setNotice(copy.importedCanvas);
        }
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.importFailed);
    } finally {
      setBackupPassphrase('');
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const rtl = isRtlLocale(locale);
  const graphMetrics = useMemo(() => {
    const width = Math.max(900, ...canvas.nodes.map((node) => node.x + Math.min(Math.max(node.width, 220), 400) + 100));
    const height = Math.max(420, ...canvas.nodes.map((node) => node.y + Math.min(Math.max(node.height, 100), 240) + 100));
    return {
      width,
      height,
      nodes: new Map<string, CanvasNode>(canvas.nodes.map((node) => [node.id, node])),
    };
  }, [canvas]);

  return (
    <PortalFrame locale={locale} portalId="obsidian-brain" title={copy.title} description={copy.subtitle}>
      <section dir={rtl ? 'rtl' : 'ltr'} className="space-y-4 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet-300">{copy.eyebrow}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={startNewNote} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-600 px-3 text-xs font-bold text-white hover:bg-violet-500"><Plus className="h-4 w-4" aria-hidden="true" />{copy.newNote}</button>
            <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.05]"><FolderOpen className="h-4 w-4" aria-hidden="true" />{copy.importFiles}</button>
            <button type="button" onClick={exportBackup} disabled={!notes.length} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-cyan-300/20 px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/[0.06] disabled:opacity-40"><Download className="h-4 w-4" aria-hidden="true" />{copy.backup}</button>
            <input ref={fileRef} type="file" accept=".md,.canvas,.json,text/markdown,application/json" className="hidden" onChange={(event) => void importFile(event.target.files?.[0])} />
          </div>
        </div>

        <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/[0.035] p-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[240px] flex-1 text-xs text-cyan-50">
              {copy.backupPassphrase}
              <input
                type="password"
                minLength={12}
                maxLength={256}
                autoComplete="new-password"
                value={backupPassphrase}
                onChange={(event) => setBackupPassphrase(event.target.value)}
                className="mt-1 w-full rounded-lg border border-white/15 bg-slate-950/80 px-3 py-2 text-sm text-white"
                placeholder="12–256 characters"
              />
            </label>
            <button
              type="button"
              onClick={() => void exportEncryptedBackup()}
              disabled={!notes.length || backupPassphrase.length < 12 || backupPassphrase.length > 256}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyan-300/25 px-3 text-xs font-semibold text-cyan-100 disabled:opacity-40"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />{copy.encryptedBackup}
            </button>
          </div>
          <p className="mt-2 text-[10px] leading-5 text-cyan-100/65">{copy.backupPassphraseHelp} {copy.encryptedBackupHelp}</p>
        </div>

        <div className="rounded-xl border border-violet-300/25 bg-violet-300/[0.04] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-semibold text-violet-100">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {copy.autoSyncTitle}
              <span className="text-[10px] text-violet-200/70">
                {autoSyncBusy ? copy.autoSyncing : autoSyncAt ? copy.autoSyncDone + ' · ' + autoSyncAt.slice(0, 16).replace('T', ' ') + ' UTC' : copy.autoSyncNever}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void runAutoSync()} disabled={autoSyncBusy}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-violet-300/30 px-3 text-xs font-semibold text-violet-100 hover:bg-violet-300/[0.08] disabled:opacity-40">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{copy.autoSyncNow}
              </button>
              <button type="button" onClick={toggleAutoSync} aria-pressed={autoSyncEnabled}
                className="inline-flex min-h-10 items-center rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.05]">
                {autoSyncEnabled ? copy.autoSyncOn : copy.autoSyncOff}
              </button>
            </div>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-violet-100/70">{copy.autoSyncHelp}</p>
          {autoSyncError && <p role="status" className="mt-1 text-[11px] leading-5 text-rose-200">{copy.autoSyncFailed}</p>}
        </div>

        <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.035] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-semibold text-emerald-100">
              <Cloud className="h-4 w-4" aria-hidden="true" />
              {copy.cloudTitle}
              {cloudState === 'ready' && cloudExists ? <span className="text-[10px] text-emerald-300">· rev {cloudRevision}</span> : null}
            </p>
            <span className="text-[10px] text-emerald-100/60">
              {cloudState === 'disabled' ? copy.cloudDisabled : cloudState === 'missing' ? copy.cloudNoCopy : cloudState === 'ready' ? (locale === 'ar' ? 'نسخة خاصة جاهزة' : 'Private backup ready') : (locale === 'ar' ? 'يتطلب تسجيل الدخول عبر Pi' : 'Pi sign-in required')}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void checkCloudBackup()}
              disabled={cloudBusy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-100 disabled:opacity-40"
            >
              <Cloud className="h-4 w-4" aria-hidden="true" />{copy.cloudCheck}
            </button>
            <button
              type="button"
              onClick={() => void uploadEncryptedCloudBackup()}
              disabled={cloudBusy || !notes.length || backupPassphrase.length < 12 || backupPassphrase.length > 256 || cloudState === 'disabled'}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-300/25 px-3 text-xs font-semibold text-emerald-100 disabled:opacity-40"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />{cloudBusy ? '…' : copy.cloudUpload}
            </button>
            <button
              type="button"
              onClick={() => void downloadEncryptedCloudBackup()}
              disabled={cloudBusy || cloudState === 'disabled'}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyan-300/25 px-3 text-xs font-semibold text-cyan-100 disabled:opacity-40"
            >
              <Download className="h-4 w-4" aria-hidden="true" />{copy.cloudDownload}
            </button>
            <button
              type="button"
              onClick={() => void restoreEncryptedCloudBackup()}
              disabled={cloudBusy || !cloudExists || cloudState === 'disabled' || backupPassphrase.length < 12 || backupPassphrase.length > 256}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-indigo-300/25 px-3 text-xs font-semibold text-indigo-100 disabled:opacity-40"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />{copy.cloudRestore}
            </button>
            <button
              type="button"
              onClick={() => void deleteEncryptedCloudBackup()}
              disabled={cloudBusy || !cloudExists || cloudState === 'disabled'}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-rose-300/25 px-3 text-xs font-semibold text-rose-100 disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />{copy.cloudDelete}
            </button>
          </div>
          <p className="mt-2 text-[10px] leading-5 text-emerald-100/65">{copy.cloudHelp}</p>
          <p className="mt-1 text-[10px] leading-5 text-emerald-100/50">{copy.cloudPrivacy}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <article className="rounded-xl border border-violet-300/20 bg-violet-300/[0.05] p-3"><p className="text-xs text-violet-100">{copy.notes}</p><p className="mt-1 text-2xl font-bold tabular-nums">{notes.length}</p></article>
          <article className="rounded-xl border border-cyan-300/20 bg-cyan-300/[0.04] p-3"><p className="text-xs text-cyan-100">{copy.nodes}</p><p className="mt-1 text-2xl font-bold tabular-nums">{canvas.nodes.length}</p></article>
          <article className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.04] p-3"><p className="text-xs text-emerald-100">{copy.links}</p><p className="mt-1 text-2xl font-bold tabular-nums">{canvas.edges.length}</p></article>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setMode('notes')} aria-pressed={mode === 'notes'} className={mode === 'notes' ? 'min-h-10 rounded-lg bg-violet-500/20 px-3 text-xs font-bold text-violet-100' : 'min-h-10 rounded-lg px-3 text-xs text-slate-400 hover:bg-white/[0.05]'}><FileText className="mr-1.5 inline h-4 w-4" aria-hidden="true" />{copy.notesView}</button>
            <button type="button" onClick={() => setMode('canvas')} aria-pressed={mode === 'canvas'} className={mode === 'canvas' ? 'min-h-10 rounded-lg bg-cyan-500/20 px-3 text-xs font-bold text-cyan-100' : 'min-h-10 rounded-lg px-3 text-xs text-slate-400 hover:bg-white/[0.05]'}><Network className="mr-1.5 inline h-4 w-4" aria-hidden="true" />{copy.canvasView}</button>
          </div>
          <button type="button" onClick={buildGraph} disabled={!notes.length} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyan-300/25 px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/[0.06] disabled:opacity-40"><Network className="h-4 w-4" aria-hidden="true" />{copy.buildGraph}</button>
        </div>

        {mode === 'notes' ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.7fr)]">
            <aside className="min-w-0 rounded-2xl border border-white/10 bg-[#0B1020] p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-slate-500" aria-hidden="true" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={copy.search} className="min-h-11 w-full rounded-xl border border-white/10 bg-black/20 ps-9 pe-3 text-sm text-white outline-none focus:border-violet-300/50" />
              </div>
              <select aria-label={copy.allTags} value={tagFilter} onChange={(event) => setTagFilter(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#0A0D18] px-3 text-xs text-slate-200">
                <option value="all">{copy.allTags}</option>
                {allTags.map((tag) => <option value={tag} key={tag}>#{tag}</option>)}
              </select>
              <div className="mt-3 space-y-2">
                {visibleNotes.length ? visibleNotes.map((note) => (
                  <button type="button" key={note.id} onClick={() => chooseNote(note)} aria-pressed={note.id === activeId} className={note.id === activeId ? 'block min-h-16 w-full rounded-xl border border-violet-300/35 bg-violet-300/[0.09] p-3 text-start' : 'block min-h-16 w-full rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-start hover:bg-white/[0.05]'}>
                    <span className="block truncate text-sm font-semibold text-slate-100">{note.title}</span>
                    <span className="mt-1 block truncate text-[11px] text-slate-500">{note.tags.map((tag) => '#' + tag).join(' · ') || copy.noSource}</span>
                  </button>
                )) : <p className="px-2 py-5 text-xs leading-6 text-slate-500">{copy.emptyNotes}</p>}
              </div>
            </aside>

            <div className="min-w-0 rounded-2xl border border-white/10 bg-[#0B1020] p-4 sm:p-5">
              {activeId ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-300">{activeId === '__new__' ? copy.newNote : selectedNote?.updatedAt || copy.notes}</span>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={exportMarkdown} disabled={!draft.title.trim()} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs text-slate-200 hover:bg-white/[0.05] disabled:opacity-40"><Download className="h-3.5 w-3.5" aria-hidden="true" />{copy.exportNote}</button>
                      {activeId !== '__new__' && <button type="button" onClick={deleteNote} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-300/20 px-3 text-xs text-rose-200 hover:bg-rose-300/[0.06]"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />{copy.delete}</button>}
                    </div>
                  </div>
                  <label className="block text-xs font-semibold text-slate-300">{copy.titleLabel}
                    <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={160} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-300/50" />
                  </label>
                  <label className="block text-xs font-semibold text-slate-300">{copy.bodyLabel}
                    <textarea value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} maxLength={20000} rows={14} className="mt-2 min-h-64 w-full resize-y rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-xs leading-6 text-slate-100 outline-none focus:border-violet-300/50" />
                  </label>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-300">{copy.tagsLabel}
                      <input value={draft.tags} onChange={(event) => setDraft({ ...draft, tags: event.target.value })} placeholder="research, pi-network, evidence" className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-300/50" />
                    </label>
                    <label className="block text-xs font-semibold text-slate-300">{copy.sourceLabel}
                      <input type="url" value={draft.sourceUrl} onChange={(event) => setDraft({ ...draft, sourceUrl: event.target.value })} placeholder="https://example.org/source" className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-violet-300/50" />
                    </label>
                  </div>
                  <button type="button" onClick={saveNote} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-600 px-4 text-xs font-bold text-white hover:bg-violet-500"><Save className="h-4 w-4" aria-hidden="true" />{copy.save}</button>
                </div>
              ) : <div className="grid min-h-80 place-items-center text-center"><div className="max-w-sm"><FileJson className="mx-auto h-9 w-9 text-violet-300" aria-hidden="true" /><p className="mt-3 text-sm font-semibold text-slate-200">{copy.selectNote}</p></div></div>}
            </div>
          </div>
        ) : (
          <section className="rounded-2xl border border-white/10 bg-[#0B1020] p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-white">{copy.preview}</h2>
              <button type="button" onClick={() => downloadText('pioneervault-knowledge.canvas', JSON.stringify(canvas, null, 2) + '\n', 'application/json;charset=utf-8')} disabled={!canvas.nodes.length} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-cyan-600 px-3 text-xs font-bold text-white disabled:opacity-40"><Download className="h-4 w-4" aria-hidden="true" />Export .canvas</button>
            </div>
            <div className="mb-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-violet-300/15 bg-violet-300/[0.04] px-3 py-2"><p className="text-[10px] text-slate-400">{copy.notes}</p><p className="mt-1 text-lg font-bold text-white">{notes.length}</p></div>
              <div className="rounded-lg border border-cyan-300/15 bg-cyan-300/[0.04] px-3 py-2"><p className="text-[10px] text-slate-400">{copy.nodes}</p><p className="mt-1 text-lg font-bold text-white">{canvas.nodes.length}</p></div>
              <div className="rounded-lg border border-sky-300/15 bg-sky-300/[0.04] px-3 py-2"><p className="text-[10px] text-slate-400">{copy.links}</p><p className="mt-1 text-lg font-bold text-white">{canvas.edges.length}</p></div>
            </div>
            {canvas.nodes.length ? (
              <div className="max-h-[72vh] overflow-auto rounded-xl border border-cyan-300/10 bg-[radial-gradient(ellipse_at_top,#17243a_0%,#090d18_65%)]" aria-label={locale === 'ar' ? 'رسم مكاني لعلاقات المعرفة' : 'Spatial knowledge graph'}>
                <div className="relative isolate" style={{ width: graphMetrics.width, height: graphMetrics.height }}>
                  <div className="pointer-events-none absolute inset-0 opacity-30" aria-hidden="true"
                    style={{ backgroundImage: 'linear-gradient(rgba(148,163,184,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(148,163,184,.12) 1px,transparent 1px)', backgroundSize: '32px 32px' }} />
                  <svg className="pointer-events-none absolute inset-0 z-0 h-full w-full" width={graphMetrics.width} height={graphMetrics.height}
                    viewBox={`0 0 ${graphMetrics.width} ${graphMetrics.height}`} aria-hidden="true">
                    <defs>
                      <linearGradient id="pioneervault-edge-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#a78bfa" stopOpacity=".45" />
                        <stop offset="100%" stopColor="#22d3ee" stopOpacity=".8" />
                      </linearGradient>
                    </defs>
                    {canvas.edges.map((edge) => {
                      const from = graphMetrics.nodes.get(edge.fromNode);
                      const to = graphMetrics.nodes.get(edge.toNode);
                      if (!from || !to) return null;
                      const sx = from.x + Math.min(Math.max(from.width, 220), 400) / 2;
                      const sy = from.y + Math.min(Math.max(from.height, 100), 240) / 2;
                      const tx = to.x + Math.min(Math.max(to.width, 220), 400) / 2;
                      const ty = to.y + Math.min(Math.max(to.height, 100), 240) / 2;
                      const bend = Math.max(60, Math.abs(tx - sx) * .36);
                      return (
                        <g key={edge.id}>
                          <path d={`M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`}
                            fill="none" stroke="url(#pioneervault-edge-gradient)" strokeWidth="2"
                            strokeDasharray="7 9" className="motion-safe:animate-pulse" />
                          <circle cx={tx} cy={ty} r="4" fill="#67e8f9" fillOpacity=".8" />
                          {edge.label && <text x={(sx + tx) / 2} y={(sy + ty) / 2 - 7} fill="#c4b5fd" fontSize="10" textAnchor="middle">{edge.label}</text>}
                        </g>
                      );
                    })}
                  </svg>
                  {canvas.nodes.map((node) => {
                    const width = Math.min(Math.max(node.width, 220), 400);
                    const height = Math.min(Math.max(node.height, 100), 240);
                    const note = node.id.startsWith('note-')
                      ? notes.find((item) => 'note-' + item.id === node.id) ?? null
                      : null;
                    const title = node.type === 'text'
                      ? (node.text?.split('\n')[0]?.replace(/^#\s*/, '') || node.label || node.id)
                      : node.label || node.file || node.type;
                    const excerpt = node.type === 'text'
                      ? (node.text?.split('\n').filter(Boolean).slice(1, 4).join(' ').slice(0, 220) || '')
                      : node.file || node.url || '';
                    return (
                      <article key={node.id} style={{ left: node.x, top: node.y, width, minHeight: height }}
                        className="group absolute z-10 overflow-hidden rounded-xl border border-violet-300/25 bg-[#11182a]/95 p-3 shadow-[0_12px_40px_rgba(0,0,0,.38)] backdrop-blur transition-[border-color,box-shadow,transform] hover:border-cyan-200/50 hover:shadow-[0_16px_42px_rgba(34,211,238,.12)] motion-safe:hover:-translate-y-1">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="truncate text-[9px] font-bold uppercase tracking-[.18em] text-violet-200">{node.type}</span>
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,.8)]" />
                        </div>
                        <h3 className="line-clamp-2 break-words text-xs font-bold text-white">{title}</h3>
                        {node.type === 'link' && node.url
                          ? <a href={node.url} target="_blank" rel="noopener noreferrer" className="mt-2 block break-all text-[10px] text-cyan-200 underline">{node.label || node.url}</a>
                          : node.type === 'file'
                            ? <p className="mt-2 break-all text-[10px] text-slate-300">{node.file}</p>
                            : <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-[10px] leading-5 text-slate-300">{excerpt}</p>}
                        {note && <button type="button" onClick={() => chooseNote(note)}
                          className="mt-3 rounded-md border border-cyan-200/20 bg-cyan-200/[.06] px-2.5 py-1.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-200/[.12]">
                          {locale === 'ar' ? 'فتح الملاحظة' : 'Open note'}
                        </button>}
                      </article>
                    );
                  })}
                </div>
              </div>
            ) : <p className="py-10 text-center text-sm text-slate-500">{copy.noGraph}</p>}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
              <h3 className="text-xs font-bold text-slate-200">{copy.connections}</h3>
              <span className="text-[10px] text-slate-500">{canvas.nodes.length} nodes · {canvas.edges.length} links · {locale === 'ar' ? 'محلي على هذا الجهاز' : 'local to this device'}</span>
            </div>
          </section>
        )}

        {notice && <p role="status" aria-live="polite" className="rounded-xl border border-violet-300/15 bg-violet-300/[0.04] px-4 py-3 text-xs leading-6 text-violet-100">{notice}</p>}
        <div className="rounded-xl border border-emerald-300/15 bg-emerald-300/[0.035] p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-100"><ShieldCheck className="h-4 w-4" aria-hidden="true" />{copy.local}</div>
          <p className="mt-2 text-xs leading-6 text-slate-400">{copy.privacy}</p>
          <p className="mt-2 text-[11px] leading-5 text-slate-500">{copy.backupHelp} {copy.safeNotice}</p>
        </div>
      </section>
    </PortalFrame>
  );
}
