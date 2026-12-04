'use client';

import { useState } from 'react';
import { Fingerprint, LockKeyhole, ShieldCheck } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import type { CreatorAsset, CreatorAssetPermissionScope, OwnedAgent } from './creator-rights-types';

type Props = {
  locale: AppLocale;
  token: string;
  agents: OwnedAgent[];
  assets: CreatorAsset[];
  registryAvailable: boolean;
  registryChecked: boolean;
  busy: string;
  onRegister: (agentId: string) => Promise<void>;
  onPermissionChange: (assetId: string, scope: CreatorAssetPermissionScope, granted: boolean) => Promise<void>;
};

const COPY: Record<AppLocale, {
  title: string;
  description: string;
  selectAgent: string;
  attest: string;
  register: string;
  registered: string;
  noAssets: string;
  noAgents: string;
  fingerprint: string;
  attested: string;
  scopes: Record<CreatorAssetPermissionScope, string>;
  grant: string;
  revoke: string;
  granted: string;
  notGranted: string;
  pending: string;
  success: string;
  error: string;
  disclaimer: string;
  registryUnavailable: string;
}> = {
  en: {
    title: 'Creator ownership & permissions',
    description: 'Record your ownership declaration for a saved agent and view its SHA-256 snapshot fingerprint.',
    selectAgent: 'Saved agent',
    attest: 'I confirm I created this agent or have authority to register it on behalf of its rights holder.',
    register: 'Record ownership declaration',
    registered: 'Ownership declaration recorded.',
    noAssets: 'No ownership declarations have been recorded yet.',
    noAgents: 'Create and save an agent before registering its ownership.',
    fingerprint: 'Snapshot fingerprint',
    attested: 'Declared',
    scopes: {
      platform_improvement: 'Allow the Foresight Paths team to use this work for platform improvements',
      ai_training: 'Allow this work to be used for AI model training',
      third_party_rental: 'Allow third-party rental access under a separate reviewed licence',
      commercial_derivative: 'Allow commercial adaptations or derivative works',
    },
    grant: 'Grant permission',
    revoke: 'Revoke permission',
    granted: 'Granted',
    notGranted: 'Not granted',
    pending: 'Saving…',
    success: 'Permission record updated.',
    error: 'The rights record could not be updated.',
    disclaimer: 'These are explicit, revocable consent records only. They do not transfer copyright or source code, publish private missions, trigger AI training, enable rentals, or authorize payments. No platform or third-party use is activated in this release. A fingerprint and owner declaration are not independent legal proof of authorship.',
    registryUnavailable: 'Ownership controls are currently unavailable; check the private registry migration and backend connectivity. The existing marketplace remains available.',
  },
  ar: {
    title: 'ملكية المبدع وأذونات الاستخدام',
    description: 'وثّق إقرار ملكيتك لوكيل محفوظ واعرض بصمة SHA-256 لنسخة بياناته.',
    selectAgent: 'الوكيل المحفوظ',
    attest: 'أؤكد أنني أنشأت هذا الوكيل أو أملك صلاحية تسجيله نيابةً عن صاحب الحقوق.',
    register: 'تسجيل إقرار الملكية',
    registered: 'تم تسجيل إقرار الملكية.',
    noAssets: 'لم يتم تسجيل أي إقرارات ملكية بعد.',
    noAgents: 'أنشئ وكيلاً واحفظه قبل تسجيل ملكيته.',
    fingerprint: 'بصمة النسخة',
    attested: 'مُقرّ بها',
    scopes: {
      platform_improvement: 'السماح لفريق Foresight Paths باستخدام هذا العمل لتحسين المنصة',
      ai_training: 'السماح باستخدام هذا العمل في تدريب نماذج الذكاء الاصطناعي',
      third_party_rental: 'السماح بتأجير الوصول للغير وفق ترخيص مستقل خاضع للمراجعة',
      commercial_derivative: 'السماح بإنتاج تعديلات أو أعمال مشتقة لأغراض تجارية',
    },
    grant: 'منح الإذن',
    revoke: 'سحب الإذن',
    granted: 'ممنوح',
    notGranted: 'غير ممنوح',
    pending: 'جارٍ الحفظ…',
    success: 'تم تحديث سجل الإذن.',
    error: 'تعذّر تحديث سجل الحقوق.',
    disclaimer: 'هذه سجلات موافقة صريحة قابلة للسحب فقط. لا تنقل حقوق النشر أو الشيفرة، ولا تنشر المهام الخاصة، ولا تبدأ تدريباً للذكاء الاصطناعي أو تأجيراً أو دفعاً. لا يتم تفعيل أي استخدام للمنصة أو للغير في هذا الإصدار. البصمة وإقرار المالك لا يشكلان إثباتاً قانونياً مستقلاً للتأليف.',
    registryUnavailable: 'أدوات توثيق الملكية غير متاحة حاليًا؛ تحقّق من ترحيل سجل الحقوق واتصال الخدمة الخلفية. يظل سوق المبدعين الحالي متاحًا.',
  },
  fr: {
    title: 'Propriété du créateur et autorisations',
    description: 'Enregistrez votre déclaration de propriété pour un agent sauvegardé et consultez son empreinte SHA-256.',
    selectAgent: 'Agent enregistré',
    attest: 'Je confirme avoir créé cet agent ou être autorisé à l’enregistrer pour le titulaire des droits.',
    register: 'Enregistrer la déclaration',
    registered: 'Déclaration de propriété enregistrée.',
    noAssets: 'Aucune déclaration de propriété enregistrée.',
    noAgents: 'Créez et enregistrez un agent avant de déclarer sa propriété.',
    fingerprint: 'Empreinte de la version',
    attested: 'Déclarée',
    scopes: {
      platform_improvement: 'Autoriser l’équipe Foresight Paths à utiliser ce travail pour améliorer la plateforme',
      ai_training: 'Autoriser l’utilisation de ce travail pour entraîner des modèles IA',
      third_party_rental: 'Autoriser une location par des tiers sous une licence distincte examinée',
      commercial_derivative: 'Autoriser des adaptations ou œuvres dérivées commerciales',
    },
    grant: 'Accorder',
    revoke: 'Révoquer',
    granted: 'Accordée',
    notGranted: 'Non accordée',
    pending: 'Enregistrement…',
    success: 'Autorisation mise à jour.',
    error: 'Impossible de mettre à jour les droits.',
    disclaimer: 'Ces enregistrements constituent uniquement des consentements explicites et révocables. Ils ne transfèrent ni droit d’auteur ni code source, ne publient pas les missions privées et ne déclenchent ni entraînement IA, ni location, ni paiement. Aucun usage par la plateforme ou un tiers n’est activé dans cette version. Une empreinte et une déclaration ne constituent pas une preuve juridique indépendante de paternité.',
    registryUnavailable: 'Les contrôles de propriété sont actuellement indisponibles ; vérifiez la migration du registre privé et la connectivité du service. Le marché existant reste accessible.',
  },
  id: {
    title: 'Kepemilikan kreator & izin',
    description: 'Catat pernyataan kepemilikan untuk agen tersimpan dan lihat sidik jari snapshot SHA-256.',
    selectAgent: 'Agen tersimpan',
    attest: 'Saya mengonfirmasi bahwa saya membuat agen ini atau berwenang mendaftarkannya atas nama pemegang hak.',
    register: 'Catat pernyataan kepemilikan',
    registered: 'Pernyataan kepemilikan tercatat.',
    noAssets: 'Belum ada pernyataan kepemilikan yang tercatat.',
    noAgents: 'Buat dan simpan agen sebelum mendaftarkan kepemilikannya.',
    fingerprint: 'Sidik jari snapshot',
    attested: 'Dinyatakan',
    scopes: {
      platform_improvement: 'Izinkan tim Foresight Paths menggunakan karya ini untuk peningkatan platform',
      ai_training: 'Izinkan karya ini digunakan untuk pelatihan model AI',
      third_party_rental: 'Izinkan akses sewa pihak ketiga berdasarkan lisensi terpisah yang ditinjau',
      commercial_derivative: 'Izinkan adaptasi komersial atau karya turunan',
    },
    grant: 'Berikan izin',
    revoke: 'Cabut izin',
    granted: 'Diizinkan',
    notGranted: 'Belum diizinkan',
    pending: 'Menyimpan…',
    success: 'Catatan izin diperbarui.',
    error: 'Catatan hak tidak dapat diperbarui.',
    disclaimer: 'Ini hanya catatan persetujuan eksplisit yang dapat dicabut. Catatan ini tidak memindahkan hak cipta atau kode sumber, tidak memublikasikan misi privat, dan tidak memulai pelatihan AI, penyewaan, atau pembayaran. Tidak ada penggunaan platform atau pihak ketiga yang diaktifkan dalam rilis ini. Sidik jari dan pernyataan pemilik bukan bukti hukum independen atas kepengarangan.',
    registryUnavailable: 'Kontrol kepemilikan saat ini tidak tersedia; periksa migrasi registri privat dan konektivitas backend. Marketplace yang ada tetap tersedia.',
  },
  vi: {
    title: 'Quyền sở hữu của nhà sáng tạo',
    description: 'Ghi nhận tuyên bố sở hữu cho tác nhân đã lưu và xem dấu vân tay SHA-256 của bản chụp.',
    selectAgent: 'Tác nhân đã lưu',
    attest: 'Tôi xác nhận mình đã tạo tác nhân này hoặc được chủ sở hữu quyền cho phép đăng ký.',
    register: 'Ghi nhận tuyên bố sở hữu',
    registered: 'Đã ghi nhận tuyên bố sở hữu.',
    noAssets: 'Chưa có tuyên bố sở hữu nào được ghi nhận.',
    noAgents: 'Hãy tạo và lưu tác nhân trước khi đăng ký quyền sở hữu.',
    fingerprint: 'Dấu vân tay bản chụp',
    attested: 'Đã khai báo',
    scopes: {
      platform_improvement: 'Cho phép nhóm Foresight Paths sử dụng tác phẩm này để cải thiện nền tảng',
      ai_training: 'Cho phép sử dụng tác phẩm này để huấn luyện mô hình AI',
      third_party_rental: 'Cho phép bên thứ ba thuê quyền truy cập theo giấy phép riêng đã được xem xét',
      commercial_derivative: 'Cho phép tạo bản điều chỉnh hoặc tác phẩm phái sinh thương mại',
    },
    grant: 'Cấp quyền',
    revoke: 'Thu hồi quyền',
    granted: 'Đã cấp',
    notGranted: 'Chưa cấp',
    pending: 'Đang lưu…',
    success: 'Đã cập nhật bản ghi quyền.',
    error: 'Không thể cập nhật bản ghi quyền.',
    disclaimer: 'Đây chỉ là các bản ghi đồng ý rõ ràng và có thể thu hồi. Chúng không chuyển nhượng bản quyền hoặc mã nguồn, không công khai nhiệm vụ riêng tư và không kích hoạt huấn luyện AI, cho thuê hoặc thanh toán. Phiên bản này chưa kích hoạt bất kỳ việc sử dụng nào của nền tảng hoặc bên thứ ba. Dấu vân tay và tuyên bố của chủ sở hữu không phải bằng chứng pháp lý độc lập về quyền tác giả.',
    registryUnavailable: 'Các chức năng quyền sở hữu hiện chưa khả dụng; hãy kiểm tra migration của sổ đăng ký riêng tư và kết nối backend. Marketplace hiện tại vẫn hoạt động.',
  },
};

const SCOPES: CreatorAssetPermissionScope[] = [
  'platform_improvement',
  'ai_training',
  'third_party_rental',
  'commercial_derivative',
];

export default function CreatorRightsPanel({ locale, token, agents, assets, registryAvailable, registryChecked, busy, onRegister, onPermissionChange }: Props) {
  const copy = COPY[locale] ?? COPY.en;
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');

  const activeAgentId = agents.some((agent) => agent.id === selectedAgentId)
    ? selectedAgentId
    : agents[0]?.id ?? '';

  async function register() {
    if (!token || !activeAgentId || !confirmed || busy) return;
    setFeedback('');
    try {
      await onRegister(activeAgentId);
      setConfirmed(false);
      setFeedback(copy.registered);
    } catch {
      setFeedback(copy.error);
    }
  }

  async function updatePermission(assetId: string, scope: CreatorAssetPermissionScope, granted: boolean) {
    if (!token || busy) return;
    setFeedback('');
    try {
      await onPermissionChange(assetId, scope, granted);
      setFeedback(copy.success);
    } catch {
      setFeedback(copy.error);
    }
  }

  return (
    <section aria-labelledby="creator-rights-title" className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.025] p-4">
      <div className="mb-3 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-emerald-200" aria-hidden="true" />
        <h3 id="creator-rights-title" className="text-sm font-bold text-white">{copy.title}</h3>
      </div>
      <p className="mb-3 text-[11px] leading-5 text-slate-400">{copy.description}</p>
      {registryChecked && !registryAvailable && <p role="status" className="mb-3 rounded-lg border border-amber-300/20 bg-amber-300/[0.05] p-3 text-xs leading-5 text-amber-100">{copy.registryUnavailable}</p>}

      {agents.length > 0 ? (
        <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-3">
          <label className="block text-[11px] text-slate-300">
            {copy.selectAgent}
            <select value={activeAgentId} onChange={(event) => { setSelectedAgentId(event.target.value); setConfirmed(false); }} disabled={!token || !registryAvailable || Boolean(busy)} className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white">
              {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} · {agent.template_key}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2 text-[11px] leading-5 text-slate-300">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={!token || !registryAvailable || Boolean(busy)} className="mt-0.5 accent-emerald-400" />
            <span>{copy.attest}</span>
          </label>
          <button type="button" onClick={() => void register()} disabled={!token || !registryAvailable || !activeAgentId || !confirmed || Boolean(busy)} className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">
            {busy.startsWith('creator:') ? copy.pending : copy.register}
          </button>
        </div>
      ) : (
        <p className="rounded-lg border border-white/10 p-3 text-xs text-slate-400">{copy.noAgents}</p>
      )}

      <div className="mt-3 space-y-3">
        {assets.map((asset) => (
          <article key={asset.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white">{asset.agentName}</p>
                <p className="mt-1 text-[10px] text-emerald-200/80">{copy.attested} · {new Date(asset.attestedAt).toLocaleString(locale)}</p>
              </div>
              <span className="rounded-full border border-emerald-300/20 px-2 py-1 text-[10px] text-emerald-100">{asset.status}</span>
            </div>
            <div className="mt-2 break-all rounded-md bg-black/30 p-2 text-[10px] text-slate-400">
              <Fingerprint className="mr-1 inline h-3 w-3" aria-hidden="true" />{copy.fingerprint}: {asset.fingerprintSha256}
            </div>
            <div className="mt-3 space-y-2">
              {SCOPES.map((scope) => {
                const granted = asset.permissions.some((permission) => permission.scope === scope && permission.status === 'granted');
                return (
                  <div key={scope} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2">
                    <div className="min-w-0 flex-1 text-[11px] leading-5 text-slate-300">{copy.scopes[scope]}</div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={granted ? 'text-[10px] text-emerald-200' : 'text-[10px] text-slate-500'}>{granted ? copy.granted : copy.notGranted}</span>
                      <button type="button" onClick={() => void updatePermission(asset.id, scope, !granted)} disabled={!token || !registryAvailable || Boolean(busy) || asset.status !== 'declared'} className={granted ? 'rounded-md border border-rose-300/20 px-2 py-1 text-[10px] text-rose-100 disabled:opacity-40' : 'rounded-md border border-emerald-300/20 px-2 py-1 text-[10px] text-emerald-100 disabled:opacity-40'}>
                        {granted ? copy.revoke : copy.grant}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </article>
        ))}
        {assets.length === 0 && <p className="text-xs text-slate-500">{copy.noAssets}</p>}
      </div>

      <p className="mt-3 flex items-start gap-2 text-[10px] leading-5 text-amber-100/75"><LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{copy.disclaimer}</p>
      {feedback && <p role="status" className="mt-2 text-[11px] text-emerald-100/80">{feedback}</p>}
    </section>
  );
}
