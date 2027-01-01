'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, BadgeCheck, Check, Copy, Crown, Eye, EyeOff, History, Info, Landmark, Lock, Receipt, RefreshCw, Share2, ShieldCheck, Wallet } from 'lucide-react';
import { createFeeAndRoutingQuote } from '@/lib/pi-fee-routing-engine.mjs';
import './WalletCenter.css';
import type { AppLocale } from '@/lib/types';
import PiMonthlySubscriptionPanel from '@/components/PiMonthlySubscriptionPanel';
import ServiceFiveUsePromotionPanel from '@/components/ServiceFiveUsePromotionPanel';
import { usePiSession } from '@/components/auth/PiSessionProvider';

type PublicIncomingPayment = {
  operationId: string;
  transactionHash: string;
  createdAtUtc: string;
  amountPi: string;
  senderMasked: string | null;
  asset: 'Pi';
  direction: 'incoming';
  onChainSuccessful: boolean;
};

type AppReceivingWalletData = {
  ok: boolean;
  status?: string;
  network?: string;
  receivingWalletAddress?: string | null;
  fetchedAtUtc?: string;
  data?: PublicIncomingPayment[];
  verification?: {
    sourceConfirmedOnChain?: boolean;
    piPlatformPaymentVerified?: boolean;
    appPaymentIntentMatched?: boolean;
    subscriptionEntitlementVerified?: boolean;
    automaticEntitlementGrant?: boolean;
    note?: string;
  };
  error?: string;
};

type PersonalWalletData = {
  ok: boolean;
  status?: string;
  fetchedAtUtc?: string;
  account?: {
    addressMasked: string;
    nativeBalancePi: string;
    buyingLiabilitiesPi: string;
    sellingLiabilitiesPi: string;
  } | null;
  payments?: Array<{
    operationId: string;
    transactionHash: string;
    createdAtUtc: string;
    amountPi: string;
    direction: 'incoming' | 'outgoing' | 'self';
    kind: 'payment' | 'create_account';
    counterpartyMasked: string;
  }>;
  summary?: { incomingPi: string; outgoingPi: string; incomingCount: number; outgoingCount: number };
  error?: string;
};

type WalletData = {
  ok: boolean;
  authenticated?: boolean;
  error?: string;
  wallet?: {
    accountExists: boolean;
    pfosBalance: string;
    approvedRewards: string;
    lockedRewards: string;
    accruedPfo: string;
    updatedAt: string | null;
  };
  membership?: { active: boolean; status: string; source: string | null; planKey: string | null; startedAt: string | null; expiresAt: string | null };
  ledger?: Array<{ actionType: string; pfosDelta: string; approvedRewardsDelta: string; accruedPfoDelta: string; createdAt: string | null }>;
  payments?: Array<{ network: string; planKey: string; amountPi: string | null; completedAt: string | null; expiresAt: string | null }>;
  financialJournal?: {
    ready: boolean;
    receipts: Array<{
      paymentId: string;
      network: string;
      sourceKind: 'premium_subscription' | 'link_inspection';
      sourceReference: string;
      amountStroops: string;
      amountPi: string;
      txid: string;
      completedAt: string;
      balanced: boolean;
      entries: Array<{ accountCode: string; side: 'debit' | 'credit'; amountStroops: string }>;
    }>;
  };
};

const COPY: Record<AppLocale, Record<string, string>> = withLocaleTreeFallback({
  en: {
    appWalletTitle: 'Foresight App Incoming Wallet',
    appWalletSubtitle: 'Public Mainnet receiving address for Pi U2A payments. This is the app wallet, not your personal wallet.',
    appWalletAddress: 'App receiving address',
    appWalletCopy: 'Copy receiving address',
    appWalletCopied: 'Receiving address copied',
    appWalletUnavailable: 'The app receiving address or Pi Horizon activity is temporarily unavailable.',
    appWalletHistory: 'Recent incoming on-chain payments',
    appWalletEmpty: 'No successful incoming native Pi payments appear in the latest Horizon page.',
    appWalletEvidence: 'Horizon confirms on-chain payment operations only. An operation is not an app receipt, an approved service purchase or a subscription entitlement until matched to the Pi Platform payment and private ledger.',
    appWalletNoCustody: 'Receive-only display. No seed phrase, private key, signing, outgoing transfer or withdrawal is handled here.',
    title: 'Foresight Wallet', subtitle: 'Your private app-account balances, internal reward accounting and Pi subscription receipts.',
    hideBalances: 'Hide balances', showBalances: 'Show balances',
    showAddress: 'Show address', hideAddress: 'Hide address', copyAddress: 'Copy address', addressCopied: 'Address copied', addressCopyError: 'Clipboard access is unavailable. Select the address and copy it manually.',
    refresh: 'Refresh', signedOut: 'Sign in with Pi Browser to view your private wallet account.',
    loading: 'Loading private wallet…', unavailable: 'Wallet data is temporarily unavailable.',
    balance: 'PFO account balance', accrued: 'Accrued PFO credits', redeemable: 'Accrued PFOs', approved: 'Approved rewards', locked: 'Locked accounting credits',
    internal: 'PFO/PFOs are internal in-app points for accounting and effort measurement only. They are not Pi, not an alternative currency or payment crypto, not on-chain tokens, have no fixed exchange rate, and cannot be transferred or withdrawn. Payments in this app are in Pi.',
    custody: 'Foresight does not hold your Pi wallet seed or private keys. Your personal Pi Wallet remains in Pi Browser.',
    noLedger: 'No wallet ledger entries are recorded for this account yet.',
    history: 'Recent wallet accounting', action: 'Entry', amount: 'Change', time: 'Recorded',
    payments: 'Pi subscription receipts', noPayments: 'No completed Pi subscription payments are recorded for this account.',
    financialJournal: 'Verified Pi U2A receipts', journalUnavailable: 'The verified Pi receipt journal is not yet available.', noJournalReceipts: 'No verified Pi U2A receipts are recorded for this account.', premiumReceipt: 'Premium subscription', linkInspectionReceipt: 'Link Sentinel', receiptTxid: 'Pi transaction ID', receiptEntries: 'Balanced journal entries', incomingControl: 'Incoming U2A control', debit: 'Debit', credit: 'Credit',
    premium: 'Premium access', active: 'Active', inactive: 'Not active', expires: 'Expires',
    controls: 'Safety controls', noSigning: 'Wallet signing: disabled', noTransfers: 'Transfers and withdrawals: disabled', noSettlement: 'PFO marketplace settlement: disabled',
    accountNotCreated: 'No internal balance row exists yet; balances below are shown as zero and no account was created by this read.',
    heroKicker: 'FORESIGHT · WALLET', internalBalanceTag: 'Internal app accounting · not Pi',
    personalPi: 'Personal Pi balance', personalPiUnavailableShort: 'Connect address to read on-chain balance',
    personalPiUnavailable: 'Connect your Pi wallet address to read its real public on-chain balance and recorded transactions from Pi Mainnet Horizon. Nothing is invented: without a connected address, no personal balance is shown.',
    awaitingPiSession: 'Awaiting Pi session', receive: 'Receive', send: 'Send', withdraw: 'Withdraw', disabledSoon: 'Disabled',
    activity: 'Activity', tabLedger: 'Ledger', tabPayments: 'Subscriptions', tabJournal: 'Verified receipts',
    updated: 'Updated', started: 'Started', premiumPlan: 'Plan',
    feeTitle: 'Fee preview', feeSubtitle: 'Honest preview only — nothing is charged, reserved or sent, and no payment is created.',
    feeAmount: 'Amount', feeService: 'Internal service fee',
    feeServiceFrom: 'Starts at 0.0000001 Pi (the smallest Pi unit; 0.1% of value + 0.0000005 Pi per effort unit).',
    feeNetwork: 'Pi network fee (estimate)',
    feeNetworkNote: 'Separate from the service fee. Fallback estimate ≈0.01 Pi — not a live network quote; Pi Browser shows the real fee before any payment.',
    feeTotal: 'Illustrative total', feePreviewOnly: 'Preview only — nothing is charged or payable here',
    feeRatio: 'Network fee vs amount',
    feeSmallWarning: 'The estimated Pi network fee is larger than this small amount. That is exactly why tiny amounts are preview-only here and not payable.',
    feeInvalid: 'Enter a valid Pi amount greater than zero (up to 7 decimals) to preview its fees.',
    connectPiWallet: 'Connect Pi Wallet address', disconnectPiWallet: 'Hide address', walletAddress: 'Your Pi public address', walletAddressUnavailable: 'Pi did not return a wallet address. Check your Pi Browser wallet setup and try again.', walletAddressError: 'Could not connect the Pi wallet address.', walletAddressConsent: 'This asks Pi Browser for your public wallet address only. The address is used for one read-only public Horizon lookup at a time, stays in this page session and is not saved by Foresight. No signing or transfer is possible here.',
    onChainBalance: 'On-chain Pi balance', onChainSource: 'Pi Mainnet Horizon · read-only',
    onChainNote: 'Native balance reported by Horizon. Locked or not-yet-migrated Pi may not be reflected; Pi Browser remains authoritative for your full wallet.',
    personalTx: 'Your recorded on-chain transactions', noPersonalTx: 'No successful native Pi payments appear in the latest Horizon page for this address.',
    txIncoming: 'Received', txOutgoing: 'Sent', txSelf: 'Self transfer', txCreateAccount: 'Account created',
    accountNotOnMainnet: 'This address has no account on Pi Mainnet yet (not created/funded on-chain), so Horizon reports no balance or transactions for it.',
    personalWalletLoading: 'Reading public on-chain balance…', personalWalletUnavailable: 'Horizon is temporarily unavailable; your balance is not shown rather than guessed.',
    shareAddress: 'Share address', pageIn: 'In (latest page)', pageOut: 'Out (latest page)', fetchedAt: 'Read at',
  },
  ar: {
    appWalletTitle: 'محفظة الاستقبال الخاصة بتطبيق Foresight',
    appWalletSubtitle: 'عنوان الاستقبال العام على Pi Mainnet لمدفوعات U2A. هذه محفظة التطبيق وليست محفظتك الشخصية.',
    appWalletAddress: 'عنوان استقبال التطبيق',
    appWalletCopy: 'نسخ عنوان الاستقبال',
    appWalletCopied: 'تم نسخ عنوان الاستقبال',
    appWalletUnavailable: 'عنوان استقبال التطبيق أو سجل Pi Horizon غير متاح مؤقتاً.',
    appWalletHistory: 'أحدث المدفوعات الواردة على السلسلة',
    appWalletEmpty: 'لا توجد مدفوعات Pi أصلية واردة وناجحة في صفحة Horizon الأخيرة.',
    appWalletEvidence: 'يؤكد Horizon عمليات الدفع على السلسلة فقط. ولا تصبح العملية إيصال تطبيق أو شراء خدمة معتمداً أو استحقاق اشتراك حتى تتم مطابقتها مع Pi Platform والدفتر الخاص.',
    appWalletNoCustody: 'عرض للاستقبال فقط. لا نتعامل هنا مع عبارة الاسترداد أو المفتاح الخاص أو التوقيع أو التحويلات الصادرة أو السحب.',
    title: 'محفظة Foresight', subtitle: 'أرصدة حساب التطبيق الخاص بك، ودفتر المكافآت الداخلي، وإيصالات اشتراكات Pi.',
    hideBalances: 'إخفاء الأرصدة', showBalances: 'إظهار الأرصدة',
    showAddress: 'إظهار العنوان', hideAddress: 'إخفاء العنوان', copyAddress: 'نسخ العنوان', addressCopied: 'تم نسخ العنوان', addressCopyError: 'تعذر الوصول إلى الحافظة. حدّد العنوان وانسخه يدوياً.',
    refresh: 'تحديث', signedOut: 'سجّل الدخول عبر Pi Browser لعرض محفظتك الخاصة.',
    loading: 'جارٍ تحميل بيانات المحفظة الخاصة…', unavailable: 'بيانات المحفظة غير متاحة مؤقتاً.',
    balance: 'رصيد حساب PFO', accrued: 'أرصدة PFO المتراكمة', redeemable: 'PFOs المتراكمة', approved: 'المكافآت المعتمدة', locked: 'الأرصدة المحاسبية المقفلة',
    internal: 'PFO/PFOs نقاط داخلية داخل التطبيق للمحاسبة وقياس الجهد فقط؛ ليست Pi ولا عملة بديلة أو عملة دفع مشفرة ولا رموزاً على السلسلة، ولا سعر صرف ثابت لها، ولا يمكن تحويلها أو سحبها. المدفوعات في هذا التطبيق بـ Pi.',
    custody: 'لا تحتفظ Foresight بعبارة استرداد محفظة Pi أو مفاتيحك الخاصة. تبقى محفظتك الشخصية داخل Pi Browser.',
    noLedger: 'لا توجد قيود محفظة مسجلة لهذا الحساب بعد.',
    history: 'أحدث قيود المحفظة', action: 'القيد', amount: 'التغيير', time: 'التاريخ',
    payments: 'إيصالات اشتراكات Pi', noPayments: 'لا توجد مدفوعات اشتراك Pi مكتملة مسجلة لهذا الحساب.',
    financialJournal: 'إيصالات Pi U2A الموثقة', journalUnavailable: 'دفتر إيصالات Pi الموثق غير متاح بعد.', noJournalReceipts: 'لا توجد إيصالات Pi U2A موثقة لهذا الحساب.', premiumReceipt: 'اشتراك Premium', linkInspectionReceipt: 'خدمة Link Sentinel', receiptTxid: 'معرّف معاملة Pi', receiptEntries: 'قيود محاسبية متوازنة', incomingControl: 'حساب مراقبة المقبوضات', debit: 'مدين', credit: 'دائن',
    premium: 'صلاحية Premium', active: 'نشط', inactive: 'غير نشط', expires: 'ينتهي',
    controls: 'ضوابط الأمان', noSigning: 'توقيع المحفظة: معطّل', noTransfers: 'التحويل والسحب: معطّلان', noSettlement: 'تسوية سوق PFO: معطّلة',
    accountNotCreated: 'لا يوجد صف رصيد داخلي لهذا الحساب حتى الآن؛ تُعرض الأرصدة بصفر ولم تُنشأ محفظة أو بيانات جديدة.',
    heroKicker: 'FORESIGHT · المحفظة', internalBalanceTag: 'محاسبة داخلية بالتطبيق · ليست Pi',
    personalPi: 'رصيد Pi الشخصي', personalPiUnavailableShort: 'اربط العنوان لقراءة الرصيد على السلسلة',
    personalPiUnavailable: 'اربط عنوان محفظة Pi لقراءة رصيدها العام الحقيقي على السلسلة ومعاملاتها المسجلة من Pi Mainnet Horizon. لا يُختلق أي رقم: بدون عنوان مرتبط لا يظهر رصيد شخصي.',
    awaitingPiSession: 'بانتظار جلسة Pi', receive: 'استلام', send: 'إرسال', withdraw: 'سحب', disabledSoon: 'معطّل',
    activity: 'النشاط', tabLedger: 'القيود', tabPayments: 'الاشتراكات', tabJournal: 'إيصالات موثقة',
    updated: 'آخر تحديث', started: 'بدأ', premiumPlan: 'الخطة',
    feeTitle: 'معاينة الرسوم', feeSubtitle: 'معاينة صادقة فقط — لا يُحصَّل ولا يُحجز ولا يُرسل شيء، ولا تُنشأ أي دفعة.',
    feeAmount: 'المبلغ', feeService: 'رسم الخدمة الداخلي',
    feeServiceFrom: 'يبدأ من 0.0000001 Pi (أصغر وحدة Pi؛ 0.1% من القيمة + 0.0000005 Pi لكل وحدة جهد).',
    feeNetwork: 'رسم شبكة Pi (تقديري)',
    feeNetworkNote: 'منفصل تماماً عن رسم الخدمة. تقدير احتياطي ≈0.01 Pi — ليس عرضاً حياً من الشبكة؛ يعرض Pi Browser الرسم الحقيقي قبل أي دفع.',
    feeTotal: 'الإجمالي التوضيحي', feePreviewOnly: 'معاينة فقط — لا يُحصَّل ولا يُدفع شيء هنا',
    feeRatio: 'رسم الشبكة مقابل المبلغ',
    feeSmallWarning: 'رسم شبكة Pi التقديري أكبر من هذا المبلغ الصغير. لهذا بالضبط تبقى المبالغ الصغيرة هنا للمعاينة فقط وغير قابلة للدفع.',
    feeInvalid: 'أدخل مبلغ Pi صالحاً أكبر من صفر (حتى 7 خانات عشرية) لمعاينة رسومه.',
    connectPiWallet: 'ربط عنوان محفظة Pi', disconnectPiWallet: 'إخفاء العنوان', walletAddress: 'عنوان Pi العام', walletAddressUnavailable: 'لم يُرجع Pi عنوان محفظة. تحقق من إعداد محفظتك في Pi Browser ثم أعد المحاولة.', walletAddressError: 'تعذر ربط عنوان محفظة Pi.', walletAddressConsent: 'يطلب هذا الإجراء عنوان محفظتك العام فقط عبر Pi Browser. يُستخدم العنوان لقراءة عامة واحدة من Horizon في كل مرة، ويبقى في جلسة الصفحة ولا تحفظه Foresight. لا توقيع ولا تحويل ممكن هنا.',
    onChainBalance: 'رصيد Pi على السلسلة', onChainSource: 'Pi Mainnet Horizon · قراءة فقط',
    onChainNote: 'الرصيد الأصلي كما يبلّغه Horizon. قد لا ينعكس Pi المقفل أو غير المرحّل بعد؛ يبقى Pi Browser هو المرجع لمحفظتك الكاملة.',
    personalTx: 'معاملاتك المسجلة على السلسلة', noPersonalTx: 'لا تظهر مدفوعات Pi أصلية ناجحة في صفحة Horizon الأخيرة لهذا العنوان.',
    txIncoming: 'استلمت', txOutgoing: 'أرسلت', txSelf: 'تحويل ذاتي', txCreateAccount: 'إنشاء حساب',
    accountNotOnMainnet: 'لا يوجد حساب لهذا العنوان على Pi Mainnet بعد (لم يُنشأ/يُموّل على السلسلة)، لذا لا يبلّغ Horizon عن رصيد أو معاملات له.',
    personalWalletLoading: 'جارٍ قراءة الرصيد العام على السلسلة…', personalWalletUnavailable: 'Horizon غير متاح مؤقتاً؛ لا يُعرض رصيدك بدلاً من تخمينه.',
    shareAddress: 'مشاركة العنوان', pageIn: 'وارد (الصفحة الأخيرة)', pageOut: 'صادر (الصفحة الأخيرة)', fetchedAt: 'قُرئ في',
  },
  fr: {
    title: 'Portefeuille Foresight', subtitle: 'Soldes privés du compte, comptabilité des récompenses internes et reçus d’abonnement Pi.',
    hideBalances: 'Masquer les soldes', showBalances: 'Afficher les soldes',
    showAddress: 'Afficher l’adresse', hideAddress: 'Masquer l’adresse', copyAddress: 'Copier l’adresse', addressCopied: 'Adresse copiée', addressCopyError: 'Le presse-papiers est indisponible. Sélectionnez et copiez l’adresse manuellement.',
    refresh: 'Actualiser', signedOut: 'Connectez-vous avec Pi Browser pour consulter votre compte privé.',
    loading: 'Chargement du portefeuille privé…', unavailable: 'Les données du portefeuille sont temporairement indisponibles.',
    balance: 'Solde PFO du compte', accrued: 'Crédits PFO cumulés', redeemable: 'PFOs cumulés', approved: 'Récompenses approuvées', locked: 'Crédits comptables bloqués',
    internal: 'Les montants PFO/PFOs sont des unités comptables internes à l’application. Ce ne sont pas des Pi ni des jetons sur chaîne; retraits et transferts restent désactivés.',
    custody: 'Foresight ne conserve pas votre phrase secrète ni vos clés Pi. Votre portefeuille personnel reste dans Pi Browser.',
    noLedger: 'Aucune écriture de portefeuille enregistrée.', history: 'Écritures récentes', action: 'Écriture', amount: 'Variation', time: 'Date',
    payments: 'Reçus d’abonnement Pi', noPayments: 'Aucun paiement d’abonnement Pi terminé n’est enregistré.',
    financialJournal: 'Reçus Pi U2A vérifiés', journalUnavailable: 'Le journal des reçus Pi vérifiés n’est pas encore disponible.', noJournalReceipts: 'Aucun reçu Pi U2A vérifié pour ce compte.', premiumReceipt: 'Abonnement Premium', linkInspectionReceipt: 'Link Sentinel', receiptTxid: 'Identifiant de transaction Pi', receiptEntries: 'Écritures équilibrées', incomingControl: 'Compte de contrôle U2A', debit: 'Débit', credit: 'Crédit',
    premium: 'Accès Premium', active: 'Actif', inactive: 'Inactif', expires: 'Expire',
    controls: 'Contrôles de sécurité', noSigning: 'Signature du portefeuille : désactivée', noTransfers: 'Transferts et retraits : désactivés', noSettlement: 'Règlement du marché PFO : désactivé',
    accountNotCreated: 'Aucune ligne de solde interne; les soldes affichés sont nuls et aucune donnée n’a été créée.',
    connectPiWallet: 'Connecter l’adresse Pi', disconnectPiWallet: 'Masquer l’adresse', walletAddress: 'Adresse publique Pi', walletAddressUnavailable: 'Pi n’a pas fourni d’adresse de portefeuille. Vérifiez Pi Browser puis réessayez.', walletAddressError: 'Impossible de connecter l’adresse Pi.', walletAddressConsent: 'Cette action demande uniquement votre adresse publique dans Pi Browser. Elle reste dans cette session et Foresight ne l’enregistre pas.',
  },
  id: {
    title: 'Dompet Foresight', subtitle: 'Saldo akun privat, pencatatan hadiah internal, dan tanda terima langganan Pi.',
    hideBalances: 'Sembunyikan saldo', showBalances: 'Tampilkan saldo',
    showAddress: 'Tampilkan alamat', hideAddress: 'Sembunyikan alamat', copyAddress: 'Salin alamat', addressCopied: 'Alamat disalin', addressCopyError: 'Akses papan klip tidak tersedia. Pilih dan salin alamat secara manual.',
    refresh: 'Muat ulang', signedOut: 'Masuk dengan Pi Browser untuk melihat akun dompet privat.',
    loading: 'Memuat dompet privat…', unavailable: 'Data dompet sementara tidak tersedia.',
    balance: 'Saldo akun PFO', accrued: 'Kredit PFO terakumulasi', redeemable: 'Pendapatan PFO tercatat', approved: 'Hadiah disetujui', locked: 'Kredit akuntansi terkunci',
    internal: 'Nilai PFO/PFOs adalah unit akuntansi internal aplikasi. Bukan Pi atau token on-chain; transfer dan penarikan saat ini nonaktif.',
    custody: 'Foresight tidak menyimpan seed atau kunci privat Pi Anda. Dompet Pi pribadi tetap berada di Pi Browser.',
    noLedger: 'Belum ada entri buku besar dompet.', history: 'Riwayat akuntansi terbaru', action: 'Entri', amount: 'Perubahan', time: 'Waktu',
    payments: 'Tanda terima langganan Pi', noPayments: 'Tidak ada pembayaran langganan Pi yang selesai tercatat.',
    financialJournal: 'Tanda terima Pi U2A terverifikasi', journalUnavailable: 'Jurnal tanda terima Pi terverifikasi belum tersedia.', noJournalReceipts: 'Belum ada tanda terima Pi U2A terverifikasi untuk akun ini.', premiumReceipt: 'Langganan Premium', linkInspectionReceipt: 'Link Sentinel', receiptTxid: 'ID transaksi Pi', receiptEntries: 'Entri jurnal seimbang', incomingControl: 'Kontrol penerimaan U2A', debit: 'Debit', credit: 'Kredit',
    premium: 'Akses Premium', active: 'Aktif', inactive: 'Tidak aktif', expires: 'Kedaluwarsa',
    controls: 'Kontrol keamanan', noSigning: 'Penandatanganan dompet: nonaktif', noTransfers: 'Transfer dan penarikan: nonaktif', noSettlement: 'Penyelesaian pasar PFO: nonaktif',
    accountNotCreated: 'Belum ada baris saldo internal; saldo ditampilkan nol dan tidak ada akun baru dibuat.',
    connectPiWallet: 'Hubungkan alamat Pi Wallet', disconnectPiWallet: 'Sembunyikan alamat', walletAddress: 'Alamat publik Pi', walletAddressUnavailable: 'Pi tidak memberikan alamat dompet. Periksa Pi Browser lalu coba lagi.', walletAddressError: 'Alamat Pi Wallet tidak dapat dihubungkan.', walletAddressConsent: 'Tindakan ini hanya meminta alamat publik melalui Pi Browser. Alamat disimpan di sesi halaman ini dan tidak disimpan oleh Foresight.',
  },
  vi: {
    title: 'Ví Foresight', subtitle: 'Số dư tài khoản riêng, sổ thưởng nội bộ và biên nhận đăng ký Pi.',
    hideBalances: 'Ẩn số dư', showBalances: 'Hiện số dư',
    showAddress: 'Hiện địa chỉ', hideAddress: 'Ẩn địa chỉ', copyAddress: 'Sao chép địa chỉ', addressCopied: 'Đã sao chép địa chỉ', addressCopyError: 'Không thể truy cập bảng nhớ tạm. Hãy chọn và sao chép địa chỉ thủ công.',
    refresh: 'Làm mới', signedOut: 'Đăng nhập bằng Pi Browser để xem tài khoản ví riêng.',
    loading: 'Đang tải ví riêng…', unavailable: 'Dữ liệu ví tạm thời không khả dụng.',
    balance: 'Số dư tài khoản PFO', accrued: 'Tín dụng PFO tích lũy', redeemable: 'Thu nhập PFO đã ghi nhận', approved: 'Phần thưởng đã duyệt', locked: 'Tín dụng kế toán bị khóa',
    internal: 'Giá trị PFO/PFOs là đơn vị kế toán nội bộ của ứng dụng. Không phải Pi hoặc token on-chain; chuyển và rút tiền hiện bị tắt.',
    custody: 'Foresight không lưu seed hoặc khóa riêng Pi của bạn. Ví Pi cá nhân vẫn nằm trong Pi Browser.',
    noLedger: 'Chưa có mục sổ cái ví.', history: 'Giao dịch kế toán gần đây', action: 'Mục', amount: 'Thay đổi', time: 'Thời gian',
    payments: 'Biên nhận đăng ký Pi', noPayments: 'Không có khoản thanh toán đăng ký Pi đã hoàn tất nào được ghi nhận.',
    financialJournal: 'Biên nhận Pi U2A đã xác minh', journalUnavailable: 'Sổ biên nhận Pi đã xác minh chưa khả dụng.', noJournalReceipts: 'Chưa có biên nhận Pi U2A đã xác minh cho tài khoản này.', premiumReceipt: 'Đăng ký Premium', linkInspectionReceipt: 'Link Sentinel', receiptTxid: 'Mã giao dịch Pi', receiptEntries: 'Bút toán cân bằng', incomingControl: 'Tài khoản kiểm soát U2A', debit: 'Nợ', credit: 'Có',
    premium: 'Quyền Premium', active: 'Đang hoạt động', inactive: 'Không hoạt động', expires: 'Hết hạn',
    controls: 'Kiểm soát an toàn', noSigning: 'Ký ví: đã tắt', noTransfers: 'Chuyển và rút: đã tắt', noSettlement: 'Thanh toán thị trường PFO: đã tắt',
    accountNotCreated: 'Chưa có dòng số dư nội bộ; số dư hiển thị bằng không và không tạo dữ liệu mới.',
    connectPiWallet: 'Kết nối địa chỉ Pi Wallet', disconnectPiWallet: 'Ẩn địa chỉ', walletAddress: 'Địa chỉ Pi công khai', walletAddressUnavailable: 'Pi không trả về địa chỉ ví. Hãy kiểm tra Pi Browser rồi thử lại.', walletAddressError: 'Không thể kết nối địa chỉ Pi Wallet.', walletAddressConsent: 'Thao tác này chỉ yêu cầu địa chỉ công khai qua Pi Browser. Địa chỉ chỉ tồn tại trong phiên trang và Foresight không lưu lại.',
  },
});

function amount(value: string | undefined) {
  return value && /^-?\d+(?:\.\d+)?$/.test(value) ? value : '0';
}
function date(value: string | null | undefined, locale: AppLocale) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString(locale === 'ar' ? 'ar' : locale);
}
export default function WalletCenter({ locale }: { locale: AppLocale }) {
  const { authenticateWithPi } = usePiSession();
  const copy = COPY[locale] || COPY.en;
  const [payload, setPayload] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [piWalletAddress, setPiWalletAddress] = useState('');
  const [walletAddressBusy, setWalletAddressBusy] = useState(false);
  const [walletAddressError, setWalletAddressError] = useState('');
  const [showBalances, setShowBalances] = useState(false);
  const [showWalletAddress, setShowWalletAddress] = useState(false);
  const [walletAddressCopied, setWalletAddressCopied] = useState(false);
  const [appWallet, setAppWallet] = useState<AppReceivingWalletData | null>(null);
  const [appWalletBusy, setAppWalletBusy] = useState(false);
  const [appWalletCopied, setAppWalletCopied] = useState(false);
  const [showAppWalletAddress, setShowAppWalletAddress] = useState(false);
  const [appWalletError, setAppWalletError] = useState('');
  const [personalWallet, setPersonalWallet] = useState<PersonalWalletData | null>(null);
  const [personalWalletBusy, setPersonalWalletBusy] = useState(false);
  const [personalWalletError, setPersonalWalletError] = useState('');
  const [feeAmountInput, setFeeAmountInput] = useState('0.0001');
  const [activityTab, setActivityTab] = useState<'ledger' | 'payments' | 'journal'>('ledger');
  const feeQuote = useMemo(() => {
    try {
      return createFeeAndRoutingQuote({ amountPi: feeAmountInput.trim() });
    } catch {
      return null;
    }
  }, [feeAmountInput]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const response = await fetch('/api/pi/wallet', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(9000),
      });
      const data = await response.json().catch(() => ({})) as WalletData;
      if (response.status === 401) {
        setPayload(null);
        setError('');
        return;
      }
      if (!response.ok || data.ok !== true) throw new Error(data.error || copy.unavailable);
      setPayload(data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.unavailable);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [copy.unavailable]);

  const refreshAppWallet = useCallback(async () => {
    setAppWalletBusy(true);
    setAppWalletError('');
    try {
      const response = await fetch('/api/pi/public-wallet-activity', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(9000),
      });
      const data = await response.json().catch(() => null) as AppReceivingWalletData | null;
      if (!data || typeof data !== 'object') throw new Error(copy.appWalletUnavailable);
      setAppWallet(data);
      if (!response.ok || data.ok !== true) setAppWalletError(copy.appWalletUnavailable);
      else setAppWalletError('');
    } catch {
      setAppWalletError(copy.appWalletUnavailable);
    } finally {
      setAppWalletBusy(false);
    }
  }, [copy.appWalletUnavailable]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => { void refresh(); void refreshAppWallet(); }, 0);
    let lastFocusRefreshAt = 0;
    const onFocus = () => {
      const now = Date.now();
      if (document.hidden || now - lastFocusRefreshAt < 60_000) return;
      lastFocusRefreshAt = now;
      void refresh();
      void refreshAppWallet();
    };
    const onSession = () => void refresh();
    window.addEventListener('focus', onFocus);
    window.addEventListener('foresight:pi-session-updated', onSession);
    return () => {
      window.clearTimeout(initialRefresh);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('foresight:pi-session-updated', onSession);
    };
  }, [refresh, refreshAppWallet]);



  const refreshPersonalWallet = useCallback(async (address: string) => {
    if (!address) {
      setPersonalWallet(null);
      setPersonalWalletError('');
      return;
    }
    setPersonalWalletBusy(true);
    setPersonalWalletError('');
    try {
      const response = await fetch('/api/pi/personal-wallet?address=' + encodeURIComponent(address), {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json().catch(() => null) as PersonalWalletData | null;
      if (!data || typeof data !== 'object' || !response.ok || data.ok !== true) {
        throw new Error(copy.personalWalletUnavailable);
      }
      setPersonalWallet(data);
    } catch {
      setPersonalWallet(null);
      setPersonalWalletError(copy.personalWalletUnavailable);
    } finally {
      setPersonalWalletBusy(false);
    }
  }, [copy.personalWalletUnavailable]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshPersonalWallet(piWalletAddress); }, 0);
    return () => window.clearTimeout(timer);
  }, [piWalletAddress, refreshPersonalWallet]);

  async function copyAppReceivingAddress() {
    const address = appWallet?.receivingWalletAddress;
    if (!address) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(address);
      setAppWalletCopied(true);
      window.setTimeout(() => setAppWalletCopied(false), 2500);
    } catch {
      setAppWalletCopied(false);
      setAppWalletError(copy.addressCopyError);
    }
  }

  async function connectPiWalletAddress() {
    setWalletAddressBusy(true);
    setWalletAddressError('');
    try {
      const auth = await authenticateWithPi(['wallet_address']);
      const address = auth.user.wallet_address?.trim() || '';
      if (!address || address.length > 128) throw new Error(copy.walletAddressUnavailable);
      setPiWalletAddress(address);
      setShowWalletAddress(false);
      setWalletAddressCopied(false);
      window.dispatchEvent(new CustomEvent('foresight:pi-session-updated', { detail: { authenticated: true } }));
      await refresh();
    } catch (reason) {
      setWalletAddressError(reason instanceof Error ? reason.message : copy.walletAddressError);
    } finally {
      setWalletAddressBusy(false);
    }
  }

  async function copyPiWalletAddress() {
    if (!piWalletAddress) return;
    setWalletAddressError('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error(copy.addressCopyError);
      await navigator.clipboard.writeText(piWalletAddress);
      setWalletAddressCopied(true);
      window.setTimeout(() => setWalletAddressCopied(false), 2500);
    } catch {
      setWalletAddressCopied(false);
      setWalletAddressError(copy.addressCopyError);
    }
  }

  async function sharePiWalletAddress() {
    if (!piWalletAddress) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: copy.walletAddress, text: piWalletAddress });
        return;
      }
      await copyPiWalletAddress();
    } catch {
      // User dismissed the share sheet, or sharing is unavailable; the
      // copy button next to it remains the fallback.
    }
  }

  const wallet = payload?.wallet;
  const ledger = payload?.ledger || [];
  const payments = payload?.payments || [];

  const membership = payload?.membership;
  const maskedPiAddress = piWalletAddress
    ? piWalletAddress.slice(0, 8) + '…' + piWalletAddress.slice(-6)
    : null;

  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} className="fp-wallet mx-auto w-full max-w-3xl px-3 pb-10 pt-5 text-white sm:px-5 lg:max-w-6xl">
      {/* ── Header ─────────────────────────────────────────────── */}
      <header className="fp-wallet-rise flex items-center justify-between gap-3" style={{ animationDelay: '0ms' }}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-violet-300/30 bg-gradient-to-br from-violet-500/30 to-cyan-400/20 text-violet-100 shadow-[0_10px_30px_-10px_rgba(124,58,237,0.7)]">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-200/70">{copy.heroKicker}</p>
            <h1 className="truncate text-xl font-bold leading-tight">{copy.title}</h1>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBalances((visible) => !visible)}
            aria-pressed={!showBalances}
            aria-label={showBalances ? copy.hideBalances : copy.showBalances}
            className="fp-wallet-action grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/[0.04] text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
          >
            {showBalances ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => { void refresh(); void refreshAppWallet(); if (piWalletAddress) void refreshPersonalWallet(piWalletAddress); }}
            disabled={refreshing}
            aria-label={copy.refresh}
            className="fp-wallet-action grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/[0.04] text-slate-200 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
          >
            <RefreshCw className={'h-5 w-5 ' + (refreshing ? 'animate-spin' : '')} aria-hidden="true" />
          </button>
        </div>
      </header>

      {error && <p role="alert" className="fp-wallet-rise mt-4 rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-4 text-sm leading-6 text-amber-100">{error}</p>}

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="min-w-0 space-y-5">
          {/* ── Balance card ─────────────────────────────────────── */}
          <section
            aria-label={copy.balance}
            className="fp-wallet-card fp-wallet-rise overflow-hidden rounded-[1.75rem] border border-violet-200/25 bg-[linear-gradient(135deg,#2E1065_0%,#4C1D95_34%,#1E3A8A_68%,#155E75_100%)] p-5 sm:p-6"
            style={{ animationDelay: '60ms' }}
          >
            <div aria-hidden="true" className="fp-wallet-aurora pointer-events-none absolute -end-16 -top-24 h-64 w-64 rounded-full bg-fuchsia-400/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -start-10 h-56 w-56 rounded-full bg-cyan-300/20 blur-3xl" />
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-10 end-2 select-none text-[11rem] font-black leading-none text-white/[0.05]">π</span>

            <div className="relative z-[2]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-100/80">{copy.balance}</p>
                  <p className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/25 px-2.5 py-1 text-[10px] font-semibold text-amber-100">
                    <Info className="h-3 w-3" aria-hidden="true" />{copy.internalBalanceTag}
                  </p>
                </div>
                <span
                  className={'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ' + (membership?.active
                    ? 'border-amber-200/50 bg-gradient-to-r from-amber-300/30 to-yellow-500/20 text-amber-100'
                    : 'border-white/20 bg-black/25 text-slate-200')}
                >
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  Premium · {payload ? (membership?.active ? copy.active : copy.inactive) : copy.awaitingPiSession}
                </span>
              </div>

              {loading ? (
                <div role="status" aria-label={copy.loading} className="mt-6 space-y-3">
                  <div className="fp-wallet-skeleton h-11 w-56 max-w-full rounded-xl" />
                  <div className="fp-wallet-skeleton h-4 w-40 rounded-lg" />
                </div>
              ) : payload && wallet ? (
                <>
                  <p className="mt-5 flex flex-wrap items-baseline gap-x-2" aria-label={showBalances ? amount(wallet.pfosBalance) + ' PFOs' : copy.showBalances}>
                    <span dir="ltr" className="text-[2.6rem] font-black leading-none tracking-tight tabular-nums text-white [unicode-bidi:isolate] sm:text-5xl">
                      {showBalances ? amount(wallet.pfosBalance) : '••••••'}
                    </span>
                    <span className="text-sm font-bold text-cyan-100">PFOs</span>
                  </p>
                  {wallet.updatedAt && (
                    <p className="mt-2 text-[11px] text-violet-100/70">{copy.updated}: {date(wallet.updatedAt, locale)}</p>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-5 flex items-center gap-2.5 text-2xl font-black text-white/90">
                    <Lock className="h-6 w-6 text-violet-200" aria-hidden="true" />
                    <span dir="ltr" className="tabular-nums">••••••</span>
                    <span className="text-sm font-bold text-cyan-100">PFOs</span>
                  </p>
                  <p className="mt-2 max-w-md text-xs leading-6 text-violet-100/85">{copy.signedOut}</p>
                </>
              )}

              {/* chip + address row, like a real card */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <span aria-hidden="true" className="relative h-9 w-12 overflow-hidden rounded-md border border-amber-100/60 bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 shadow-inner">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-amber-800/50" />
                  <span className="absolute inset-y-0 start-1/3 w-px bg-amber-800/50" />
                  <span className="absolute inset-y-0 end-1/3 w-px bg-amber-800/50" />
                </span>
                <p dir="ltr" className="font-mono text-xs tracking-wider text-violet-50/90 [unicode-bidi:isolate]">
                  {maskedPiAddress || 'π ···· ···· ····'}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-4">
                <p className="text-[11px] font-semibold text-violet-100/80">{copy.personalPi}</p>
                {personalWallet?.account ? (
                  <p className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-black/30 px-2.5 py-1 text-[11px] font-bold text-emerald-100">
                    <span dir="ltr" className="tabular-nums [unicode-bidi:isolate]">
                      {showBalances ? personalWallet.account.nativeBalancePi + ' Pi' : '••••••'}
                    </span>
                    <span className="text-[9px] font-semibold text-emerald-200/80">{copy.onChainSource}</span>
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/30 px-2.5 py-1 text-[10px] font-semibold text-slate-200">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    {piWalletAddress && personalWalletBusy
                      ? copy.personalWalletLoading
                      : payload || piWalletAddress ? copy.personalPiUnavailableShort : copy.awaitingPiSession}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* ── Quick actions ────────────────────────────────────── */}
          <nav aria-label={copy.title} className="fp-wallet-rise grid grid-cols-4 gap-2 sm:gap-3" style={{ animationDelay: '120ms' }}>
            <a
              href="#fp-wallet-personal"
              className="fp-wallet-action fp-wallet-glass fp-wallet-glass-hover flex min-h-11 flex-col items-center gap-2 rounded-3xl px-2 py-4 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
            >
              <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-emerald-400/35 to-teal-500/25 text-emerald-100">
                <ArrowDownToLine className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-bold text-white">{copy.receive}</span>
            </a>
            {/* Send stays disabled (no signing/transfers), but tapping it
                lands on the honest fee preview instead of a dead end. */}
            <a
              href="#fp-wallet-fee"
              title={copy.noTransfers}
              className="fp-wallet-action fp-wallet-glass fp-wallet-glass-hover flex min-h-11 flex-col items-center gap-2 rounded-3xl px-2 py-4 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
            >
              <span className="relative grid h-12 w-12 place-items-center rounded-full bg-white/[0.06] text-slate-300">
                <ArrowUpFromLine className="h-5 w-5" aria-hidden="true" />
                <Lock className="absolute -bottom-1 -end-1 h-4 w-4 rounded-full bg-[#0B1120] p-0.5 text-amber-200" aria-hidden="true" />
              </span>
              <span className="text-xs font-bold text-slate-200">{copy.send}</span>
              <span className="text-[9px] font-semibold uppercase tracking-wider text-amber-200/90">{copy.disabledSoon}</span>
            </a>
            {[
              { label: copy.withdraw, Icon: Landmark },
            ].map(({ label, Icon }) => (
              <button
                key={label}
                type="button"
                disabled
                aria-disabled="true"
                title={copy.noTransfers}
                className="fp-wallet-glass flex min-h-11 cursor-not-allowed flex-col items-center gap-2 rounded-3xl px-2 py-4 text-center opacity-55"
              >
                <span className="relative grid h-12 w-12 place-items-center rounded-full bg-white/[0.06] text-slate-300">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <Lock className="absolute -bottom-1 -end-1 h-4 w-4 rounded-full bg-[#0B1120] p-0.5 text-amber-200" aria-hidden="true" />
                </span>
                <span className="text-xs font-bold text-slate-200">{label}</span>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-amber-200/90">{copy.disabledSoon}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowBalances((visible) => !visible)}
              aria-pressed={!showBalances}
              className="fp-wallet-action fp-wallet-glass fp-wallet-glass-hover flex min-h-11 flex-col items-center gap-2 rounded-3xl px-2 py-4 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
            >
              <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-violet-400/35 to-indigo-500/25 text-violet-100">
                {showBalances ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
              </span>
              <span className="text-xs font-bold text-white">{showBalances ? copy.hideBalances : copy.showBalances}</span>
            </button>
          </nav>

          {payload && wallet && (
            <>
              {/* ── Sub-balances ─────────────────────────────────── */}
              <section className="fp-wallet-rise grid grid-cols-3 gap-2 sm:gap-3" style={{ animationDelay: '180ms' }} aria-label={copy.subtitle}>
                {[
                  [copy.accrued, amount(wallet.accruedPfo), 'PFO'],
                  [copy.approved, amount(wallet.approvedRewards), 'PFO'],
                  [copy.locked, amount(wallet.lockedRewards), 'PFO'],
                ].map(([label, value, unit]) => (
                  <article key={label} className="fp-wallet-glass fp-wallet-glass-hover min-w-0 rounded-3xl p-3.5 sm:p-4">
                    <p className="truncate text-[10px] font-semibold leading-5 text-slate-400" title={label}>{label}</p>
                    <p dir="ltr" className="mt-1 truncate text-lg font-black tabular-nums text-white [unicode-bidi:isolate] sm:text-xl" aria-label={showBalances ? value + ' ' + unit : copy.showBalances}>
                      {showBalances ? value : '••••••'}
                    </p>
                    <p className="text-[10px] font-bold text-cyan-200/80">{unit}</p>
                  </article>
                ))}
              </section>

              {!wallet.accountExists && <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs leading-6 text-slate-400">{copy.accountNotCreated}</p>}

              {/* ── Premium card ─────────────────────────────────── */}
              <section
                className={'fp-wallet-rise overflow-hidden rounded-[1.75rem] border p-5 ' + (membership?.active
                  ? 'border-amber-200/40 bg-[linear-gradient(130deg,rgba(120,53,15,0.55),rgba(69,26,3,0.35)_55%,rgba(12,10,20,0.6))] shadow-[0_20px_50px_-20px_rgba(245,158,11,0.45)]'
                  : 'fp-wallet-glass')}
                style={{ animationDelay: '240ms' }}
                aria-label={copy.premium}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className={'grid h-12 w-12 place-items-center rounded-2xl border ' + (membership?.active ? 'border-amber-200/50 bg-amber-300/20 text-amber-100' : 'border-white/15 bg-white/[0.05] text-slate-300')}>
                      <Crown className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <div>
                      <h2 className="text-base font-black text-white">{copy.premium}</h2>
                      <p className="text-[11px] text-slate-300/90">
                        {membership?.planKey ? copy.premiumPlan + ': ' + membership.planKey : copy.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className={'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ' + (membership?.active ? 'border-emerald-300/40 bg-emerald-300/15 text-emerald-100' : 'border-white/15 bg-white/[0.04] text-slate-300')}>
                    {membership?.active && <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                    {membership?.active ? copy.active : copy.inactive}
                  </span>
                </div>
                {(membership?.startedAt || membership?.expiresAt) && (
                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-xs">
                    {membership?.startedAt && (
                      <div><dt className="text-slate-400">{copy.started}</dt><dd className="mt-0.5 font-semibold text-white">{date(membership.startedAt, locale)}</dd></div>
                    )}
                    {membership?.expiresAt && (
                      <div><dt className="text-slate-400">{copy.expires}</dt><dd className="mt-0.5 font-semibold text-white">{date(membership.expiresAt, locale)}</dd></div>
                    )}
                  </dl>
                )}
              </section>

            </>
          )}

          {/* ── Personal Pi wallet: receive address, real on-chain
              balance and recorded transactions (read-only Horizon).
              Always visible so Receive never lands on a dead end. ── */}
          <section id="fp-wallet-personal" className="fp-wallet-glass fp-wallet-rise scroll-mt-24 rounded-[1.75rem] p-5" style={{ animationDelay: '300ms' }} aria-label={copy.walletAddress}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-black text-white">{copy.walletAddress}</h2>
                    <p className="mt-1 max-w-md text-[11px] leading-5 text-slate-400">{copy.walletAddressConsent}</p>
                    {!personalWallet?.account && (
                      <p className="mt-1.5 text-[11px] leading-5 text-amber-100/90">{copy.personalPiUnavailable}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (piWalletAddress) {
                        setPiWalletAddress('');
                        setShowWalletAddress(false);
                        setWalletAddressCopied(false);
                      } else {
                        void connectPiWalletAddress();
                      }
                    }}
                    disabled={walletAddressBusy}
                    className="fp-wallet-action min-h-11 shrink-0 rounded-full border border-cyan-300/30 bg-cyan-300/10 px-4 py-2.5 text-xs font-bold text-cyan-100 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                  >
                    {walletAddressBusy ? copy.loading : piWalletAddress ? copy.disconnectPiWallet : copy.connectPiWallet}
                  </button>
                </div>
                {piWalletAddress && (
                  <div className="fp-wallet-tab-panel mt-4 rounded-2xl border border-white/10 bg-black/35 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p dir="ltr" className="min-w-0 flex-1 break-all font-mono text-xs text-white [unicode-bidi:isolate]">
                        {showWalletAddress ? piWalletAddress : maskedPiAddress}
                      </p>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowWalletAddress((visible) => !visible)}
                          aria-pressed={showWalletAddress}
                          className="fp-wallet-action inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-[11px] font-bold text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                        >
                          {showWalletAddress ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                          {showWalletAddress ? copy.hideAddress : copy.showAddress}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyPiWalletAddress()}
                          className="fp-wallet-action inline-flex min-h-11 items-center gap-1.5 rounded-full border border-cyan-300/25 bg-cyan-300/[0.08] px-3.5 py-2 text-[11px] font-bold text-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                        >
                          {walletAddressCopied ? <Check className="fp-wallet-pop h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                          {walletAddressCopied ? copy.addressCopied : copy.copyAddress}
                        </button>
                        <button
                          type="button"
                          onClick={() => void sharePiWalletAddress()}
                          className="fp-wallet-action inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-[11px] font-bold text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                        >
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                          {copy.shareAddress}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                {walletAddressError && <p role="alert" className="mt-3 text-xs leading-6 text-amber-200">{walletAddressError}</p>}

            {piWalletAddress && (
              <div className="mt-4 border-t border-white/[0.08] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-black text-cyan-100">{copy.onChainBalance}</h3>
                  <button
                    type="button"
                    onClick={() => void refreshPersonalWallet(piWalletAddress)}
                    disabled={personalWalletBusy}
                    className="fp-wallet-action inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-[11px] font-bold text-slate-200 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                  >
                    <RefreshCw className={'h-3.5 w-3.5 ' + (personalWalletBusy ? 'animate-spin' : '')} aria-hidden="true" />{copy.refresh}
                  </button>
                </div>

                {personalWalletBusy && !personalWallet ? (
                  <div role="status" aria-label={copy.personalWalletLoading} className="mt-3 space-y-2">
                    <div className="fp-wallet-skeleton h-11 w-48 max-w-full rounded-xl" />
                    <div className="fp-wallet-skeleton h-14 rounded-2xl" />
                  </div>
                ) : personalWalletError ? (
                  <p role="status" className="mt-3 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] p-3.5 text-xs leading-6 text-amber-100">{personalWalletError}</p>
                ) : personalWallet?.status === 'not_found_on_mainnet' ? (
                  <p role="status" className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs leading-6 text-slate-300">{copy.accountNotOnMainnet}</p>
                ) : personalWallet?.account ? (
                  <>
                    <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
                      <span dir="ltr" className="text-3xl font-black tabular-nums text-white [unicode-bidi:isolate]">
                        {showBalances ? personalWallet.account.nativeBalancePi : '••••••'}
                      </span>
                      <span className="text-sm font-bold text-cyan-100">Pi</span>
                      <span className="text-[10px] font-semibold text-slate-400">{copy.onChainSource}</span>
                    </p>
                    {personalWallet.fetchedAtUtc && (
                      <p className="mt-1 text-[10px] text-slate-500">{copy.fetchedAt}: {date(personalWallet.fetchedAtUtc, locale)}</p>
                    )}
                    {personalWallet.summary && (
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <p className="rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.05] p-3 text-[11px] text-emerald-100">
                          {copy.pageIn}
                          <span dir="ltr" className="mt-0.5 block text-sm font-black tabular-nums [unicode-bidi:isolate]">
                            {showBalances ? '+' + personalWallet.summary.incomingPi + ' Pi' : '••••••'}
                          </span>
                        </p>
                        <p className="rounded-2xl border border-rose-300/20 bg-rose-300/[0.05] p-3 text-[11px] text-rose-100">
                          {copy.pageOut}
                          <span dir="ltr" className="mt-0.5 block text-sm font-black tabular-nums [unicode-bidi:isolate]">
                            {showBalances ? '-' + personalWallet.summary.outgoingPi + ' Pi' : '••••••'}
                          </span>
                        </p>
                      </div>
                    )}
                    <h4 className="mt-4 text-xs font-black text-violet-100">{copy.personalTx}</h4>
                    {(personalWallet.payments?.length ?? 0) === 0 ? (
                      <p className="mt-2 text-xs leading-6 text-slate-400">{copy.noPersonalTx}</p>
                    ) : (
                      <ul className="mt-1 divide-y divide-white/[0.06]">
                        {(personalWallet.payments ?? []).map((payment) => (
                          <li key={payment.operationId} className="fp-wallet-row flex items-center gap-3 rounded-2xl px-2 py-3">
                            <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-full border ' + (payment.direction === 'outgoing'
                              ? 'border-rose-300/25 bg-rose-300/10 text-rose-200'
                              : 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200')}>
                              {payment.direction === 'outgoing'
                                ? <ArrowUpFromLine className="h-4.5 w-4.5" aria-hidden="true" />
                                : <ArrowDownToLine className="h-4.5 w-4.5" aria-hidden="true" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-slate-100">
                                {payment.kind === 'create_account'
                                  ? copy.txCreateAccount
                                  : payment.direction === 'incoming' ? copy.txIncoming
                                    : payment.direction === 'outgoing' ? copy.txOutgoing : copy.txSelf}
                                {' · '}<span dir="ltr" className="font-mono text-[10px] text-slate-400 [unicode-bidi:isolate]">{payment.counterpartyMasked}</span>
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-500">{date(payment.createdAtUtc, locale)}</p>
                              <p dir="ltr" className="mt-0.5 truncate font-mono text-[9px] text-slate-500 [unicode-bidi:isolate]">
                                {payment.transactionHash.slice(0, 14)}…{payment.transactionHash.slice(-8)}
                              </p>
                            </div>
                            <p dir="ltr" className={'shrink-0 text-sm font-black tabular-nums [unicode-bidi:isolate] ' + (payment.direction === 'outgoing' ? 'text-rose-100' : 'text-emerald-100')}>
                              {showBalances
                                ? (payment.direction === 'outgoing' ? '-' : payment.direction === 'incoming' ? '+' : '') + payment.amountPi + ' Pi'
                                : '••••••'}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-400">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-200" aria-hidden="true" />{copy.onChainNote}
                    </p>
                  </>
                ) : null}
              </div>
            )}
          </section>

          {/* ── Honest fee preview ───────────────────────────────── */}
          <section id="fp-wallet-fee" className="fp-wallet-glass fp-wallet-rise scroll-mt-24 rounded-[1.75rem] p-5" style={{ animationDelay: '360ms' }} aria-label={copy.feeTitle}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-black text-white">
                  <Receipt className="h-5 w-5 text-violet-200" aria-hidden="true" />{copy.feeTitle}
                </h2>
                <p className="mt-1 max-w-md text-[11px] leading-5 text-slate-400">{copy.feeSubtitle}</p>
              </div>
              <span dir="ltr" className="inline-flex min-h-8 items-center rounded-full border border-amber-300/30 bg-amber-300/[0.08] px-3 py-1 font-mono text-[10px] font-bold text-amber-100 [unicode-bidi:isolate]">
                {copy.feePreviewOnly}
              </span>
            </div>

            <label className="mt-4 block text-[11px] font-bold text-slate-300" htmlFor="fp-wallet-fee-amount">{copy.feeAmount}</label>
            <div className="mt-2 flex items-stretch gap-2">
              <input
                id="fp-wallet-fee-amount"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={feeAmountInput}
                onChange={(event) => setFeeAmountInput(event.target.value.replace(/[^0-9.]/g, '').slice(0, 18))}
                className="min-h-11 w-full min-w-0 rounded-2xl border border-white/15 bg-black/35 px-4 py-2.5 text-base font-bold tabular-nums text-white outline-none transition focus:border-violet-300/60 focus:ring-2 focus:ring-violet-400/30"
                aria-invalid={feeQuote === null}
              />
              <span className="grid min-h-11 shrink-0 place-items-center rounded-2xl border border-violet-300/25 bg-violet-400/10 px-4 text-sm font-black text-violet-100">π Pi</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label={copy.feeAmount}>
              {['0.0001', '0.01', '1', '10'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  dir="ltr"
                  onClick={() => setFeeAmountInput(preset)}
                  aria-pressed={feeAmountInput === preset}
                  className={'fp-wallet-action min-h-11 rounded-full border px-4 py-2 text-xs font-bold tabular-nums [unicode-bidi:isolate] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 ' + (feeAmountInput === preset
                    ? 'border-violet-300/60 bg-violet-400/25 text-white'
                    : 'border-white/15 bg-white/[0.04] text-slate-300')}
                >
                  {preset} Pi
                </button>
              ))}
            </div>

            {feeQuote === null ? (
              <p role="status" className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] p-3.5 text-xs leading-6 text-amber-100">{copy.feeInvalid}</p>
            ) : (
              <dl className="fp-wallet-tab-panel mt-4 space-y-1 text-sm" key={feeAmountInput}>
                <div className="fp-wallet-row flex items-center justify-between gap-3 rounded-xl px-3 py-2.5">
                  <dt className="text-slate-300">{copy.feeAmount}</dt>
                  <dd dir="ltr" className="font-bold tabular-nums text-white [unicode-bidi:isolate]">{feeQuote.serviceQuote.baseAmountPi} Pi</dd>
                </div>
                <div className="fp-wallet-row flex items-start justify-between gap-3 rounded-xl px-3 py-2.5">
                  <dt className="min-w-0">
                    <span className="text-slate-300">{copy.feeService}</span>
                    <span className="mt-0.5 block text-[10px] leading-4 text-slate-500">{copy.feeServiceFrom}</span>
                  </dt>
                  <dd dir="ltr" className="shrink-0 font-bold tabular-nums text-cyan-100 [unicode-bidi:isolate]">+{feeQuote.serviceQuote.adaptiveFeePi} Pi</dd>
                </div>
                <div className="fp-wallet-row flex items-start justify-between gap-3 rounded-xl px-3 py-2.5">
                  <dt className="min-w-0">
                    <span className="text-slate-300">{copy.feeNetwork}</span>
                    <span className="mt-0.5 block text-[10px] leading-4 text-slate-500">{copy.feeNetworkNote}</span>
                  </dt>
                  <dd dir="ltr" className="shrink-0 font-bold tabular-nums text-amber-100 [unicode-bidi:isolate]">≈ +{feeQuote.networkFee.estimatedFeePi} Pi</dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-dashed border-white/15 px-3 pt-3">
                  <dt className="font-black text-white">{copy.feeTotal}</dt>
                  <dd dir="ltr" className="text-base font-black tabular-nums text-white [unicode-bidi:isolate]">{feeQuote.illustrativeOutlay.amountPi ?? '—'} Pi</dd>
                </div>
                <p className="px-3 pt-1 text-[10px] leading-5 text-slate-500">
                  {copy.feeRatio}: <span dir="ltr" className="tabular-nums [unicode-bidi:isolate]">{feeQuote.networkFee.ratioPercent}</span> · {copy.feePreviewOnly}
                </p>
                {Number(feeQuote.networkFee.ratioBps) > 10000 && (
                  <p role="status" className="mt-2 rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-3.5 text-xs leading-6 text-amber-100">{copy.feeSmallWarning}</p>
                )}
              </dl>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-5">
          {/* ── Activity ─────────────────────────────────────────── */}
          {payload && wallet && (
            <section className="fp-wallet-glass fp-wallet-rise rounded-[1.75rem] p-5" style={{ animationDelay: '200ms' }} aria-label={copy.activity}>
              <h2 className="flex items-center gap-2 text-base font-black text-white">
                <History className="h-5 w-5 text-cyan-200" aria-hidden="true" />{copy.activity}
              </h2>
              <div role="tablist" aria-label={copy.activity} className="mt-4 grid grid-cols-3 gap-1 rounded-full border border-white/10 bg-black/35 p-1">
                {([
                  ['ledger', copy.tabLedger],
                  ['payments', copy.tabPayments],
                  ['journal', copy.tabJournal],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={activityTab === key}
                    onClick={() => setActivityTab(key)}
                    className={'fp-wallet-action min-h-11 rounded-full px-2 py-2 text-[11px] font-bold leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 sm:text-xs ' + (activityTab === key
                      ? 'bg-gradient-to-r from-violet-500/70 to-cyan-500/50 text-white shadow-[0_8px_24px_-8px_rgba(124,58,237,0.8)]'
                      : 'text-slate-400 hover:text-slate-200')}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {activityTab === 'ledger' && (
                <div role="tabpanel" className="fp-wallet-tab-panel mt-4">
                  <h3 className="sr-only">{copy.history}</h3>
                  {ledger.length === 0 ? <p className="text-xs leading-6 text-slate-400">{copy.noLedger}</p> : (
                    <ul className="divide-y divide-white/[0.06]">
                      {ledger.map((row, index) => {
                        const changes = [
                          { label: 'PFOs', value: amount(row.pfosDelta) },
                          { label: copy.approved, value: amount(row.approvedRewardsDelta) },
                          { label: copy.accrued, value: amount(row.accruedPfoDelta) },
                        ].filter((change) => change.value !== '0');
                        const positive = changes.some((change) => !change.value.startsWith('-'));
                        return (
                          <li key={index} className="fp-wallet-row flex items-center gap-3 rounded-2xl px-2 py-3">
                            <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-full border ' + (positive ? 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200' : 'border-rose-300/25 bg-rose-300/10 text-rose-200')}>
                              {positive ? <ArrowDownToLine className="h-4.5 w-4.5" aria-hidden="true" /> : <ArrowUpFromLine className="h-4.5 w-4.5" aria-hidden="true" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold capitalize text-slate-100">{row.actionType.replace(/[_-]+/g, ' ')}</p>
                              <p className="mt-0.5 text-[10px] text-slate-500">{date(row.createdAt, locale)}</p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              {changes.length ? changes.map((change) => (
                                <span key={change.label} dir="ltr" className={'text-xs font-black tabular-nums [unicode-bidi:isolate] ' + (change.value.startsWith('-') ? 'text-rose-200' : 'text-emerald-200')}>
                                  {(showBalances && !change.value.startsWith('-')) ? '+' : ''}{showBalances ? change.value : '••••••'} <span className="text-[9px] font-bold text-slate-400">{change.label}</span>
                                </span>
                              )) : <span className="text-xs text-slate-500">0</span>}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {activityTab === 'payments' && (
                <div role="tabpanel" className="fp-wallet-tab-panel mt-4">
                  <h3 className="sr-only">{copy.payments}</h3>
                  {payments.length === 0 ? <p className="text-xs leading-6 text-slate-400">{copy.noPayments}</p> : (
                    <ul className="divide-y divide-white/[0.06]">
                      {payments.map((payment, index) => (
                        <li key={index} className="fp-wallet-row flex items-center gap-3 rounded-2xl px-2 py-3">
                          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-amber-300/25 bg-amber-300/10 text-amber-200">
                            <Crown className="h-4.5 w-4.5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-slate-100">{payment.planKey}</p>
                            <p className="mt-0.5 text-[10px] text-slate-500">{payment.network} · {date(payment.completedAt, locale)}</p>
                          </div>
                          <span dir="ltr" className="shrink-0 text-xs font-black tabular-nums text-cyan-100 [unicode-bidi:isolate]">
                            {showBalances ? (payment.amountPi ?? '—') + ' Pi' : '••••••'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activityTab === 'journal' && (
                <div role="tabpanel" className="fp-wallet-tab-panel mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-violet-100">{copy.financialJournal}</h3>
                    {payload.financialJournal?.ready === true && (
                      <span className="inline-flex min-h-7 items-center gap-1 rounded-full border border-emerald-300/25 bg-emerald-300/[0.08] px-2.5 py-0.5 text-[10px] font-bold text-emerald-100">
                        <BadgeCheck className="h-3 w-3" aria-hidden="true" />Verified · append-only
                      </span>
                    )}
                  </div>
                  {payload.financialJournal?.ready !== true ? (
                    <p className="mt-3 text-xs leading-6 text-slate-400">{copy.journalUnavailable}</p>
                  ) : payload.financialJournal.receipts.length === 0 ? (
                    <p className="mt-3 text-xs leading-6 text-slate-400">{copy.noJournalReceipts}</p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {payload.financialJournal.receipts.map((receipt) => (
                        <li key={receipt.paymentId} className="rounded-3xl border border-violet-300/20 bg-violet-300/[0.04] p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-black text-white">
                                {receipt.sourceKind === 'premium_subscription' ? copy.premiumReceipt : copy.linkInspectionReceipt}
                              </p>
                              <p className="mt-0.5 truncate text-[10px] text-slate-400">{receipt.network} · {receipt.sourceReference}</p>
                            </div>
                            <p dir="ltr" className="text-sm font-black tabular-nums text-cyan-100 [unicode-bidi:isolate]">
                              {showBalances ? receipt.amountPi + ' Pi' : '••••••'}
                            </p>
                          </div>
                          <p className="mt-3 text-[10px] font-semibold text-slate-400">{copy.receiptTxid}</p>
                          <span className="mt-1 flex items-start gap-2">
                            <code dir="ltr" className="min-w-0 flex-1 break-all text-[10px] leading-5 text-slate-300 [unicode-bidi:isolate]">{receipt.txid}</code>
                            <button
                              type="button"
                              aria-label={locale === 'ar' ? 'نسخ معرف المعاملة' : 'Copy transaction ID'}
                              onClick={() => void navigator.clipboard?.writeText(receipt.txid)}
                              className="fp-wallet-action grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/15 text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
                            >
                              <Copy className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </span>
                          <p className="mt-1 text-[10px] text-slate-500">{date(receipt.completedAt, locale)}</p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {receipt.entries.map((entry) => (
                              <span key={entry.accountCode} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-2.5 py-1 text-[10px]">
                                <span className={'font-bold ' + (entry.side === 'debit' ? 'text-amber-200' : 'text-emerald-200')}>
                                  {entry.side === 'debit' ? copy.debit : copy.credit}
                                </span>
                                <span className="text-slate-400">
                                  {entry.accountCode === 'pi_u2a_incoming_control'
                                    ? copy.incomingControl
                                    : entry.accountCode === 'premium_subscription_revenue'
                                      ? copy.premiumReceipt
                                      : copy.linkInspectionReceipt}
                                </span>
                                <span dir="ltr" className="tabular-nums text-slate-200 [unicode-bidi:isolate]">
                                  {showBalances ? (Number(entry.amountStroops) / 10000000).toFixed(7) + ' Pi' : '••••'}
                                </span>
                              </span>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          )}

          {/* ── Receive: app wallet ──────────────────────────────── */}
          <section id="fp-wallet-receive" className="fp-wallet-glass fp-wallet-rise scroll-mt-24 rounded-[1.75rem] p-5" style={{ animationDelay: '280ms' }} aria-label={copy.appWalletTitle}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet-200/70">{locale === 'ar' ? 'شبكة Pi الرئيسية · عنوان استقبال التطبيق' : 'Pi Mainnet · app receiving address'}</p>
                <h2 className="mt-1 text-base font-black text-white">{copy.appWalletTitle}</h2>
                <p className="mt-1 max-w-md text-[11px] leading-5 text-slate-400">{copy.appWalletSubtitle}</p>
              </div>
              <span className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border border-emerald-300/25 bg-emerald-300/[0.08] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />{locale === 'ar' ? 'استقبال فقط' : 'Receive only'}
              </span>
            </div>

            <p className="mt-4 text-[10px] font-bold uppercase tracking-wider text-slate-400">{copy.appWalletAddress}</p>
            <div className="mt-2 flex items-stretch gap-2">
              <code dir="ltr" className="min-w-0 flex-1 break-all rounded-2xl border border-violet-200/20 bg-black/40 p-3.5 font-mono text-xs leading-6 text-white [unicode-bidi:isolate]">
                {appWallet?.receivingWalletAddress
                  ? (showAppWalletAddress
                    ? appWallet.receivingWalletAddress
                    : appWallet.receivingWalletAddress.slice(0, 6) + '••••••••' + appWallet.receivingWalletAddress.slice(-6))
                  : (appWalletBusy ? copy.loading : copy.appWalletUnavailable)}
              </code>
              {appWallet?.receivingWalletAddress && (
                <button
                  type="button"
                  onClick={() => setShowAppWalletAddress((value) => !value)}
                  aria-pressed={showAppWalletAddress}
                  aria-label={showAppWalletAddress ? copy.hideAddress : copy.showAddress}
                  className="fp-wallet-action grid min-h-11 w-12 shrink-0 place-items-center rounded-2xl border border-white/15 text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
                >
                  {showAppWalletAddress ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              )}
              {appWallet?.receivingWalletAddress && (
                <button
                  type="button"
                  onClick={() => void copyAppReceivingAddress()}
                  aria-label={appWalletCopied ? copy.appWalletCopied : copy.appWalletCopy}
                  className="fp-wallet-action grid min-h-11 w-12 shrink-0 place-items-center rounded-2xl border border-violet-200/25 bg-violet-400/10 text-violet-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
                >
                  {appWalletCopied ? <Check className="fp-wallet-pop h-5 w-5" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
                </button>
              )}
            </div>
            {appWalletCopied && <p role="status" className="mt-2 text-[11px] font-semibold text-emerald-200">{copy.appWalletCopied}</p>}
            {appWallet?.receivingWalletAddress && (
              <p className="mt-2 rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-3 text-[11px] leading-5 text-amber-100">
                {locale === 'ar'
                  ? 'تحقق قبل أي إرسال: قارن أول 6 وآخر 6 أحرف من العنوان المنسوخ مع المعروض هنا بعد الإظهار، ولا ترسل إلى عنوان وصلك من مكان آخر باسم Foresight. العنوان مخفي جزئياً افتراضياً لحمايتك من النسخ الخاطئ والتصوير.'
                  : 'Verify before sending: compare the first 6 and last 6 characters of the copied address with the address shown here after revealing it, and never send to an address received elsewhere in Foresight’s name. The address is partly hidden by default to protect against wrong copying and screenshots.'}
              </p>
            )}
            {appWalletError && <p role="status" className="mt-2 text-[11px] leading-5 text-amber-200">{appWalletError}</p>}
            <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-200" aria-hidden="true" />{copy.appWalletNoCustody}
            </p>

            <div className="mt-5 border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-violet-100">{copy.appWalletHistory}</h3>
                <button
                  type="button"
                  onClick={() => void refreshAppWallet()}
                  disabled={appWalletBusy}
                  className="fp-wallet-action inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-[11px] font-bold text-slate-200 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
                >
                  <RefreshCw className={'h-3.5 w-3.5 ' + (appWalletBusy ? 'animate-spin' : '')} aria-hidden="true" />{copy.refresh}
                </button>
              </div>
              {appWalletBusy && !appWallet ? (
                <div role="status" aria-label={copy.loading} className="mt-3 space-y-2">
                  <div className="fp-wallet-skeleton h-14 rounded-2xl" />
                  <div className="fp-wallet-skeleton h-14 rounded-2xl" />
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-white/[0.06]">
                  {(appWallet?.data ?? []).slice(0, 5).map((payment) => (
                    <li key={payment.operationId} className="fp-wallet-row flex items-center gap-3 rounded-2xl px-2 py-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-emerald-300/25 bg-emerald-300/10 text-emerald-200">
                        <ArrowDownToLine className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-100">{payment.senderMasked || 'Pi account'}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">{new Date(payment.createdAtUtc).toLocaleString(locale === 'ar' ? 'ar' : locale)}</p>
                        <p dir="ltr" className="mt-0.5 truncate font-mono text-[9px] text-slate-500 [unicode-bidi:isolate]">{payment.transactionHash.slice(0, 14)}…{payment.transactionHash.slice(-8)}</p>
                      </div>
                      <p dir="ltr" className="shrink-0 text-sm font-black tabular-nums text-emerald-100 [unicode-bidi:isolate]">+{payment.amountPi} Pi</p>
                    </li>
                  ))}
                </ul>
              )}
              {!appWalletBusy && appWallet?.ok === true && (appWallet.data?.length ?? 0) === 0 && (
                <p className="mt-3 text-[11px] leading-5 text-slate-400">{copy.appWalletEmpty}</p>
              )}
            </div>
            <p className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200/15 bg-amber-100/[0.04] p-3.5 text-[10px] leading-5 text-amber-100/90">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{copy.appWalletEvidence}
            </p>
          </section>

          {/* ── Honesty & safety ─────────────────────────────────── */}
          <section className="fp-wallet-glass fp-wallet-rise rounded-[1.75rem] p-5" style={{ animationDelay: '340ms' }} aria-label={copy.controls}>
            <h2 className="flex items-center gap-2 text-sm font-black text-white">
              <ShieldCheck className="h-5 w-5 text-cyan-200" aria-hidden="true" />{copy.controls}
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-6">
              {[copy.noSigning, copy.noTransfers, copy.noSettlement].map((line) => (
                <li key={line} className="flex items-center gap-2.5 text-amber-100">
                  <Lock className="h-4 w-4 shrink-0 text-amber-200/80" aria-hidden="true" />{line}
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-300/[0.04] p-3.5 text-[11px] leading-6 text-amber-100">{copy.internal}</p>
            <p className="mt-2.5 rounded-2xl border border-white/10 bg-white/[0.025] p-3.5 text-[11px] leading-6 text-slate-300">{copy.custody}</p>
          </section>
        </div>
      </div>

      <div className="fp-wallet-rise" style={{ animationDelay: '400ms' }}>
        <ServiceFiveUsePromotionPanel locale={locale} />
        <PiMonthlySubscriptionPanel locale={locale} />
      </div>
    </main>
  );
}
