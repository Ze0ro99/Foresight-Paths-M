'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';
import { settleSections } from '@/lib/section-load.mjs';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { AlertCircle, BadgeCheck, Bot, CheckCircle2, Download, FileUp, LockKeyhole, Plus, RefreshCw, Shield, ShoppingBag, Sparkles, Store, Tag, Wallet } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { usePiSession } from '@/components/auth/PiSessionProvider';
import { calculateRentalAllocation, formatPfos, parsePfos } from '@/lib/pi-micro-economy.mjs';
import { createAgentBundle, MAX_AGENT_BUNDLE_BYTES, parseAgentBundle } from '@/lib/agent-bundle.mjs';
import { getMarketplaceCopy } from '@/lib/marketplace-i18n';
import CreatorRightsPanel from './CreatorRightsPanel';
import { assessListingOriginality } from '@/lib/agent-ip-guard.mjs';
import { assessPublishReadiness, suggestRentInstead } from '@/lib/rental-economy.mjs';
import FreeAgentWorkbench from './FreeAgentWorkbench';
import ListingIntentSelector, { ListingIntentBadge } from './ListingIntentSelector';
import ListingPreviewCard from './ListingPreviewCard';
import type { ListingIntent } from './ListingIntentSelector';
import { classifyListingIntent, describeListingIntent } from '@/lib/listing-intent.mjs';
import { assessIntentRequest, describeIntentRequestState, findActiveIntentRequest, planIntentRequestTransition, planOwnerListingAction, sortIntentRequestsForDisplay, summarizeIntentRequests } from '@/lib/marketplace-intent-request.mjs';
import { LOCAL_INTENT_DRAFT_STORAGE_KEY, buildLocalIntentDraftExport, createLocalIntentDraft, hasLocalIntentDraft, parseLocalIntentDrafts, removeLocalIntentDraft, serializeLocalIntentDrafts, upsertLocalIntentDraft } from '@/lib/local-intent-draft.mjs';
import type { CreatorAsset, CreatorAssetPermissionScope } from './creator-rights-types';

type Template = { template_key: string; name: string; description: string; category: string; capability_level: string; requires_external_credentials: boolean; mainnet_enabled: boolean; safety_notes: string };
type OwnedAgent = { id: string; template_key: string; name: string; mission: string; status: string; created_at: string };
type Listing = {
  id: string; title: string; summary: string; category: string; capabilities: Record<string, unknown>;
  pricePfos: string | null; referencePricePfos: string | null; pricingMode: 'algorithmic' | 'seller' | null;
  sellerMarkupBps: number | null; creatorShareBps: number | null;
  saleEnabled: boolean; salePricePfos: string | null; saleReferencePricePfos: string | null;
  salePricingMode: 'algorithmic' | 'seller' | null; saleMarkupBps: number | null;
  billingPeriod: 'per_run' | 'weekly' | 'monthly'; license: string;
  creatorLabel: string; version: number; capabilityLevel: string; status: string; updatedAt: string;
};
type OwnListing = Listing & { agentId: string; agentName: string; templateKey: string | null };
type RentalReceipt = {
  id?: string; listing_id?: string; entitlement_id?: string; billing_period?: string;
  expires_at?: string | null; charged_pfos?: string; creator_pfo_earnings?: string;
  platform_fee_pfo?: string; treasury_bucket_each_pfo?: string; idempotent?: boolean;
  title?: string; runs_remaining?: number | null;
};
type RentalPreview = {
  id: string;
  listingId: string;
  title?: string;
  listingStatus?: string;
  version: number;
  status: string;
  paymentState: string;
  entitlementGranted: boolean;
  createdAt: string;
};
type IntentRequestView = {
  id: string; listingId: string; listingTitle: string | null; kind: string;
  status: string; state: string; terminal: boolean;
  quotedPricePfos: string | null; createdAt: string; respondedAt: string | null;
  expiresAt: string | null; payable: boolean; entitlementGranted: boolean;
};
type Proposal = { id: string; kind: 'agent' | 'smart_contract' | 'subscription'; title: string; summary: string; risk_label: string; status: string; created_at: string; votesFor: number; votesAgainst: number; myVote: 'for' | 'against' | null };
type AgentRunResult = { run: { id: string; run_status: string; execution_mode: string; created_at: string }; result: { status?: string; summary?: string; findings?: Array<{ title?: string; summary?: string; description?: string }>; riskScore?: number | null; forecast?: unknown } };
type WorkbenchQuota = {
  savedAgents: { used: number; limit: number; remaining: number };
  dailyRuns: { used: number; limit: number; remaining: number; cooldownUntil: string | null };
  minimumIntervalSeconds: number;
};

const RUN_COPY: Record<AppLocale, Record<string, string>> = withLocaleTreeFallback({
  en: { title: 'Agent test bench', run: 'Run safe test', choose: 'Select an agent to test', safety: 'Read-only simulation. No external actions, signing, payments, or transfers.', empty: 'Create an approved agent first.', result: 'Latest test result', status: 'Status', findings: 'Findings', risk: 'Risk score', unavailable: 'Unavailable', quota: 'Premium usage allowance', daily: 'Runs per 24-hour account window', saved: 'Saved agent profiles', remaining: 'remaining', cooldown: 'Next run available' },
  ar: { title: 'مختبر اختبار الوكلاء', run: 'تشغيل اختبار آمن', choose: 'اختر وكيلاً للاختبار', safety: 'محاكاة للقراءة فقط. لا إجراءات خارجية أو توقيع أو دفع أو تحويل.', empty: 'أنشئ وكيلاً معتمداً أولاً.', result: 'أحدث نتيجة اختبار', status: 'الحالة', findings: 'النتائج', risk: 'درجة المخاطر', unavailable: 'غير متاح', quota: 'حدود استخدام Premium', daily: 'التشغيلات خلال نافذة 24 ساعة', saved: 'ملفات الوكلاء المحفوظة', remaining: 'متبقية', cooldown: 'موعد التشغيل التالي' },
  fr: { title: 'Banc de test des agents', run: 'Lancer un test sûr', choose: 'Choisir un agent à tester', safety: 'Simulation en lecture seule. Aucune action externe, signature, paiement ou transfert.', empty: 'Créez d’abord un agent approuvé.', result: 'Dernier résultat', status: 'État', findings: 'Constats', risk: 'Score de risque', unavailable: 'Indisponible', quota: 'Quota Premium', daily: 'Exécutions par fenêtre de 24 heures', saved: 'Profils d’agents enregistrés', remaining: 'restantes', cooldown: 'Prochaine exécution' },
  id: { title: 'Meja uji agen', run: 'Jalankan uji aman', choose: 'Pilih agen untuk diuji', safety: 'Simulasi hanya-baca. Tidak ada tindakan eksternal, penandatanganan, pembayaran, atau transfer.', empty: 'Buat agen yang disetujui terlebih dahulu.', result: 'Hasil uji terbaru', status: 'Status', findings: 'Temuan', risk: 'Skor risiko', unavailable: 'Tidak tersedia', quota: 'Kuota Premium', daily: 'Jalankan per jendela 24 jam', saved: 'Profil agen tersimpan', remaining: 'tersisa', cooldown: 'Jalankan berikutnya' },
  vi: { title: 'Bàn thử nghiệm tác nhân', run: 'Chạy kiểm tra an toàn', choose: 'Chọn tác nhân để kiểm tra', safety: 'Mô phỏng chỉ đọc. Không có hành động bên ngoài, ký, thanh toán hoặc chuyển tiền.', empty: 'Hãy tạo tác nhân được duyệt trước.', result: 'Kết quả kiểm tra gần nhất', status: 'Trạng thái', findings: 'Phát hiện', risk: 'Điểm rủi ro', unavailable: 'Không khả dụng', quota: 'Hạn mức Premium', daily: 'Lượt chạy trong cửa sổ 24 giờ', saved: 'Hồ sơ tác nhân đã lưu', remaining: 'còn lại', cooldown: 'Lượt chạy tiếp theo' },
});
function runText(locale: AppLocale, key: string) { return RUN_COPY[locale]?.[key] ?? RUN_COPY.en[key] ?? key; }

const GOVERNANCE_COPY: Record<AppLocale, Record<string, string>> = withLocaleTreeFallback({
  en: { title:'Community proposals & voting', description:'Submit agent, Soroban contract, or subscription ideas. Votes are advisory; approved proposals still require review and a separate release gate.', kind:'Proposal type', agent:'AI agent', smart_contract:'Smart contract', subscription:'Subscription', proposalTitle:'Proposal title', summary:'Describe the improvement and expected benefit', submit:'Submit proposal', empty:'No community proposals yet.', for:'Support', against:'Oppose', votes:'Votes', voted:'You voted', open:'Open', risk:'Risk', advisory:'Voting requires four distinct Pioneers and a strict majority. Approval is advisory and does not deploy contracts, activate payments, or run code.', repropose:'Re-propose a revised version', approvedNotExecuted:'Majority approved (minimum four distinct voters). This proposal has not been executed.', ownerReview:'1. Proposal owner confirms scope, ownership and authorization.', securityReview:'2. Independent security review and threat model are recorded.', stagingValidation:'3. Isolated staging tests, rollback path and acceptance evidence are verified.', releaseApproval:'4. Owner gives separate release approval; deployment or payment still follows its own gate.' },
  ar: { title:'مقترحات المجتمع والتصويت', description:'قدّم أفكار الوكلاء أو عقود Soroban أو الاشتراكات. التصويت استشاري؛ والمقترحات المعتمدة تحتاج مراجعة وبوابة إصدار مستقلة.', kind:'نوع المقترح', agent:'وكيل ذكاء اصطناعي', smart_contract:'عقد ذكي', subscription:'اشتراك', proposalTitle:'عنوان المقترح', summary:'اشرح التحسين والفائدة المتوقعة', submit:'إرسال المقترح', empty:'لا توجد مقترحات مجتمعية بعد.', for:'أؤيد', against:'أعارض', votes:'الأصوات', voted:'صوّتّ', open:'مفتوح', risk:'المخاطر', advisory:'يتطلب التصويت أربعة رواد مختلفين وأغلبية صريحة. الموافقة استشارية ولا تنشر العقود ولا تفعّل الدفع ولا تشغّل الشيفرة.', repropose:'إعادة تقديم نسخة منقحة', approvedNotExecuted:'حصل المقترح على أغلبية أربعة مصوتين مختلفين على الأقل، لكنه لم يُنفّذ.', ownerReview:'1. يؤكد مالك المقترح النطاق والملكية والصلاحية.', securityReview:'2. تُسجّل مراجعة أمنية مستقلة ونموذج التهديدات.', stagingValidation:'3. تُتحقق اختبارات بيئة معزولة ومسار الرجوع وأدلة القبول.', releaseApproval:'4. يمنح المالك موافقة إصدار منفصلة؛ ويظل النشر أو الدفع خاضعاً لبوابته المستقلة.' },
  fr: { title:'Propositions et votes communautaires', description:'Proposez des agents, contrats Soroban ou abonnements. Le vote est consultatif; toute approbation exige une revue et une validation de mise en production distinctes.', kind:'Type de proposition', agent:'Agent IA', smart_contract:'Contrat intelligent', subscription:'Abonnement', proposalTitle:'Titre de la proposition', summary:'Décrivez l’amélioration et le bénéfice attendu', submit:'Soumettre', empty:'Aucune proposition pour le moment.', for:'Soutenir', against:'S’opposer', votes:'Votes', voted:'Votre vote', open:'Ouverte', risk:'Risque', advisory:'Le vote exige quatre Pionniers distincts et une majorité stricte. L’approbation reste consultative et ne déploie aucun contrat, n’active aucun paiement et n’exécute aucun code.', repropose:'Soumettre une version révisée', approvedNotExecuted:'Majorité obtenue (au moins quatre votants distincts). La proposition n’a pas été exécutée.', ownerReview:'1. Le propriétaire confirme le périmètre, la propriété et son autorisation.', securityReview:'2. Un examen de sécurité indépendant et un modèle de menace sont consignés.', stagingValidation:'3. Les tests en environnement isolé, le retour arrière et les preuves d’acceptation sont vérifiés.', releaseApproval:'4. Le propriétaire donne une approbation de publication distincte; le déploiement et le paiement gardent leurs propres contrôles.' },
  id: { title:'Usulan dan pemungutan suara komunitas', description:'Ajukan ide agen, kontrak Soroban, atau langganan. Pemungutan suara bersifat konsultatif; persetujuan tetap memerlukan tinjauan dan gerbang rilis terpisah.', kind:'Jenis usulan', agent:'Agen AI', smart_contract:'Kontrak pintar', subscription:'Langganan', proposalTitle:'Judul usulan', summary:'Jelaskan peningkatan dan manfaat yang diharapkan', submit:'Kirim usulan', empty:'Belum ada usulan komunitas.', for:'Dukung', against:'Tolak', votes:'Suara', voted:'Suara Anda', open:'Terbuka', risk:'Risiko', advisory:'Pemungutan suara mensyaratkan empat Pioneer berbeda dan mayoritas ketat. Persetujuan hanya bersifat rekomendasi; tidak menerapkan kontrak, mengaktifkan pembayaran, atau menjalankan kode.', repropose:'Ajukan ulang versi revisi', approvedNotExecuted:'Mayoritas tercapai (minimal empat pemilih berbeda). Usulan ini belum dieksekusi.', ownerReview:'1. Pemilik mengonfirmasi cakupan, kepemilikan, dan otorisasi.', securityReview:'2. Tinjauan keamanan independen dan model ancaman dicatat.', stagingValidation:'3. Uji staging terisolasi, jalur rollback, dan bukti penerimaan diverifikasi.', releaseApproval:'4. Pemilik memberi persetujuan rilis terpisah; deployment dan pembayaran tetap mengikuti gerbang masing-masing.' },
  vi: { title:'Đề xuất và bỏ phiếu cộng đồng', description:'Đề xuất ý tưởng tác nhân, hợp đồng Soroban hoặc gói đăng ký. Bỏ phiếu chỉ mang tính tham khảo; đề xuất được thông qua vẫn cần đánh giá và cổng phát hành riêng.', kind:'Loại đề xuất', agent:'Tác nhân AI', smart_contract:'Hợp đồng thông minh', subscription:'Đăng ký', proposalTitle:'Tiêu đề đề xuất', summary:'Mô tả cải tiến và lợi ích dự kiến', submit:'Gửi đề xuất', empty:'Chưa có đề xuất cộng đồng.', for:'Ủng hộ', against:'Phản đối', votes:'Phiếu', voted:'Bạn đã bỏ phiếu', open:'Đang mở', risk:'Rủi ro', advisory:'Bỏ phiếu cần bốn Pioneer khác nhau và đa số nghiêm ngặt. Phê duyệt chỉ mang tính tư vấn; không triển khai hợp đồng, kích hoạt thanh toán hoặc chạy mã.', repropose:'Gửi lại phiên bản đã chỉnh sửa', approvedNotExecuted:'Đã đạt đa số (ít nhất bốn người bỏ phiếu riêng biệt). Đề xuất chưa được thực thi.', ownerReview:'1. Chủ sở hữu xác nhận phạm vi, quyền sở hữu và ủy quyền.', securityReview:'2. Ghi nhận đánh giá bảo mật độc lập và mô hình mối đe dọa.', stagingValidation:'3. Xác minh thử nghiệm staging cô lập, phương án quay lui và bằng chứng nghiệm thu.', releaseApproval:'4. Chủ sở hữu phê duyệt phát hành riêng; triển khai và thanh toán vẫn có cổng kiểm soát riêng.' },
});
function governanceText(locale: AppLocale, key: string) { return GOVERNANCE_COPY[locale]?.[key] ?? GOVERNANCE_COPY.en[key] ?? key; }

const CATEGORY: Record<string, string> = {
  cybersecurity: 'Cybersecurity', global_intelligence: 'Global intelligence',
  market_research: 'Market research', pi_network: 'Pi network', research: 'Research', other: 'Other',
};
const MANIFESTS: Record<string, Record<string, unknown>> = {
  'cyber-threat-watch': { execution_mode: 'read_only', capabilities: ['read_cisa_kev', 'report_generation'], input_types: ['topic', 'region'], output_types: ['plain_report', 'recommendations'], data_sources: ['CISA_KEV'] },
  'global-disaster-watch': { execution_mode: 'read_only', capabilities: ['read_hazards', 'report_generation'], input_types: ['topic', 'region', 'time_window'], output_types: ['plain_report', 'map_signals'], data_sources: ['USGS', 'NASA_EONET', 'GDACS'] },
  'news-source-verifier': { execution_mode: 'read_only', capabilities: ['read_news', 'report_generation'], input_types: ['topic', 'public_url'], output_types: ['plain_report', 'source_list'], data_sources: ['GDELT_DOC', 'MULTI_PUBLISHER_RSS'] },
  'public-health-watch': { execution_mode: 'read_only', capabilities: ['read_news', 'report_generation'], input_types: ['topic', 'region', 'time_window'], output_types: ['plain_report', 'source_list', 'recommendations'], data_sources: ['WHO_DON'] },
  'space-anomaly-observer': { execution_mode: 'read_only', capabilities: ['read_news', 'report_generation'], input_types: ['topic', 'time_window'], output_types: ['plain_report', 'source_list', 'map_signals'], data_sources: ['NASA_CNEOS_FIREBALLS'] },
  'financial-distress-watch': { execution_mode: 'read_only', capabilities: ['read_news', 'report_generation'], input_types: ['topic', 'sector', 'time_window'], output_types: ['plain_report', 'source_list', 'research_recommendations'], data_sources: ['GDELT_DOC', 'MULTI_PUBLISHER_RSS'] },
  'global-news-trend-watch': { execution_mode: 'read_only', capabilities: ['read_news', 'topic_grouping', 'report_generation'], input_types: ['topic', 'region', 'time_window'], output_types: ['plain_report', 'topic_coverage', 'source_list'], data_sources: ['GDELT_DOC', 'MULTI_PUBLISHER_RSS'] },
  'source-freshness-auditor': { execution_mode: 'read_only', capabilities: ['read_source_registry', 'freshness_audit', 'report_generation'], input_types: ['source_family', 'time_window'], output_types: ['plain_report', 'source_freshness', 'recommendations'], data_sources: ['SOURCE_REGISTRY'] },
};
const CATEGORY_BY_TEMPLATE: Record<string, string> = {
  'cyber-threat-watch': 'cybersecurity',
  'global-disaster-watch': 'global_intelligence',
  'news-source-verifier': 'research',
  'public-health-watch': 'global_intelligence',
  'space-anomaly-observer': 'research',
  'financial-distress-watch': 'market_research',
  'global-news-trend-watch': 'global_intelligence',
  'source-freshness-auditor': 'research',
};
const COPY: Record<string, [string, string]> = {
  title: ['سوق الوكلاء', 'Agent marketplace'],
  subtitle: ['أنشئ وشارك بطاقة وكيلك أو اطلب معاينة عرض من مبدع آخر.', 'Publish an agent listing or preview a creator’s offering.'],
  signIn: ['تسجيل الدخول باستخدام Pi', 'Sign in with Pi'],
  connected: ['تم التحقق من هوية Pi', 'Pi identity verified'],
  create: ['إنشاء وكيل خاص', 'Create a private agent'],
  publish: ['نشر في السوق', 'Publish to marketplace'],
  catalogue: ['سوق المبدعين', 'Creator catalogue'],
  mine: ['إبداعاتي', 'My creations'],
  rentPfos: ['استئجار باستخدام PFOs', 'Rent with PFOs'],
  runRented: ['تشغيل الوكيل المستأجر', 'Run rented agent'],
  rentalConfirm: ['سيتم حرق {amount} من PFOs. يحصل المنشئ على {share}% كرصيد PFO محاسبي داخلي؛ لا يتم سك رمز على السلسلة ولا تحويل Pi. هل تتابع؟', 'This burns {amount} PFOs. The creator receives {share}% as internal PFO accounting credits; no on-chain token is minted and no Pi is transferred. Continue?'],
  loading: ['جارٍ التحميل...', 'Loading...'],
  refresh: ['تحديث', 'Refresh'],
  name: ['اسم الوكيل', 'Agent name'],
  mission: ['المهمة الخاصة', 'Private mission'],
  template: ['القالب', 'Template'],
  publicTitle: ['العنوان العام', 'Public title'],
  summary: ['وصف عام', 'Public summary'],
  category: ['التصنيف', 'Category'],
  pricePfos: ['سعر البائع بوحدة PFOs', 'Seller price in PFOs'],
  algorithmicPricing: ['السعر الخوارزمي', 'Algorithmic price'],
  sellerPricing: ['تحديد سعر البائع (حتى +15%)', 'Seller sets price (max +15%)'],
  referencePrice: ['السعر المرجعي للنظام', 'System reference'],
  creatorShare: ['حصة المنشئ (%)', 'Creator share (%)'],
  walletBalance: ['رصيد PFOs', 'PFO balance'],
  pfoAccrued: ['أرباح PFO المحاسبية المتراكمة', 'Accrued PFO accounting credits'],
  economyUnavailable: ['دفتر الاقتصاد غير منشور بعد؛ لا يمكن الخصم أو التأجير حالياً.', 'The micro-economy ledger is not deployed; PFO rentals are unavailable.'],
  pfoSettlementPaused: ['تسوية الإيجار والبيع بوحدات PFO متوقفة حتى اكتمال التمويل المستقل والمصالحة والموافقة على الإطلاق.', 'PFO rental and sale settlement is disabled until independent funding, reconciliation, and release approval are complete.'],
  noPfoPrice: ['لا يتوفر سعر PFO حالي لهذا العرض.', 'No current PFO price is available for this listing.'],
  noWithdrawals: ['أرصدة PFO هنا محاسبية داخلية فقط؛ السك على السلسلة والسحب غير مفعّلين.', 'PFO credits are internal accounting only; on-chain minting and withdrawals are disabled.'],
  period: ['فترة العرض (معاينة)', 'Listing period (preview only)'],
  license: ['الترخيص', 'Licence'],
  chooseAgent: ['اختر وكيلاً محفوظاً', 'Choose a saved agent'],
  noAgents: ['أنشئ وكيلاً خاصاً أولاً.', 'Create a private agent first.'],
  noListings: ['لا توجد عروض منشورة بعد.', 'No published listings yet.'],
  noMine: ['لم تنشر عروضاً بعد.', 'You have not published any listings yet.'],
  noPayment: ['معاينة فقط: لا دفع ولا منح صلاحية ولا نقل للشيفرة.', 'Preview only: no payment, entitlement, or source-code transfer.'],
  protected: ['الشيفرة والمهمة الخاصة لا تظهر في السوق.', 'Private code and mission details are not exposed in the catalogue.'],
  version: ['الإصدار', 'Version'],
  notReady: ['هذا القالب مخطط أو يتطلب موصلات خارجية ولم يعتمد للنشر.', 'This template is planned or requires external connectors and is not eligible for listing.'],
  success: ['تم حفظ الطلب كمعاينة غير مدفوعة.', 'The request was saved as a non-payment preview.'],
  emptyPrice: ['أدخل سعراً موجباً صحيحاً بوحدة PFOs.', 'Enter a positive integer PFOs price.'],
  marketNote: ['السعر يعتمد على أساس تكلفة تقديري لعبء العمل والطلب خلال 30 يوماً. علاوة الطلب وسعر البائع معاً لا يتجاوزان 15% فوق أساس التكلفة التقديري. أرصدة PFO محاسبية داخلية فقط وليست Pi.', 'Price uses an estimated workload-cost basis and 30-day demand. Demand premium and seller markup together are capped at 15% above that cost estimate. PFO credits are internal accounting only, not Pi.'],
};
function t(key: string, locale: AppLocale) { return getMarketplaceCopy(locale, key) ?? COPY[key]?.[locale === 'ar' ? 0 : 1] ?? key; }

function FieldLabel({ children }: { children: ReactNode }) {
  return <label className="mb-1 block text-xs font-medium text-slate-300">{children}</label>;
}


type LocalIntentDraftView = { kind: string; listingId: string; listingTitle: string; quotedPricePfos: string; createdAt: string };
// Local intent drafts (phase 28c) live in an external store over
// localStorage, read through useSyncExternalStore with a deterministic
// empty server snapshot so hydration never mismatches (same pattern as
// the disaster archive / alert center).
const EMPTY_LOCAL_DRAFTS: LocalIntentDraftView[] = [];
let cachedLocalDrafts: LocalIntentDraftView[] | null = null;
const localDraftListeners = new Set<() => void>();
function localDraftSnapshot(): LocalIntentDraftView[] {
  if (cachedLocalDrafts === null) {
    try { cachedLocalDrafts = parseLocalIntentDrafts(window.localStorage.getItem(LOCAL_INTENT_DRAFT_STORAGE_KEY) || ''); }
    catch { cachedLocalDrafts = []; }
  }
  return cachedLocalDrafts;
}
function subscribeLocalDrafts(listener: () => void) {
  localDraftListeners.add(listener);
  return () => { localDraftListeners.delete(listener); };
}
function persistLocalIntentDrafts(next: LocalIntentDraftView[]) {
  cachedLocalDrafts = next;
  try { window.localStorage.setItem(LOCAL_INTENT_DRAFT_STORAGE_KEY, serializeLocalIntentDrafts(next)); } catch { /* storage full/blocked: drafts stay in memory only; copy already says device-only */ }
  localDraftListeners.forEach((listener) => listener());
}

export default function AgentMarketplacePanel({ locale }: { locale: AppLocale }) {
  const { status: piSessionStatus, user: piUser } = usePiSession();
  const token = piSessionStatus === 'authenticated' ? 'pi-session-cookie' : '';
  const username = piUser?.username ?? '';
  const [templates, setTemplates] = useState<Template[]>([]);
  const [agents, setAgents] = useState<OwnedAgent[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [marketCoverage, setMarketCoverage] = useState<{ partial: boolean; total: number | null; returned: number } | null>(null);
  const [ownListings, setOwnListings] = useState<OwnListing[]>([]);
  const [creatorAssets, setCreatorAssets] = useState<CreatorAsset[]>([]);
  const [creatorRightsAvailable, setCreatorRightsAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [templateKey, setTemplateKey] = useState('cyber-threat-watch');
  const [agentName, setAgentName] = useState('');
  const [mission, setMission] = useState('');
  const [agentId, setAgentId] = useState('');
  const [publicTitle, setPublicTitle] = useState('');
  const [publicSummary, setPublicSummary] = useState('');
  const [differentiation, setDifferentiation] = useState('');
  const [category, setCategory] = useState('cybersecurity');
  const [price, setPrice] = useState('100');
  const [pricingMode, setPricingMode] = useState<'algorithmic' | 'seller'>('algorithmic');
  const [listingIntent, setListingIntent] = useState<ListingIntent>('rent');
  const saleEnabled = describeListingIntent(listingIntent).saleEnabled;
  const [salePricingMode, setSalePricingMode] = useState<'algorithmic' | 'seller'>('algorithmic');
  const [salePrice, setSalePrice] = useState('100');
  const [creatorSharePercent, setCreatorSharePercent] = useState('70');
  const [wallet, setWallet] = useState<{ pfos_balance: string; pfo_accrued_earnings: string; approved_prizes_rewards: string } | null>(null);
  const [economyAvailable, setEconomyAvailable] = useState<boolean | null>(null);
  const [marketplaceSettlementEnabled, setMarketplaceSettlementEnabled] = useState(false);
  const [period, setPeriod] = useState('per_run');
  const [license, setLicense] = useState('rental_access_only');
  const [rentalReceipts, setRentalReceipts] = useState<RentalReceipt[]>([]);
  const [rentalPreviews, setRentalPreviews] = useState<Record<string, RentalPreview>>({});
  const [buyIntents, setBuyIntents] = useState<Record<string, boolean>>({});
  const [rentIntents, setRentIntents] = useState<Record<string, boolean>>({});
  const [intentCoverage, setIntentCoverage] = useState<{ mine: { partial: boolean; total: number; returned: number } | null; incoming: { partial: boolean; total: number; returned: number } | null }>({ mine: null, incoming: null });
  const [myIntentRequests, setMyIntentRequests] = useState<IntentRequestView[]>([]);
  const [incomingIntentRequests, setIncomingIntentRequests] = useState<IntentRequestView[]>([]);
  const [intentStoreAvailable, setIntentStoreAvailable] = useState<boolean | null>(null);
  const localIntentDrafts = useSyncExternalStore(subscribeLocalDrafts, localDraftSnapshot, () => EMPTY_LOCAL_DRAFTS);
  const [runResult, setRunResult] = useState<AgentRunResult | null>(null);
  const [quota, setQuota] = useState<WorkbenchQuota | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [proposalKind, setProposalKind] = useState<Proposal['kind']>('agent');
  const [proposalTitle, setProposalTitle] = useState('');
  const [proposalSummary, setProposalSummary] = useState('');
  const proposalOriginality = useMemo(() => assessListingOriginality({ title: proposalTitle, summary: proposalSummary }, proposals), [proposalTitle, proposalSummary, proposals]);
  const rentSuggestion = useMemo(() => (
    publicTitle.trim().length >= 3 && publicSummary.trim().length >= 10
      ? suggestRentInstead({ title: publicTitle, summary: publicSummary, differentiation }, listings)
      : null
  ), [publicTitle, publicSummary, differentiation, listings]);
  const publishReadiness = useMemo(() => assessPublishReadiness(
    { intent: listingIntent, title: publicTitle, summary: publicSummary, differentiation },
    [...listings, ...ownListings],
  ), [listingIntent, publicTitle, publicSummary, differentiation, listings, ownListings]);
  const agentBundleInputRef = useRef<HTMLInputElement>(null);
  const proposalFormRef = useRef<HTMLFormElement>(null);

  const eligibleTemplates = useMemo(
    () => templates.filter((item) => item.mainnet_enabled === true && ['prototype', 'demo'].includes(item.capability_level) && !item.requires_external_credentials && Boolean(MANIFESTS[item.template_key])),
    [templates],
  );
  const eligibleAgents = useMemo(
    () => agents.filter((agent) => eligibleTemplates.some((template) => template.template_key === agent.template_key) && agent.status === 'active'),
    [agents, eligibleTemplates],
  );

  async function call(_sessionMarker: string, action: string, payload: Record<string, unknown> = {}) {
    const response = await fetch('/api/agents/workbench', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      const failure = new Error(typeof data.error === 'string' ? data.error : 'Marketplace request failed.') as Error & { code?: string };
      if (typeof data.code === 'string') failure.code = data.code;
      throw failure;
    }
    return data;
  }

  async function refresh(accessToken = token) {
    if (!accessToken) return;
    setBusy('refresh');
    setError('');
    // Every section loads independently. A failing section keeps its
    // last known state, availability flags stay at their previous or
    // unknown (null) value instead of claiming "not deployed", and
    // one honest partial-load notice is shown. Healthy sections are
    // never discarded because another section failed.
    const failedSections: string[] = [];
    const partialNotice = () => {
      if (failedSections.length === 0) return;
      setError(locale === 'ar'
        ? 'تعذر تحميل بعض أقسام السوق؛ تُعرض الأقسام المتاحة وآخر حالة معروفة للبقية.'
        : 'Some marketplace sections could not be loaded; available sections and the last known state of the rest are shown.');
    };
    try {
      const main = await settleSections({
        boot: () => call(accessToken, 'bootstrap'),
        market: () => call(accessToken, 'marketplace_browse'),
        mine: () => call(accessToken, 'marketplace_my_listings'),
      }, { timeoutMs: 15000 });
      failedSections.push(...main.failed);
      const boot = main.results.boot.available ? main.results.boot.data : null;
      if (boot) {
        setTemplates(boot.templates || []);
        setQuota(boot.limits || null);
        setProposals(boot.proposals || []);
        setAgents(boot.agents || []);
        if (!agentId && boot.agents?.[0]) setAgentId(boot.agents[0].id);
      }
      if (main.results.market.available) {
        const marketData = main.results.market.data;
        setListings(marketData.listings || []);
        setMarketCoverage({
          partial: marketData.partial === true,
          total: typeof marketData.total === 'number' ? marketData.total : null,
          returned: typeof marketData.returned === 'number' ? marketData.returned : (marketData.listings || []).length,
        });
      }
      if (main.results.mine.available) {
        setOwnListings(main.results.mine.data.listings || []);
      }

      const economySection = await settleSections({
        economy: () => call(accessToken, 'micro_economy_wallet'),
        rentals: () => call(accessToken, 'marketplace_my_rentals'),
        previews: () => call(accessToken, 'marketplace_my_rental_previews'),
      }, { timeoutMs: 15000 });
      failedSections.push(...economySection.failed);
      if (economySection.results.economy.available) {
        const economy = economySection.results.economy.data;
        setWallet(economy.wallet || null);
        setMarketplaceSettlementEnabled(economy.marketplaceSettlementEnabled === true);
        setEconomyAvailable(true);
      }
      if (economySection.results.rentals.available) {
        setRentalReceipts(economySection.results.rentals.data.rentals || []);
      }
      if (economySection.results.previews.available) {
        const previewMap: Record<string, RentalPreview> = {};
        for (const preview of economySection.results.previews.data.previews || []) {
          if (typeof preview.listingId === 'string' && !previewMap[preview.listingId]) {
            previewMap[preview.listingId] = {
              id: String(preview.id),
              listingId: preview.listingId,
              title: typeof preview.title === 'string' ? preview.title : undefined,
              listingStatus: typeof preview.listingStatus === 'string' ? preview.listingStatus : undefined,
              version: Number(preview.version),
              status: String(preview.status),
              paymentState: String(preview.paymentState),
              entitlementGranted: preview.entitlementGranted === true,
              createdAt: String(preview.createdAt),
            };
          }
        }
        setRentalPreviews(previewMap);
      }

      // The rights registry has its own migration lifecycle. Only a
      // successful answer may set its availability; a failed check
      // leaves it unknown and keeps the last known assets.
      const rightsSection = await settleSections({
        rights: () => call(accessToken, 'creator_assets_list'),
      }, { timeoutMs: 15000 });
      failedSections.push(...rightsSection.failed);
      if (rightsSection.results.rights.available) {
        setCreatorAssets(rightsSection.results.rights.data.assets || []);
        setCreatorRightsAvailable(true);
      }

      // Intent-request lifecycle: mine and incoming are independent,
      // and store availability is only ever set from a successful
      // answer (storeAvailable), never inferred from a failure.
      const intentSection = await settleSections({
        mineIntents: () => call(accessToken, 'marketplace_my_intent_requests'),
        incomingIntents: () => call(accessToken, 'marketplace_incoming_intent_requests'),
      }, { timeoutMs: 15000 });
      failedSections.push(...intentSection.failed);
      const mineIntents = intentSection.results.mineIntents.available
        ? intentSection.results.mineIntents.data
        : null;
      const incomingIntents = intentSection.results.incomingIntents.available
        ? intentSection.results.incomingIntents.data
        : null;
      if (mineIntents) {
        setMyIntentRequests(Array.isArray(mineIntents.requests) ? mineIntents.requests : []);
        // Authoritative waiting set from the store: a withdrawn/expired
        // request frees the button for a fresh intent instead of a stale
        // session flag blocking it forever, and a waiting request from
        // another device/session still blocks a duplicate here.
        if (mineIntents.storeAvailable === true) {
          const recordedBuy: Record<string, boolean> = {};
          const recordedRent: Record<string, boolean> = {};
          for (const request of mineIntents.requests || []) {
            if (request?.state !== 'waiting') continue;
            if (request?.kind === 'buy') recordedBuy[request.listingId] = true;
            if (request?.kind === 'rent') recordedRent[request.listingId] = true;
          }
          setBuyIntents(recordedBuy);
          setRentIntents(recordedRent);
        }
      }
      if (incomingIntents) {
        setIncomingIntentRequests(Array.isArray(incomingIntents.requests) ? incomingIntents.requests : []);
      }
      if (mineIntents && incomingIntents) {
        setIntentStoreAvailable(mineIntents.storeAvailable === true && incomingIntents.storeAvailable === true);
        setIntentCoverage({ mine: mineIntents.coverage || null, incoming: incomingIntents.coverage || null });
      } else if (mineIntents || incomingIntents) {
        setIntentCoverage((current) => ({
          mine: mineIntents ? (mineIntents.coverage || null) : current.mine,
          incoming: incomingIntents ? (incomingIntents.coverage || null) : current.incoming,
        }));
      }
      partialNotice();
    } finally {
      setBusy('');
    }
  }

  useEffect(() => {
    const onSessionUpdated = (event: Event) => {
      const authenticated = (event as CustomEvent<{ authenticated?: boolean }>).detail?.authenticated;
      if (authenticated !== false) return;
      setTemplates([]);
      setQuota(null);
      setProposals([]);
      setAgents([]);
      setListings([]);
      setMarketCoverage(null);
      setOwnListings([]);
      setWallet(null);
      setMarketplaceSettlementEnabled(false);
      setRentalReceipts([]);
      setEconomyAvailable(null);
      setRentalPreviews({});
      setBuyIntents({});
      setRentIntents({});
      setIntentCoverage({ mine: null, incoming: null });
      setMyIntentRequests([]);
      setIncomingIntentRequests([]);
      setIntentStoreAvailable(null);
      setCreatorAssets([]);
      setCreatorRightsAvailable(null);
      setBusy('');
      setError('');
    };
    window.addEventListener('foresight:pi-session-updated', onSessionUpdated);
    return () => window.removeEventListener('foresight:pi-session-updated', onSessionUpdated);
  }, []);

  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; });
  useEffect(() => {
    if (piSessionStatus === 'authenticated') void refreshRef.current();
  }, [piSessionStatus]);

  async function createAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy('create'); setError(''); setNotice('');
    try {
      const result = await call(token, 'create_agent', { templateKey, name: agentName, mission, locale });
      setAgentName(''); setMission(''); setAgentId(result.agent.id);
      await refresh(token);
      setNotice(t('agentSavedNotice', locale));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Agent creation failed.');
    } finally {
      setBusy('');
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !agentId) return;
    if (!describeListingIntent(listingIntent).publishable) {
      setError(locale === 'ar' ? 'اخترت «خاص»: يبقى الوكيل لك فقط ولا يُنشر في السوق.' : 'You chose Private: the agent stays yours only and is not published.');
      return;
    }
    const pricePfos = pricingMode === 'seller' ? parsePfos(price) : null;
    const salePricePfos = saleEnabled && salePricingMode === 'seller' ? parsePfos(salePrice) : null;
    const creatorShare = /^(?:0|[1-9][0-9]?)$/.test(creatorSharePercent) ? Number(creatorSharePercent) : NaN;
    if ((pricingMode === 'seller' && pricePfos === null) || (saleEnabled && salePricingMode === 'seller' && salePricePfos === null) || !Number.isInteger(creatorShare) || creatorShare < 0 || creatorShare > 100) {
      setError(t('emptyPrice', locale)); return;
    }
    if (!economyAvailable) {
      setError(t('economyUnavailable', locale)); return;
    }
    const originality = assessListingOriginality(
      { title: publicTitle, summary: publicSummary, differentiation },
      [...listings, ...ownListings],
    );
    if (!originality.allowed) {
      setError(locale === 'ar'
        ? 'حماية الملكية: هذا العرض يطابق أو يشابه عرضاً موجوداً. استأجر العرض الحالي بدل تكراره، أو اذكر فرقاً حقيقياً (أسرع، أقوى، جهد أقل، قدرة جديدة).'
        : 'IP protection: this listing matches or closely resembles an existing one. Rent the current listing instead of duplicating it, or declare a real differentiation (faster, stronger, lower effort, new capability).');
      return;
    }
    const agent = agents.find((item) => item.id === agentId);
    const manifest = agent ? MANIFESTS[agent.template_key] : null;
    if (!manifest) { setError(t('notReady', locale)); return; }
    setBusy('publish'); setError(''); setNotice('');
    try {
      await call(token, 'marketplace_publish', {
        agentId, title: publicTitle, summary: publicSummary, category,
        pricingMode, pricePfos, creatorSharePercent: creatorShare,
        saleEnabled, salePricingMode, salePricePfos,
        billingPeriod: period, license, capabilityManifest: manifest,
      });
      await refresh(token);
      setNotice(t('publishedNotice', locale));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not publish the listing.');
    } finally {
      setBusy('');
    }
  }

  async function testAgent() {
    if (!token || !agentId) return;
    setBusy('test'); setError(''); setNotice(''); setRunResult(null);
    try {
      const result = await call(token, 'run_agent', { agentId, locale });
      setRunResult(result as AgentRunResult);
      if (result.limits) setQuota(result.limits as WorkbenchQuota);
      setNotice(t('simulationNotice', locale));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Agent test failed.');
    } finally {
      setBusy('');
    }
  }

  async function downloadAgentBundle() {
    const selected = eligibleAgents.find((item) => item.id === agentId);
    if (!selected) {
      setError(locale === 'ar' ? 'اختر وكيلاً معتمداً لتصديره.' : 'Select an approved agent to export.');
      return;
    }
    try {
      const bundle = createAgentBundle(selected);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const safeName = selected.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent';
      anchor.href = url;
      anchor.download = `foresight-agent-${safeName}.json`;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setError('');
      setNotice(locale === 'ar'
        ? 'تم تصدير حزمة الوكيل. الملف يتضمن مهمته؛ شاركه فقط مع من تثق به.'
        : 'Agent bundle exported. It includes the private mission; share it only with people you trust.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Agent export failed.');
    }
  }

  async function importAgentBundle(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!token) {
      setError(locale === 'ar' ? 'سجّل الدخول باستخدام Pi قبل استيراد الوكيل.' : 'Sign in with Pi before importing an agent.');
      input.value = '';
      return;
    }
    if (file.size > MAX_AGENT_BUNDLE_BYTES) {
      setError(locale === 'ar' ? 'يجب ألا يتجاوز ملف الوكيل 64 كيلوبايت.' : 'Agent bundles must be 64 KB or smaller.');
      input.value = '';
      return;
    }

    setBusy('import');
    setError('');
    setNotice('');
    try {
      const profile = parseAgentBundle(await file.text());
      const approved = eligibleTemplates.some((item) =>
        item.template_key === profile.templateKey &&
        item.mainnet_enabled === true &&
        ['prototype', 'demo'].includes(item.capability_level) &&
        item.requires_external_credentials === false
      );
      if (!approved) {
        throw new Error(locale === 'ar'
          ? 'هذا القالب غير معتمد حالياً للتشغيل الآمن في مساحة العمل.'
          : 'This template is not currently approved for the safe workbench.');
      }
      const result = await call(token, 'create_agent', {
        templateKey: profile.templateKey,
        name: profile.name,
        mission: profile.mission,
        locale,
      });
      setAgentId(result.agent.id);
      await refresh(token);
      setAgentId(result.agent.id);
      setNotice(locale === 'ar'
        ? 'تم استيراد الوكيل إلى مساحة العمل الخاصة. سيعمل ضمن القالب المعتمد ومحاكاة القراءة فقط.'
        : 'Agent imported into your private workspace. It runs only through its approved template and read-only simulation.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Agent import failed.');
    } finally {
      setBusy('');
      input.value = '';
    }
  }

  async function registerCreatorAsset(selectedAgentId: string): Promise<void> {
    if (!token) throw new Error('Sign in with Pi before recording ownership.');
    if (!creatorRightsAvailable) throw new Error('The ownership registry migration is not available yet.');
    setBusy('creator:register');
    try {
      await call(token, 'creator_asset_register', { agentId: selectedAgentId });
      await refresh(token);
    } finally {
      setBusy('');
    }
  }

  async function withdrawCreatorAsset(assetId: string): Promise<void> {
    if (!token || !creatorRightsAvailable) throw new Error('Ownership registry is not available.');
    setBusy('creator:withdraw');
    try {
      await call(token, 'creator_asset_withdraw', { assetId });
      await refresh(token);
    } finally {
      setBusy('');
    }
  }

  async function updateCreatorPermission(assetId: string, scope: CreatorAssetPermissionScope, granted: boolean): Promise<void> {
    if (!token) throw new Error('Sign in with Pi before changing permissions.');
    setBusy('creator:permission');
    try {
      await call(token, 'creator_asset_permission_set', { assetId, scope, granted });
      await refresh(token);
    } finally {
      setBusy('');
    }
  }

  function reProposeProposal(proposal: Proposal) {
    setProposalKind(proposal.kind);
    setProposalTitle(("Revision: " + proposal.title).slice(0, 120));
    setProposalSummary(
      ("Revised version of proposal " + proposal.id + ". Original proposal: " + proposal.summary +
        "\n\nRevised scope, changes and rationale: ").slice(0, 1900),
    );
    proposalFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setNotice(governanceText(locale, 'repropose'));
    setError('');
  }

  async function submitProposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy('proposal'); setError(''); setNotice('');
    try {
      await call(token, 'create_proposal', { kind: proposalKind, title: proposalTitle, summary: proposalSummary, riskLabel: 'unassessed' });
      setProposalTitle(''); setProposalSummary('');
      await refresh(token);
      setNotice(t('proposalNotice', locale));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Proposal submission failed.');
    } finally { setBusy(''); }
  }

  async function voteProposal(proposalId: string, vote: 'for' | 'against') {
    if (!token) return;
    setBusy('vote:' + proposalId); setError(''); setNotice('');
    try {
      await call(token, 'vote', { proposalId, vote });
      await refresh(token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Vote could not be recorded.');
    } finally { setBusy(''); }
  }

  async function saveRentalPreview(listing: Listing) {
    if (!token || listing.status !== 'published' || !listing.pricePfos || rentalPreviews[listing.id]) return;
    setBusy('preview:' + listing.id); setError(''); setNotice('');
    try {
      const result = await call(token, 'marketplace_rent_preview', {
        listingId: listing.id,
        idempotencyKey: crypto.randomUUID(),
      });
      if (!result.intent || result.intent.entitlementGranted !== false || result.intent.paymentState !== 'not_started') {
        throw new Error('The rental preview returned an unexpected payment or entitlement state.');
      }
      setRentalPreviews((current) => ({
        ...current,
        [listing.id]: {
          id: String(result.intent.id),
          listingId: String(result.intent.listingId),
          version: Number(result.intent.version),
          status: String(result.intent.status),
          paymentState: String(result.intent.paymentState),
          entitlementGranted: result.intent.entitlementGranted === true,
          createdAt: String(result.intent.createdAt),
        },
      }));
      setNotice(t('previewSavedStatus', locale));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The rental preview could not be saved.');
    } finally {
      setBusy('');
    }
  }


  function intentStoreUnavailableMessage(reason: unknown): string | null {
    const code = (reason as { code?: string } | null)?.code;
    const message = reason instanceof Error ? reason.message : '';
    if (code !== 'INTENT_STORE_UNAVAILABLE' && !message.includes('store is not deployed')) return null;
    setIntentStoreAvailable(false);
    return locale === 'ar'
      ? 'مخزن طلبات النية غير منشور بعد، فلم يُسجَّل أي شيء ولا يراه المالك. لم يُخصم شيء. يمكنك حفظ مسودة محلية على جهازك فقط من زر المسودة في الكتالوج.'
      : 'The intent-request store is not deployed yet, so nothing was recorded and the owner cannot see it. Nothing was charged. You can save a device-only local draft from the catalogue draft button.';
  }

  function saveLocalIntentDraft(listing: Listing, kind: 'rent' | 'buy') {
    const draft = createLocalIntentDraft({
      kind,
      listingId: listing.id,
      listingTitle: listing.title,
      quotedPricePfos: kind === 'buy' ? listing.salePricePfos : listing.pricePfos,
    });
    if (!draft) {
      setError(locale === 'ar'
        ? 'تعذّر حفظ مسودة محلية لهذا العرض (بياناته غير مكتملة). لم يُسجَّل شيء ولم يُخصم شيء.'
        : 'A local draft could not be saved for this listing (incomplete listing data). Nothing was recorded or charged.');
      return;
    }
    const { drafts, added } = upsertLocalIntentDraft(localIntentDrafts, draft);
    if (!added) return;
    persistLocalIntentDrafts(drafts as LocalIntentDraftView[]);
    setError('');
    setNotice(locale === 'ar'
      ? 'حُفظت مسودة نية محلية على هذا الجهاز فقط: غير مسجّلة على أي خادم، ولا يراها مالك العرض، وغير ملزمة لأي طرف. لا دفع ولا حجز ولا نقل ملكية، والتسوية معطّلة. يمكنك تصديرها أو حذفها من قسم طلبات النية بالأسفل.'
      : 'Local intent draft saved on this device only: not recorded on any server, not visible to the listing owner, and not binding on either side. No payment, reservation or ownership transfer; settlement stays disabled. Export or delete it from the intent-requests section below.');
  }

  function exportLocalIntentDrafts() {
    const payload = JSON.stringify(buildLocalIntentDraftExport(localIntentDrafts), null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'foresight-local-intent-drafts.json';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function requestIntentRequest(listing: Listing, kind: 'rent' | 'buy') {
    const recorded = kind === 'buy' ? buyIntents : rentIntents;
    if (recorded[listing.id]) return;
    if (intentStoreAvailable === true && !token) return;
    if (findActiveIntentRequest(myIntentRequests, { listingId: listing.id, kind })) {
      setNotice(locale === 'ar'
        ? 'عندك طلب نية بانتظار الرد على هذا العرض أصلاً، فلم يُنشأ طلب مكرر. لا دفع ولا حجز.'
        : 'You already have a waiting intent request on this listing, so no duplicate was created. No payment or reservation.');
      return;
    }
    const assessed = assessIntentRequest({ kind, listing, isOwnListing: ownListings.some((item) => item.id === listing.id) });
    if (assessed.state !== 'ready_intent') {
      setError(locale === 'ar'
        ? 'لا يمكن تسجيل نية لهذا العرض الآن (غير متاح، أو بلا سعر، أو فوق سقف +15%). لم يُخصم شيء.'
        : 'An intent cannot be recorded for this listing right now (unavailable, no price, or above the +15% ceiling). Nothing was charged.');
      return;
    }
    // Store not deployed (or not yet confirmed): never send a request that
    // implies registration. Save an honestly-labelled local draft instead.
    if (intentStoreAvailable !== true) {
      saveLocalIntentDraft(listing, kind);
      return;
    }
    setBusy(kind + '-intent:' + listing.id); setError(''); setNotice('');
    try {
      const result = await call(token, kind === 'buy' ? 'marketplace_buy_intent_request' : 'marketplace_rent_intent_request', {
        listingId: listing.id,
        idempotencyKey: crypto.randomUUID(),
      });
      if (result.payable !== false || result.intent?.entitlement_granted !== false) {
        throw new Error('The intent request returned an unexpected payment or entitlement state.');
      }
      if (kind === 'buy') setBuyIntents((current) => ({ ...current, [listing.id]: true }));
      else setRentIntents((current) => ({ ...current, [listing.id]: true }));
      setNotice(result.duplicateActive === true
        ? (locale === 'ar'
          ? 'طلبك السابق ما يزال بانتظار الرد، فلم يُنشأ طلب مكرر. لا دفع ولا حجز ولا نقل ملكية.'
          : 'Your earlier request is still waiting, so no duplicate was created. No payment, reservation or ownership transfer.')
        : (locale === 'ar'
          ? 'سُجّلت النية فقط وستظهر للمالك ليقرّ بالاطّلاع أو يرفض: لا دفع ولا حجز ولا نقل ملكية، والتسوية معطّلة. PFO/PFOs نقاط داخلية فقط.'
          : 'Intent recorded only; the owner can acknowledge or decline it. No payment, reservation or ownership transfer, and settlement stays disabled. PFO/PFOs are internal points only.'));
      await refresh(token);
    } catch (reason) {
      setError(intentStoreUnavailableMessage(reason) ?? (reason instanceof Error ? reason.message : 'The intent request could not be recorded.'));
    } finally {
      setBusy('');
    }
  }

  async function manageOwnListing(listing: OwnListing, action: 'withdraw' | 'private' | 'rent' | 'sale') {
    if (!token) return;
    const plan = planOwnerListingAction({ listing, action, hasPermanentTransferConsent: true });
    if (!plan.allowed && plan.reason !== 'permanent_transfer_consent_required') {
      setError(locale === 'ar' ? 'هذا الإجراء غير متاح لهذا العرض الآن.' : 'This action is not available for this listing right now.');
      return;
    }
    if (action === 'withdraw' || action === 'private') {
      const confirmed = window.confirm(locale === 'ar'
        ? 'سحب العرض من الكتالوج؟ يبقى الوكيل لك، ولا يحدث أي دفع أو نقل ملكية.'
        : 'Withdraw this listing from the catalogue? The agent stays yours; no payment or ownership transfer occurs.');
      if (!confirmed) return;
    }
    setBusy('manage:' + listing.id + ':' + action); setError(''); setNotice('');
    try {
      if (action === 'withdraw') {
        await call(token, 'marketplace_listing_withdraw', { listingId: listing.id });
      } else {
        await call(token, 'marketplace_listing_intent_update', { listingId: listing.id, intent: action });
      }
      await refresh(token);
      setNotice(locale === 'ar'
        ? 'حُدّثت نية العرض. نية نشر فقط: التسوية معطّلة ولا شيء قابل للدفع.'
        : 'Listing intent updated. Publishing intention only: settlement stays disabled and nothing is payable.');
    } catch (reason) {
      setError(intentStoreUnavailableMessage(reason) ?? (reason instanceof Error ? reason.message : 'The listing could not be updated.'));
    } finally {
      setBusy('');
    }
  }

  async function transitionIntentRequest(request: IntentRequestView, actor: 'owner' | 'requester', action: 'acknowledge' | 'decline' | 'withdraw') {
    if (!token) return;
    const plan = planIntentRequestTransition({ status: request.status, createdAt: request.createdAt, actor, action });
    if (!plan.allowed) {
      setError(locale === 'ar'
        ? 'هذا الطلب مغلق أو انتهت مدة انتظاره، فلا يمكن تغيير حالته. لم يُخصم شيء.'
        : 'This request is closed or its waiting period ended, so its state cannot change. Nothing was charged.');
      return;
    }
    setBusy('intent-transition:' + request.id + ':' + action); setError(''); setNotice('');
    try {
      const result = await call(token, actor === 'owner' ? 'marketplace_intent_request_respond' : 'marketplace_intent_request_withdraw', {
        requestId: request.id,
        action,
      });
      if (result.payable !== false || result.request?.entitlementGranted !== false) {
        throw new Error('The intent request returned an unexpected payment or entitlement state.');
      }
      await refresh(token);
      setNotice(action === 'acknowledge'
        ? (locale === 'ar' ? 'أقررتَ بالاطّلاع فقط: ليس اتفاقاً أو بيعاً أو إيجاراً أو حجزاً، ولا شيء قابل للدفع.' : 'Acknowledged only: not an agreement, sale, rental or reservation, and nothing is payable.')
        : (locale === 'ar' ? 'أُغلق طلب النية دون أي دفع أو التزام على أي طرف.' : 'Intent request closed with no payment or obligation for either side.'));
    } catch (reason) {
      setError(intentStoreUnavailableMessage(reason) ?? (reason instanceof Error ? reason.message : 'The intent request could not be updated.'));
    } finally {
      setBusy('');
    }
  }

  async function rentWithPfos(listing: Listing) {
    if (!token || !economyAvailable || !marketplaceSettlementEnabled || !wallet || !listing.pricePfos) return;
    const balance = BigInt(wallet.pfos_balance || '0');
    const pricePfos = BigInt(listing.pricePfos);
    if (balance < pricePfos) {
      setError('Insufficient PFO balance. PFO top-up is not enabled yet.');
      return;
    }
    const creatorPercent = listing.creatorShareBps === null ? 70 : listing.creatorShareBps / 100;
    const confirmText = t('rentalConfirm', locale)
      .replace('{amount}', listing.pricePfos)
      .replace('{share}', String(creatorPercent));
    const confirmed = window.confirm(confirmText);
    if (!confirmed) return;
    setBusy('rent:' + listing.id); setError(''); setNotice('');
    try {
      const result = await call(token, 'marketplace_rent_pfos', {
        listingId: listing.id, idempotencyKey: crypto.randomUUID(),
      });
      if (result.settlement) {
        setRentalReceipts((current) => [{ ...result.settlement, title: listing.title }, ...current].slice(0, 10));
      }
      await refresh(token);
      setNotice('PFO points were burned and the creator received an internal PFO accounting credit. No on-chain mint or Pi transfer occurred.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'PFO rental failed.');
    } finally {
      setBusy('');
    }
  }


  async function purchaseWithPfos(listing: Listing) {
    if (!token || !economyAvailable || !marketplaceSettlementEnabled || !wallet || !listing.saleEnabled || !listing.salePricePfos) return;
    const balance = BigInt(wallet.pfos_balance || '0');
    const pricePfos = BigInt(listing.salePricePfos);
    if (balance < pricePfos) {
      setError('Insufficient PFO balance. PFO top-up is not enabled yet.');
      return;
    }
    const confirmText = t('saleConfirm', locale).replace('{amount}', listing.salePricePfos);
    if (!window.confirm(confirmText)) return;
    setBusy('buy:' + listing.id); setError(''); setNotice('');
    try {
      await call(token, 'marketplace_buy_pfos', {
        listingId: listing.id,
        idempotencyKey: crypto.randomUUID(),
      });
      await refresh(token);
      setNotice(t('saleNotice', locale));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'PFO purchase failed.');
    } finally {
      setBusy('');
    }
  }


  async function runRentedAgent(receipt: RentalReceipt) {
    if (!token || !receipt.listing_id) return;
    setBusy('run-rental:' + receipt.listing_id);
    setError('');
    setNotice('');
    setRunResult(null);
    try {
      const result = await call(token, 'run_agent', { listingId: receipt.listing_id, locale });
      setRunResult(result as AgentRunResult);
      setNotice('Rented agent completed a read-only simulation using your active rental entitlement.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The rented agent could not be run.');
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <FreeAgentWorkbench locale={locale} />
      <section id="agent-marketplace" aria-labelledby="agent-marketplace-title" className="mx-4 my-4 rounded-2xl border border-violet-400/20 bg-[#0B1220] p-4 shadow-xl md:mx-6 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl border border-violet-300/20 bg-violet-300/10 p-3 text-violet-200"><Store className="h-6 w-6" aria-hidden="true" /></span>
          <div><h2 id="agent-marketplace-title" className="text-lg font-bold text-white">{t('title', locale)}</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-white/60">{t('subtitle', locale)}</p></div>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={!token || Boolean(busy)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-200 disabled:opacity-40">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{t('refresh', locale)}
        </button>
      </header>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex items-center gap-2 text-sm text-white/75"><LockKeyhole className="h-4 w-4 text-violet-200" aria-hidden="true" />{token ? t('connected', locale) + ' · ' + username : (locale === 'ar' ? 'سجّل الدخول من زر حساب Pi في الشريط العلوي للوصول إلى سوق الوكلاء.' : 'Use the Pi account control in the app header to access the marketplace.')}</div>
        {token && <span className="text-xs font-semibold text-emerald-200">{t('connected', locale)}</span>}
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-200"><AlertCircle className="mr-2 inline h-4 w-4" />{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-100"><CheckCircle2 className="mr-2 inline h-4 w-4" />{notice}</p>}

      {token && <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
        {economyAvailable && wallet ? <>
          <span>{t('walletBalance', locale)}: <strong className="text-white">{wallet.pfos_balance} PFOs</strong></span>
          <span className="mx-2 text-white/30">·</span>
          <span>{t('pfoAccrued', locale)}: <strong className="text-white">{wallet.pfo_accrued_earnings || '0'} PFO</strong></span>
          <p className="mt-1 text-[10px] text-amber-200/80">{t('noWithdrawals', locale)}</p>
          {!marketplaceSettlementEnabled && <p className="mt-1 text-[10px] text-amber-200/80">{t('pfoSettlementPaused', locale)}</p>}
        </> : <p className="text-amber-200/80">{t('economyUnavailable', locale)}</p>}
      </div>}
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex items-center gap-2"><Bot className="h-4 w-4 text-cyan-200" /><h3 className="text-sm font-bold text-white">{t('create', locale)}</h3></div>
            <form onSubmit={createAgent} className="space-y-3">
              <div><FieldLabel>{t('template', locale)}</FieldLabel><select value={templateKey} onChange={(event) => { setTemplateKey(event.target.value); setCategory(CATEGORY_BY_TEMPLATE[event.target.value] || 'research'); }} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs">
                {eligibleTemplates.map((item) => <option key={item.template_key} value={item.template_key}>{item.name} · {item.capability_level}</option>)}
              </select>{eligibleTemplates.length === 0 && <p className="mt-1 text-xs text-amber-200">{t('notReady', locale)}</p>}</div>
              <div><FieldLabel>{t('name', locale)}</FieldLabel><input required minLength={2} maxLength={80} value={agentName} onChange={(event) => setAgentName(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs" /></div>
              <div><FieldLabel>{t('mission', locale)}</FieldLabel><textarea required minLength={5} maxLength={1200} rows={3} value={mission} onChange={(event) => setMission(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs" /></div>
              <p className="text-[11px] leading-5 text-slate-400">{t('protected', locale)}</p>
              <button type="submit" disabled={!token || Boolean(busy) || !eligibleTemplates.some((item) => item.template_key === templateKey)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40"><Plus className="h-4 w-4" />{busy === 'create' ? (t('saving', locale)) : t('create', locale)}</button>
            </form>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <input
                ref={agentBundleInputRef}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                aria-label={locale === 'ar' ? 'استيراد حزمة وكيل JSON' : 'Import agent JSON bundle'}
                onChange={(event) => void importAgentBundle(event)}
              />
              <button type="button" onClick={() => agentBundleInputRef.current?.click()} disabled={!token || Boolean(busy)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-cyan-300/25 px-3 py-2 text-[11px] font-semibold text-cyan-100 disabled:opacity-40">
                <FileUp className="h-3.5 w-3.5" />{busy === 'import' ? (locale === 'ar' ? 'جارٍ الاستيراد…' : 'Importing…') : (locale === 'ar' ? 'استيراد JSON' : 'Import JSON')}
              </button>
              <button type="button" onClick={() => void downloadAgentBundle()} disabled={!token || !eligibleAgents.some((item) => item.id === agentId) || Boolean(busy)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-violet-300/25 px-3 py-2 text-[11px] font-semibold text-violet-100 disabled:opacity-40">
                <Download className="h-3.5 w-3.5" />{locale === 'ar' ? 'تصدير الوكيل المحدد' : 'Export selected'}
              </button>
            </div>
            <p className="mt-2 text-[10px] leading-4 text-slate-400">
              {locale === 'ar'
                ? 'حزم JSON تنقل القالب المعتمد والاسم والمهمة فقط. لا تتضمن مفاتيح أو شيفرة قابلة للتنفيذ؛ والاستيراد يرفض القوالب غير المعتمدة. تتضمن الحزمة نص المهمة الخاصة.'
                : 'JSON bundles contain only an approved template key, name and mission. No keys or executable code are included; imports reject unapproved templates. The bundle includes the private mission text.'}
            </p>
          </div>

          <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/[0.035] p-4">
            <div className="mb-2 flex items-center gap-2"><Bot className="h-4 w-4 text-cyan-200" /><h3 className="text-sm font-bold text-white">{runText(locale, 'title')}</h3></div>
            {quota && <div className="mb-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-white/10 bg-black/25 p-2.5">
                <p className="text-[10px] text-slate-400">{runText(locale, 'daily')}</p>
                <p className="mt-1 text-sm font-semibold text-white tabular-nums">{quota.dailyRuns.used}/{quota.dailyRuns.limit}</p>
                <p className="text-[10px] text-cyan-100/75">{quota.dailyRuns.remaining} {runText(locale, 'remaining')}</p>
                {quota.dailyRuns.cooldownUntil && <p className="mt-1 text-[10px] text-slate-500">{runText(locale, 'cooldown')}: {new Date(quota.dailyRuns.cooldownUntil).toLocaleTimeString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}</p>}
              </div>
              <div className="rounded-lg border border-white/10 bg-black/25 p-2.5">
                <p className="text-[10px] text-slate-400">{runText(locale, 'saved')}</p>
                <p className="mt-1 text-sm font-semibold text-white tabular-nums">{quota.savedAgents.used}/{quota.savedAgents.limit}</p>
                <p className="text-[10px] text-cyan-100/75">{quota.savedAgents.remaining} {runText(locale, 'remaining')}</p>
              </div>
            </div>}
            <label className="mb-2 block text-xs text-slate-300">{runText(locale, 'choose')}</label>
            <select value={agentId} onChange={(event) => { setAgentId(event.target.value); setRunResult(null); }} disabled={!token || Boolean(busy) || eligibleAgents.length === 0} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs">
              {eligibleAgents.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.template_key}</option>)}
            </select>
            {eligibleAgents.length === 0 && <p className="mt-2 text-xs text-amber-200">{runText(locale, 'empty')}</p>}
            <button type="button" onClick={() => void testAgent()} disabled={!token || !agentId || Boolean(busy) || eligibleAgents.length === 0} className="mt-3 min-h-11 w-full rounded-lg bg-cyan-700 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40">{busy === 'test' ? (t('testing', locale)) : runText(locale, 'run')}</button>
            <p className="mt-2 text-[10px] leading-4 text-cyan-100/70">{runText(locale, 'safety')}</p>
            {runResult && <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-slate-200">
              <p className="font-semibold text-white">{runText(locale, 'result')}</p>
              <p className="mt-1">{runText(locale, 'status')}: {runResult.result?.status ?? runResult.run?.run_status ?? runText(locale, 'unavailable')}</p>
              <p>{runText(locale, 'findings')}: {Array.isArray(runResult.result?.findings) ? runResult.result.findings.length : 0}</p>
              <p>{runText(locale, 'risk')}: {typeof runResult.result?.riskScore === 'number' ? runResult.result.riskScore : runText(locale, 'unavailable')}</p>
              {runResult.result?.summary && <p className="mt-2 leading-5 text-slate-300">{runResult.result.summary}</p>}
              <p className="mt-2 text-[10px] text-slate-500">{runResult.run?.execution_mode === 'simulation' || !runResult.run?.execution_mode ? (locale === 'ar' ? 'محاكاة للقراءة فقط' : 'Read-only simulation') : (locale === 'ar' ? 'تشغيل مسجل' : 'Recorded run')} · {runResult.run?.created_at ? new Date(runResult.run.created_at).toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale) : ''}</p>
            </div>}
          </div>

          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex items-center gap-2"><Tag className="h-4 w-4 text-violet-200" /><h3 className="text-sm font-bold text-white">{t('publish', locale)}</h3></div>
            <form onSubmit={publish} className="space-y-3">
              <div><FieldLabel>{t('chooseAgent', locale)}</FieldLabel><select value={agentId} onChange={(event) => setAgentId(event.target.value)} disabled={!token || Boolean(busy) || eligibleAgents.length === 0} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs">
                {eligibleAgents.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.template_key}</option>)}
              </select>{eligibleAgents.length === 0 && <p className="mt-1 text-xs text-amber-200">{t('noAgents', locale)}</p>}</div>
              <ListingIntentSelector locale={locale} name="marketplace-listing-intent" label={locale === 'ar' ? 'نية النشر لهذا الوكيل / العقد' : 'Publishing intent for this agent / contract'} value={listingIntent} onChange={setListingIntent} disabled={!token || Boolean(busy)} />
              <div><FieldLabel>{t('publicTitle', locale)}</FieldLabel><input value={publicTitle} onChange={(event) => setPublicTitle(event.target.value)} required minLength={3} maxLength={80} disabled={!token || !agentId || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs" /></div>
              <div><FieldLabel>{locale === 'ar' ? 'ما الذي يميّز عرضك؟ (أسرع/أقوى/جهد أقل/قدرة جديدة)' : 'What differentiates your listing? (faster/stronger/lower effort/new capability)'}</FieldLabel><input value={differentiation} onChange={(event) => setDifferentiation(event.target.value)} maxLength={200} disabled={!token || !agentId || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs" /><p className="mt-1 text-[10px] leading-4 text-slate-400">{locale === 'ar' ? `يحمي هذا وصفك من النسخ: عند تشابه عرضك مع عرض موجود يلزم فرق حقيقي من ${publishReadiness.minDifferentiationChars} حرفاً على الأقل (كتبت ${publishReadiness.differentiationChars}).` : `This protects your listing from copying: if it resembles an existing listing, a real differentiation of at least ${publishReadiness.minDifferentiationChars} characters is required (you wrote ${publishReadiness.differentiationChars}).`}</p></div>
              <div><FieldLabel>{t('summary', locale)}</FieldLabel><textarea value={publicSummary} onChange={(event) => setPublicSummary(event.target.value)} required minLength={20} maxLength={600} rows={3} disabled={!token || !agentId || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs" /></div>
              {rentSuggestion && rentSuggestion.action !== 'publish_distinct' && (
                <div role="status" className="rounded-lg border border-emerald-300/25 bg-emerald-300/[0.05] p-3">
                  <p className="text-xs font-semibold leading-5 text-emerald-100">
                    {rentSuggestion.action === 'rent_existing'
                      ? (locale === 'ar' ? 'هذه الخدمة موجودة أصلاً — استأجر العرض الحالي بدل تكراره، فيبقى الفضل وحصة الإيجار لمبدعه.' : 'This service already exists — rent the current listing instead of duplicating it, so its creator keeps the credit and rental share.')
                      : (locale === 'ar' ? 'توجد عروض مشابهة — فكّر باستئجار أحدها قبل نشر نسخة قريبة، أو اذكر فرقاً حقيقياً.' : 'Similar listings exist — consider renting one before publishing a near copy, or declare a real differentiation.')}
                  </p>
                  <ul className="mt-2 space-y-2">
                    {rentSuggestion.suggestions.map((suggestion) => (
                      <li key={suggestion.id || suggestion.title} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-200">
                        <span>
                          <strong className="text-white">{suggestion.title}</strong>
                          {' · '}{suggestion.similarityPercent}%{locale === 'ar' ? ' تشابه' : ' similar'}
                          {suggestion.pricePfos ? ' · ' + suggestion.pricePfos + ' PFOs' : ''}
                          {suggestion.creatorLabel ? ' · ' + suggestion.creatorLabel : ''}
                        </span>
                        {suggestion.id && (
                          <button type="button" onClick={() => document.getElementById('listing-' + suggestion.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className="min-h-11 rounded-md border border-emerald-300/30 bg-emerald-300/10 px-3 py-1.5 font-semibold text-emerald-100">
                            {locale === 'ar' ? 'عرض للاستئجار' : 'View to rent'}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[10px] leading-4 text-slate-400">
                    {locale === 'ar' ? 'PFO/PFOs نقاط داخلية داخل التطبيق فقط، والتسوية معطّلة حالياً؛ المعاينة لا تنشئ دفعاً أو استحقاقاً.' : 'PFO/PFOs are internal in-app points only and settlement is currently disabled; previewing creates no payment or entitlement.'}
                  </p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div><FieldLabel>{t('category', locale)}</FieldLabel><select value={category} onChange={(event) => setCategory(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs">{Object.entries(CATEGORY).map(([key]) => <option key={key} value={key}>{t('category_' + key, locale)}</option>)}</select></div>
                <div><FieldLabel>{locale === 'ar' ? 'طريقة التسعير' : 'Pricing mode'}</FieldLabel><select value={pricingMode} onChange={(event) => setPricingMode(event.target.value as 'algorithmic' | 'seller')} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs"><option value="algorithmic">{t('algorithmicPricing', locale)}</option><option value="seller">{t('sellerPricing', locale)}</option></select></div>
              </div>
              {pricingMode === 'seller' && <div><FieldLabel>{t('pricePfos', locale)}</FieldLabel><input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs" /><p className="mt-1 text-[10px] text-slate-400">{locale === 'ar' ? 'يجب ألا يتجاوز السعر 115% من المرجع الخوارزمي الحالي.' : 'Effective price is auto-capped at 115% of the current reference.'}</p></div>}
              <div><FieldLabel>{t('creatorShare', locale)}</FieldLabel><input type="number" inputMode="numeric" min={0} max={100} step={1} value={creatorSharePercent} onChange={(event) => setCreatorSharePercent(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><FieldLabel>{t('period', locale)}</FieldLabel><select value={period} onChange={(event) => setPeriod(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs"><option value="per_run">{t('perRun', locale)}</option><option value="weekly">{t('weeklyPreview', locale)}</option><option value="monthly">{t('monthlyPreview', locale)}</option></select></div>
                <div><FieldLabel>{t('license', locale)}</FieldLabel><select value={license} onChange={(event) => setLicense(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs"><option value="rental_access_only">{t('rentalLicense', locale)}</option><option value="personal_use_rental">{t('personalLicense', locale)}</option><option value="commercial_use_rental">{t('commercialLicense', locale)}</option></select></div>
              </div>
              {saleEnabled && <div className="rounded-lg border border-amber-300/15 bg-amber-300/[0.025] p-3">
                <p className="text-xs font-semibold text-amber-100">{t('saleEnabled', locale)}</p>
                <p className="mt-1 text-[10px] leading-4 text-slate-400">{t('saleConsentRequired', locale)}</p>
                <div className="mt-2 grid grid-cols-1 gap-2">
                  <div><FieldLabel>{t('salePricingMode', locale)}</FieldLabel><select value={salePricingMode} onChange={(event) => setSalePricingMode(event.target.value as 'algorithmic' | 'seller')} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs"><option value="algorithmic">{t('algorithmicPricing', locale)}</option><option value="seller">{t('sellerPricing', locale)}</option></select></div>
                  {salePricingMode === 'seller' && <div><FieldLabel>{t('salePrice', locale)}</FieldLabel><input inputMode="numeric" value={salePrice} onChange={(event) => setSalePrice(event.target.value)} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-base text-white sm:text-xs" /><p className="mt-1 text-[10px] text-slate-400">{locale === 'ar' ? 'يُخفّض السعر تلقائياً إذا تجاوز 115% من المرجع.' : 'The effective price is automatically capped at 115% of the current system reference.'}</p></div>}
                </div>
              </div>}
              {listingIntent === 'private' && <p className="rounded-lg border border-white/10 bg-white/[0.03] p-3 text-[11px] leading-5 text-slate-300">{locale === 'ar' ? 'الوكيل خاص: لن يُنشر ولن يظهر في الكتالوج. اختر «إيجار» أو «بيع» إن أردت نشره كنية نشر فقط مع بقاء التسوية معطّلة.' : 'This agent is private: it will not be published or shown in the catalogue. Choose Rent or Sale to publish it as an intent only, with settlement still disabled.'}</p>}
              {listingIntent !== 'private' && (
                <p
                  role="status"
                  aria-live="polite"
                  data-publish-state={publishReadiness.state}
                  className={`rounded-lg border p-3 text-[11px] leading-5 ${publishReadiness.state === 'ready' ? 'border-emerald-300/25 bg-emerald-300/[0.05] text-emerald-100' : publishReadiness.state === 'incomplete' ? 'border-white/10 bg-white/[0.03] text-slate-300' : 'border-rose-300/25 bg-rose-300/10 text-rose-100'}`}
                >
                  {publishReadiness.state === 'ready'
                    ? (locale === 'ar' ? 'جاهز للنشر كنية نشر فقط — التسوية معطّلة، فلا دفع ولا نقل ملكية ولا وعد ربح، وPFO نقاط داخلية فقط.' : 'Ready to publish as an intent only — settlement is disabled, so no payment, ownership transfer or profit promise; PFO are internal points only.')
                    : publishReadiness.state === 'incomplete'
                      ? (locale === 'ar' ? 'أكمل عنواناً عاماً ووصفاً من 20 حرفاً على الأقل، وسنفحص الأصالة ونقترح الاستئجار إن وُجدت خدمة مشابهة.' : 'Add a public title and a summary of at least 20 characters; we then check originality and suggest renting if a similar service exists.')
                      : publishReadiness.state === 'blocked_exact_copy'
                        ? (locale === 'ar' ? `حماية الملكية: هذا العرض مطابق تقريباً لعرض موجود (${publishReadiness.similarityPercent}% تشابه) ولا يمكن نشره. استأجر العرض الحالي بدل تكراره.` : `IP protection: this listing is effectively identical to an existing one (${publishReadiness.similarityPercent}% similar) and cannot be published. Rent the current listing instead of duplicating it.`)
                        : (locale === 'ar' ? `حماية الملكية: تشابه ${publishReadiness.similarityPercent}% مع عرض موجود. اذكر فرقاً حقيقياً — يلزمك ${publishReadiness.differentiationNeeded} حرفاً إضافياً على الأقل — أو استأجر العرض الحالي.` : `IP protection: ${publishReadiness.similarityPercent}% similar to an existing listing. Declare a real differentiation — at least ${publishReadiness.differentiationNeeded} more characters — or rent the current listing.`)}
                </p>
              )}
              <ListingPreviewCard
                locale={locale}
                input={{
                  intent: listingIntent,
                  title: publicTitle,
                  summary: publicSummary,
                  differentiation,
                  category,
                  categoryLabel: t('category_' + category, locale),
                  pricingMode,
                  pricePfos: price,
                  salePricingMode,
                  salePricePfos: salePrice,
                  creatorSharePercent,
                  billingPeriod: period,
                  billingPeriodLabel: t(period === 'per_run' ? 'perRun' : period === 'weekly' ? 'weeklyPreview' : 'monthlyPreview', locale),
                  license,
                  licenseLabel: t(license === 'rental_access_only' ? 'rentalLicense' : license === 'personal_use_rental' ? 'personalLicense' : 'commercialLicense', locale),
                }}
              />
              <p className="text-[10px] leading-4 text-white/40">{t('marketNote', locale)}</p>
              <button type="submit" disabled={!token || !economyAvailable || Boolean(busy) || !agentId || listingIntent === 'private' || publishReadiness.state === 'blocked_exact_copy' || publishReadiness.state === 'needs_differentiation' || (pricingMode === 'seller' && parsePfos(price) === null) || (saleEnabled && salePricingMode === 'seller' && parsePfos(salePrice) === null) || !/^(?:0|[1-9][0-9]?)$/.test(creatorSharePercent) || Number(creatorSharePercent) > 100} className="min-h-11 w-full rounded-lg bg-violet-600 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40">{busy === 'publish' ? (t('publishing', locale)) : t('publish', locale)}</button>
            </form>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex items-center gap-2"><ShoppingBag className="h-4 w-4 text-emerald-200" /><h3 className="text-sm font-bold text-white">{t('catalogue', locale)}</h3></div>
            <p className="mb-3 text-[11px] text-slate-400">{t('protected', locale)} {t('listingMetadata', locale)}</p>
            {marketCoverage?.partial && (
              <p className="mb-3 text-[11px] text-amber-200">
                {locale === 'ar'
                  ? `تغطية جزئية: تُعرض ${marketCoverage.returned} من ${marketCoverage.total ?? '؟'} عرضاً منشوراً (نافذة متنوعة التصنيفات، ليست السوق كله).`
                  : `Partial coverage: showing ${marketCoverage.returned} of ${marketCoverage.total ?? '?'} published listings (category-diversified window, not the whole market).`}
              </p>
            )}
            {intentStoreAvailable !== true && (
              <p role="status" className="mb-3 rounded-lg border border-amber-300/25 bg-amber-300/10 p-3 text-[11px] leading-5 text-amber-100">
                {intentStoreAvailable === null
                  ? (locale === 'ar'
                    ? 'جارٍ التحقق من مخزن طلبات النية… حتى يتأكد توفره، أزرار الإيجار/الشراء بالأسفل تحفظ مسودة محلية على جهازك فقط ولا تُرسل أي طلب.'
                    : 'Checking the intent-request store… until availability is confirmed, the rent/buy buttons below save a device-only local draft and send no request.')
                  : (locale === 'ar'
                    ? 'مخزن طلبات النية غير منشور بعد: لا يُسجَّل أي طلب إيجار/شراء على الخادم ولا يراه مالك العرض. أزرار الإيجار/الشراء بالأسفل تحفظ مسودة محلية على هذا الجهاز فقط — غير مسجّلة وغير ملزمة، بلا دفع أو حجز أو نقل ملكية، والتسوية معطّلة وPFO نقاط داخلية فقط. يمكنك تصدير المسودة أو حذفها من قسم طلبات النية.'
                    : 'The intent-request store is not deployed yet: no rent/buy request is recorded on the server and the listing owner cannot see one. The rent/buy buttons below save a local draft on this device only — not recorded and not binding, with no payment, reservation or ownership transfer; settlement is disabled and PFO are internal points only. Export or delete drafts in the intent-requests section.')}
              </p>
            )}
            <div className="space-y-3">
              {listings.map((item) => {
                const allocation = item.pricePfos
                  ? calculateRentalAllocation(item.pricePfos, item.creatorShareBps ?? 7000)
                  : null;
                const preview = rentalPreviews[item.id];
                return <article key={item.id} id={'listing-' + item.id} className="rounded-lg border border-white/10 bg-slate-950/80 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h4 className="font-semibold text-white">{item.title}</h4><p className="mt-1 text-xs leading-5 text-slate-400">{item.summary}</p></div><span className="flex shrink-0 items-center gap-1.5"><ListingIntentBadge locale={locale} intent={classifyListingIntent(item)} /><span className="rounded-full border border-cyan-300/20 px-2 py-1 text-[10px] text-cyan-100">{item.capabilityLevel}</span></span></div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300"><span><Wallet className="mr-1 inline h-3 w-3" />{item.pricePfos ? item.pricePfos + ' PFOs · ' + (item.pricingMode === 'algorithmic' ? t('algorithmicPricing', locale) : t('sellerPricing', locale)) + ' · ' + t('referencePrice', locale) + ': ' + (item.referencePricePfos || '—') : t('noPfoPrice', locale)}</span>{item.saleEnabled && item.salePricePfos && <span className="text-amber-100">{t('buyPfos', locale)}: {item.salePricePfos} PFOs</span>}<span><BadgeCheck className="mr-1 inline h-3 w-3" />{item.creatorLabel}</span><span>Creator {item.creatorShareBps === null ? '—' : (item.creatorShareBps / 100) + '%'}</span><span>{t('version', locale)} {item.version}</span><span>{t(item.billingPeriod === 'per_run' ? 'perRun' : item.billingPeriod === 'weekly' ? 'weeklyPreview' : 'monthlyPreview', locale)}</span></div>
                  {allocation && <div className="mt-3 rounded-lg border border-cyan-300/10 bg-cyan-300/[0.025] p-3">
                    <p className="text-[10px] font-semibold text-cyan-100">{t('rentalSplit', locale)} · {item.pricePfos} PFOs</p>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                      <div><p className="text-slate-500">{t('creatorAccrual', locale)}</p><p className="mt-1 font-semibold text-white">{formatPfos(allocation.creatorPfos)} PFOs</p></div>
                      <div><p className="text-slate-500">{t('platformAllocation', locale)}</p><p className="mt-1 font-semibold text-white">{formatPfos(allocation.platformFeePfos)} PFOs</p></div>
                      <div className="col-span-2"><p className="text-slate-500">{t('bucketEach', locale)}</p><p className="mt-1 font-semibold text-white">{formatPfos(allocation.treasuryBucketEachPfos)} PFOs × 4</p></div>
                    </div>
                    <p className="mt-2 text-[10px] leading-4 text-slate-500">{t('previewNoCharge', locale)}</p>
                  </div>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void saveRentalPreview(item)} disabled={!token || !item.pricePfos || Boolean(busy) || item.status !== 'published' || Boolean(preview)} className="min-h-11 rounded-md border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-[11px] font-semibold text-cyan-100 disabled:opacity-40">{busy === 'preview:' + item.id ? t('loading', locale) : preview ? t('savedPreview', locale) : t('previewRental', locale)}</button>
                    {item.pricePfos && !marketplaceSettlementEnabled && <button type="button" onClick={() => void requestIntentRequest(item, 'rent')} disabled={Boolean(busy) || item.status !== 'published' || Boolean(rentIntents[item.id]) || (intentStoreAvailable === true && !token) || (intentStoreAvailable !== true && hasLocalIntentDraft(localIntentDrafts, { listingId: item.id, kind: 'rent' }))} className="min-h-11 rounded-md border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-[11px] font-semibold text-cyan-100 disabled:opacity-40">{busy === 'rent-intent:' + item.id ? t('loading', locale) : rentIntents[item.id] ? (locale === 'ar' ? 'نية الإيجار مسجلة (بلا دفع)' : 'Rent intent recorded (no payment)') : intentStoreAvailable !== true ? (hasLocalIntentDraft(localIntentDrafts, { listingId: item.id, kind: 'rent' }) ? (locale === 'ar' ? 'مسودة إيجار محلية محفوظة (غير مسجّلة)' : 'Local rent draft saved (not recorded)') : (locale === 'ar' ? 'حفظ مسودة إيجار محلية (غير مسجّلة) · ' : 'Save local rent draft (not recorded) · ') + item.pricePfos) : (locale === 'ar' ? 'طلب إيجار كنية فقط · ' : 'Request rent intent only · ') + item.pricePfos}</button>}
                    <button type="button" onClick={() => void rentWithPfos(item)} disabled={!token || !economyAvailable || !marketplaceSettlementEnabled || !wallet || !item.pricePfos || BigInt(wallet.pfos_balance || '0') < BigInt(item.pricePfos || '0') || Boolean(busy) || item.status !== 'published'} className="min-h-11 rounded-md border border-emerald-300/25 bg-emerald-300/10 px-3 py-2 text-[11px] font-semibold text-emerald-100 disabled:opacity-40">{busy === 'rent:' + item.id ? t('loading', locale) : t('rentPfos', locale)}</button>
                    {item.saleEnabled && item.salePricePfos && !marketplaceSettlementEnabled && <button type="button" onClick={() => void requestIntentRequest(item, 'buy')} disabled={Boolean(busy) || item.status !== 'published' || Boolean(buyIntents[item.id]) || (intentStoreAvailable === true && !token) || (intentStoreAvailable !== true && hasLocalIntentDraft(localIntentDrafts, { listingId: item.id, kind: 'buy' }))} className="min-h-11 rounded-md border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-[11px] font-semibold text-amber-100 disabled:opacity-40">{busy === 'buy-intent:' + item.id ? t('loading', locale) : buyIntents[item.id] ? (locale === 'ar' ? 'نية الشراء مسجلة (بلا دفع)' : 'Buy intent recorded (no payment)') : intentStoreAvailable !== true ? (hasLocalIntentDraft(localIntentDrafts, { listingId: item.id, kind: 'buy' }) ? (locale === 'ar' ? 'مسودة شراء محلية محفوظة (غير مسجّلة)' : 'Local buy draft saved (not recorded)') : (locale === 'ar' ? 'حفظ مسودة شراء محلية (غير مسجّلة) · ' : 'Save local buy draft (not recorded) · ') + item.salePricePfos) : (locale === 'ar' ? 'طلب شراء كنية فقط · ' : 'Request buy intent only · ') + item.salePricePfos}</button>}
                    {item.saleEnabled && item.salePricePfos && <button type="button" onClick={() => void purchaseWithPfos(item)} disabled={!token || !economyAvailable || !marketplaceSettlementEnabled || !wallet || BigInt(wallet.pfos_balance || '0') < BigInt(item.salePricePfos) || Boolean(busy) || item.status !== 'published'} className="min-h-11 rounded-md border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-[11px] font-semibold text-amber-100 disabled:opacity-40">{busy === 'buy:' + item.id ? t('loading', locale) : t('buyPfos', locale) + ' · ' + item.salePricePfos}</button>}
                  </div>
                  {item.saleEnabled && item.salePricePfos && (() => { const assessed = assessIntentRequest({ kind: 'buy', listing: item, isOwnListing: ownListings.some((own) => own.id === item.id) }); return assessed.rentInstead.suggested ? <p className="mt-2 text-[10px] leading-4 text-amber-100/90">{locale === 'ar' ? `تلميح: سعر الشراء يغطي نحو ${assessed.rentInstead.rentalPeriodsCovered} فترة إيجار — جرّب الاستئجار بدل التكرار أو الالتزام الكبير.` : `Tip: the buy price covers about ${assessed.rentInstead.rentalPeriodsCovered} rental periods — consider renting the existing listing instead of duplicating or over-committing.`}</p> : null; })()}
                  {preview && <p className="mt-2 text-[10px] leading-4 text-emerald-100/80">{t('previewSavedStatus', locale)} · {preview.status} · {preview.paymentState} · entitlement: {preview.entitlementGranted ? 'granted' : 'not granted'} · v{preview.version}</p>}
                </article>;
              })}
              {listings.length === 0 && <p className="text-xs text-slate-500">{t('noListings', locale)}</p>}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white"><Sparkles className="h-4 w-4 text-violet-200" />{t('mine', locale)}</h3>
            {intentStoreAvailable === false && ownListings.length > 0 && <p role="status" className="mb-3 rounded-lg border border-amber-300/25 bg-amber-300/10 p-3 text-[11px] leading-5 text-amber-100">{locale === 'ar' ? 'تنبيه قبل الضغط: تغيير نية عرضك أو سحبه يعتمد على نشر نسخة agent-workbench المحدّثة، وهو غير مؤكد بعد؛ إن فشل الإجراء فلن يتغيّر شيء ولن يُخصم شيء. التسوية معطّلة دائماً.' : 'Before you tap: changing or withdrawing your listing intent depends on the updated agent-workbench deploy, which is not confirmed yet; if an action fails, nothing changes and nothing is charged. Settlement stays disabled.'}</p>}
            <div className="space-y-2">{ownListings.map((item) => <div key={item.id} className="rounded-lg border border-white/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-white">{item.title}</span><ListingIntentBadge locale={locale} intent={classifyListingIntent(item)} /></div><p className="mt-1 text-[11px] text-slate-400">{item.agentName} · {t('version', locale)} {item.version} · {item.pricePfos ? item.pricePfos + ' PFOs' : t('noPfoPrice', locale)} · {item.status === 'published' ? (locale === 'ar' ? 'منشور في الكتالوج' : 'Published in catalogue') : item.status === 'retired' ? (locale === 'ar' ? 'مسحوب من الكتالوج' : 'Withdrawn from catalogue') : item.status}</p><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => void manageOwnListing(item, 'rent')} disabled={!token || Boolean(busy) || (item.status === 'published' && !item.saleEnabled)} className="min-h-11 flex-1 rounded-md border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-[11px] font-semibold text-cyan-100 disabled:opacity-40">{locale === 'ar' ? 'نية إيجار' : 'Rent intent'}</button><button type="button" onClick={() => void manageOwnListing(item, 'sale')} disabled={!token || Boolean(busy) || (item.status === 'published' && item.saleEnabled)} className="min-h-11 flex-1 rounded-md border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-[11px] font-semibold text-amber-100 disabled:opacity-40">{locale === 'ar' ? 'نية بيع' : 'Sale intent'}</button><button type="button" onClick={() => void manageOwnListing(item, 'withdraw')} disabled={!token || Boolean(busy) || item.status === 'retired'} className="min-h-11 flex-1 rounded-md border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-[11px] font-semibold text-rose-100 disabled:opacity-40">{locale === 'ar' ? 'سحب / خاص' : 'Withdraw / private'}</button></div><p className="mt-2 text-[10px] leading-4 text-slate-500">{locale === 'ar' ? 'إدارة نية فقط: التسوية معطّلة، لا دفع ولا نقل ملكية، والسعر المرجعي محدد بسقف +15%.' : 'Intent management only: settlement disabled, no payment or ownership transfer, reference price capped at +15%.'}</p></div>)}{agents.filter((agent) => !ownListings.some((item) => item.agentId === agent.id)).map((agent) => <div key={agent.id} className="rounded-lg border border-white/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-white">{agent.name}</span><ListingIntentBadge locale={locale} intent="private" /></div><p className="mt-1 text-[11px] text-slate-400">{agent.template_key} · {locale === 'ar' ? 'غير منشور في السوق' : 'Not published to the marketplace'}</p></div>)}{ownListings.length === 0 && agents.length === 0 && <p className="text-xs text-slate-500">{t('noMine', locale)}</p>}</div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-white"><ShoppingBag className="h-4 w-4 text-amber-200" />{locale === 'ar' ? 'طلبات النية: حالتها لك وللمالك' : 'Intent requests: state for you and the owner'}</h3>
            <p className="mb-3 text-[11px] leading-5 text-slate-400">{locale === 'ar' ? 'نية فقط دائماً: الانتظار 14 يوماً، وإقرار المالك اطلاع لا اتفاق ولا بيع ولا إيجار ولا حجز. التسوية معطّلة، لا شيء قابل للدفع، وPFO/PFOs نقاط داخلية فقط بلا سعر صرف.' : 'Intent only, always: a 14-day waiting window, and owner acknowledgement is not an agreement, sale, rental or reservation. Settlement is disabled, nothing is payable, and PFO/PFOs are internal points only with no exchange rate.'}</p>
            {intentStoreAvailable === false && <p className="mb-3 rounded-lg border border-amber-300/25 bg-amber-300/10 p-3 text-[11px] leading-5 text-amber-100">{locale === 'ar' ? 'مخزن حالات طلبات النية غير منشور بعد، فلا تُعرض حالات مسجّلة الآن ولا يُسجَّل أي تغيير على الخادم ولا يراه أي مالك. لم يُخصم شيء. البديل الوحيد حالياً مسودة محلية على جهازك فقط بالأسفل — غير مسجّلة وغير ملزمة.' : 'The intent-request state store is not deployed yet, so no recorded states are shown, no change is recorded on the server, and no owner can see one. Nothing was charged. The only current alternative is a device-only local draft below — not recorded and not binding.'}</p>}
            {localIntentDrafts.length > 0 && (
              <div className="mb-4 rounded-lg border border-white/10 bg-slate-950/70 p-3">
                <h4 className="mb-1 text-xs font-semibold text-white">{locale === 'ar' ? 'مسودات النية المحلية على هذا الجهاز (غير مسجّلة)' : 'Local intent drafts on this device (not recorded)'}</h4>
                <p className="mb-3 text-[11px] leading-5 text-slate-400">{locale === 'ar' ? 'هذه المسودات موجودة في متصفحك فقط: لم تُرسل لأي خادم، ولا يراها مالك أي عرض، وغير ملزمة، ولا تحجز شيئاً. حذفها يزيلها من هذا الجهاز فقط.' : 'These drafts live in your browser only: never sent to a server, invisible to every listing owner, not binding, and they reserve nothing. Deleting removes them from this device only.'}</p>
                <div className="space-y-2">
                  {localIntentDrafts.map((draft) => (
                    <div key={draft.listingId + ':' + draft.kind} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-white">{draft.listingTitle}</p>
                        <p className="mt-1 text-[11px] leading-5 text-slate-400">{draft.kind === 'buy' ? (locale === 'ar' ? 'مسودة نية شراء' : 'Buy-intent draft') : (locale === 'ar' ? 'مسودة نية إيجار' : 'Rent-intent draft')} · {draft.quotedPricePfos} PFOs · {new Date(draft.createdAt).toLocaleDateString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)} · {locale === 'ar' ? 'غير مسجّلة' : 'not recorded'}</p>
                      </div>
                      <button type="button" onClick={() => persistLocalIntentDrafts(removeLocalIntentDraft(localIntentDrafts, { listingId: draft.listingId, kind: draft.kind }) as LocalIntentDraftView[])} className="min-h-11 shrink-0 rounded-md border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-[11px] font-semibold text-rose-100">{locale === 'ar' ? 'حذف المسودة' : 'Delete draft'}</button>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={exportLocalIntentDrafts} className="min-h-11 flex-1 rounded-md border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-[11px] font-semibold text-cyan-100">{locale === 'ar' ? 'تصدير المسودات (JSON، غير مسجّلة)' : 'Export drafts (JSON, not recorded)'}</button>
                  <button type="button" onClick={() => persistLocalIntentDrafts([])} className="min-h-11 flex-1 rounded-md border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-[11px] font-semibold text-rose-100">{locale === 'ar' ? 'حذف كل المسودات المحلية' : 'Delete all local drafts'}</button>
                </div>
              </div>
            )}
            {intentStoreAvailable !== false && (() => { const mineSummary = summarizeIntentRequests(myIntentRequests); const incomingSummary = summarizeIntentRequests(incomingIntentRequests); return (<>
              {(incomingSummary.waiting > 0 || mineSummary.acknowledged > 0 || mineSummary.declined > 0 || mineSummary.expired > 0) && <p role="status" className="mb-3 rounded-lg border border-cyan-300/25 bg-cyan-300/10 p-3 text-[11px] leading-5 text-cyan-100">{locale === 'ar'
                ? `تنبيه داخل التطبيق: ${incomingSummary.waiting} طلب وارد بانتظار ردّك${incomingSummary.expiringSoon > 0 ? ` (منها ${incomingSummary.expiringSoon} ينتهي انتظاره خلال 48 ساعة)` : ''} · طلباتك: ${mineSummary.waiting} بانتظار الرد، ${mineSummary.acknowledged} أقرّ المالك باطّلاعه عليها، ${mineSummary.declined} مرفوضة، ${mineSummary.expired} انتهى انتظارها. الإقرار اطلاع فقط، لا اتفاق ولا دفع.`
                : `In-app summary: ${incomingSummary.waiting} incoming request(s) waiting for your response${incomingSummary.expiringSoon > 0 ? ` (${incomingSummary.expiringSoon} expiring within 48 hours)` : ''} · your requests: ${mineSummary.waiting} waiting, ${mineSummary.acknowledged} acknowledged, ${mineSummary.declined} declined, ${mineSummary.expired} expired. Acknowledgement is not an agreement or payment.`}</p>}
              <h4 className="mb-2 text-xs font-semibold text-white">{locale === 'ar' ? 'طلباتي' : 'My requests'}</h4>
              {intentCoverage.mine?.partial && <p className="mb-2 rounded-lg border border-amber-300/25 bg-amber-300/10 p-3 text-[11px] leading-5 text-amber-100">{locale === 'ar' ? `تغطية جزئية: تُعرض ${intentCoverage.mine.returned} من ${intentCoverage.mine.total} طلباً (المنتظرة أولاً، الأقدم قبل الأحدث حتى لا تُدفن). لم يُحذف شيء.` : `Partial coverage: showing ${intentCoverage.mine.returned} of ${intentCoverage.mine.total} requests (waiting first, oldest first, so none is buried). Nothing was deleted.`}</p>}
              <div className="mb-4 space-y-2">
                {sortIntentRequestsForDisplay(myIntentRequests).map((request) => { const described = describeIntentRequestState({ status: request.status, createdAt: request.createdAt }); return (
                  <div key={request.id} className="rounded-lg border border-white/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 font-semibold text-white">{request.listingTitle || (locale === 'ar' ? 'عرض في السوق' : 'Marketplace listing')}</span><span className="shrink-0 rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-1 text-[10px] font-semibold text-amber-100">{locale === 'ar' ? described.label.ar : described.label.en}</span></div>
                    <p className="mt-1 text-[11px] leading-5 text-slate-400">{request.kind === 'buy' ? (locale === 'ar' ? 'نية شراء' : 'Buy intent') : (locale === 'ar' ? 'نية إيجار' : 'Rent intent')}{request.quotedPricePfos ? ' · ' + request.quotedPricePfos + ' PFOs' : ''} · {new Date(request.createdAt).toLocaleDateString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}{described.expiresAt ? (locale === 'ar' ? ' · ينتهي الانتظار ' : ' · waiting ends ') + new Date(described.expiresAt).toLocaleDateString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale) : ''}</p>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500">{locale === 'ar' ? described.meaning.ar : described.meaning.en}</p>
                    {described.state === 'waiting' && <button type="button" onClick={() => void transitionIntentRequest(request, 'requester', 'withdraw')} disabled={!token || Boolean(busy)} className="mt-2 min-h-11 w-full rounded-md border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-[11px] font-semibold text-rose-100 disabled:opacity-40">{busy === 'intent-transition:' + request.id + ':withdraw' ? t('loading', locale) : (locale === 'ar' ? 'سحب طلبي' : 'Withdraw my request')}</button>}
                  </div>); })}
                {myIntentRequests.length === 0 && <p className="text-xs text-slate-500">{locale === 'ar' ? 'لا طلبات نية مسجّلة باسمك بعد.' : 'No intent requests recorded for you yet.'}</p>}
              </div>
              <h4 className="mb-2 text-xs font-semibold text-white">{locale === 'ar' ? 'طلبات واردة على عروضي' : 'Requests on my listings'}</h4>
              {intentCoverage.incoming?.partial && <p className="mb-2 rounded-lg border border-amber-300/25 bg-amber-300/10 p-3 text-[11px] leading-5 text-amber-100">{locale === 'ar' ? `تغطية جزئية: تُعرض ${intentCoverage.incoming.returned} من ${intentCoverage.incoming.total} طلباً وارداً (المنتظرة أولاً، الأقدم قبل الأحدث). لم يُحذف شيء.` : `Partial coverage: showing ${intentCoverage.incoming.returned} of ${intentCoverage.incoming.total} incoming requests (waiting first, oldest first). Nothing was deleted.`}</p>}
              <div className="space-y-2">
                {sortIntentRequestsForDisplay(incomingIntentRequests).map((request) => { const described = describeIntentRequestState({ status: request.status, createdAt: request.createdAt }); return (
                  <div key={request.id} className="rounded-lg border border-white/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 font-semibold text-white">{request.listingTitle || (locale === 'ar' ? 'عرضي' : 'My listing')}</span><span className="shrink-0 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-1 text-[10px] font-semibold text-cyan-100">{locale === 'ar' ? described.label.ar : described.label.en}</span></div>
                    <p className="mt-1 text-[11px] leading-5 text-slate-400">{request.kind === 'buy' ? (locale === 'ar' ? 'نية شراء من رائد موثّق' : 'Buy intent from a verified Pioneer') : (locale === 'ar' ? 'نية إيجار من رائد موثّق' : 'Rent intent from a verified Pioneer')}{request.quotedPricePfos ? ' · ' + request.quotedPricePfos + ' PFOs' : ''} · {new Date(request.createdAt).toLocaleDateString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}{described.expiresAt ? (locale === 'ar' ? ' · ينتهي الانتظار ' : ' · waiting ends ') + new Date(described.expiresAt).toLocaleDateString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale) : ''}</p>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500">{locale === 'ar' ? described.meaning.ar : described.meaning.en}</p>
                    {described.state === 'waiting' && <div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => void transitionIntentRequest(request, 'owner', 'acknowledge')} disabled={!token || Boolean(busy)} className="min-h-11 flex-1 rounded-md border border-emerald-300/25 bg-emerald-300/10 px-3 py-2 text-[11px] font-semibold text-emerald-100 disabled:opacity-40">{busy === 'intent-transition:' + request.id + ':acknowledge' ? t('loading', locale) : (locale === 'ar' ? 'إقرار بالاطّلاع فقط' : 'Acknowledge only')}</button><button type="button" onClick={() => void transitionIntentRequest(request, 'owner', 'decline')} disabled={!token || Boolean(busy)} className="min-h-11 flex-1 rounded-md border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-[11px] font-semibold text-rose-100 disabled:opacity-40">{busy === 'intent-transition:' + request.id + ':decline' ? t('loading', locale) : (locale === 'ar' ? 'رفض الطلب' : 'Decline request')}</button></div>}
                  </div>); })}
                {incomingIntentRequests.length === 0 && <p className="text-xs text-slate-500">{locale === 'ar' ? 'لا طلبات واردة على عروضك بعد.' : 'No requests on your listings yet.'}</p>}
              </div>
            </>); })()}
          </div>

          <CreatorRightsPanel
            locale={locale}
            token={token}
            agents={agents}
            assets={creatorAssets}
            registryAvailable={creatorRightsAvailable === true}
            registryChecked={creatorRightsAvailable !== null}
            busy={busy}
            onRegister={registerCreatorAsset}
            onWithdraw={withdrawCreatorAsset}
            onPermissionChange={updateCreatorPermission}
          />
          <div className="rounded-xl border border-violet-300/20 bg-violet-300/[0.035] p-4">
            <div className="mb-2 flex items-center gap-2"><Sparkles className="h-4 w-4 text-violet-200" /><h3 className="text-sm font-bold text-white">{governanceText(locale, 'title')}</h3></div>
            <p className="mb-3 text-[11px] leading-5 text-slate-400">{governanceText(locale, 'description')}</p>
            <form ref={proposalFormRef} onSubmit={submitProposal} className="space-y-2.5">
              <label className="block text-[11px] text-slate-300">{governanceText(locale, 'kind')}</label>
              <select value={proposalKind} onChange={(event) => setProposalKind(event.target.value as Proposal['kind'])} disabled={!token || Boolean(busy)} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs">
                <option value="agent">{governanceText(locale, 'agent')}</option><option value="smart_contract">{governanceText(locale, 'smart_contract')}</option><option value="subscription">{governanceText(locale, 'subscription')}</option>
              </select>
              <input value={proposalTitle} onChange={(event) => setProposalTitle(event.target.value)} required minLength={3} maxLength={120} disabled={!token || Boolean(busy)} placeholder={governanceText(locale, 'proposalTitle')} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs" />
              <textarea value={proposalSummary} onChange={(event) => setProposalSummary(event.target.value)} required minLength={10} maxLength={2000} rows={3} disabled={!token || Boolean(busy)} placeholder={governanceText(locale, 'summary')} className="min-h-11 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs" />
              {proposalTitle.trim().length >= 3 && proposalSummary.trim().length >= 10 && !proposalOriginality.allowed && <p className="rounded-lg border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-[11px] leading-5 text-rose-100">{locale === 'ar' ? 'حماية فكرية: هذا المقترح يطابق أو يشابه مقترحاً موجوداً. غيّره جوهرياً أو اذكر فرقاً واضحاً (أسرع، أقوى، جهد أقل، قدرة جديدة).' : 'IP guard: this proposal matches or closely resembles an existing one. Change it materially or state a clear differentiation (faster, stronger, lower effort, new capability).'}</p>}
              <button type="submit" disabled={!token || Boolean(busy) || (proposalTitle.trim().length >= 3 && proposalSummary.trim().length >= 10 && !proposalOriginality.allowed)} className="min-h-11 w-full rounded-lg bg-violet-600 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40">{busy === 'proposal' ? t('loading', locale) : governanceText(locale, 'submit')}</button>
            </form>
            <div className="mt-4 space-y-2.5">
              {proposals.map((proposal) => <article key={proposal.id} className="rounded-lg border border-white/10 bg-slate-950/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] uppercase tracking-wide text-violet-200">{governanceText(locale, proposal.kind)}</span><span className="text-[10px] text-slate-400">{governanceText(locale, proposal.status === 'open' ? 'open' : proposal.status)} · {governanceText(locale, 'risk')}: {proposal.risk_label}</span></div>
                <h4 className="mt-2 text-xs font-semibold text-white">{proposal.title}</h4><p className="mt-1 text-[11px] leading-5 text-slate-400">{proposal.summary}</p>
                <p className="mt-2 text-[10px] text-slate-300">{governanceText(locale, 'votes')}: {proposal.votesFor} / {proposal.votesAgainst}{proposal.myVote ? ' · ' + governanceText(locale, 'voted') + ': ' + governanceText(locale, proposal.myVote) : ''}</p>
                {proposal.status === 'open' && !proposal.myVote && <div className="mt-2 flex gap-2"><button type="button" onClick={() => void voteProposal(proposal.id, 'for')} disabled={!token || Boolean(busy)} className="flex-1 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-2 py-1.5 text-[10px] text-emerald-100 disabled:opacity-40">{governanceText(locale, 'for')}</button><button type="button" onClick={() => void voteProposal(proposal.id, 'against')} disabled={!token || Boolean(busy)} className="flex-1 rounded-md border border-rose-300/20 bg-rose-300/10 px-2 py-1.5 text-[10px] text-rose-100 disabled:opacity-40">{governanceText(locale, 'against')}</button></div>}
                {proposal.status === 'rejected' && <button type="button" onClick={() => reProposeProposal(proposal)} disabled={!token || Boolean(busy)} className="mt-2 w-full rounded-md border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-2 text-[10px] font-semibold text-cyan-100 disabled:opacity-40">{governanceText(locale, 'repropose')}</button>}
                {proposal.status === 'approved' && <div className="mt-3 rounded-md border border-amber-300/15 bg-amber-300/[0.035] p-3">
                  <p className="text-[10px] font-semibold leading-5 text-amber-100">{governanceText(locale, 'approvedNotExecuted')}</p>
                  <ol className="mt-2 space-y-1.5 text-[10px] leading-5 text-slate-300">
                    <li>{governanceText(locale, 'ownerReview')}</li>
                    <li>{governanceText(locale, 'securityReview')}</li>
                    <li>{governanceText(locale, 'stagingValidation')}</li>
                    <li>{governanceText(locale, 'releaseApproval')}</li>
                  </ol>
                </div>}
              </article>)}
              {proposals.length === 0 && <p className="text-xs text-slate-500">{governanceText(locale, 'empty')}</p>}
            </div>
            <p className="mt-3 text-[10px] leading-4 text-amber-200/80">{governanceText(locale, 'advisory')}</p>
          </div>

          <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3"><p className="flex items-center gap-2 text-xs font-semibold text-amber-100"><Shield className="h-4 w-4" />{t('noPayment', locale)}</p></div>
          {rentalReceipts.map((item, index) => <div key={item.entitlement_id || item.id || item.listing_id || index} className="rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-slate-300"><p className="font-semibold text-white">{item.title || (locale === 'ar' ? 'وكيل مستأجر' : 'Rented agent')} · {item.charged_pfos || (locale === 'ar' ? 'غير مذكور' : 'Not stated')} PFOs</p><p className="mt-1">{locale === 'ar' ? 'حصة المنشئ' : 'Creator share'}: {item.creator_pfo_earnings || (locale === 'ar' ? 'غير مذكورة' : 'Not stated')} PFO · {locale === 'ar' ? 'حصة المنصة' : 'Platform share'}: {item.platform_fee_pfo || (locale === 'ar' ? 'غير مذكورة' : 'Not stated')} PFO</p><p className="mt-1 text-slate-400">{item.billing_period === 'per_run' ? (locale === 'ar' ? 'لكل تشغيل' : 'Per run') : item.billing_period === 'weekly' ? (locale === 'ar' ? 'أسبوعي' : 'Weekly') : (locale === 'ar' ? 'شهري' : 'Monthly')}{item.expires_at ? (locale === 'ar' ? ' · حتى ' : ' · until ') + new Date(item.expires_at).toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale) : ''}</p><p className="mt-1 text-amber-200/80">{locale === 'ar' ? 'PFO/PFOs نقاط داخلية في التطبيق؛ ليست أصلاً على السلسلة ولا يمكن سحبها.' : 'PFO/PFOs are internal app points; they are not an on-chain asset and cannot be withdrawn.'}</p><button type="button" onClick={() => void runRentedAgent(item)} disabled={!token || !item.listing_id || Boolean(busy)} className="mt-2 min-h-11 rounded-md border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-[11px] font-semibold text-cyan-100 disabled:opacity-40">{busy === 'run-rental:' + item.listing_id ? t('loading', locale) : t('runRented', locale)}</button></div>)}
        </div>
      </div>
    </section>
    </>
  );
}
