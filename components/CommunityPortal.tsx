'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import { usePiSession } from '@/components/auth/PiSessionProvider';
import { createPiSupabaseBrowserClient } from '@/lib/supabase/pi-client';
import VoiceRoomPanel from '@/components/community/VoiceRoomPanel';
import {
  CHAT_MAX_MESSAGE_LENGTH,
  createChatRateLimiter,
  validateChatBody,
} from '@/lib/community/chat-core.mjs';
import type { AppLocale } from '@/lib/types';
import { useVisibilityPolling } from '@/lib/use-visibility-polling';
import { settleSections } from '@/lib/section-load.mjs';

type Room = {
  id: string;
  slug: string;
  title: string;
  description: string;
  visibility: 'public' | 'private';
  status: 'open' | 'locked' | 'archived';
  created_at: string;
};

type CommunityMessage = {
  id: string;
  room_id: string;
  author_id: string;
  author_username?: string | null;
  original_body: string;
  original_locale: string;
  translation_consent: boolean;
  moderation_status: 'visible' | 'hidden' | 'removed';
  created_at: string;
};

type Copy = {
  signIn: string;
  checking: string;
  bridgeUnavailable: string;
  bridgeHelp: string;
  rooms: string;
  noRooms: string;
  reload: string;
  join: string;
  joined: string;
  open: string;
  locked: string;
  messages: string;
  chooseRoom: string;
  noMessages: string;
  compose: string;
  send: string;
  sending: string;
  sendPlaceholder: string;
  report: string;
  reportReason: string;
  reportDone: string;
  reportFailed: string;
  realtimeOn: string;
  realtimeOff: string;
  refreshing: string;
  loadError: string;
  sendError: string;
  joinError: string;
  roomMember: string;
  language: string;
  privacy: string;
  privacyBody: string;
  moderation: string;
  deleteOwn: string;
  rateLimited: string;
  tooLong: string;
  tooManyLinks: string;
  moderatorQueue: string;
  hideMessage: string;
  resolveReport: string;
  dismissReport: string;
  noReports: string;
};

const COPY: Partial<Record<AppLocale, Copy>> = {
  en: {
    signIn: 'Sign in with Pi to enter Community',
    checking: 'Verifying your Pi identity and Community access…',
    bridgeUnavailable: 'Community sign-in is not configured yet.',
    bridgeHelp: 'Your Pi sign-in is verified, but the trusted link between Pi and community rooms is not ready yet. Rooms stay closed until that link is switched on — no messages can be sent before then.',
    rooms: 'Public rooms',
    noRooms: 'There are no public rooms available yet.',
    reload: 'Refresh',
    join: 'Join room',
    joined: 'Joined',
    open: 'Open',
    locked: 'Read only',
    messages: 'Messages',
    chooseRoom: 'Choose a room to view its discussion.',
    noMessages: 'No visible messages yet. Start the discussion.',
    compose: 'Write a message',
    send: 'Send',
    sending: 'Sending…',
    sendPlaceholder: 'Write a respectful, source-aware message…',
    report: 'Report',
    reportReason: 'Report reason',
    reportDone: 'Report submitted to the moderation queue.',
    reportFailed: 'Could not submit this report.',
    realtimeOn: 'Live updates connected',
    realtimeOff: 'Live updates unavailable. Use Refresh to check for new messages.',
    refreshing: 'Refreshing…',
    loadError: 'Community data could not be loaded.',
    sendError: 'Message could not be sent. Check room membership and try again.',
    joinError: 'Could not join this room.',
    roomMember: 'Room member',
    language: 'Original language',
    privacy: 'Community safety',
    privacyBody: 'Messages are stored in their original language. Translation is off unless a member explicitly consents. Private rooms and reports are protected by room-level access policies.',
    moderation: 'Reports are visible only to their reporter and trusted moderators.',
    deleteOwn: 'Delete my message',
    rateLimited: 'You are sending too fast. Wait a few seconds and try again.',
    tooLong: 'Message is too long (2,000 characters maximum).',
    tooManyLinks: 'Too many links in one message (3 maximum).',
    moderatorQueue: 'Moderation queue',
    hideMessage: 'Hide message',
    resolveReport: 'Resolve',
    dismissReport: 'Dismiss',
    noReports: 'No open reports.',
  },
  ar: {
    signIn: 'سجّل الدخول عبر Pi لدخول المجتمع',
    checking: 'جارٍ التحقق من هوية Pi وصلاحية المجتمع…',
    bridgeUnavailable: 'تسجيل دخول المجتمع غير مهيأ بعد.',
    bridgeHelp: 'تم التحقق من تسجيل دخولك بـPi، لكن الرابط الموثوق بين Pi وغرف المجتمع غير جاهز بعد. تبقى الغرف مغلقة حتى تفعيل هذا الرابط — ولا يمكن إرسال رسائل قبل ذلك.',
    rooms: 'الغرف العامة',
    noRooms: 'لا توجد غرف عامة متاحة حتى الآن.',
    reload: 'تحديث',
    join: 'انضم إلى الغرفة',
    joined: 'مشترك',
    open: 'مفتوحة',
    locked: 'للقراءة فقط',
    messages: 'الرسائل',
    chooseRoom: 'اختر غرفة لعرض النقاش.',
    noMessages: 'لا توجد رسائل ظاهرة بعد. ابدأ النقاش.',
    compose: 'اكتب رسالة',
    send: 'إرسال',
    sending: 'جارٍ الإرسال…',
    sendPlaceholder: 'اكتب رسالة محترمة ومدعومة بالمصادر…',
    report: 'إبلاغ',
    reportReason: 'سبب الإبلاغ',
    reportDone: 'تم إرسال البلاغ إلى قائمة الإشراف.',
    reportFailed: 'تعذر إرسال البلاغ.',
    realtimeOn: 'التحديثات المباشرة متصلة',
    realtimeOff: 'التحديثات المباشرة غير متاحة. استخدم تحديث للتحقق من الرسائل الجديدة.',
    refreshing: 'جارٍ التحديث…',
    loadError: 'تعذر تحميل بيانات المجتمع.',
    sendError: 'تعذر إرسال الرسالة. تحقق من عضويتك في الغرفة وحاول مجدداً.',
    joinError: 'تعذر الانضمام إلى هذه الغرفة.',
    roomMember: 'عضو الغرفة',
    language: 'اللغة الأصلية',
    privacy: 'سلامة المجتمع',
    privacyBody: 'تُحفظ الرسائل بلغتها الأصلية. الترجمة متوقفة ما لم يوافق العضو صراحةً. تخضع الغرف الخاصة والبلاغات لسياسات وصول على مستوى الغرفة.',
    moderation: 'لا يطّلع على البلاغات إلا مقدم البلاغ والمشرفون الموثوقون.',
    deleteOwn: 'احذف رسالتي',
    rateLimited: 'أنت ترسل بسرعة كبيرة. انتظر بضع ثوانٍ وحاول مجدداً.',
    tooLong: 'الرسالة طويلة جداً (الحد الأقصى 2000 حرف).',
    tooManyLinks: 'روابط كثيرة في رسالة واحدة (الحد الأقصى 3).',
    moderatorQueue: 'قائمة الإشراف',
    hideMessage: 'إخفاء الرسالة',
    resolveReport: 'تمت المعالجة',
    dismissReport: 'تجاهل',
    noReports: 'لا توجد بلاغات مفتوحة.',
  },
  fr: {
    signIn: 'Connectez-vous avec Pi pour accéder à la communauté',
    checking: 'Vérification de votre identité Pi et de l’accès…',
    bridgeUnavailable: 'La connexion communautaire n’est pas encore configurée.',
    bridgeHelp: 'Votre connexion Pi est vérifiée, mais le lien de confiance vers les salons n’est pas encore prêt. Les salons restent fermés.',
    rooms: 'Salons publics',
    noRooms: 'Aucun salon public disponible pour le moment.',
    reload: 'Actualiser',
    join: 'Rejoindre',
    joined: 'Membre',
    open: 'Ouvert',
    locked: 'Lecture seule',
    messages: 'Messages',
    chooseRoom: 'Choisissez un salon pour voir la discussion.',
    noMessages: 'Aucun message visible. Lancez la discussion.',
    compose: 'Écrire un message',
    send: 'Envoyer',
    sending: 'Envoi…',
    sendPlaceholder: 'Écrivez un message respectueux et sourcé…',
    report: 'Signaler',
    reportReason: 'Motif du signalement',
    reportDone: 'Signalement envoyé à la modération.',
    reportFailed: 'Impossible d’envoyer ce signalement.',
    realtimeOn: 'Mises à jour en direct connectées',
    realtimeOff: 'Mises à jour en direct indisponibles. Actualisez pour vérifier.',
    refreshing: 'Actualisation…',
    loadError: 'Impossible de charger la communauté.',
    sendError: 'Message non envoyé. Vérifiez votre adhésion au salon.',
    joinError: 'Impossible de rejoindre ce salon.',
    roomMember: 'Membre du salon',
    language: 'Langue originale',
    privacy: 'Sécurité communautaire',
    privacyBody: 'Les messages sont conservés dans leur langue d’origine. La traduction est désactivée sans consentement explicite.',
    moderation: 'Les signalements sont visibles uniquement par leur auteur et les modérateurs de confiance.',
    deleteOwn: 'Supprimer mon message',
    rateLimited: 'Envoi trop rapide. Attendez quelques secondes.',
    tooLong: 'Message trop long (2 000 caractères maximum).',
    tooManyLinks: 'Trop de liens dans un message (3 maximum).',
    moderatorQueue: 'File de modération',
    hideMessage: 'Masquer le message',
    resolveReport: 'Résoudre',
    dismissReport: 'Ignorer',
    noReports: 'Aucun signalement ouvert.',
  },
  id: {
    signIn: 'Masuk dengan Pi untuk membuka Komunitas',
    checking: 'Memverifikasi identitas Pi dan akses komunitas…',
    bridgeUnavailable: 'Login komunitas belum dikonfigurasi.',
    bridgeHelp: 'Masuk Pi Anda terverifikasi, tetapi tautan tepercaya ke ruang komunitas belum siap. Ruang tetap tertutup.',
    rooms: 'Ruang publik',
    noRooms: 'Belum ada ruang publik.',
    reload: 'Muat ulang',
    join: 'Gabung ruang',
    joined: 'Anggota',
    open: 'Terbuka',
    locked: 'Hanya baca',
    messages: 'Pesan',
    chooseRoom: 'Pilih ruang untuk melihat diskusi.',
    noMessages: 'Belum ada pesan yang terlihat.',
    compose: 'Tulis pesan',
    send: 'Kirim',
    sending: 'Mengirim…',
    sendPlaceholder: 'Tulis pesan yang sopan dan berbasis sumber…',
    report: 'Laporkan',
    reportReason: 'Alasan laporan',
    reportDone: 'Laporan dikirim ke antrean moderasi.',
    reportFailed: 'Laporan tidak dapat dikirim.',
    realtimeOn: 'Pembaruan langsung terhubung',
    realtimeOff: 'Pembaruan langsung tidak tersedia. Gunakan Muat ulang.',
    refreshing: 'Memuat ulang…',
    loadError: 'Data komunitas tidak dapat dimuat.',
    sendError: 'Pesan gagal dikirim. Periksa keanggotaan ruang.',
    joinError: 'Tidak dapat bergabung ke ruang ini.',
    roomMember: 'Anggota ruang',
    language: 'Bahasa asli',
    privacy: 'Keamanan komunitas',
    privacyBody: 'Pesan disimpan dalam bahasa aslinya. Terjemahan nonaktif kecuali anggota memberi persetujuan.',
    moderation: 'Laporan hanya terlihat oleh pelapor dan moderator tepercaya.',
    deleteOwn: 'Hapus pesan saya',
    rateLimited: 'Terlalu cepat mengirim. Tunggu beberapa detik.',
    tooLong: 'Pesan terlalu panjang (maksimum 2.000 karakter).',
    tooManyLinks: 'Terlalu banyak tautan dalam satu pesan (maksimum 3).',
    moderatorQueue: 'Antrean moderasi',
    hideMessage: 'Sembunyikan pesan',
    resolveReport: 'Selesaikan',
    dismissReport: 'Abaikan',
    noReports: 'Tidak ada laporan terbuka.',
  },
  vi: {
    signIn: 'Đăng nhập bằng Pi để vào Cộng đồng',
    checking: 'Đang xác minh danh tính Pi và quyền truy cập…',
    bridgeUnavailable: 'Đăng nhập cộng đồng chưa được cấu hình.',
    bridgeHelp: 'Đăng nhập Pi của bạn đã xác minh, nhưng liên kết đáng tin cậy tới phòng cộng đồng chưa sẵn sàng. Phòng vẫn đóng.',
    rooms: 'Phòng công khai',
    noRooms: 'Chưa có phòng công khai.',
    reload: 'Làm mới',
    join: 'Tham gia phòng',
    joined: 'Thành viên',
    open: 'Mở',
    locked: 'Chỉ đọc',
    messages: 'Tin nhắn',
    chooseRoom: 'Chọn một phòng để xem thảo luận.',
    noMessages: 'Chưa có tin nhắn hiển thị.',
    compose: 'Viết tin nhắn',
    send: 'Gửi',
    sending: 'Đang gửi…',
    sendPlaceholder: 'Viết tin nhắn tôn trọng và có nguồn…',
    report: 'Báo cáo',
    reportReason: 'Lý do báo cáo',
    reportDone: 'Đã gửi báo cáo đến hàng đợi kiểm duyệt.',
    reportFailed: 'Không thể gửi báo cáo.',
    realtimeOn: 'Đã kết nối cập nhật trực tiếp',
    realtimeOff: 'Cập nhật trực tiếp không khả dụng. Hãy làm mới để kiểm tra.',
    refreshing: 'Đang làm mới…',
    loadError: 'Không thể tải dữ liệu cộng đồng.',
    sendError: 'Không thể gửi tin nhắn. Hãy kiểm tra tư cách thành viên.',
    joinError: 'Không thể tham gia phòng này.',
    roomMember: 'Thành viên phòng',
    language: 'Ngôn ngữ gốc',
    privacy: 'An toàn cộng đồng',
    privacyBody: 'Tin nhắn được lưu bằng ngôn ngữ gốc. Dịch thuật tắt trừ khi thành viên đồng ý rõ ràng.',
    moderation: 'Báo cáo chỉ hiển thị với người gửi và kiểm duyệt viên đáng tin cậy.',
    deleteOwn: 'Xóa tin nhắn của tôi',
    rateLimited: 'Bạn gửi quá nhanh. Hãy đợi vài giây.',
    tooLong: 'Tin nhắn quá dài (tối đa 2.000 ký tự).',
    tooManyLinks: 'Quá nhiều liên kết trong một tin nhắn (tối đa 3).',
    moderatorQueue: 'Hàng đợi kiểm duyệt',
    hideMessage: 'Ẩn tin nhắn',
    resolveReport: 'Đã xử lý',
    dismissReport: 'Bỏ qua',
    noReports: 'Không có báo cáo đang mở.',
  },
};

const REPORT_REASONS = [
  'spam',
  'harassment',
  'hate',
  'sexual_content',
  'violence',
  'fraud',
  'other',
] as const;

type ReportReason = typeof REPORT_REASONS[number];

function isMessageId(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export default function CommunityPortal({ locale }: { locale: AppLocale }) {
  const copy = COPY[locale] ?? COPY.en!;
  const { status, user, signIn } = usePiSession();
  const piUid = user?.uid ?? null;
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [bridgeFailed, setBridgeFailed] = useState(false);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [joinedRoomIds, setJoinedRoomIds] = useState<string[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [reportReason, setReportReason] = useState<ReportReason>('other');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [realtimeRoomId, setRealtimeRoomId] = useState<string | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const rateLimiterRef = useRef(createChatRateLimiter());
  const [isModerator, setIsModerator] = useState(false);
  const [openReports, setOpenReports] = useState<Array<{
    id: string; message_id: string; reason: string; status: string; created_at: string;
  }>>([]);
  const rtl = locale === 'ar' || locale === 'fa' || locale === 'ur';

  const refreshRooms = useCallback(async (supabase: SupabaseClient) => {
    setRoomsLoading(true);
    setError('');
    try {
      // Rooms and memberships load independently: a membership query
      // failure must not hide rooms that loaded fine (and vice versa).
      // A failed section keeps its last known state; the partial-load
      // error says data could not be loaded without claiming the
      // section is empty or unconfigured.
      const { results, failed } = await settleSections({
        rooms: async () => {
          const { data, error: queryError } = await supabase
            .from('community_rooms')
            .select('id,slug,title,description,visibility,status,created_at')
            .eq('visibility', 'public')
            .in('status', ['open', 'locked'])
            .order('created_at', { ascending: false })
            .limit(50);
          if (queryError) throw queryError;
          return (data ?? []) as Room[];
        },
        memberships: async () => {
          if (!piUid) return [] as string[];
          const { data, error: queryError } = await supabase
            .from('community_room_members')
            .select('room_id,status')
            .eq('user_id', piUid);
          if (queryError) throw queryError;
          return (data ?? [])
            .filter((row: { status?: string }) => row.status === 'active' || row.status === 'muted')
            .map((row: { room_id: string }) => row.room_id);
        },
      }, { timeoutMs: 15000 });
      if (results.rooms.available) setRooms(results.rooms.data as Room[]);
      if (results.memberships.available) {
        setJoinedRoomIds(results.memberships.data as string[]);
      }
      if (failed.length > 0) setError(copy.loadError);
    } finally {
      setRoomsLoading(false);
    }
  }, [copy.loadError, piUid]);

  useEffect(() => {
    if (status !== 'authenticated' || !piUid) return;
    let active = true;
    void (async () => {
      try {
        const supabase = createPiSupabaseBrowserClient();
        const { error: roomError } = await supabase
          .from('community_rooms')
          .select('id')
          .limit(1);
        if (roomError) throw roomError;
        if (!active) return;
        setClient(supabase);
        setBridgeReady(true);
        setBridgeFailed(false);
        // Moderator state is its own section: it must not delay or
        // block the rooms load, and its failure changes nothing else.
        void (async () => {
          try {
            const { data: moderatorFlag } = await supabase.rpc('community_is_moderator');
            if (!active) return;
            setIsModerator(moderatorFlag === true);
            if (moderatorFlag === true) {
              const { data: reportRows } = await supabase
                .from('community_reports')
                .select('id,message_id,reason,status,created_at')
                .in('status', ['open', 'in_review'])
                .order('created_at', { ascending: true })
                .limit(50);
              if (active) setOpenReports(reportRows ?? []);
            }
          } catch {
            // Unknown moderator state stays unknown; rooms still load.
          }
        })();
        await refreshRooms(supabase);
      } catch {
        if (!active) return;
        // A failed probe means the state is unknown (network, timeout
        // or a genuinely missing bridge) — never claim the bridge is
        // "not configured" from a failed check.
        setBridgeReady(false);
        setBridgeFailed(true);
        setClient(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [status, piUid, refreshRooms]);

  const refreshMessages = useCallback(async (supabase: SupabaseClient, roomId: string, silent = false): Promise<boolean> => {
    if (!silent) setMessagesLoading(true);
    try {
      const { data, error: queryError } = await supabase
        .from('community_messages')
        .select('*')
        .eq('room_id', roomId)
        .eq('moderation_status', 'visible')
        .order('created_at', { ascending: true })
        .limit(100);
      if (queryError) throw queryError;
      setMessages((data ?? []) as CommunityMessage[]);
      return true;
    } catch {
      if (!silent) setError(copy.loadError);
      return false;
    } finally {
      if (!silent) setMessagesLoading(false);
    }
  }, [copy.loadError]);

  const openRoom = useCallback((room: Room) => {
    setMessages([]);
    setActiveRoom(room);
    if (client) void refreshMessages(client, room.id);
  }, [client, refreshMessages]);

  const roomId = activeRoom?.id;

  useEffect(() => {
    if (!client || !roomId) return;
    let disposed = false;
    const channel = client.channel('community:room:' + roomId, {
      config: { private: true, broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel.on('broadcast', { event: 'message' }, async (event) => {
      const payload = event.payload as Record<string, unknown> | undefined;
      if (!isMessageId(payload?.messageId)) return;
      const { data, error: queryError } = await client
        .from('community_messages')
        .select('*')
        .eq('id', payload.messageId)
        .eq('moderation_status', 'visible')
        .maybeSingle();
      if (disposed || queryError || !data) return;
      setMessages((current) => current.some((item) => item.id === data.id)
        ? current
        : [...current, data as CommunityMessage].sort((a, b) =>
            a.created_at.localeCompare(b.created_at),
          ));
    });

    channel.subscribe((channelStatus) => {
      if (disposed) return;
      const connected = channelStatus === 'SUBSCRIBED';
      setRealtimeConnected(connected);
      setRealtimeRoomId(connected ? roomId : null);
    });

    return () => {
      disposed = true;
      channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [client, roomId, refreshMessages]);

  // Polling fallback: chat stays live even when Realtime Broadcast is not
  // authorized yet, without any extra service or cost. Paused while
  // hidden/offline (a background tab no longer queries Supabase every
  // 15s); returning catches up immediately when a poll is due, and
  // repeated failures back off instead of hammering the free tier.
  useVisibilityPolling(
    () => (client && roomId ? refreshMessages(client, roomId, true) : true),
    15000,
    {
      enabled: Boolean(client && roomId && !(realtimeConnected && realtimeRoomId === roomId)),
      runImmediately: false,
    },
  );

  const joinRoom = useCallback(async (room: Room) => {
    if (!client || !piUid) return;
    setError('');
    const { error: joinError } = await client.from('community_room_members').insert({
      room_id: room.id,
      user_id: piUid,
      role: 'member',
      status: 'active',
    });
    if (joinError?.code === '23505') {
      const { data: existing } = await client
        .from('community_room_members')
        .select('status')
        .eq('room_id', room.id)
        .eq('user_id', piUid)
        .maybeSingle();
      if (existing?.status !== 'active' && existing?.status !== 'muted') {
        setError(copy.joinError);
        return;
      }
    } else if (joinError) {
      setError(copy.joinError);
      return;
    }
    setJoinedRoomIds((current) => current.includes(room.id) ? current : [...current, room.id]);
    openRoom(room);
  }, [client, piUid, copy.joinError, openRoom]);

  const sendMessage = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || !piUid || !activeRoom || activeRoom.status !== 'open') return;
    if (sending) return;
    const validation = validateChatBody(draft);
    if (!validation.ok) {
      setError(
        validation.reason === 'too_long'
          ? copy.tooLong
          : validation.reason === 'too_many_links'
            ? copy.tooManyLinks
            : copy.sendError,
      );
      return;
    }
    if (rateLimiterRef.current.waitMs() > 0) {
      setError(copy.rateLimited);
      return;
    }
    const body = validation.body;

    setSending(true);
    setError('');
    const { data, error: insertError } = await client
      .from('community_messages')
      .insert({
        room_id: activeRoom.id,
        author_id: piUid,
        original_body: body,
        original_locale: locale,
        translation_consent: false,
      })
      .select('*')
      .single();

    if (insertError || !data) {
      setError(
        insertError?.message?.includes('community_rate_limited')
          ? copy.rateLimited
          : copy.sendError,
      );
      setSending(false);
      return;
    }
    const message = data as CommunityMessage;
    setMessages((current) => [...current.filter((item) => item.id !== message.id), message]
      .sort((a, b) => a.created_at.localeCompare(b.created_at)));
    rateLimiterRef.current.record();
    setDraft('');
    setSending(false);
    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'message',
        payload: { messageId: message.id },
      }).catch(() => undefined);
    }
  }, [client, piUid, activeRoom, draft, sending, locale, copy]);

  const reportMessage = useCallback(async (messageId: string) => {
    if (!client || !piUid) return;
    const { error: reportError } = await client.from('community_reports').insert({
      message_id: messageId,
      reporter_id: piUid,
      reason: reportReason,
      details: '',
    });
    setNotice(reportError ? copy.reportFailed : copy.reportDone);
  }, [client, piUid, reportReason, copy.reportDone, copy.reportFailed]);

  const deleteOwnMessage = useCallback(async (messageId: string) => {
    if (!client) return;
    const { error: deleteError } = await client.rpc('community_delete_own_message', {
      _message_id: messageId,
    });
    if (deleteError) {
      setError(copy.sendError);
      return;
    }
    setMessages((current) => current.filter((item) => item.id !== messageId));
  }, [client, copy.sendError]);

  const hideMessage = useCallback(async (messageId: string) => {
    if (!client || !isModerator) return;
    const { error: hideError } = await client.rpc('community_moderate_message', {
      _message_id: messageId,
      _action: 'hide',
      _reason: 'moderator queue',
    });
    if (hideError) {
      setError(copy.sendError);
      return;
    }
    setMessages((current) => current.filter((item) => item.id !== messageId));
  }, [client, isModerator, copy.sendError]);

  const refreshReports = useCallback(async () => {
    if (!client || !isModerator) return;
    const { data, error: reportsError } = await client
      .from('community_reports')
      .select('id,message_id,reason,status,created_at')
      .in('status', ['open', 'in_review'])
      .order('created_at', { ascending: true })
      .limit(50);
    if (!reportsError) setOpenReports(data ?? []);
  }, [client, isModerator]);

  const decideReport = useCallback(async (reportId: string, status: 'resolved' | 'dismissed') => {
    if (!client || !isModerator) return;
    const { error: updateError } = await client
      .from('community_reports')
      .update({ status })
      .eq('id', reportId);
    if (!updateError) {
      setOpenReports((current) => current.filter((item) => item.id !== reportId));
    }
  }, [client, isModerator]);

  const isActiveRoomRealtime = realtimeConnected && realtimeRoomId === activeRoom?.id;

  const formatDate = (value: string) => {
    try {
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
    } catch {
      return '';
    }
  };

  if (status !== 'authenticated' || !user) {
    return (
      <section className="rounded-2xl border border-violet-300/20 bg-[#0D0D17] p-5 sm:p-7" dir={rtl ? 'rtl' : 'ltr'}>
        <h2 className="text-lg font-semibold text-white">{copy.signIn}</h2>
        <button type="button" onClick={() => void signIn().catch(() => undefined)} className="mt-4 min-h-11 rounded-lg bg-violet-300 px-4 text-sm font-bold text-slate-950">
          {copy.signIn}
        </button>
      </section>
    );
  }

  if (!bridgeReady || !client) {
    return (
      <section className="rounded-2xl border border-amber-300/20 bg-[#0D0D17] p-5 sm:p-7" dir={rtl ? 'rtl' : 'ltr'}>
        <h2 className="text-lg font-semibold text-amber-100">{bridgeFailed ? copy.loadError : copy.checking}</h2>
        {bridgeFailed && (
          <button type="button" onClick={() => window.location.reload()} className="mt-4 min-h-11 rounded-lg border border-amber-300/30 px-4 text-sm font-bold text-amber-100">
            {copy.reload}
          </button>
        )}
      </section>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.6fr)]" dir={rtl ? 'rtl' : 'ltr'}>
      <aside className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-white">{copy.rooms}</h2>
          <button type="button" onClick={() => void refreshRooms(client)} disabled={roomsLoading} className="min-h-9 rounded-lg border border-white/10 px-3 text-xs text-slate-200 disabled:opacity-50">
            {roomsLoading ? copy.refreshing : copy.reload}
          </button>
        </div>
        {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
        <div className="mt-4 space-y-2">
          {rooms.length === 0 && !roomsLoading && <p className="text-sm leading-6 text-slate-400">{copy.noRooms}</p>}
          {rooms.map((room) => {
            const joined = joinedRoomIds.includes(room.id);
            const selected = activeRoom?.id === room.id;
            return (
              <article key={room.id} className={'rounded-xl border p-3 ' + (selected ? 'border-cyan-300/40 bg-cyan-300/[0.06]' : 'border-white/10 bg-white/[0.02]')}>
                <button type="button" onClick={() => openRoom(room)} className="w-full text-start">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{room.title}</span>
                    <span className="text-[10px] text-slate-400">{room.status === 'open' ? copy.open : copy.locked}</span>
                  </div>
                  {room.description && <p className="mt-1 text-xs leading-5 text-slate-400">{room.description}</p>}
                </button>
                {!joined && room.status === 'open' && (
                  <button type="button" onClick={() => void joinRoom(room)} className="mt-3 min-h-9 rounded-lg border border-emerald-300/20 px-3 text-xs font-semibold text-emerald-100">
                    {copy.join}
                  </button>
                )}
                {joined && <p className="mt-2 text-[10px] text-emerald-200">{copy.joined}</p>}
              </article>
            );
          })}
        </div>
        <div className="mt-5 border-t border-white/10 pt-4">
          <h3 className="text-xs font-semibold text-slate-200">{copy.privacy}</h3>
          <p className="mt-2 text-xs leading-6 text-slate-400">{copy.privacyBody}</p>
          <p className="mt-2 text-[10px] leading-5 text-slate-500">{copy.moderation}</p>
        </div>
        {isModerator && (
          <div className="mt-5 border-t border-amber-300/20 pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-amber-100">{copy.moderatorQueue}</h3>
              <button type="button" onClick={() => void refreshReports()} className="min-h-8 rounded-md border border-white/10 px-2 text-[10px] text-slate-300">{copy.reload}</button>
            </div>
            {openReports.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">{copy.noReports}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {openReports.map((report) => (
                  <li key={report.id} className="rounded-lg border border-white/10 p-2 text-[11px] text-slate-300">
                    <span>{report.reason.replace('_', ' ')} · {formatDate(report.created_at)}</span>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => void hideMessage(report.message_id)} className="min-h-8 rounded-md border border-amber-300/30 px-2 text-[10px] text-amber-200">{copy.hideMessage}</button>
                      <button type="button" onClick={() => void decideReport(report.id, 'resolved')} className="min-h-8 rounded-md border border-emerald-300/30 px-2 text-[10px] text-emerald-200">{copy.resolveReport}</button>
                      <button type="button" onClick={() => void decideReport(report.id, 'dismissed')} className="min-h-8 rounded-md border border-white/15 px-2 text-[10px] text-slate-300">{copy.dismissReport}</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </aside>

      <section className="min-w-0 rounded-2xl border border-white/10 bg-[#0D0D17] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h2 className="font-semibold text-white">{activeRoom?.title ?? copy.messages}</h2>
            {activeRoom && <p className="mt-1 text-[10px] text-slate-500">{copy.roomMember} · {activeRoom.slug}</p>}
          </div>
          <span className={'rounded-full border px-2 py-1 text-[10px] ' + (isActiveRoomRealtime ? 'border-emerald-300/20 text-emerald-200' : 'border-white/10 text-slate-400')}>
            {isActiveRoomRealtime ? copy.realtimeOn : copy.realtimeOff}
          </span>
        </div>

        {!activeRoom ? (
          <p className="py-12 text-center text-sm text-slate-400">{copy.chooseRoom}</p>
        ) : (
          <>
            {activeRoom.status === 'open' && joinedRoomIds.includes(activeRoom.id) && client && (
              <VoiceRoomPanel client={client} roomId={activeRoom.id} locale={locale} />
            )}

            <div className="max-h-[560px] min-h-[260px] space-y-3 overflow-y-auto py-4">
              {messagesLoading && <p className="text-xs text-slate-500">{copy.refreshing}</p>}
              {messages.length === 0 && !messagesLoading && <p className="py-10 text-center text-sm text-slate-400">{copy.noMessages}</p>}
              {messages.map((message) => (
                <article key={message.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-cyan-100">{message.author_username || (message.author_id === user.uid ? user.username : 'Pioneer')}</span>
                    <time className="text-[10px] text-slate-500">{formatDate(message.created_at)}</time>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-200">{message.original_body}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {message.author_id === user.uid ? (
                      <button type="button" onClick={() => void deleteOwnMessage(message.id)} className="min-h-8 rounded-md border border-rose-300/20 px-2.5 text-[10px] text-rose-200">
                        {copy.deleteOwn}
                      </button>
                    ) : (<>
                    <label className="sr-only" htmlFor={'report-reason-' + message.id}>{copy.reportReason}</label>
                    <select id={'report-reason-' + message.id} value={reportReason} onChange={(event) => setReportReason(event.target.value as ReportReason)} className="min-h-8 max-w-40 rounded-md border border-white/10 bg-[#11111B] px-2 text-[10px] text-slate-300">
                      {REPORT_REASONS.map((reason) => <option key={reason} value={reason}>{reason.replace('_', ' ')}</option>)}
                    </select>
                    <button type="button" onClick={() => void reportMessage(message.id)} className="min-h-8 rounded-md border border-rose-300/20 px-2.5 text-[10px] text-rose-200">
                      {copy.report}
                    </button>
                    </>)}
                    {isModerator && (
                      <button type="button" onClick={() => void hideMessage(message.id)} className="min-h-8 rounded-md border border-amber-300/30 px-2.5 text-[10px] text-amber-200">
                        {copy.hideMessage}
                      </button>
                    )}
                    <span className="text-[10px] text-slate-500">{copy.language}: {message.original_locale}</span>
                  </div>
                </article>
              ))}
            </div>

            {activeRoom.status === 'open' && joinedRoomIds.includes(activeRoom.id) ? (
              <form onSubmit={(event) => void sendMessage(event)} className="border-t border-white/10 pt-4">
                <label htmlFor="community-message" className="mb-2 block text-xs font-semibold text-slate-300">{copy.compose}</label>
                <textarea id="community-message" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} maxLength={CHAT_MAX_MESSAGE_LENGTH} rows={3} placeholder={copy.sendPlaceholder} className="w-full resize-y rounded-xl border border-white/10 bg-[#090911] p-3 text-sm leading-6 text-white outline-none focus:border-cyan-300/40" />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-[10px] text-slate-500">{draft.length}/{CHAT_MAX_MESSAGE_LENGTH}</span>
                  <button type="submit" disabled={sending || !draft.trim()} className="min-h-10 rounded-lg bg-cyan-200 px-4 text-xs font-bold text-slate-950 disabled:opacity-50">
                    {sending ? copy.sending : copy.send}
                  </button>
                </div>
              </form>
            ) : (
              <p className="border-t border-white/10 pt-4 text-xs text-slate-400">{activeRoom.status === 'locked' ? copy.locked : copy.join}</p>
            )}
          </>
        )}
        {notice && <p role="status" className="mt-3 text-xs text-emerald-200">{notice}</p>}
        {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
      </section>
    </div>
  );
}
