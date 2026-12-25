'use client';

import { useMemo, useState } from 'react';
import { BadgeCheck, Calculator, LockKeyhole, ShieldAlert, Wallet } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';
import {
  calculateMarketplaceReferencePrice,
  STORED_MARKETPLACE_POLICY,
} from '@/lib/marketplace-reference-pricing.mjs';

const COPY = withLocaleTreeFallback({
  en: {
    eyebrow: 'MAINNET SERVICE CATALOGUE',
    title: 'Service pricing & usage policy',
    subtitle: 'Pi-denominated prices are shown only where the Mainnet product price is defined. Reference calculations never create a charge or an entitlement.',
    active: 'Active product price',
    disabled: 'Defined · payment disabled',
    awaiting: 'Awaiting owner approval',
    quoteOnly: 'Advisory quote only',
    premium: 'Premium membership',
    premiumDescription: 'One manual U2A purchase grants 30 days. Access is activated only after Pi Platform completion and server-side payment readback.',
    sentinel: 'Link Sentinel inspection',
    sentinelDescription: 'The defined service amount is per completed inspection. The Mainnet service-payment gate is still disabled. No scan is charged or delivered while disabled.',
    marketplace: 'Agent marketplace reference policy',
    marketplaceDescription: 'Stored Mainnet reference: 100 PFO per effort unit, +25 bps per unique renter up to 1,000 bps, and seller markup capped at 1,500 bps.',
    effort: 'Effort units',
    uniqueRenters: 'Unique renters',
    sellerMarkup: 'Requested seller markup (bps)',
    reference: 'Indicative reference',
    base: 'Base reference',
    adjustment: 'Combined adjustment',
    formula: 'Reference = effort units × 100 PFO × (1 + capped demand premium + capped seller markup).',
    notPayable: 'Not payable. This is a policy illustration only; it is not a listing, wallet balance, offer, or payment intent.',
    draftCatalog: '30,000 agent catalogue templates',
    draftCatalogDescription: 'All reviewed Mainnet template records are drafts awaiting owner approval, not enabled for Testnet or Mainnet. The catalogue unit-price policy has no approved PFO amount.',
    workloadRange: 'Stored workload range: 2–34 effort units. No amount is assigned to these draft templates.',
    aiServices: 'Observatory, AI analysis, news, cyber and 4D tools',
    aiDescription: 'No separately approved per-use tariff is recorded for these modules. Access continues to follow the current application entitlement and feature gates; this page does not label gated features as free.',
    community: 'Community text rooms',
    communityDescription: 'The code is deployed, but the Mainnet Community schema and trusted OIDC provider are not enabled. No room or message service is currently billable.',
    voice: 'Peer-to-peer voice rooms',
    voiceDescription: 'Development-only design: direct peer media, four-person room cap and 30-minute session limit. No SFU, paid TURN relay, or recording is enabled on Mainnet.',
    adaptive: 'Adaptive platform fee',
    adaptiveDescription: 'The estimator uses 10 bps of value plus 5 stroops per effort unit (one-stroop floor). The endpoint returns quoteOnly=true and payable=false; no fee is collected.',
    networkFee: 'Pi network fee',
    networkFeeDescription: 'Separate, ledger-dependent network fee. Pi Horizon is an estimate source; the final amount is shown by Pi Wallet at signing. It is not a Foresight service price.',
    noUsd: 'No USD conversion or external-currency price is used in this catalogue.',
    approvalBoundary: 'Prices and feature gates are deliberately separated: an amount in this list does not by itself authorize charging, payment execution, or enabling a product.',
  },
  ar: {
    eyebrow: 'كتالوج خدمات Mainnet',
    title: 'تسعير الخدمات وسياسة الاستخدام',
    subtitle: 'نعرض أسعار Pi فقط عندما يكون سعر منتج Mainnet محدداً. الحسابات المرجعية لا تنشئ رسماً أو استحقاقاً.',
    active: 'سعر منتج فعّال',
    disabled: 'سعر محدد · الدفع معطل',
    awaiting: 'بانتظار موافقة المالك',
    quoteOnly: 'عرض تقديري فقط',
    premium: 'عضوية Premium',
    premiumDescription: 'دفعة U2A يدوية واحدة تمنح 30 يوماً. لا يُفعّل الوصول إلا بعد إكمال Pi Platform والتحقق من الدفع على الخادم.',
    sentinel: 'فحص Link Sentinel',
    sentinelDescription: 'المبلغ المحدد للخدمة لكل فحص مكتمل، لكن بوابة مدفوعات الخدمة على Mainnet لا تزال معطّلة. لا يُحصّل أي مبلغ ولا تُسلّم نتيجة فحص ما دامت البوابة معطلة.',
    marketplace: 'سياسة السعر المرجعي لسوق الوكلاء',
    marketplaceDescription: 'المرجع المخزن على Mainnet: 100 PFO لكل وحدة جهد، وزيادة 25 نقطة أساس لكل مستأجر فريد بحد أقصى 1,000 نقطة أساس، وهامش بائع لا يتجاوز 1,500 نقطة أساس.',
    effort: 'وحدات الجهد',
    uniqueRenters: 'المستأجرون الفريدون',
    sellerMarkup: 'هامش البائع المطلوب (نقاط أساس)',
    reference: 'السعر المرجعي التقديري',
    base: 'السعر الأساسي المرجعي',
    adjustment: 'التعديل الإجمالي',
    formula: 'المرجع = وحدات الجهد × 100 PFO × (1 + علاوة الطلب المحدودة + هامش البائع المحدود).',
    notPayable: 'غير قابل للدفع. هذا توضيح للسياسة فقط، وليس عرضاً أو رصيد محفظة أو طلب دفع.',
    draftCatalog: '30,000 قالب في كتالوج الوكلاء',
    draftCatalogDescription: 'كل سجلات قوالب Mainnet التي راجعناها مسودات بانتظار موافقة المالك، وليست مفعلة على Testnet أو Mainnet. سياسة سعر وحدة الكتالوج لا تحتوي على مبلغ PFO معتمد.',
    workloadRange: 'نطاق الجهد المخزن: 2–34 وحدة. لم يُسند مبلغ إلى هذه القوالب المسودة.',
    aiServices: 'المرصد وتحليل الذكاء والأخبار والأمن وأدوات 4D',
    aiDescription: 'لا توجد تعرفة مستقلة معتمدة لكل استخدام لهذه الوحدات. يظل الوصول خاضعاً لاستحقاق التطبيق الحالي وبوابات الميزات؛ ولا تصف هذه الصفحة الميزات المقيدة بأنها مجانية.',
    community: 'غرف المجتمع النصية',
    communityDescription: 'الكود منشور، لكن مخطط المجتمع ومزود OIDC الموثوق غير مفعّلين على Mainnet. لا توجد حالياً خدمة غرف أو رسائل قابلة للتحصيل.',
    voice: 'غرف صوتية نظير إلى نظير',
    voiceDescription: 'تصميم Dev فقط: نقل مباشر بين الأقران، حد أربعة مشاركين ومدة 30 دقيقة. لا يوجد SFU أو مرحّل TURN مدفوع أو تسجيل صوت على Mainnet.',
    adaptive: 'رسم المنصة التكيفي',
    adaptiveDescription: 'يستخدم المقدّر 10 نقاط أساس من القيمة إضافة إلى 5 stroops لكل وحدة جهد، وبحد أدنى stroop واحد. يعيد endpoint قيمة quoteOnly=true وpayable=false؛ ولا يتم تحصيل أي رسم.',
    networkFee: 'رسم شبكة Pi',
    networkFeeDescription: 'رسم شبكة منفصل يعتمد على السجل. يوفر Pi Horizon تقديراً، وتعرض محفظة Pi المبلغ النهائي عند التوقيع. ليس سعراً لخدمة Foresight.',
    noUsd: 'لا نستخدم تحويل الدولار أو أسعار العملات الخارجية في هذا الكتالوج.',
    approvalBoundary: 'نفصل عمداً بين السعر وبوابة الميزة: وجود مبلغ في هذه القائمة لا يمنح بحد ذاته صلاحية التحصيل أو تنفيذ الدفع أو تفعيل المنتج.',
  },
  fr: {
    eyebrow: 'CATALOGUE DE SERVICES MAINNET',
    title: 'Tarification et politique d’utilisation',
    subtitle: 'Les prix en Pi ne sont affichés que lorsque le tarif Mainnet est défini. Les calculs de référence ne créent ni frais ni droit d’accès.',
    active: 'Tarif actif', disabled: 'Tarif défini · paiement désactivé', awaiting: 'En attente d’approbation du propriétaire', quoteOnly: 'Estimation indicative',
    premium: 'Adhésion Premium', premiumDescription: 'Un paiement U2A manuel accorde 30 jours après confirmation de Pi Platform et vérification serveur.',
    sentinel: 'Inspection Link Sentinel', sentinelDescription: 'Montant défini par inspection terminée ; la passerelle de paiement Mainnet reste désactivée. Aucun scan payant n’est livré tant que la passerelle est fermée.',
    marketplace: 'Politique de référence du marché des agents', marketplaceDescription: 'Référence stockée : 100 PFO par unité d’effort, prime de demande de 25 pb par locataire unique plafonnée à 1 000 pb, marge vendeur plafonnée à 1 500 pb.',
    effort: 'Unités d’effort', uniqueRenters: 'Locataires uniques', sellerMarkup: 'Marge vendeur demandée (pb)', reference: 'Référence indicative', base: 'Référence de base', adjustment: 'Ajustement total',
    formula: 'Référence = unités d’effort × 100 PFO × (1 + prime de demande plafonnée + marge vendeur plafonnée).',
    notPayable: 'Non payable. Illustration de politique uniquement, pas une offre ni une intention de paiement.',
    draftCatalog: '30 000 modèles du catalogue d’agents', draftCatalogDescription: 'Tous les modèles Mainnet vérifiés sont des brouillons en attente d’approbation. Le tarif par unité du catalogue n’a pas de montant PFO approuvé.',
    workloadRange: 'Charge enregistrée : 2–34 unités d’effort. Aucun montant ne leur est attribué.',
    aiServices: 'Observatoire, IA, actualités, cyber et outils 4D', aiDescription: 'Aucun tarif distinct par utilisation n’est approuvé. L’accès dépend des droits de l’application et des verrous de fonctionnalités.',
    community: 'Salons textuels communautaires', communityDescription: 'Le code est déployé, mais le schéma communautaire et le fournisseur OIDC de confiance ne sont pas activés sur Mainnet.',
    voice: 'Salons vocaux peer-to-peer', voiceDescription: 'Conception Dev uniquement : média direct, quatre participants maximum et 30 minutes. Aucun SFU, relais TURN payant ou enregistrement sur Mainnet.',
    adaptive: 'Frais adaptatifs de plateforme', adaptiveDescription: 'Estimateur : 10 pb de valeur plus 5 stroops par unité d’effort, minimum un stroop. quoteOnly=true, payable=false ; aucun frais encaissé.',
    networkFee: 'Frais du réseau Pi', networkFeeDescription: 'Frais distinct dépendant du ledger. Pi Horizon fournit une estimation ; Pi Wallet affiche le montant final à la signature.',
    noUsd: 'Aucune conversion USD ou devise externe n’est utilisée.', approvalBoundary: 'Un prix affiché n’autorise pas automatiquement la facturation, l’exécution d’un paiement ou l’activation d’un produit.',
  },
  id: {
    eyebrow: 'KATALOG LAYANAN MAINNET', title: 'Harga layanan & kebijakan penggunaan',
    subtitle: 'Harga Pi hanya ditampilkan jika tarif Mainnet sudah ditetapkan. Hitungan referensi tidak membuat tagihan atau hak akses.',
    active: 'Harga produk aktif', disabled: 'Harga ditentukan · pembayaran nonaktif', awaiting: 'Menunggu persetujuan pemilik', quoteOnly: 'Estimasi referensi saja',
    premium: 'Keanggotaan Premium', premiumDescription: 'Satu pembayaran U2A manual memberi akses 30 hari setelah Pi Platform menyelesaikan dan server memverifikasi pembayaran.',
    sentinel: 'Inspeksi Link Sentinel', sentinelDescription: 'Jumlah layanan ditentukan per inspeksi selesai; gerbang pembayaran Mainnet masih dinonaktifkan. Tidak ada inspeksi yang ditagih saat gerbang mati.',
    marketplace: 'Kebijakan referensi marketplace agen', marketplaceDescription: 'Referensi tersimpan: 100 PFO per unit usaha, premi permintaan 25 bps per penyewa unik hingga 1.000 bps, markup penjual maksimum 1.500 bps.',
    effort: 'Unit usaha', uniqueRenters: 'Penyewa unik', sellerMarkup: 'Markup penjual diminta (bps)', reference: 'Referensi indikatif', base: 'Referensi dasar', adjustment: 'Penyesuaian gabungan',
    formula: 'Referensi = unit usaha × 100 PFO × (1 + premi permintaan dan markup penjual yang dibatasi).',
    notPayable: 'Tidak dapat dibayar. Ini hanya ilustrasi kebijakan, bukan penawaran atau pembayaran.',
    draftCatalog: '30.000 template katalog agen', draftCatalogDescription: 'Semua template Mainnet yang diperiksa masih draf menunggu persetujuan pemilik. Harga PFO per unit belum disetujui.',
    workloadRange: 'Rentang usaha tersimpan: 2–34 unit. Tidak ada harga yang ditetapkan untuk template draf.',
    aiServices: 'Observatorium, AI, berita, keamanan siber, dan alat 4D', aiDescription: 'Belum ada tarif terpisah per penggunaan yang disetujui. Akses tetap mengikuti entitlement dan gerbang fitur aplikasi.',
    community: 'Ruang teks komunitas', communityDescription: 'Kode telah dipublikasikan, tetapi skema Community dan penyedia OIDC tepercaya belum aktif di Mainnet.',
    voice: 'Ruang suara peer-to-peer', voiceDescription: 'Desain Dev saja: media langsung, maksimum empat peserta dan 30 menit. Tidak ada SFU, relay TURN berbayar, atau perekaman di Mainnet.',
    adaptive: 'Biaya platform adaptif', adaptiveDescription: 'Estimator: 10 bps dari nilai ditambah 5 stroops per unit usaha, minimum satu stroop. quoteOnly=true, payable=false; tidak ada biaya yang ditagih.',
    networkFee: 'Biaya jaringan Pi', networkFeeDescription: 'Biaya terpisah berdasarkan ledger. Pi Horizon memperkirakan; Pi Wallet menunjukkan nilai final saat penandatanganan.',
    noUsd: 'Katalog ini tidak menggunakan konversi USD atau harga mata uang eksternal.', approvalBoundary: 'Harga yang ditampilkan tidak otomatis mengizinkan penagihan, pembayaran, atau aktivasi produk.',
  },
  vi: {
    eyebrow: 'DANH MỤC DỊCH VỤ MAINNET', title: 'Giá dịch vụ và chính sách sử dụng',
    subtitle: 'Giá Pi chỉ hiển thị khi mức giá Mainnet đã được xác định. Tính toán tham chiếu không tạo phí hoặc quyền truy cập.',
    active: 'Giá sản phẩm đang áp dụng', disabled: 'Đã xác định giá · thanh toán tắt', awaiting: 'Đang chờ chủ sở hữu phê duyệt', quoteOnly: 'Chỉ là ước tính tham chiếu',
    premium: 'Thành viên Premium', premiumDescription: 'Một khoản thanh toán U2A thủ công cấp 30 ngày sau khi Pi Platform hoàn tất và máy chủ xác minh.',
    sentinel: 'Kiểm tra Link Sentinel', sentinelDescription: 'Mức dịch vụ được xác định cho mỗi lần kiểm tra hoàn tất; cổng thanh toán Mainnet vẫn tắt. Không thực hiện kiểm tra có thu phí khi cổng bị tắt.',
    marketplace: 'Chính sách tham chiếu marketplace tác nhân', marketplaceDescription: 'Tham chiếu đã lưu: 100 PFO mỗi đơn vị công sức, phụ phí nhu cầu 25 bps mỗi người thuê duy nhất tối đa 1.000 bps, markup người bán tối đa 1.500 bps.',
    effort: 'Đơn vị công sức', uniqueRenters: 'Người thuê duy nhất', sellerMarkup: 'Markup người bán yêu cầu (bps)', reference: 'Giá tham chiếu', base: 'Tham chiếu cơ sở', adjustment: 'Điều chỉnh tổng',
    formula: 'Tham chiếu = đơn vị công sức × 100 PFO × (1 + phụ phí nhu cầu và markup người bán đã giới hạn).',
    notPayable: 'Không thể thanh toán. Đây chỉ là minh họa chính sách, không phải chào bán hoặc ý định thanh toán.',
    draftCatalog: '30.000 mẫu danh mục tác nhân', draftCatalogDescription: 'Tất cả mẫu Mainnet đã kiểm tra vẫn là bản nháp chờ chủ sở hữu phê duyệt. Giá PFO mỗi đơn vị chưa được phê duyệt.',
    workloadRange: 'Phạm vi công sức đã lưu: 2–34 đơn vị. Không gán giá cho các bản nháp.',
    aiServices: 'Đài quan sát, AI, tin tức, an ninh mạng và công cụ 4D', aiDescription: 'Chưa có mức phí riêng theo lượt sử dụng được phê duyệt. Quyền truy cập vẫn theo entitlement và cổng tính năng.',
    community: 'Phòng trò chuyện cộng đồng', communityDescription: 'Mã đã triển khai nhưng schema Community và nhà cung cấp OIDC đáng tin cậy chưa bật trên Mainnet.',
    voice: 'Phòng thoại peer-to-peer', voiceDescription: 'Thiết kế Dev: truyền media trực tiếp, tối đa bốn người và 30 phút. Không có SFU, relay TURN trả phí hoặc ghi âm trên Mainnet.',
    adaptive: 'Phí nền tảng thích ứng', adaptiveDescription: 'Bộ ước tính: 10 bps giá trị cộng 5 stroops mỗi đơn vị công sức, tối thiểu một stroop. quoteOnly=true, payable=false; không thu phí.',
    networkFee: 'Phí mạng Pi', networkFeeDescription: 'Phí riêng phụ thuộc ledger. Pi Horizon cung cấp ước tính; Pi Wallet hiển thị số cuối cùng khi ký.',
    noUsd: 'Danh mục này không sử dụng quy đổi USD hoặc giá ngoại tệ.', approvalBoundary: 'Việc hiển thị giá không tự cho phép thu tiền, thực hiện thanh toán hoặc kích hoạt sản phẩm.',
  },
});

export default function ServicePricingCatalog({ locale }: { locale: AppLocale }) {
  const copy = COPY[locale];
  const [effortUnits, setEffortUnits] = useState(5);
  const [uniqueRenters, setUniqueRenters] = useState(4);
  const [sellerMarkupBps, setSellerMarkupBps] = useState(500);
  const quote = useMemo(() => calculateMarketplaceReferencePrice({
    effortUnits, uniqueRenters, sellerMarkupBps,
  }), [effortUnits, uniqueRenters, sellerMarkupBps]);
  const format = (value: number) => new Intl.NumberFormat(locale === 'ar' ? 'ar-JO' : locale).format(value);

  const cards = [
    {
      title: copy.premium,
      price: '0.0001 Pi / 30 days',
      state: copy.active,
      stateClass: 'border-emerald-300/20 text-emerald-200',
      description: copy.premiumDescription,
      Icon: BadgeCheck,
    },
    {
      title: copy.sentinel,
      price: '0.00003 Pi / use',
      state: copy.disabled,
      stateClass: 'border-amber-300/20 text-amber-200',
      description: copy.sentinelDescription,
      Icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-5" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <section className="rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/[0.07] via-white/[0.02] to-violet-300/[0.05] p-4 sm:p-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-200/75">{copy.eyebrow}</p>
        <h2 className="mt-2 text-xl font-bold text-white sm:text-2xl">{copy.title}</h2>
        <p className="mt-2 max-w-4xl text-sm leading-7 text-slate-300">{copy.subtitle}</p>
        <p className="mt-3 text-xs text-slate-400">{copy.noUsd}</p>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        {cards.map((card) => {
          const Icon = card.Icon;
          return (
            <article key={card.title} className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">{card.title}</h3>
                  <p className="mt-2 font-mono text-lg font-bold text-cyan-100">{card.price}</p>
                </div>
                <Icon className="h-5 w-5 shrink-0 text-cyan-200" aria-hidden="true" />
              </div>
              <span className={'mt-3 inline-flex rounded-full border px-2.5 py-1 text-[10px] ' + card.stateClass}>{card.state}</span>
              <p className="mt-3 text-xs leading-6 text-slate-400">{card.description}</p>
            </article>
          );
        })}
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Calculator className="mt-0.5 h-5 w-5 shrink-0 text-violet-200" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-white">{copy.marketplace}</h3>
            <p className="mt-1 text-xs leading-6 text-slate-400">{copy.marketplaceDescription}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-slate-300">
            {copy.effort}
            <input type="number" min={1} max={10000} step={1} value={effortUnits}
              onChange={(event) => setEffortUnits(Math.max(1, Math.min(10000, Math.floor(Number(event.target.value) || 1))))}
              className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white" />
          </label>
          <label className="text-xs text-slate-300">
            {copy.uniqueRenters}
            <input type="number" min={0} max={1000000} step={1} value={uniqueRenters}
              onChange={(event) => setUniqueRenters(Math.max(0, Math.min(1000000, Math.floor(Number(event.target.value) || 0))))}
              className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white" />
          </label>
          <label className="text-xs text-slate-300">
            {copy.sellerMarkup}
            <input type="number" min={0} max={STORED_MARKETPLACE_POLICY.sellerMarkupCapBps} step={25} value={sellerMarkupBps}
              onChange={(event) => setSellerMarkupBps(Math.max(0, Math.min(STORED_MARKETPLACE_POLICY.sellerMarkupCapBps, Math.floor(Number(event.target.value) || 0))))}
              className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white" />
          </label>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/[0.05] p-4">
            <p className="text-xs text-slate-400">{copy.reference}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-cyan-100">{format(quote.referencePricePfos)} PFO</p>
            <p className="mt-1 text-[10px] text-slate-500">{copy.base}: {format(quote.baseReferencePfos)} PFO</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <p className="text-xs text-slate-400">{copy.adjustment}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-violet-100">{format(quote.totalAdjustmentBps)} bps</p>
            <p className="mt-1 text-[10px] text-slate-500">{format(quote.demandPremiumBps)} bps demand + {format(quote.sellerMarkupBps)} bps seller</p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-6 text-slate-300">{copy.formula}</p>
        <p className="mt-2 rounded-xl border border-amber-300/20 bg-amber-300/[0.04] p-3 text-xs leading-6 text-amber-100">{copy.notPayable}</p>
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.035] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <LockKeyhole className="h-4 w-4 text-amber-200" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">{copy.draftCatalog}</h3>
          </div>
          <span className="mt-3 inline-flex rounded-full border border-amber-300/20 px-2.5 py-1 text-[10px] text-amber-100">{copy.awaiting}</span>
          <p className="mt-3 text-xs leading-6 text-slate-300">{copy.draftCatalogDescription}</p>
          <p className="mt-2 text-xs text-slate-400">{copy.workloadRange}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-white">{copy.aiServices}</h3>
          <p className="mt-3 text-xs leading-6 text-slate-400">{copy.aiDescription}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-white">{copy.community}</h3>
          <p className="mt-3 text-xs leading-6 text-slate-400">{copy.communityDescription}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-white">{copy.voice}</h3>
          <p className="mt-3 text-xs leading-6 text-slate-400">{copy.voiceDescription}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-white">{copy.adaptive}</h3>
          <span className="mt-2 inline-flex rounded-full border border-violet-300/20 px-2.5 py-1 text-[10px] text-violet-100">{copy.quoteOnly}</span>
          <p className="mt-3 text-xs leading-6 text-slate-400">{copy.adaptiveDescription}</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-cyan-200" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">{copy.networkFee}</h3>
          </div>
          <p className="mt-3 text-xs leading-6 text-slate-400">{copy.networkFeeDescription}</p>
        </article>
      </section>

      <p className="rounded-xl border border-white/10 bg-white/[0.025] p-4 text-xs leading-6 text-slate-400">{copy.approvalBoundary}</p>
    </div>
  );
}
