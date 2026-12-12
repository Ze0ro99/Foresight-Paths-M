'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, Bot, MapPinned, Wallet, X } from 'lucide-react';
import type { AppLocale } from '@/lib/types';

const STORAGE_KEY = 'foresight-release-notice-2.0.26';
const DISPLAY_MS = 72 * 60 * 60 * 1000;

const COPY: Record<AppLocale, {
  title: string; duration: string; intro: string; gift: string; map: string;
  agents: string; wallet: string; limits: string; caveat: string;
  command: string; marketplace: string; openWallet: string; dismiss: string;
}> = {
  ar: {
    title: 'إطلاق تحديث Foresight Paths 2.0.26',
    duration: 'إعلان لمدة 72 ساعة',
    intro: 'تحديث جديد للمرصد وبوابات المجتمع، مع تحسين وضوح مصادر البيانات وحدود التحليل.',
    gift: 'هدية اعتذار: أضفنا 3 أيام إلى اشتراك Premium لكل مشترك Pi مدفوع كان اشتراكه نشطًا وقت حملة التعويض.',
    map: 'الخريطة الاستخباراتية: بيانات آنية من المصادر المتصلة، ومخطط 4D محلي لعرض العلاقات الزمنية والتحليلية.',
    agents: 'الوكلاء: 8 نماذج أولية للمشتركين، حتى 100 تشغيل محاكاة للقراءة فقط في نافذة 24 ساعة، و50 ملف وكيل محفوظًا.',
    wallet: 'المحفظة: عرض سجل الاستحقاقات وإيصالات Pi ووحدات المحاسبة الداخلية الخاصة بحسابك.',
    limits: 'تشغيل الوكلاء يتطلب تسجيل الدخول عبر Pi وعضوية مؤهلة. المحاكاة لا تنفذ معاملات أو إجراءات خارجية.',
    caveat: 'تغطية الأخبار والأحداث قد تكون جزئية أو متأخرة. المخططات المستقبلية استكشافية وغير معايرة إحصائيًا، وليست تنبؤًا مؤكدًا أو توصية مالية أو إنذار طوارئ. أرصدة PFO/FPO محاسبية داخلية وليست Pi أو رموزًا قابلة للتحويل أو السحب حاليًا.',
    command: 'مركز القيادة', marketplace: 'سوق الوكلاء', openWallet: 'المحفظة', dismiss: 'إغلاق الإعلان',
  },
  en: {
    title: 'Foresight Paths 2.0.26 is live',
    duration: '72-hour announcement',
    intro: 'A new observatory and community-portal update, with clearer data-source status and analysis limits.',
    gift: 'Service-recovery gift: 3 days have been added to every paid Pi Premium subscription that was active during the recovery campaign.',
    map: 'Intelligence map: live observations from connected sources and a local 4D view of temporal and analytical relationships.',
    agents: 'Agents: 8 subscriber prototype agents, up to 100 read-only simulation runs per 24-hour account window, and 50 saved agent profiles.',
    wallet: 'Wallet: view your entitlement history, Pi subscription receipts and private internal accounting units.',
    limits: 'Agent runs require Pi sign-in and an eligible membership. Simulations do not submit transactions or take external actions.',
    caveat: 'News and event coverage can be partial or delayed. Forward-looking charts are exploratory and not statistically calibrated; they are not guaranteed predictions, financial advice or emergency alerts. PFO/FPO are internal accounting units, not Pi or currently transferable/withdrawable tokens.',
    command: 'Command Center', marketplace: 'Agent Marketplace', openWallet: 'Wallet', dismiss: 'Dismiss announcement',
  },
  fr: {
    title: 'Foresight Paths 2.0.26 est disponible',
    duration: 'Annonce pendant 72 heures',
    intro: 'Mise à jour de l’observatoire et des portails communautaires, avec un état des sources et des limites d’analyse plus clair.',
    gift: 'Geste de service : 3 jours ont été ajoutés à chaque abonnement Pi Premium payant qui était actif pendant la campagne de compensation.',
    map: 'Carte de renseignement : observations en direct des sources connectées et vue 4D locale des relations temporelles et analytiques.',
    agents: 'Agents : 8 prototypes pour les abonnés, jusqu’à 100 simulations en lecture seule par fenêtre de 24 heures et 50 profils enregistrés.',
    wallet: 'Portefeuille : consultez vos droits, reçus d’abonnement Pi et unités comptables internes privées.',
    limits: 'Les exécutions exigent une connexion Pi et un abonnement admissible. Les simulations ne soumettent aucune transaction et n’effectuent aucune action externe.',
    caveat: 'La couverture des actualités et événements peut être partielle ou différée. Les graphiques prospectifs sont exploratoires et non calibrés statistiquement ; ils ne constituent ni prédictions garanties, ni conseils financiers, ni alertes d’urgence. PFO/FPO sont des unités comptables internes, pas du Pi ni des jetons actuellement transférables ou retirables.',
    command: 'Centre de commande', marketplace: 'Marché des agents', openWallet: 'Portefeuille', dismiss: 'Fermer l’annonce',
  },
  id: {
    title: 'Foresight Paths 2.0.26 telah tersedia',
    duration: 'Pengumuman 72 jam',
    intro: 'Pembaruan observatorium dan portal komunitas dengan status sumber data serta batas analisis yang lebih jelas.',
    gift: 'Hadiah pemulihan layanan: 3 hari ditambahkan ke setiap langganan Pi Premium berbayar yang aktif selama kampanye pemulihan.',
    map: 'Peta intelijen: pengamatan langsung dari sumber terhubung dan tampilan 4D lokal untuk hubungan temporal dan analitis.',
    agents: 'Agen: 8 prototipe untuk pelanggan, hingga 100 simulasi hanya-baca per jendela akun 24 jam dan 50 profil agen tersimpan.',
    wallet: 'Dompet: lihat riwayat hak akses, tanda terima langganan Pi, dan unit akuntansi internal privat.',
    limits: 'Jalankan agen memerlukan masuk dengan Pi dan keanggotaan yang memenuhi syarat. Simulasi tidak mengirim transaksi atau melakukan tindakan eksternal.',
    caveat: 'Cakupan berita dan peristiwa dapat parsial atau terlambat. Grafik masa depan bersifat eksploratif dan belum dikalibrasi secara statistik; bukan prediksi terjamin, saran keuangan, atau peringatan darurat. PFO/FPO adalah unit akuntansi internal, bukan Pi atau token yang saat ini dapat ditransfer/ditarik.',
    command: 'Pusat Komando', marketplace: 'Pasar Agen', openWallet: 'Dompet', dismiss: 'Tutup pengumuman',
  },
  vi: {
    title: 'Foresight Paths 2.0.26 đã ra mắt',
    duration: 'Thông báo trong 72 giờ',
    intro: 'Cập nhật đài quan sát và cổng cộng đồng, làm rõ trạng thái nguồn dữ liệu và giới hạn phân tích.',
    gift: 'Quà tri ân do gián đoạn dịch vụ: thêm 3 ngày cho mỗi gói Pi Premium trả phí còn hiệu lực trong chiến dịch bù đắp.',
    map: 'Bản đồ tình báo: quan sát trực tiếp từ các nguồn đã kết nối và chế độ xem 4D cục bộ về quan hệ thời gian và phân tích.',
    agents: 'Tác nhân: 8 nguyên mẫu dành cho thuê bao, tối đa 100 lượt mô phỏng chỉ đọc trong cửa sổ tài khoản 24 giờ và 50 hồ sơ đã lưu.',
    wallet: 'Ví: xem lịch sử quyền lợi, biên nhận đăng ký Pi và đơn vị kế toán nội bộ riêng tư.',
    limits: 'Chạy tác nhân cần đăng nhập Pi và tư cách thành viên hợp lệ. Mô phỏng không gửi giao dịch hoặc thực hiện hành động bên ngoài.',
    caveat: 'Phạm vi tin tức và sự kiện có thể chưa đầy đủ hoặc bị trễ. Biểu đồ tương lai mang tính khám phá và chưa được hiệu chuẩn thống kê; không phải dự báo chắc chắn, tư vấn tài chính hay cảnh báo khẩn cấp. PFO/FPO là đơn vị kế toán nội bộ, không phải Pi hoặc token hiện có thể chuyển/rút.',
    command: 'Trung tâm chỉ huy', marketplace: 'Chợ tác nhân', openWallet: 'Ví', dismiss: 'Đóng thông báo',
  },
};

export default function ReleaseNotice72h({ locale }: { locale: AppLocale }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let hideTimer: number | undefined;
    try {
      const now = Date.now();
      const dismissed = window.localStorage.getItem(STORAGE_KEY + ':dismissed');
      const firstSeenRaw = window.localStorage.getItem(STORAGE_KEY + ':firstSeen');
      const firstSeen = Number(firstSeenRaw);
      const startedAt = Number.isFinite(firstSeen) && firstSeen > 0 ? firstSeen : now;
      if (!firstSeenRaw || !Number.isFinite(firstSeen) || firstSeen <= 0) {
        window.localStorage.setItem(STORAGE_KEY + ':firstSeen', String(now));
      }
      const remainingMs = Math.max(0, DISPLAY_MS - (now - startedAt));
      if (dismissed === 'true' || remainingMs === 0) {
        hideTimer = window.setTimeout(() => setVisible(false), 0);
      } else {
        hideTimer = window.setTimeout(() => setVisible(false), remainingMs);
      }
    } catch {
      // Keep the announcement visible when browser storage is unavailable.
    }
    return () => {
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;
  const ar = locale === 'ar';
  const copy = COPY[locale] ?? COPY.en;

  return (
    <aside
      role="status"
      aria-live="polite"
      dir={ar ? 'rtl' : 'ltr'}
      className="mx-3 mt-3 rounded-2xl border border-cyan-300/25 bg-gradient-to-r from-cyan-950/60 via-slate-950 to-violet-950/50 p-4 shadow-lg sm:mx-6"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-xl bg-cyan-300/10 p-2 text-cyan-200"><Activity size={20} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white">{copy.title}</h2>
            <span className="rounded-full border border-cyan-300/30 px-2 py-0.5 text-[10px] text-cyan-200">{copy.duration}</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-200">{copy.intro}</p>
          <p className="mt-2 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-3 text-xs font-semibold leading-relaxed text-emerald-100">{copy.gift}</p>
          <div className="mt-3 grid gap-2 text-xs leading-relaxed text-slate-100 md:grid-cols-3">
            <div className="flex items-start gap-2"><MapPinned size={15} className="mt-0.5 shrink-0 text-cyan-200" /><span>{copy.map}</span></div>
            <div className="flex items-start gap-2"><Bot size={15} className="mt-0.5 shrink-0 text-cyan-200" /><span>{copy.agents}</span></div>
            <div className="flex items-start gap-2"><Wallet size={15} className="mt-0.5 shrink-0 text-cyan-200" /><span>{copy.wallet}</span></div>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-300">{copy.limits}</p>
          <nav aria-label={copy.title} className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
            <Link href="/portals/command-center" className="rounded-lg border border-cyan-200/25 px-3 py-2 text-cyan-100 hover:bg-cyan-200/10">{copy.command}</Link>
            <Link href="/portals/agent-marketplace" className="rounded-lg border border-cyan-200/25 px-3 py-2 text-cyan-100 hover:bg-cyan-200/10">{copy.marketplace}</Link>
            <Link href="/portals/wallet" className="rounded-lg border border-cyan-200/25 px-3 py-2 text-cyan-100 hover:bg-cyan-200/10">{copy.openWallet}</Link>
          </nav>
          <p className="mt-3 text-[10px] leading-relaxed text-slate-400">{copy.caveat}</p>
        </div>
        <button type="button" aria-label={copy.dismiss} onClick={() => { try { window.localStorage.setItem(STORAGE_KEY + ':dismissed', 'true'); } catch {} setVisible(false); }} className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"><X size={18} /></button>
      </div>
    </aside>
  );
}
