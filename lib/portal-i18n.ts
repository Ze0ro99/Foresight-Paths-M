import type { AppLocale } from './types';

export interface PortalPageCopy {
  title: string;
  description: string;
}

export const PORTAL_CHROME: Record<AppLocale, {
  mainObservatory: string;
  applicationLanguage: string;
  independentPortal: string;
  privacyPolicy: string;
  navigationLabel: string;
}> = {
  en: {
    mainObservatory: 'Main observatory',
    applicationLanguage: 'Application language',
    independentPortal: 'Independent portal',
    privacyPolicy: 'Privacy policy',
    navigationLabel: 'Platform portal navigation',
  },
  ar: {
    mainObservatory: 'المرصد الرئيسي',
    applicationLanguage: 'لغة التطبيق',
    independentPortal: 'بوابة مستقلة',
    privacyPolicy: 'سياسة الخصوصية',
    navigationLabel: 'التنقل بين بوابات المنصة',
  },
  fr: {
    mainObservatory: 'Observatoire principal',
    applicationLanguage: 'Langue de l’application',
    independentPortal: 'Portail indépendant',
    privacyPolicy: 'Politique de confidentialité',
    navigationLabel: 'Navigation des portails',
  },
  id: {
    mainObservatory: 'Observatorium utama',
    applicationLanguage: 'Bahasa aplikasi',
    independentPortal: 'Portal mandiri',
    privacyPolicy: 'Kebijakan privasi',
    navigationLabel: 'Navigasi portal platform',
  },
  vi: {
    mainObservatory: 'Đài quan sát chính',
    applicationLanguage: 'Ngôn ngữ ứng dụng',
    independentPortal: 'Cổng thông tin độc lập',
    privacyPolicy: 'Chính sách quyền riêng tư',
    navigationLabel: 'Điều hướng cổng nền tảng',
  },
};

export const PORTAL_PAGE_COPY: Record<string, Record<AppLocale, PortalPageCopy>> = {
  'global-news': {
    en: { title: 'Global news', description: 'An independent news feed showing publisher sources, publication time, observation time, and refresh coverage separately. Original publisher headlines remain in their source language.' },
    ar: { title: 'الأخبار العالمية', description: 'موجز مستقل يفصل بين مصدر الناشر ووقت النشر ووقت الرصد وحالة التحديث. تبقى عناوين الناشرين بلغتها الأصلية حفاظاً على دقة المصدر.' },
    fr: { title: 'Actualités mondiales', description: 'Un fil indépendant qui distingue les sources, l’heure de publication, l’heure d’observation et l’état d’actualisation. Les titres originaux restent dans la langue de leur éditeur.' },
    id: { title: 'Berita global', description: 'Umpan berita independen yang memisahkan sumber penerbit, waktu publikasi, waktu pengamatan, dan status pembaruan. Judul asli tetap menggunakan bahasa sumbernya.' },
    vi: { title: 'Tin tức toàn cầu', description: 'Bản tin độc lập phân biệt nguồn xuất bản, thời điểm đăng, thời điểm quan sát và trạng thái cập nhật. Tiêu đề gốc được giữ nguyên ngôn ngữ của nguồn.' },
  },
  'cyber-defense': {
    en: { title: 'Cyber defense', description: 'Review known exploited vulnerabilities from the CISA KEV catalog, inspect remediation guidance, and keep source records distinct from platform analysis.' },
    ar: { title: 'الدفاع السيبراني', description: 'راجع الثغرات المستغلة المعروفة من كتالوج CISA KEV وإرشادات المعالجة، مع الفصل بين السجلات الأصلية وتحليل المنصة.' },
    fr: { title: 'Défense cyber', description: 'Consultez les vulnérabilités exploitées connues du catalogue CISA KEV et les mesures correctives, en séparant les données sources de l’analyse.' },
    id: { title: 'Pertahanan siber', description: 'Tinjau kerentanan yang diketahui telah dieksploitasi dari katalog CISA KEV dan panduan mitigasinya, dengan memisahkan data sumber dari analisis.' },
    vi: { title: 'Phòng thủ mạng', description: 'Theo dõi các lỗ hổng đã bị khai thác trong danh mục CISA KEV và hướng dẫn khắc phục, đồng thời tách dữ liệu nguồn khỏi phần phân tích.' },
  },
  'link-analyzer': {
    en: { title: 'App and link analyzer', description: 'Inspect a public application URL, review transport and security headers, identify Pi SDK integration signals, and generate a prioritized developer improvement plan.' },
    ar: { title: 'محلل التطبيقات والروابط', description: 'افحص رابط تطبيق عام، وراجع اتصال HTTPS وترويسات الأمان ومؤشرات تكامل Pi SDK، ثم أنشئ خطة تحسين مرتبة حسب الأولوية.' },
    fr: { title: 'Analyseur d’applications et de liens', description: 'Analysez une URL publique, les en-têtes de transport et de sécurité, les indices d’intégration du SDK Pi, puis obtenez un plan d’amélioration priorisé.' },
    id: { title: 'Penganalisis aplikasi dan tautan', description: 'Periksa URL aplikasi publik, header keamanan dan transport, sinyal integrasi Pi SDK, lalu buat rencana peningkatan berdasarkan prioritas.' },
    vi: { title: 'Trình phân tích ứng dụng và liên kết', description: 'Kiểm tra URL ứng dụng công khai, các tiêu đề bảo mật và truyền tải, dấu hiệu tích hợp Pi SDK, sau đó tạo kế hoạch cải thiện theo mức ưu tiên.' },
  },
  'agent-marketplace': {
    en: { title: 'Agent marketplace', description: 'Create private research agents, publish capability-only listings, run safe simulations, and review community proposals. External execution, source transfer, and financial settlement remain gated.' },
    ar: { title: 'سوق الوكلاء', description: 'أنشئ وكلاء بحث خاصين، وانشر بطاقات القدرات فقط، وشغّل محاكاة آمنة، وراجع مقترحات المجتمع. يظل التنفيذ الخارجي ونقل الشيفرة والتسوية المالية مقيداً.' },
    fr: { title: 'Marché des agents', description: 'Créez des agents de recherche privés, publiez uniquement leurs capacités, lancez des simulations sûres et examinez les propositions. L’exécution externe et les règlements restent bloqués.' },
    id: { title: 'Marketplace agen', description: 'Buat agen riset privat, publikasikan metadata kemampuan saja, jalankan simulasi aman, dan tinjau proposal komunitas. Eksekusi eksternal serta penyelesaian keuangan tetap dibatasi.' },
    vi: { title: 'Chợ tác nhân AI', description: 'Tạo tác nhân nghiên cứu riêng, chỉ công bố metadata năng lực, chạy mô phỏng an toàn và xem xét đề xuất cộng đồng. Thực thi bên ngoài và thanh toán vẫn bị giới hạn.' },
  },
  'agent-contract-studio': {
    en: { title: 'Agent and contract studio', description: 'Build reviewable risk scenarios and draft MCP, Soroban, Hermes, and SoloHost artifacts. Generated output is a draft for human review, not an automatically deployed contract or running agent.' },
    ar: { title: 'استوديو الوكلاء والعقود', description: 'أنشئ سيناريوهات مخاطر ومسودات MCP وSoroban وHermes وSoloHost قابلة للمراجعة. المخرجات مسودات تحتاج مراجعة بشرية وليست عقوداً منشورة أو وكلاء يعملون تلقائياً.' },
    fr: { title: 'Studio des agents et contrats', description: 'Créez des scénarios de risque et des ébauches MCP, Soroban, Hermes et SoloHost vérifiables. Les résultats restent des brouillons soumis à une revue humaine.' },
    id: { title: 'Studio agen dan kontrak', description: 'Bangun skenario risiko dan draf MCP, Soroban, Hermes, serta SoloHost yang dapat ditinjau. Hasil yang dibuat adalah draf untuk pemeriksaan manusia, bukan kontrak yang otomatis diterapkan.' },
    vi: { title: 'Studio tác nhân và hợp đồng', description: 'Xây dựng kịch bản rủi ro và bản nháp MCP, Soroban, Hermes, SoloHost có thể kiểm tra. Nội dung tạo ra là bản nháp cần con người rà soát, không phải hợp đồng tự động triển khai.' },
  },
  'subscription-quote-preview': {
    en: { title: 'Premium membership', description: 'One-time Pi Mainnet payment: 0.0001 Pi for 30 days, with manual renewal. Access is activated only after Pi Platform completion and server-side payment verification.' },
    ar: { title: 'العضوية المميزة', description: 'دفعة واحدة على Pi Mainnet بقيمة 0.0001 Pi لمدة 30 يوماً مع تجديد يدوي. لا يُفعّل الوصول إلا بعد إكمال Pi Platform والتحقق من الدفع على الخادم.' },
    fr: { title: 'Adhésion Premium', description: 'Paiement unique sur Pi Mainnet : 0,0001 Pi pour 30 jours, avec renouvellement manuel. L’accès est activé uniquement après l’achèvement par Pi Platform et la vérification du paiement côté serveur.' },
    id: { title: 'Keanggotaan premium', description: 'Pembayaran satu kali di Pi Mainnet: 0.0001 Pi untuk 30 hari, dengan perpanjangan manual. Akses diaktifkan hanya setelah Pi Platform menyelesaikan pembayaran dan server memverifikasinya.' },
    vi: { title: 'Thành viên cao cấp', description: 'Thanh toán một lần trên Pi Mainnet: 0,0001 Pi trong 30 ngày, gia hạn thủ công. Quyền truy cập chỉ được kích hoạt sau khi Pi Platform hoàn tất và máy chủ xác minh thanh toán.' },
  },
  'pi-mainnet-observatory': {
    en: { title: 'Pi Mainnet chain observatory', description: 'Read public Mainnet ledgers, transactions and operations; review indexed activity, evidence-linked analysis, and draft-only agent and contract ideas.' },
    ar: { title: 'مرصد سلسلة Pi الرئيسية', description: 'اقرأ دفاتر ومعاملات وعمليات Mainnet العامة، وراجع النشاط المفهرس والتحليلات المرتبطة بالأدلة ومسودات الوكلاء والعقود.' },
    fr: { title: 'Observatoire de la chaîne Pi Mainnet', description: 'Consultez les registres, transactions et opérations publics de Mainnet, ainsi que les analyses et brouillons d’agents et de contrats.' },
    id: { title: 'Observatorium rantai Pi Mainnet', description: 'Baca ledger, transaksi, dan operasi Mainnet publik; tinjau aktivitas, analisis berbasis bukti, serta draf agen dan kontrak.' },
    vi: { title: 'Đài quan sát chuỗi Pi Mainnet', description: 'Đọc sổ cái, giao dịch và thao tác Mainnet công khai; xem hoạt động, phân tích dựa trên bằng chứng và bản nháp tác nhân, hợp đồng.' },
  },
  'pi-mainnet-observatory': {
    en: { title: 'Pi Mainnet chain observatory', description: 'Read public Mainnet ledgers, transactions and operations; review indexed activity, evidence-linked analysis, and draft-only agent and contract ideas.' },
    ar: { title: 'مرصد سلسلة Pi الرئيسية', description: 'اقرأ دفاتر ومعاملات وعمليات Mainnet العامة، وراجع النشاط المفهرس والتحليلات المرتبطة بالأدلة ومسودات الوكلاء والعقود.' },
    fr: { title: 'Observatoire de la chaîne Pi Mainnet', description: 'Consultez les registres, transactions et opérations publics de Mainnet, ainsi que les analyses et brouillons d’agents et de contrats.' },
    id: { title: 'Observatorium rantai Pi Mainnet', description: 'Baca ledger, transaksi, dan operasi Mainnet publik; tinjau aktivitas, analisis berbasis bukti, serta draf agen dan kontrak.' },
    vi: { title: 'Đài quan sát chuỗi Pi Mainnet', description: 'Đọc sổ cái, giao dịch và thao tác Mainnet công khai; xem hoạt động, phân tích dựa trên bằng chứng và bản nháp tác nhân, hợp đồng.' },
  },
  'service-status': {
    en: { title: 'Service status', description: 'A transparent view of application, data, AI, Pi identity, and financial-feature readiness. Configuration is not the same as a successful live end-to-end test.' },
    ar: { title: 'حالة الخدمات', description: 'لوحة شفافة لحالة التطبيق والبيانات والذكاء الاصطناعي وهوية Pi وجاهزية الميزات المالية. وجود الإعدادات لا يعني نجاح اختبار تشغيلي كامل.' },
    fr: { title: 'État des services', description: 'Vue transparente de l’application, des données, de l’IA, de l’identité Pi et des fonctions financières. Une configuration ne prouve pas la réussite d’un test réel de bout en bout.' },
    id: { title: 'Status layanan', description: 'Tampilan transparan untuk aplikasi, data, AI, identitas Pi, dan kesiapan fitur keuangan. Konfigurasi belum berarti pengujian langsung menyeluruh berhasil.' },
    vi: { title: 'Trạng thái dịch vụ', description: 'Theo dõi minh bạch trạng thái ứng dụng, dữ liệu, AI, danh tính Pi và mức sẵn sàng của tính năng tài chính. Có cấu hình không đồng nghĩa đã vượt qua kiểm thử thực tế toàn trình.' },
  },
};

export const SERVICE_STATUS_COPY: Record<AppLocale, {
  heading: string;
  refresh: string;
  refreshing: string;
  loading: string;
  unavailable: string;
  refreshFailed: string;
  checkedAt: string;
  model: string;
  summaryOperational: string;
  summarySetup: string;
  note: string;
  serviceNames: Record<string, string>;
  statuses: Record<string, string>;
}> = {
  en: {
    heading: 'Live service readiness',
    refresh: 'Refresh status',
    refreshing: 'Checking…',
    loading: 'Loading service status…',
    unavailable: 'Service status is unavailable.',
    refreshFailed: 'Could not retrieve the current health response.',
    checkedAt: 'Last checked',
    model: 'AI model',
    summaryOperational: 'Core application is responding; some optional capabilities remain restricted.',
    summarySetup: 'Some required identity or platform setup is incomplete.',
    note: 'A recorded Mainnet U2A status means the private server ledger contains a Pi Platform-completed and read-back-verified payment; it does not prove the current visitor session. Only the one-time 30-day U2A pass is enabled. A2U, wallet signing/transfers, PFO settlement and x402 remain disabled.',
    serviceNames: {
      application: 'Application', piIdentity: 'Pi identity', dataBackend: 'Data backend', aiAnalysis: 'AI analysis',
      aiModel: 'AI model', newsAndGlobalSignals: 'News and global signals', agents: 'Research agents',
      smartContracts: 'Smart contracts', payments: 'Pi payments', subscriptions: 'Memberships',
      a2u: 'App-to-user payouts', signing: 'Wallet signing', transfers: 'Wallet transfers', x402Settlement: 'x402 settlement',
    },
    statuses: {
      ok: 'Operational', configured_not_runtime_verified: 'Configured · not live-tested', setup_required: 'Setup required',
      unavailable: 'Unavailable', source_availability_varies: 'Source availability varies', preview_only: 'Preview only',
      draft_only: 'Draft only', disabled: 'Disabled', manual_monthly_purchase_ready_for_verification: 'Manual purchase · verification pending',
      mainnet_u2a_payment_recorded: 'Mainnet U2A payment recorded', manual_monthly_pass_with_completed_record: 'Manual 30-day pass · payment recorded',
    },
  },
  ar: {
    heading: 'جاهزية الخدمات المباشرة',
    refresh: 'تحديث الحالة',
    refreshing: 'جارٍ الفحص…',
    loading: 'جارٍ تحميل حالة الخدمات…',
    unavailable: 'حالة الخدمات غير متاحة.',
    refreshFailed: 'تعذر جلب استجابة الصحة الحالية.',
    checkedAt: 'آخر فحص',
    model: 'نموذج الذكاء الاصطناعي',
    summaryOperational: 'التطبيق الأساسي يستجيب؛ بعض الإمكانات الاختيارية ما زالت مقيدة.',
    summarySetup: 'بعض إعدادات الهوية أو المنصة المطلوبة لم تكتمل.',
    note: 'ظهور سجل U2A على Mainnet يعني أن سجل الخادم الخاص يحتوي دفعة أكملتها Pi Platform وأعاد الخادم قراءتها والتحقق منها؛ لكنه لا يثبت جلسة الزائر الحالي. المنتج المفعّل هو دفعة U2A واحدة لمدة 30 يوماً. تظل A2U وتوقيعات وتحويلات المحافظ وتسوية PFO وx402 معطلة.',
    serviceNames: {
      application: 'التطبيق', piIdentity: 'هوية Pi', dataBackend: 'خلفية البيانات', aiAnalysis: 'تحليل الذكاء الاصطناعي',
      aiModel: 'نموذج الذكاء الاصطناعي', newsAndGlobalSignals: 'الأخبار والإشارات العالمية', agents: 'وكلاء البحث',
      smartContracts: 'العقود الذكية', payments: 'مدفوعات Pi', subscriptions: 'العضويات',
      a2u: 'مدفوعات التطبيق إلى المستخدم', signing: 'توقيع المحفظة', transfers: 'تحويلات المحفظة', x402Settlement: 'تسوية x402',
    },
    statuses: {
      ok: 'يعمل', configured_not_runtime_verified: 'مهيأ · لم يُختبر حياً', setup_required: 'يلزم الإعداد',
      unavailable: 'غير متاح', source_availability_varies: 'توافر المصادر متفاوت', preview_only: 'معاينة فقط',
      draft_only: 'مسودة فقط', disabled: 'معطل', manual_monthly_purchase_ready_for_verification: 'شراء يدوي · بانتظار التحقق',
      mainnet_u2a_payment_recorded: 'سُجلت دفعة U2A على Mainnet', manual_monthly_pass_with_completed_record: 'تصريح 30 يوماً · دفعة مسجلة',
    },
  },
  fr: {
    heading: 'Disponibilité des services',
    refresh: 'Actualiser',
    refreshing: 'Vérification…',
    loading: 'Chargement de l’état des services…',
    unavailable: 'État des services indisponible.',
    refreshFailed: 'Impossible de récupérer l’état de santé actuel.',
    checkedAt: 'Dernière vérification',
    model: 'Modèle IA',
    summaryOperational: 'L’application principale répond ; certaines fonctions facultatives restent limitées.',
    summarySetup: 'Une partie de la configuration de l’identité ou de la plateforme est incomplète.',
    note: 'Un statut U2A Mainnet enregistré signifie que le registre privé contient un paiement achevé par Pi Platform et relu/vérifié par le serveur ; cela ne prouve pas la session du visiteur actuel. Seul le pass U2A ponctuel de 30 jours est activé. A2U, signatures/transferts de portefeuille, règlement PFO et x402 restent désactivés.',
    serviceNames: {
      application: 'Application', piIdentity: 'Identité Pi', dataBackend: 'Backend de données', aiAnalysis: 'Analyse IA',
      aiModel: 'Modèle IA', newsAndGlobalSignals: 'Actualités et signaux mondiaux', agents: 'Agents de recherche',
      smartContracts: 'Contrats intelligents', payments: 'Paiements Pi', subscriptions: 'Adhésions',
      a2u: 'Paiements application-utilisateur', signing: 'Signature du portefeuille', transfers: 'Transferts du portefeuille', x402Settlement: 'Règlement x402',
    },
    statuses: {
      ok: 'Opérationnel', configured_not_runtime_verified: 'Configuré · non testé en direct', setup_required: 'Configuration requise',
      unavailable: 'Indisponible', source_availability_varies: 'Disponibilité des sources variable', preview_only: 'Aperçu uniquement',
      draft_only: 'Brouillon uniquement', disabled: 'Désactivé', manual_monthly_purchase_ready_for_verification: 'Achat manuel · vérification en attente',
      mainnet_u2a_payment_recorded: 'Paiement U2A Mainnet enregistré', manual_monthly_pass_with_completed_record: 'Pass manuel 30 jours · paiement enregistré',
    },
  },
  id: {
    heading: 'Kesiapan layanan langsung',
    refresh: 'Perbarui status',
    refreshing: 'Memeriksa…',
    loading: 'Memuat status layanan…',
    unavailable: 'Status layanan tidak tersedia.',
    refreshFailed: 'Tidak dapat mengambil respons kesehatan terbaru.',
    checkedAt: 'Terakhir diperiksa',
    model: 'Model AI',
    summaryOperational: 'Aplikasi inti merespons; beberapa kemampuan opsional masih dibatasi.',
    summarySetup: 'Sebagian konfigurasi identitas atau platform yang diperlukan belum selesai.',
    note: 'Status U2A Mainnet tercatat berarti ledger privat server menyimpan pembayaran yang telah diselesaikan Pi Platform dan dibaca ulang/diverifikasi oleh server; ini tidak membuktikan sesi pengunjung saat ini. Hanya pass U2A satu kali selama 30 hari yang aktif. A2U, tanda tangan/transfer dompet, penyelesaian PFO dan x402 tetap dinonaktifkan.',
    serviceNames: {
      application: 'Aplikasi', piIdentity: 'Identitas Pi', dataBackend: 'Backend data', aiAnalysis: 'Analisis AI',
      aiModel: 'Model AI', newsAndGlobalSignals: 'Berita dan sinyal global', agents: 'Agen riset',
      smartContracts: 'Kontrak pintar', payments: 'Pembayaran Pi', subscriptions: 'Keanggotaan',
      a2u: 'Pembayaran aplikasi ke pengguna', signing: 'Penandatanganan dompet', transfers: 'Transfer dompet', x402Settlement: 'Penyelesaian x402',
    },
    statuses: {
      ok: 'Beroperasi', configured_not_runtime_verified: 'Dikonfigurasi · belum diuji langsung', setup_required: 'Perlu konfigurasi',
      unavailable: 'Tidak tersedia', source_availability_varies: 'Ketersediaan sumber bervariasi', preview_only: 'Pratinjau saja',
      draft_only: 'Draf saja', disabled: 'Dinonaktifkan', manual_monthly_purchase_ready_for_verification: 'Pembelian manual · menunggu verifikasi',
      mainnet_u2a_payment_recorded: 'Pembayaran U2A Mainnet tercatat', manual_monthly_pass_with_completed_record: 'Pass manual 30 hari · pembayaran tercatat',
    },
  },
  vi: {
    heading: 'Mức sẵn sàng dịch vụ trực tiếp',
    refresh: 'Làm mới trạng thái',
    refreshing: 'Đang kiểm tra…',
    loading: 'Đang tải trạng thái dịch vụ…',
    unavailable: 'Không có trạng thái dịch vụ.',
    refreshFailed: 'Không thể lấy phản hồi tình trạng hiện tại.',
    checkedAt: 'Kiểm tra lần cuối',
    model: 'Mô hình AI',
    summaryOperational: 'Ứng dụng lõi đang phản hồi; một số tính năng tùy chọn vẫn bị giới hạn.',
    summarySetup: 'Một số cấu hình danh tính hoặc nền tảng bắt buộc chưa hoàn tất.',
    note: 'Trạng thái U2A Mainnet đã ghi nhận nghĩa là sổ riêng của máy chủ có khoản thanh toán đã được Pi Platform hoàn tất và máy chủ đọc lại/xác minh; điều này không chứng minh phiên của khách truy cập hiện tại. Chỉ gói U2A một lần trong 30 ngày được bật. A2U, ký/chuyển ví, thanh toán PFO và x402 vẫn bị tắt.',
    serviceNames: {
      application: 'Ứng dụng', piIdentity: 'Danh tính Pi', dataBackend: 'Backend dữ liệu', aiAnalysis: 'Phân tích AI',
      aiModel: 'Mô hình AI', newsAndGlobalSignals: 'Tin tức và tín hiệu toàn cầu', agents: 'Tác nhân nghiên cứu',
      smartContracts: 'Hợp đồng thông minh', payments: 'Thanh toán Pi', subscriptions: 'Gói thành viên',
      a2u: 'Thanh toán từ ứng dụng đến người dùng', signing: 'Ký ví', transfers: 'Chuyển ví', x402Settlement: 'Thanh toán x402',
    },
    statuses: {
      ok: 'Đang hoạt động', configured_not_runtime_verified: 'Đã cấu hình · chưa kiểm thử trực tiếp', setup_required: 'Cần thiết lập',
      unavailable: 'Không khả dụng', source_availability_varies: 'Nguồn có mức khả dụng khác nhau', preview_only: 'Chỉ xem trước',
      draft_only: 'Chỉ bản nháp', disabled: 'Đã tắt', manual_monthly_purchase_ready_for_verification: 'Mua thủ công · chờ xác minh',
      mainnet_u2a_payment_recorded: 'Đã ghi nhận thanh toán U2A Mainnet', manual_monthly_pass_with_completed_record: 'Gói thủ công 30 ngày · đã ghi nhận thanh toán',
    },
  },
};

export const PI_PROTOCOL_COPY: Record<AppLocale, {
  heading: string;
  loading: string;
  unavailable: string;
  version: (value: number) => string;
  ledger: (value: string) => string;
  baseFee: (value: string) => string;
  note: string;
}> = {
  en: {
    heading: 'Pi Mainnet live protocol',
    loading: 'Reading the latest Pi Mainnet ledger…',
    unavailable: 'The live Pi Mainnet protocol could not be read.',
    version: (value) => `Protocol v${value} reported by Pi Horizon`,
    ledger: (value) => `Latest ledger #${value}`,
    baseFee: (value) => `Ledger base fee: ${value} stroops`,
    note: 'Read-only network evidence. A protocol version does not by itself enable Soroban deployment, wallet signing, A2U transfers, or x402 settlement in this application.',
  },
  ar: {
    heading: 'بروتوكول Pi Mainnet المباشر',
    loading: 'جارٍ قراءة أحدث سجل من Pi Mainnet…',
    unavailable: 'تعذرت قراءة بروتوكول Pi Mainnet المباشر.',
    version: (value) => `البروتوكول v${value} بحسب Pi Horizon`,
    ledger: (value) => `أحدث سجل Ledger رقم ${value}`,
    baseFee: (value) => `رسم الأساس في السجل: ${value} stroops`,
    note: 'هذه بيانات شبكة للقراءة فقط. رقم البروتوكول وحده لا يفعّل نشر Soroban أو توقيع المحافظ أو تحويلات A2U أو تسوية x402 داخل التطبيق.',
  },
  fr: {
    heading: 'Protocole Pi Mainnet en direct',
    loading: 'Lecture du dernier ledger Pi Mainnet…',
    unavailable: 'Le protocole Pi Mainnet en direct est indisponible.',
    version: (value) => `Protocole v${value} indiqué par Pi Horizon`,
    ledger: (value) => `Dernier ledger n° ${value}`,
    baseFee: (value) => `Frais de base du ledger : ${value} stroops`,
    note: 'Signal réseau en lecture seule. Le numéro de protocole seul n’active pas le déploiement Soroban, la signature du portefeuille, les transferts A2U ou le règlement x402 dans cette application.',
  },
  id: {
    heading: 'Protokol Pi Mainnet langsung',
    loading: 'Membaca ledger Pi Mainnet terbaru…',
    unavailable: 'Protokol Pi Mainnet langsung tidak dapat dibaca.',
    version: (value) => `Protokol v${value} dilaporkan oleh Pi Horizon`,
    ledger: (value) => `Ledger terbaru #${value}`,
    baseFee: (value) => `Biaya dasar ledger: ${value} stroops`,
    note: 'Sinyal jaringan hanya-baca. Nomor protokol saja tidak mengaktifkan deployment Soroban, penandatanganan dompet, transfer A2U, atau penyelesaian x402 di aplikasi ini.',
  },
  vi: {
    heading: 'Giao thức Pi Mainnet trực tiếp',
    loading: 'Đang đọc ledger Pi Mainnet mới nhất…',
    unavailable: 'Không thể đọc giao thức Pi Mainnet trực tiếp.',
    version: (value) => `Giao thức v${value} do Pi Horizon báo cáo`,
    ledger: (value) => `Ledger mới nhất #${value}`,
    baseFee: (value) => `Phí cơ bản của ledger: ${value} stroops`,
    note: 'Đây là tín hiệu mạng chỉ đọc. Chỉ số giao thức không tự bật triển khai Soroban, ký ví, chuyển A2U hoặc thanh toán x402 trong ứng dụng này.',
  },
};
