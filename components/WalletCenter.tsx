'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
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
    internal: 'PFO/PFOs amounts are internal application accounting units. They are not Pi, are not on-chain tokens and cannot currently be transferred or withdrawn.',
    custody: 'Foresight does not hold your Pi wallet seed or private keys. Your personal Pi Wallet remains in Pi Browser.',
    noLedger: 'No wallet ledger entries are recorded for this account yet.',
    history: 'Recent wallet accounting', action: 'Entry', amount: 'Change', time: 'Recorded',
    payments: 'Pi subscription receipts', noPayments: 'No completed Pi subscription payments are recorded for this account.',
    financialJournal: 'Verified Pi U2A receipts', journalUnavailable: 'The verified Pi receipt journal is not yet available.', noJournalReceipts: 'No verified Pi U2A receipts are recorded for this account.', premiumReceipt: 'Premium subscription', linkInspectionReceipt: 'Link Sentinel', receiptTxid: 'Pi transaction ID', receiptEntries: 'Balanced journal entries', incomingControl: 'Incoming U2A control', debit: 'Debit', credit: 'Credit',
    premium: 'Premium access', active: 'Active', inactive: 'Not active', expires: 'Expires',
    controls: 'Safety controls', noSigning: 'Wallet signing: disabled', noTransfers: 'Transfers and withdrawals: disabled', noSettlement: 'PFO marketplace settlement: disabled',
    accountNotCreated: 'No internal balance row exists yet; balances below are shown as zero and no account was created by this read.',
    connectPiWallet: 'Connect Pi Wallet address', disconnectPiWallet: 'Hide address', walletAddress: 'Your Pi public address', walletAddressUnavailable: 'Pi did not return a wallet address. Check your Pi Browser wallet setup and try again.', walletAddressError: 'Could not connect the Pi wallet address.', walletAddressConsent: 'This asks Pi Browser for your public wallet address only. The address stays in this page session and is not saved by Foresight.',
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
    internal: 'قيم PFO/PFOs وحدات محاسبية داخل التطبيق فقط؛ وليست Pi أو رموزاً على السلسلة، ولا يمكن تحويلها أو سحبها حالياً.',
    custody: 'لا تحتفظ Foresight بعبارة استرداد محفظة Pi أو مفاتيحك الخاصة. تبقى محفظتك الشخصية داخل Pi Browser.',
    noLedger: 'لا توجد قيود محفظة مسجلة لهذا الحساب بعد.',
    history: 'أحدث قيود المحفظة', action: 'القيد', amount: 'التغيير', time: 'التاريخ',
    payments: 'إيصالات اشتراكات Pi', noPayments: 'لا توجد مدفوعات اشتراك Pi مكتملة مسجلة لهذا الحساب.',
    financialJournal: 'إيصالات Pi U2A الموثقة', journalUnavailable: 'دفتر إيصالات Pi الموثق غير متاح بعد.', noJournalReceipts: 'لا توجد إيصالات Pi U2A موثقة لهذا الحساب.', premiumReceipt: 'اشتراك Premium', linkInspectionReceipt: 'خدمة Link Sentinel', receiptTxid: 'معرّف معاملة Pi', receiptEntries: 'قيود محاسبية متوازنة', incomingControl: 'حساب مراقبة المقبوضات', debit: 'مدين', credit: 'دائن',
    premium: 'صلاحية Premium', active: 'نشط', inactive: 'غير نشط', expires: 'ينتهي',
    controls: 'ضوابط الأمان', noSigning: 'توقيع المحفظة: معطّل', noTransfers: 'التحويل والسحب: معطّلان', noSettlement: 'تسوية سوق PFO: معطّلة',
    accountNotCreated: 'لا يوجد صف رصيد داخلي لهذا الحساب حتى الآن؛ تُعرض الأرصدة بصفر ولم تُنشأ محفظة أو بيانات جديدة.',
    connectPiWallet: 'ربط عنوان محفظة Pi', disconnectPiWallet: 'إخفاء العنوان', walletAddress: 'عنوان Pi العام', walletAddressUnavailable: 'لم يُرجع Pi عنوان محفظة. تحقق من إعداد محفظتك في Pi Browser ثم أعد المحاولة.', walletAddressError: 'تعذر ربط عنوان محفظة Pi.', walletAddressConsent: 'يطلب هذا الإجراء عنوان محفظتك العام فقط عبر Pi Browser. يبقى العنوان في جلسة الصفحة ولا تحفظه Foresight.',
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
  const [appWalletError, setAppWalletError] = useState('');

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
    const initialRefresh = window.setTimeout(() => { void refresh(); }, 0);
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

  const wallet = payload?.wallet;
  const ledger = payload?.ledger || [];
  const payments = payload?.payments || [];

  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} className="mx-auto w-full max-w-[1600px] px-3 py-5 text-white md:px-6">
      <section className="mb-4 overflow-hidden rounded-2xl border border-violet-300/25 bg-[radial-gradient(ellipse_at_top_right,rgba(124,58,237,0.19),transparent_55%),linear-gradient(135deg,#090D1B,#0B1426_60%,#101029)] p-4 shadow-[0_18px_60px_rgba(4,8,24,0.35)] md:p-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="rounded-xl border border-violet-200/25 bg-violet-300/10 p-3 text-violet-100"><Wallet className="h-6 w-6" aria-hidden="true" /></span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet-200/75">PI MAINNET · APP RECEIVING ADDRESS</p>
              <h2 className="mt-1 text-lg font-bold text-white">{copy.appWalletTitle}</h2>
              <p className="mt-1 max-w-3xl text-xs leading-6 text-slate-300">{copy.appWalletSubtitle}</p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-300/20 bg-emerald-300/[0.06] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-100">Receive only</span>
        </header>

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
          <article className="rounded-xl border border-white/10 bg-black/25 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{copy.appWalletAddress}</p>
              {appWallet?.receivingWalletAddress && (
                <button type="button" onClick={() => void copyAppReceivingAddress()} className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200/20 px-3 py-2 text-[10px] font-semibold text-violet-100 hover:bg-violet-200/[0.06]">
                  {appWalletCopied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                  {appWalletCopied ? copy.appWalletCopied : copy.appWalletCopy}
                </button>
              )}
            </div>
            <code className="mt-3 block break-all rounded-lg border border-violet-200/15 bg-[#080B15] p-3 font-mono text-xs leading-6 text-white">
              {appWallet?.receivingWalletAddress || (appWalletBusy ? 'Loading Pi Mainnet address…' : 'Not configured')}
            </code>
            {appWalletError && <p role="status" className="mt-2 text-[11px] text-amber-200">{appWalletError}</p>}
            <p className="mt-3 text-[11px] leading-5 text-slate-400">{copy.appWalletNoCustody}</p>
          </article>

          <article className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-violet-100">{copy.appWalletHistory}</h3>
              <button type="button" onClick={() => void refreshAppWallet()} disabled={appWalletBusy} className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 text-[10px] text-slate-200 disabled:opacity-50">
                <RefreshCw className={'h-3 w-3 ' + (appWalletBusy ? 'animate-spin' : '')} aria-hidden="true" />{copy.refresh}
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {(appWallet?.data ?? []).slice(0, 5).map((payment) => (
                <div key={payment.operationId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.025] p-2.5">
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-400">{payment.senderMasked || 'Pi account'} · {new Date(payment.createdAtUtc).toLocaleString(locale === 'ar' ? 'ar' : locale)}</p>
                    <p className="mt-1 break-all font-mono text-[9px] text-slate-500">{payment.transactionHash.slice(0, 14)}…{payment.transactionHash.slice(-8)}</p>
                  </div>
                  <p className="text-sm font-bold tabular-nums text-emerald-100">+{payment.amountPi} Pi</p>
                </div>
              ))}
              {!appWalletBusy && appWallet?.ok === true && (appWallet.data?.length ?? 0) === 0 && (
                <p className="text-[11px] text-slate-400">{copy.appWalletEmpty}</p>
              )}
              {appWalletError && <p className="text-[11px] text-amber-200">{copy.appWalletUnavailable}</p>}
            </div>
          </article>
        </div>
        <p className="mt-3 rounded-lg border border-amber-200/15 bg-amber-100/[0.035] p-3 text-[10px] leading-5 text-amber-100/90">{copy.appWalletEvidence}</p>
      </section>

      <section className="rounded-2xl border border-cyan-300/20 bg-[#0B1120] p-4 md:p-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="rounded-xl border border-cyan-300/20 bg-cyan-300/10 p-3 text-cyan-100"><Wallet className="h-6 w-6" aria-hidden="true" /></span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200/70">FORESIGHT · ACCOUNT</p>
              <h1 className="mt-1 text-xl font-bold">{copy.title}</h1>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">{copy.subtitle}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBalances((visible) => !visible)}
              aria-pressed={!showBalances}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-200/40 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
            >
              {showBalances ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
              {showBalances ? copy.hideBalances : copy.showBalances}
            </button>
            <button type="button" onClick={() => void refresh()} disabled={refreshing} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50">
              <RefreshCw className={'h-3.5 w-3.5 ' + (refreshing ? 'animate-spin' : '')} aria-hidden="true" />{copy.refresh}
            </button>
          </div>
        </header>

        {loading && <p role="status" className="mt-5 text-sm text-slate-400">{copy.loading}</p>}
        {error && <p role="alert" className="mt-4 rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100">{error}</p>}

        {!payload && !loading && !error && <p className="mt-5 text-sm text-slate-300">{copy.signedOut}</p>}

        {payload && wallet && (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                [copy.balance, amount(wallet.pfosBalance), 'PFOs'],
                [copy.accrued, amount(wallet.accruedPfo), 'PFO'],
                [copy.approved, amount(wallet.approvedRewards), 'PFO'],
                [copy.locked, amount(wallet.lockedRewards), 'PFO'],
              ].map(([label, value, unit]) => (
                <article key={label} className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <p className="text-[10px] leading-5 text-slate-400">{label}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-white" aria-label={showBalances ? String(value) + ' ' + String(unit) : copy.showBalances}>{showBalances ? value : '••••••'}</p>
                  <p className="text-[10px] text-cyan-100/70">{unit}</p>
                </article>
              ))}
            </div>

            {!wallet.accountExists && <p className="mt-3 rounded-lg border border-white/10 p-3 text-xs text-slate-400">{copy.accountNotCreated}</p>}
            <p className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/[0.04] p-3 text-xs leading-6 text-amber-100">{copy.internal}</p>
            <p className="mt-2 rounded-lg border border-white/10 bg-white/[0.025] p-3 text-xs leading-6 text-slate-300"><ShieldCheck className="mr-2 inline h-4 w-4 text-cyan-200" aria-hidden="true" />{copy.custody}</p>
            <article className="mt-3 rounded-xl border border-cyan-300/15 bg-cyan-300/[0.025] p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-cyan-100">{copy.walletAddress}</p>
                  <p className="mt-1 text-[10px] leading-5 text-slate-400">{copy.walletAddressConsent}</p>
                </div>
                <button type="button" onClick={() => {
                  if (piWalletAddress) {
                    setPiWalletAddress('');
                    setShowWalletAddress(false);
                    setWalletAddressCopied(false);
                  } else {
                    void connectPiWalletAddress();
                  }
                }} disabled={walletAddressBusy} className="rounded-lg border border-cyan-300/25 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
                  {walletAddressBusy ? copy.loading : piWalletAddress ? copy.disconnectPiWallet : copy.connectPiWallet}
                </button>
              </div>
              {piWalletAddress && (
                <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 break-all font-mono text-xs text-white">
                      {showWalletAddress
                        ? piWalletAddress
                        : piWalletAddress.slice(0, 8) + '…' + piWalletAddress.slice(-6)}
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowWalletAddress((visible) => !visible)}
                        aria-pressed={showWalletAddress}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-2 text-[10px] font-semibold text-slate-200 hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                      >
                        {showWalletAddress
                          ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                        {showWalletAddress ? copy.hideAddress : copy.showAddress}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyPiWalletAddress()}
                        className="inline-flex items-center gap-1.5 rounded-md border border-cyan-300/20 px-2.5 py-2 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-300/[0.08] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
                      >
                        {walletAddressCopied
                          ? <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                        {walletAddressCopied ? copy.addressCopied : copy.copyAddress}
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {walletAddressError && <p role="alert" className="mt-2 text-xs text-amber-200">{walletAddressError}</p>}
            </article>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <article className="rounded-xl border border-white/10 bg-black/20 p-4">
                <h2 className="text-sm font-semibold">{copy.premium}</h2>
                <p className={'mt-2 text-sm font-semibold ' + (payload.membership?.active ? 'text-emerald-200' : 'text-slate-300')}>{payload.membership?.active ? copy.active : copy.inactive}</p>
                {payload.membership?.expiresAt && <p className="mt-1 text-xs text-slate-400">{copy.expires}: {date(payload.membership.expiresAt, locale)}</p>}
              </article>
              <article className="rounded-xl border border-white/10 bg-black/20 p-4">
                <h2 className="text-sm font-semibold">{copy.controls}</h2>
                <p className="mt-2 text-xs text-amber-100">{copy.noSigning}</p>
                <p className="mt-1 text-xs text-amber-100">{copy.noTransfers}</p>
                <p className="mt-1 text-xs text-amber-100">{copy.noSettlement}</p>
              </article>
            </div>

            <article className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
              <h2 className="text-sm font-semibold">{copy.history}</h2>
              {ledger.length === 0 ? <p className="mt-3 text-xs text-slate-400">{copy.noLedger}</p> : (
                <div className="mt-3 space-y-2">
                  {ledger.map((row, index) => {
                    const changes = [
                      { label: 'PFOs', value: amount(row.pfosDelta) },
                      { label: copy.approved, value: amount(row.approvedRewardsDelta) },
                      { label: copy.accrued, value: amount(row.accruedPfoDelta) },
                    ].filter((change) => change.value !== '0');
                    return <div key={index} className="grid gap-2 rounded-lg border border-white/5 bg-white/[0.02] p-3 sm:grid-cols-[minmax(110px,0.8fr)_2fr_minmax(130px,0.8fr)] sm:items-center">
                      <span className="text-xs font-medium text-slate-200">{row.actionType.replace(/[_-]+/g, ' ')}</span>
                      <div className="flex flex-wrap gap-2">
                        {changes.length ? changes.map((change) => (
                          <span key={change.label} className="inline-flex items-center gap-1.5 rounded-md border border-cyan-200/10 bg-cyan-200/[0.045] px-2 py-1 text-[10px] tabular-nums text-cyan-100">
                            <span className="text-slate-400">{change.label}</span>
                            <span>{showBalances ? change.value : '••••••'}</span>
                          </span>
                        )) : <span className="text-xs text-slate-500">0</span>}
                      </div>
                      <span className="text-[10px] text-slate-500 sm:text-right">{date(row.createdAt, locale)}</span>
                    </div>;
                  })}
                </div>
              )}
            </article>

            <article className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
              <h2 className="text-sm font-semibold">{copy.payments}</h2>
              {payments.length === 0 ? <p className="mt-3 text-xs text-slate-400">{copy.noPayments}</p> : (
                <div className="mt-3 space-y-2">
                  {payments.map((payment, index) => (
                    <div key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.02] p-3">
                      <span className="text-xs text-slate-300">{payment.network} · {payment.planKey}</span>
                      <span className="text-xs font-semibold text-cyan-100">{showBalances ? (payment.amountPi ?? '—') + ' Pi' : '••••••'}</span>
                      <span className="text-[10px] text-slate-500">{date(payment.completedAt, locale)}</span>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="mt-4 rounded-xl border border-violet-300/20 bg-violet-300/[0.035] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-violet-100">{copy.financialJournal}</h2>
                {payload.financialJournal?.ready === true && (
                  <span className="rounded-full border border-emerald-300/20 px-2 py-1 text-[10px] text-emerald-100">Verified · append-only</span>
                )}
              </div>
              {payload.financialJournal?.ready !== true ? (
                <p className="mt-3 text-xs leading-6 text-slate-400">{copy.journalUnavailable}</p>
              ) : payload.financialJournal.receipts.length === 0 ? (
                <p className="mt-3 text-xs leading-6 text-slate-400">{copy.noJournalReceipts}</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {payload.financialJournal.receipts.map((receipt) => (
                    <div key={receipt.paymentId} className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-white">
                            {receipt.sourceKind === 'premium_subscription' ? copy.premiumReceipt : copy.linkInspectionReceipt}
                          </p>
                          <p className="mt-1 text-[10px] text-slate-400">{receipt.network} · {receipt.sourceReference}</p>
                        </div>
                        <p className="text-sm font-bold tabular-nums text-cyan-100">
                          {showBalances ? receipt.amountPi + ' Pi' : '••••••'}
                        </p>
                      </div>
                      <p className="mt-3 text-[10px] text-slate-400">{copy.receiptTxid}</p>
                      <span className="mt-1 flex items-start gap-2"><code className="block break-all text-[10px] leading-5 text-slate-300">{receipt.txid}</code><button type="button" aria-label={locale === 'ar' ? 'نسخ معرف المعاملة' : 'Copy transaction ID'} onClick={() => void navigator.clipboard?.writeText(receipt.txid)} className="min-h-11 shrink-0 rounded-md border border-white/10 px-2 text-[10px] text-slate-200"><Copy className="h-3.5 w-3.5" aria-hidden="true" /></button></span>
                      <p className="mt-2 text-[10px] text-slate-500">{date(receipt.completedAt, locale)}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {receipt.entries.map((entry) => (
                          <span key={entry.accountCode} className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.025] px-2 py-1 text-[10px]">
                            <span className={entry.side === 'debit' ? 'text-amber-200' : 'text-emerald-200'}>
                              {entry.side === 'debit' ? copy.debit : copy.credit}
                            </span>
                            <span className="text-slate-400">
                              {entry.accountCode === 'pi_u2a_incoming_control'
                                ? copy.incomingControl
                                : entry.accountCode === 'premium_subscription_revenue'
                                  ? copy.premiumReceipt
                                  : copy.linkInspectionReceipt}
                            </span>
                            <span className="tabular-nums text-slate-200">
                              {showBalances ? entry.amountStroops + ' ' + 'stroops' : '••••'}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </>
        )}
      </section>

      <ServiceFiveUsePromotionPanel locale={locale} />

      <PiMonthlySubscriptionPanel locale={locale} />
    </main>
  );
}
