'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { AppLocale } from '@/lib/types';

type VoiceStatus = 'idle' | 'starting' | 'waiting' | 'active' | 'error';
type VoiceSignalType = 'hello' | 'hello_ack' | 'offer' | 'answer' | 'ice' | 'leave';

type VoiceSignal = {
  type: VoiceSignalType;
  fromPeerId: string;
  toPeerId: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

type PeerConnectionEntry = {
  connection: RTCPeerConnection;
  pendingCandidates: RTCIceCandidateInit[];
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VOICE_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
];

const COPY: Partial<Record<AppLocale, {
  title: string;
  join: string;
  joining: string;
  leave: string;
  mute: string;
  unmute: string;
  waiting: string;
  active: string;
  privacy: string;
  permissionError: string;
  connectionError: string;
  sessionError: string;
  enableAudio: string;
  peers: string;
}>> = {
  en: {
    title: 'Room voice',
    join: 'Join voice',
    joining: 'Requesting microphone…',
    leave: 'Leave voice',
    mute: 'Mute microphone',
    unmute: 'Unmute microphone',
    waiting: 'Microphone ready. Waiting for another room member…',
    active: 'Voice connection active',
    privacy: 'Direct peer-to-peer audio. No camera, recording, audio upload or media relay. Up to four members; browser microphone permission is requested only when you join.',
    permissionError: 'Microphone permission was denied or is unavailable.',
    connectionError: 'Voice connection could not be established. Check the network and try again.',
    sessionError: 'The voice session expired or could not be renewed. Leave and join again.',
    enableAudio: 'Enable incoming audio',
    peers: 'Connected members',
  },
  ar: {
    title: 'الصوت داخل الغرفة',
    join: 'الانضمام للصوت',
    joining: 'جارٍ طلب إذن الميكروفون…',
    leave: 'مغادرة الصوت',
    mute: 'كتم الميكروفون',
    unmute: 'إلغاء كتم الميكروفون',
    waiting: 'الميكروفون جاهز. بانتظار عضو آخر في الغرفة…',
    active: 'الاتصال الصوتي نشط',
    privacy: 'اتصال مباشر بين الأجهزة. لا كاميرا ولا تسجيل ولا رفع للصوت ولا وسيط لنقل الوسائط. الحد الأقصى أربعة أعضاء. لا يُطلب إذن الميكروفون إلا عند الانضمام.',
    permissionError: 'رُفض إذن الميكروفون أو أنه غير متاح.',
    connectionError: 'تعذر إنشاء الاتصال الصوتي. تحقق من الشبكة وحاول مجددًا.',
    sessionError: 'انتهت جلسة الصوت أو تعذر تجديدها. غادر ثم انضم مجددًا.',
    enableAudio: 'تفعيل الصوت الوارد',
    peers: 'الأعضاء المتصلون',
  },
  fr: {
    title: 'Voix du salon',
    join: 'Rejoindre la voix',
    joining: 'Demande du microphone…',
    leave: 'Quitter la voix',
    mute: 'Couper le microphone',
    unmute: 'Réactiver le microphone',
    waiting: 'Microphone prêt. En attente d’un autre membre…',
    active: 'Connexion vocale active',
    privacy: 'Audio direct entre pairs. Pas de caméra, d’enregistrement, de téléversement audio ni de relais média. Quatre membres maximum.',
    permissionError: 'Autorisation du microphone refusée ou indisponible.',
    connectionError: 'Connexion vocale impossible. Vérifiez le réseau et réessayez.',
    sessionError: 'Session vocale expirée. Quittez puis rejoignez à nouveau.',
    enableAudio: 'Activer l’audio entrant',
    peers: 'Membres connectés',
  },
  id: {
    title: 'Suara ruang',
    join: 'Gabung suara',
    joining: 'Meminta izin mikrofon…',
    leave: 'Keluar dari suara',
    mute: 'Bisukan mikrofon',
    unmute: 'Aktifkan mikrofon',
    waiting: 'Mikrofon siap. Menunggu anggota lain…',
    active: 'Koneksi suara aktif',
    privacy: 'Audio langsung antarpengguna. Tanpa kamera, rekaman, unggahan audio, atau relay media. Maksimal empat anggota.',
    permissionError: 'Izin mikrofon ditolak atau tidak tersedia.',
    connectionError: 'Koneksi suara gagal. Periksa jaringan lalu coba lagi.',
    sessionError: 'Sesi suara berakhir. Keluar lalu gabung kembali.',
    enableAudio: 'Aktifkan audio masuk',
    peers: 'Anggota terhubung',
  },
  vi: {
    title: 'Âm thanh phòng',
    join: 'Tham gia thoại',
    joining: 'Đang xin quyền micro…',
    leave: 'Rời thoại',
    mute: 'Tắt micro',
    unmute: 'Bật micro',
    waiting: 'Micro đã sẵn sàng. Đang chờ thành viên khác…',
    active: 'Kết nối thoại đang hoạt động',
    privacy: 'Âm thanh trực tiếp giữa các thiết bị. Không camera, ghi âm, tải âm thanh lên hoặc chuyển tiếp media. Tối đa bốn thành viên.',
    permissionError: 'Quyền micro bị từ chối hoặc không khả dụng.',
    connectionError: 'Không thể thiết lập kết nối thoại. Hãy kiểm tra mạng và thử lại.',
    sessionError: 'Phiên thoại đã hết hạn. Hãy rời và tham gia lại.',
    enableAudio: 'Bật âm thanh đến',
    peers: 'Thành viên đã kết nối',
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isPeerId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/** Accept only bounded, room-scoped signaling messages; never forward arbitrary payloads. */
function parseVoiceSignal(value: unknown, recipientPeerId: string): VoiceSignal | null {
  if (!isRecord(value)) return null;
  if (typeof value.type !== 'string' || !isPeerId(value.fromPeerId) || !isPeerId(recipientPeerId)) return null;
  if (value.fromPeerId === recipientPeerId) return null;

  const type = value.type as VoiceSignalType;
  const toPeerId = value.toPeerId;
  if (type === 'hello' || type === 'leave') {
    if (toPeerId !== '*') return null;
  } else if (toPeerId !== recipientPeerId) {
    return null;
  }

  if (!['hello', 'hello_ack', 'offer', 'answer', 'ice', 'leave'].includes(type)) return null;

  if (type === 'offer' || type === 'answer') {
    if (!isRecord(value.description)) return null;
    if (value.description.type !== type || typeof value.description.sdp !== 'string') return null;
    if (value.description.sdp.length < 1 || value.description.sdp.length > 16000) return null;
    return {
      type,
      fromPeerId: value.fromPeerId,
      toPeerId: recipientPeerId,
      description: { type, sdp: value.description.sdp },
    };
  }

  if (type === 'ice') {
    if (!isRecord(value.candidate) || typeof value.candidate.candidate !== 'string') return null;
    if (value.candidate.candidate.length > 4096) return null;
    const sdpMid = value.candidate.sdpMid;
    const sdpMLineIndex = value.candidate.sdpMLineIndex;
    const usernameFragment = value.candidate.usernameFragment;
    if (sdpMid !== null && sdpMid !== undefined && (typeof sdpMid !== 'string' || sdpMid.length > 256)) return null;
    if (sdpMLineIndex !== null && sdpMLineIndex !== undefined
      && (!Number.isInteger(sdpMLineIndex) || Number(sdpMLineIndex) < 0 || Number(sdpMLineIndex) > 255)) return null;
    if (usernameFragment !== null && usernameFragment !== undefined
      && (typeof usernameFragment !== 'string' || usernameFragment.length > 256)) return null;
    return {
      type,
      fromPeerId: value.fromPeerId,
      toPeerId: recipientPeerId,
      candidate: {
        candidate: value.candidate.candidate,
        sdpMid: typeof sdpMid === 'string' ? sdpMid : null,
        sdpMLineIndex: typeof sdpMLineIndex === 'number' ? sdpMLineIndex : null,
        usernameFragment: typeof usernameFragment === 'string' ? usernameFragment : undefined,
      },
    };
  }

  return { type, fromPeerId: value.fromPeerId, toPeerId: type === 'hello' || type === 'leave' ? '*' : recipientPeerId };
}

export default function VoiceRoomPanel({
  client,
  roomId,
  locale,
}: {
  client: SupabaseClient;
  roomId: string;
  locale: AppLocale;
}) {
  const copy = COPY[locale] ?? COPY.en!;
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [audioNeedsGesture, setAudioNeedsGesture] = useState(false);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localPeerIdRef = useRef<string | null>(null);
  const voiceReservedRef = useRef(false);
  const peerConnectionsRef = useRef(new Map<string, PeerConnectionEntry>());
  const audioElementsRef = useRef(new Map<string, HTMLAudioElement>());
  const generationRef = useRef(0);
  const mountedRef = useRef(false);
  const stopRef = useRef<() => Promise<void>>(async () => undefined);

  const sendSignal = useCallback(async (
    type: VoiceSignalType,
    toPeerId: string,
    extra: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } = {},
  ) => {
    const channel = channelRef.current;
    const fromPeerId = localPeerIdRef.current;
    if (!channel || !fromPeerId) throw new Error('Voice signaling channel is not ready.');
    const result = await channel.send({
      type: 'broadcast',
      event: 'signal',
      payload: { type, fromPeerId, toPeerId, ...extra },
    });
    if (result !== 'ok') throw new Error('Voice signaling delivery failed.');
  }, []);

  const updatePeerStatus = useCallback(() => {
    const connected = [...peerConnectionsRef.current.values()]
      .some((entry) => entry.connection.connectionState === 'connected');
    if (mountedRef.current && localPeerIdRef.current) {
      setStatus(connected ? 'active' : 'waiting');
    }
  }, []);

  const ensurePeerConnection = useCallback((remotePeerId: string): PeerConnectionEntry => {
    const existing = peerConnectionsRef.current.get(remotePeerId);
    if (existing) return existing;

    const localStream = localStreamRef.current;
    if (!localStream) throw new Error('Local microphone stream is unavailable.');

    const connection = new RTCPeerConnection({ iceServers: VOICE_ICE_SERVERS });
    const entry: PeerConnectionEntry = { connection, pendingCandidates: [] };
    peerConnectionsRef.current.set(remotePeerId, entry);

    for (const track of localStream.getAudioTracks()) connection.addTrack(track, localStream);

    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      void sendSignal('ice', remotePeerId, { candidate: event.candidate.toJSON() }).catch(() => undefined);
    };

    connection.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      if (mountedRef.current) {
        setRemoteStreams((current) => current[remotePeerId] ? current : { ...current, [remotePeerId]: stream });
      }
    };

    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed' || connection.connectionState === 'closed') {
        connection.close();
        peerConnectionsRef.current.delete(remotePeerId);
        if (mountedRef.current) {
          setRemoteStreams((current) => {
            const next = { ...current };
            delete next[remotePeerId];
            return next;
          });
        }
      }
      updatePeerStatus();
    };

    return entry;
  }, [sendSignal, updatePeerStatus]);

  const flushPendingCandidates = useCallback(async (entry: PeerConnectionEntry) => {
    if (!entry.connection.remoteDescription) return;
    const pending = entry.pendingCandidates.splice(0);
    for (const candidate of pending) {
      await entry.connection.addIceCandidate(candidate).catch(() => undefined);
    }
  }, []);

  const startOffer = useCallback(async (remotePeerId: string) => {
    const entry = ensurePeerConnection(remotePeerId);
    if (entry.connection.signalingState !== 'stable') return;
    const offer = await entry.connection.createOffer();
    await entry.connection.setLocalDescription(offer);
    const description = entry.connection.localDescription;
    if (!description?.sdp) throw new Error('WebRTC offer was not created.');
    await sendSignal('offer', remotePeerId, {
      description: { type: 'offer', sdp: description.sdp },
    });
  }, [ensurePeerConnection, sendSignal]);

  const handleSignal = useCallback(async (raw: unknown) => {
    const selfPeerId = localPeerIdRef.current;
    if (!selfPeerId) return;
    const signal = parseVoiceSignal(raw, selfPeerId);
    if (!signal) return;

    if (signal.type === 'leave') {
      const peer = peerConnectionsRef.current.get(signal.fromPeerId);
      peer?.connection.close();
      peerConnectionsRef.current.delete(signal.fromPeerId);
      if (mountedRef.current) {
        setRemoteStreams((current) => {
          const next = { ...current };
          delete next[signal.fromPeerId];
          return next;
        });
      }
      updatePeerStatus();
      return;
    }

    if (signal.type === 'hello') {
      await sendSignal('hello_ack', signal.fromPeerId).catch(() => undefined);
      // Lexicographically smaller peer ID is the sole offerer, avoiding offer glare.
      if (selfPeerId.localeCompare(signal.fromPeerId) < 0) {
        await startOffer(signal.fromPeerId).catch(() => undefined);
      }
      return;
    }

    if (signal.type === 'hello_ack') {
      if (selfPeerId.localeCompare(signal.fromPeerId) < 0) {
        await startOffer(signal.fromPeerId).catch(() => undefined);
      }
      return;
    }

    if (signal.type === 'offer') {
      // Only the lexicographically smaller peer is allowed to initiate offers.
      if (signal.fromPeerId.localeCompare(selfPeerId) >= 0 || !signal.description) return;
      const entry = ensurePeerConnection(signal.fromPeerId);
      if (entry.connection.signalingState !== 'stable') return;
      await entry.connection.setRemoteDescription(signal.description);
      await flushPendingCandidates(entry);
      const answer = await entry.connection.createAnswer();
      await entry.connection.setLocalDescription(answer);
      const description = entry.connection.localDescription;
      if (!description?.sdp) throw new Error('WebRTC answer was not created.');
      await sendSignal('answer', signal.fromPeerId, {
        description: { type: 'answer', sdp: description.sdp },
      });
      return;
    }

    if (signal.type === 'answer') {
      const entry = peerConnectionsRef.current.get(signal.fromPeerId);
      if (!entry || !signal.description || entry.connection.signalingState !== 'have-local-offer') return;
      await entry.connection.setRemoteDescription(signal.description);
      await flushPendingCandidates(entry);
      return;
    }

    if (signal.type === 'ice' && signal.candidate) {
      const entry = ensurePeerConnection(signal.fromPeerId);
      if (entry.connection.remoteDescription) {
        await entry.connection.addIceCandidate(signal.candidate).catch(() => undefined);
      } else {
        entry.pendingCandidates.push(signal.candidate);
        if (entry.pendingCandidates.length > 64) entry.pendingCandidates.shift();
      }
    }
  }, [ensurePeerConnection, flushPendingCandidates, sendSignal, startOffer, updatePeerStatus]);

  const stopVoice = useCallback(async () => {
    generationRef.current += 1;
    const channel = channelRef.current;
    const peerId = localPeerIdRef.current;

    if (channel && peerId) {
      await channel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { type: 'leave', fromPeerId: peerId, toPeerId: '*' },
      }).catch(() => undefined);
    }

    peerConnectionsRef.current.forEach((entry) => entry.connection.close());
    peerConnectionsRef.current.clear();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;

    if (client && roomId && peerId && voiceReservedRef.current) {
      await Promise.resolve(client.rpc('community_leave_voice_room', {
        _room_id: roomId,
        _peer_id: peerId,
      })).catch(() => undefined);
    }
    voiceReservedRef.current = false;
    localPeerIdRef.current = null;
    channelRef.current = null;
    if (channel) await Promise.resolve(client.removeChannel(channel)).catch(() => undefined);

    audioElementsRef.current.clear();
    if (mountedRef.current) {
      setRemoteStreams({});
      setMuted(false);
      setAudioNeedsGesture(false);
      setError('');
      setStatus('idle');
    }
  }, [client, roomId]);

  useEffect(() => {
    stopRef.current = stopVoice;
  }, [stopVoice]);

  const startVoice = useCallback(async () => {
    if (status === 'starting' || status === 'waiting' || status === 'active') return;
    setError('');
    setStatus('starting');
    const generation = ++generationRef.current;

    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
        throw new Error('VOICE_BROWSER_UNAVAILABLE');
      }
      // Audio-only permission is requested only in response to this explicit button action.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (generation !== generationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStreamRef.current = stream;

      const peerId = crypto.randomUUID();
      if (!isPeerId(peerId)) throw new Error('VOICE_PEER_ID_UNAVAILABLE');
      localPeerIdRef.current = peerId;

      const { error: reservationError } = await client.rpc('community_join_voice_room', {
        _room_id: roomId,
        _peer_id: peerId,
        _session_minutes: 30,
      });
      if (reservationError) throw reservationError;
      voiceReservedRef.current = true;
      if (generation !== generationRef.current) {
        await stopVoice();
        return;
      }

      const channel = client.channel('community:voice:' + roomId, {
        config: { private: true, broadcast: { self: false } },
      });
      channelRef.current = channel;
      channel.on('broadcast', { event: 'signal' }, (event) => {
        void handleSignal(event.payload).catch(() => {
          if (mountedRef.current) setError(copy.connectionError);
        });
      });

      await new Promise<void>((resolve, reject) => {
        const timeoutId = window.setTimeout(() => reject(new Error('VOICE_CHANNEL_TIMEOUT')), 12000);
        channel.subscribe((channelStatus) => {
          if (channelStatus === 'SUBSCRIBED') {
            window.clearTimeout(timeoutId);
            resolve();
          } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT' || channelStatus === 'CLOSED') {
            window.clearTimeout(timeoutId);
            reject(new Error('VOICE_CHANNEL_UNAVAILABLE'));
          }
        });
      });

      if (generation !== generationRef.current) {
        await stopVoice();
        return;
      }
      setStatus('waiting');
      await sendSignal('hello', '*');
    } catch (cause) {
      const permissionDenied = cause instanceof DOMException
        && (cause.name === 'NotAllowedError' || cause.name === 'SecurityError');
      await stopVoice();
      if (mountedRef.current) {
        setError(permissionDenied ? copy.permissionError : copy.connectionError);
        setStatus('error');
      }
    }
  }, [client, roomId, status, handleSignal, sendSignal, stopVoice, copy.connectionError, copy.permissionError]);

  const toggleMute = useCallback(() => {
    const nextMuted = !muted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  }, [muted]);

  const enableIncomingAudio = useCallback(async () => {
    const entries = [...audioElementsRef.current.values()];
    await Promise.all(entries.map((audio) => audio.play().catch(() => undefined)));
    setAudioNeedsGesture(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      void stopRef.current();
    };
  }, []);

  useEffect(() => {
    for (const [peerId, stream] of Object.entries(remoteStreams)) {
      const audio = audioElementsRef.current.get(peerId);
      if (!audio) continue;
      if (audio.srcObject !== stream) audio.srcObject = stream;
      void audio.play().catch(() => {
        if (mountedRef.current) setAudioNeedsGesture(true);
      });
    }
  }, [remoteStreams]);

  useEffect(() => {
    const peerId = localPeerIdRef.current;
    if (!peerId || (status !== 'waiting' && status !== 'active')) return;
    // Deliberately NOT visibility-paused: this renews the voice session
    // lease, so it must not pause in a hidden tab or the session would
    // expire while the user is still in the room.
    const intervalId = window.setInterval(async () => {
      const { error: renewError } = await client.rpc('community_join_voice_room', {
        _room_id: roomId,
        _peer_id: peerId,
        _session_minutes: 30,
      });
      if (renewError && mountedRef.current) {
        await stopVoice();
        if (mountedRef.current) {
          setError(copy.sessionError);
          setStatus('error');
        }
      }
    }, 10 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [client, roomId, status, stopVoice, copy.sessionError]);

  const remotePeerIds = Object.keys(remoteStreams);

  return (
    <section className="mt-4 rounded-xl border border-violet-300/20 bg-violet-300/[0.035] p-3 sm:p-4" aria-label={copy.title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">{copy.title}</h3>
          <p className="mt-1 text-[11px] leading-5 text-slate-400">
            {status === 'active' ? copy.active : status === 'starting' ? copy.joining : copy.waiting}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {status === 'idle' || status === 'error' ? (
            <button
              type="button"
              onClick={() => void startVoice()}
              className="min-h-10 rounded-lg bg-violet-200 px-3.5 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              {copy.join}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                className="min-h-10 rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-100"
              >
                {muted ? copy.unmute : copy.mute}
              </button>
              <button
                type="button"
                onClick={() => void stopVoice()}
                className="min-h-10 rounded-lg border border-rose-300/25 px-3 text-xs font-semibold text-rose-200"
              >
                {copy.leave}
              </button>
            </>
          )}
        </div>
      </div>

      {status === 'starting' && <p className="mt-3 text-xs text-violet-100">{copy.joining}</p>}
      {status === 'waiting' && remotePeerIds.length === 0 && <p className="mt-3 text-xs text-slate-400">{copy.waiting}</p>}
      {remotePeerIds.length > 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] font-semibold text-emerald-200">{copy.peers}: {remotePeerIds.length}</p>
          {remotePeerIds.map((peerId) => (
            <audio
              key={peerId}
              autoPlay
              playsInline
              ref={(element) => {
                if (element) {
                  audioElementsRef.current.set(peerId, element);
                  const stream = remoteStreams[peerId];
                  if (stream && element.srcObject !== stream) element.srcObject = stream;
                } else {
                  audioElementsRef.current.delete(peerId);
                }
              }}
              className="sr-only"
              aria-label={copy.peers}
            />
          ))}
          {audioNeedsGesture && (
            <button type="button" onClick={() => void enableIncomingAudio()} className="min-h-9 rounded-lg border border-cyan-300/20 px-3 text-xs text-cyan-100">
              {copy.enableAudio}
            </button>
          )}
        </div>
      )}

      <p className="mt-3 border-t border-white/10 pt-3 text-[10px] leading-5 text-slate-500">{copy.privacy}</p>
      {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}
    </section>
  );
}
