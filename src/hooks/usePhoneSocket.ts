import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDirectMessagesApi } from '../engine/accountStorage';
import {
  DEFAULT_NPC_CONTACTS,
  normalizePhoneDigits,
} from '../engine/careerLogic';
import { CallHistoryEntry, CareerState, DirectChatMessage, PhoneContact } from '../types/career';
import { soundFX } from '../utils/audio';

export type ActiveCallStatus = 'idle' | 'ringing_out' | 'ringing_in' | 'active';

export interface ActiveCallSession {
  callId: string;
  status: ActiveCallStatus;
  peerName: string;
  peerPhoneNumber: string;
  peerAccountId?: string;
  peerClubName?: string;
  isNpc: boolean;
  muted: boolean;
  speaker: boolean;
  startedAtMs: number;
  lines: Array<{ id: string; sender: string; text: string }>;
}

export interface AdminForceMatchPayload {
  match: {
    id: string;
    homeClubId: string;
    awayClubId: string;
    homeClubName: string;
    awayClubName: string;
    matchDay: string;
    matchTime: string;
  };
  homeClubId: string;
  awayClubId: string;
  homeClubName: string;
  awayClubName: string;
}

export interface IncomingOnlineRoomInvite {
  inviteId: string;
  roomCode: string;
  fromAccountId: string;
  fromName: string;
  modeLabel: string;
}

interface UsePhoneSocketOptions {
  token: string | null;
  career: CareerState | null;
  onLogCallHistory: (entry: CallHistoryEntry) => void;
  onAdminForceMatch?: (payload: AdminForceMatchPayload) => void;
  onAdminForceOnlineRoom?: (payload: {
    roomCode: string;
    homeClubName: string;
    awayClubName: string;
  }) => void;
  onAdminAdopted?: (payload: { parentAccountId: string; parentCareerId: string; parentName: string }) => void;
}

export function usePhoneSocket({
  token,
  career,
  onLogCallHistory,
  onAdminForceMatch,
  onAdminForceOnlineRoom,
  onAdminAdopted,
}: UsePhoneSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const [directMessages, setDirectMessages] = useState<DirectChatMessage[]>([]);
  const [unreadDirectCount, setUnreadDirectCount] = useState(0);
  const [liveBanner, setLiveBanner] = useState<{
    id: string;
    title: string;
    subtitle: string;
    kind: 'message' | 'call';
  } | null>(null);
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(null);
  const [incomingRoomInvite, setIncomingRoomInvite] = useState<IncomingOnlineRoomInvite | null>(null);
  const callSessionRef = useRef<ActiveCallSession | null>(null);
  callSessionRef.current = callSession;

  const careerRef = useRef<CareerState | null>(null);
  careerRef.current = career;
  const logCallRef = useRef(onLogCallHistory);
  logCallRef.current = onLogCallHistory;
  const adminForceMatchRef = useRef(onAdminForceMatch);
  adminForceMatchRef.current = onAdminForceMatch;
  const adminForceRoomRef = useRef(onAdminForceOnlineRoom);
  adminForceRoomRef.current = onAdminForceOnlineRoom;
  const adminAdoptedRef = useRef(onAdminAdopted);
  adminAdoptedRef.current = onAdminAdopted;

  const myNumber = career?.phoneNumber ?? '';

  const refreshDirectMessages = useCallback(async () => {
    if (!token || !myNumber) return;
    try {
      const list = await fetchDirectMessagesApi(token, myNumber);
      setDirectMessages(list);
    } catch {
      // Ignore network hiccup
    }
  }, [token, myNumber]);

  useEffect(() => {
    void refreshDirectMessages();
  }, [refreshDirectMessages]);

  // Ringing loop sound when ringing_in or ringing_out
  useEffect(() => {
    if (!callSession || (callSession.status !== 'ringing_in' && callSession.status !== 'ringing_out')) {
      return;
    }
    soundFX.playRingtone();
    const iv = window.setInterval(() => {
      if (callSessionRef.current?.status === 'ringing_in') {
        soundFX.playRingtone();
      } else if (callSessionRef.current?.status === 'ringing_out') {
        soundFX.playDialTone();
      }
    }, 2200);
    return () => window.clearInterval(iv);
  }, [callSession?.callId, callSession?.status]);

  // Persistent Phone WebSocket
  useEffect(() => {
    if (!token) {
      setDirectMessages([]);
      setCallSession(null);
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    let closed = false;
    let reconnectTimer = 0;

    const connect = () => {
      if (closed) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'phone:message') {
          const dm = msg.message as DirectChatMessage | undefined;
          if (!dm) return;
          setDirectMessages((prev) =>
            prev.some((x) => x.id === dm.id) ? prev : [...prev, dm].slice(-200)
          );
          setUnreadDirectCount((c) => c + 1);
          soundFX.playChime();
          setLiveBanner({
            id: dm.id,
            kind: 'message',
            title: `رسالة واتساب من ${dm.fromName}`,
            subtitle: dm.text,
          });
        } else if (msg.type === 'phone:call:incoming') {
          const callId = String(msg.callId ?? `call_${Date.now()}`);
          const fromName = String(msg.fromName ?? 'لاعب');
          const fromPhoneNumber = String(msg.fromPhoneNumber ?? '');
          const fromAccountId = String(msg.fromAccountId ?? '');
          const fromClubName = typeof msg.fromClubName === 'string' ? msg.fromClubName : undefined;
          setCallSession({
            callId,
            status: 'ringing_in',
            peerName: fromName,
            peerPhoneNumber: fromPhoneNumber,
            peerAccountId: fromAccountId,
            peerClubName: fromClubName,
            isNpc: false,
            muted: false,
            speaker: true,
            startedAtMs: Date.now(),
            lines: [
              {
                id: 'sys_in',
                sender: 'النظام',
                text: `مكالمة واردة من ${fromName}${fromClubName ? ` (${fromClubName})` : ''}`,
              },
            ],
          });
          setLiveBanner({
            id: callId,
            kind: 'call',
            title: `مكالمة واردة: ${fromName}`,
            subtitle: fromPhoneNumber,
          });
        } else if (msg.type === 'phone:call:answered') {
          const cur = callSessionRef.current;
          if (cur && cur.callId === msg.callId) {
            soundFX.playChime();
            setCallSession({
              ...cur,
              status: 'active',
              startedAtMs: Date.now(),
              lines: [
                ...cur.lines,
                { id: `ans_${Date.now()}`, sender: 'النظام', text: 'تم الرد — المكالمة جارية الآن' },
              ],
            });
          }
        } else if (msg.type === 'phone:call:chat') {
          const cur = callSessionRef.current;
          if (cur && cur.callId === msg.callId) {
            soundFX.playChime();
            setCallSession({
              ...cur,
              lines: [
                ...cur.lines,
                {
                  id: `ln_${Date.now()}`,
                  sender: String(msg.senderName ?? cur.peerName),
                  text: String(msg.text ?? ''),
                },
              ],
            });
          }
        } else if (msg.type === 'phone:call:ended' || msg.type === 'phone:call:unavailable') {
          const cur = callSessionRef.current;
          if (cur) {
            const dur =
              cur.status === 'active'
                ? Math.max(1, Math.round((Date.now() - cur.startedAtMs) / 1000))
                : 0;
            logCallRef.current({
              id: `ch_${Date.now()}`,
              peerName: cur.peerName,
              phoneNumber: cur.peerPhoneNumber,
              direction:
                cur.status === 'ringing_in'
                  ? 'missed'
                  : cur.status === 'ringing_out'
                    ? 'outgoing'
                    : 'outgoing',
              durationSeconds: dur,
              timestamp: new Date().toISOString(),
              isNpc: cur.isNpc,
            });
          }
          setCallSession(null);
          if (msg.reason) {
            setLiveBanner({
              id: `end_${Date.now()}`,
              kind: 'call',
              title: String(msg.reason),
              subtitle: cur?.peerName ?? '',
            });
          }
        } else if (msg.type === 'admin:force_match_start') {
          soundFX.playChime();
          const homeClubId = String(msg.homeClubId ?? '');
          const awayClubId = String(msg.awayClubId ?? '');
          const homeClubName = String(msg.homeClubName ?? homeClubId);
          const awayClubName = String(msg.awayClubName ?? awayClubId);
          setLiveBanner({
            id: `adm_match_${Date.now()}`,
            kind: 'call',
            title: `⚡ بدأت المباراة الآن: ${homeClubName} × ${awayClubName}`,
            subtitle: 'يتم نقلك إلى الملعب فوراً...',
          });
          adminForceMatchRef.current?.({
            match: (msg.match ?? {
              id: `adm_${Date.now()}`,
              homeClubId,
              awayClubId,
              homeClubName,
              awayClubName,
              matchDay: 'اليوم',
              matchTime: 'الآن',
            }) as AdminForceMatchPayload['match'],
            homeClubId,
            awayClubId,
            homeClubName,
            awayClubName,
          });
        } else if (msg.type === 'admin:adopted') {
          soundFX.playChime();
          const parentName = String(msg.parentName ?? 'psk');
          const parentAccountId = String(msg.parentAccountId ?? 'acc_admin_psk');
          const parentCareerId = String(msg.parentCareerId ?? '');
          setLiveBanner({
            id: `adm_adopt_${Date.now()}`,
            kind: 'message',
            title: `👨‍👦 تم تبنّيك كابن لـ ${parentName}!`,
            subtitle: 'اضغط زر المنزل للدخول إلى بيت والدك واللعب معه.',
          });
          adminAdoptedRef.current?.({ parentAccountId, parentCareerId, parentName });
        } else if (msg.type === 'admin:force_online_room') {
          soundFX.playChime();
          const roomCode = String(msg.roomCode ?? '');
          const homeClubName = String(msg.homeClubName ?? '');
          const awayClubName = String(msg.awayClubName ?? '');
          setLiveBanner({
            id: `adm_room_${Date.now()}`,
            kind: 'call',
            title: `⚡ غرفة مباراة الإدارة: ${homeClubName} × ${awayClubName}`,
            subtitle: `يتم إدخالك غرفة الأونلاين (${roomCode}) الآن...`,
          });
          if (roomCode) {
            adminForceRoomRef.current?.({ roomCode, homeClubName, awayClubName });
          }
        } else if (msg.type === 'online:room_invite') {
          soundFX.playChime();
          const inviteId = String(msg.inviteId ?? `rinv_${Date.now()}`);
          const roomCode = String(msg.roomCode ?? '');
          const fromAccountId = String(msg.fromAccountId ?? '');
          const fromName = String(msg.fromName ?? 'لاعب');
          const modeLabel = String(msg.modeLabel ?? 'مباراة أونلاين');
          if (roomCode) {
            setIncomingRoomInvite({ inviteId, roomCode, fromAccountId, fromName, modeLabel });
          }
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [token]);

  const buildNpcLine = (npcNumber: string): string => {
    const c = careerRef.current;
    const digits = normalizePhoneDigits(npcNumber);
    if (digits === normalizePhoneDigits(DEFAULT_NPC_CONTACTS[0].phoneNumber)) {
      if (!c) return 'أهلاً بك، أتابع تحركات سوق الانتقالات لك أولاً بأول!';
      if (c.offers.length > 0) {
        return `أهلاً كابتن ${c.profile.fullName}! لدينا ${c.offers.length} عروض عقود جاهزة لك الآن، أنصحك بمراجعتها في الواتساب أو التفاوض فوراً.`;
      }
      return `أهلاً ${c.profile.fullName}! تقييمك الآن ${c.ovr} OVR وسمعتك ${c.fame}/100. ركّز في التدريبات والمباريات القادمة وسأجلب لك عقوداً ضخمة!`;
    }
    if (digits === normalizePhoneDigits(DEFAULT_NPC_CONTACTS[1].phoneNumber)) {
      if (!c) return 'ركز في التدريبات واللياقة قبل المباراة القادمة.';
      return `المدرب: أهلاً ${c.profile.fullName}، جاهزيتك الآن ${c.readiness}% ولياقتك ${c.fitness}%. نعتمد عليك أساسياً في الجولة رقم ${c.week}!`;
    }
    if (!c) return 'العائلة تتمنى لك التوفيق في مسيرتك!';
    return `العائلة: نحبك كثيراً يا ${c.profile.fullName}! الجميع يشجعك من المنزل وينتظر احتفالك بالهدف القادم.`;
  };

  const startCall = useCallback(
    (target: { phoneNumber: string; name?: string; accountId?: string; isNpc?: boolean }) => {
      const c = careerRef.current;
      if (!c) return;
      const cleanDigits = normalizePhoneDigits(target.phoneNumber);
      if (cleanDigits.length < 6) return;

      const npcMatch = DEFAULT_NPC_CONTACTS.find(
        (n) => normalizePhoneDigits(n.phoneNumber) === cleanDigits
      );
      const userContact: PhoneContact | undefined = (c.phoneState?.contacts ?? []).find(
        (ct) => normalizePhoneDigits(ct.phoneNumber) === cleanDigits
      );

      const isNpc = Boolean(target.isNpc || npcMatch);
      const peerName = target.name || npcMatch?.name || userContact?.name || target.phoneNumber;
      const callId = `call_${Date.now()}_${Math.floor(Math.random() * 900)}`;

      setCallSession({
        callId,
        status: 'ringing_out',
        peerName,
        peerPhoneNumber: target.phoneNumber,
        peerAccountId: target.accountId ?? userContact?.accountId,
        peerClubName: userContact?.clubName ?? npcMatch?.roleLabel,
        isNpc,
        muted: false,
        speaker: true,
        startedAtMs: Date.now(),
        lines: [{ id: 'init', sender: 'النظام', text: `جارٍ الاتصال بـ ${peerName}...` }],
      });

      if (isNpc) {
        window.setTimeout(() => {
          const cur = callSessionRef.current;
          if (!cur || cur.callId !== callId) return;
          soundFX.playChime();
          setCallSession({
            ...cur,
            status: 'active',
            startedAtMs: Date.now(),
            lines: [
              ...cur.lines,
              { id: `npc_${Date.now()}`, sender: peerName, text: buildNpcLine(target.phoneNumber) },
            ],
          });
        }, 1600);
        return;
      }

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'phone:call:start',
            callId,
            fromCareerId: c.id,
            toPhoneNumber: target.phoneNumber,
          })
        );
      }
    },
    []
  );

  const answerCall = useCallback(() => {
    const cur = callSessionRef.current;
    if (!cur || cur.status !== 'ringing_in') return;
    soundFX.playChime();
    if (!cur.isNpc && cur.peerAccountId && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'phone:call:answer',
          callId: cur.callId,
          toAccountId: cur.peerAccountId,
        })
      );
    }
    setCallSession({
      ...cur,
      status: 'active',
      startedAtMs: Date.now(),
      lines: [
        ...cur.lines,
        { id: `ans_me_${Date.now()}`, sender: 'النظام', text: 'تم الاتصال بنجاح!' },
      ],
    });
  }, []);

  const endCall = useCallback(() => {
    const cur = callSessionRef.current;
    if (!cur) return;
    const dur =
      cur.status === 'active'
        ? Math.max(1, Math.round((Date.now() - cur.startedAtMs) / 1000))
        : 0;
    if (!cur.isNpc && cur.peerAccountId && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: cur.status === 'ringing_in' ? 'phone:call:reject' : 'phone:call:hangup',
          callId: cur.callId,
          toAccountId: cur.peerAccountId,
        })
      );
    }
    logCallRef.current({
      id: `ch_${Date.now()}`,
      peerName: cur.peerName,
      phoneNumber: cur.peerPhoneNumber,
      direction:
        cur.status === 'ringing_in' && dur === 0
          ? 'missed'
          : cur.status === 'ringing_in'
            ? 'incoming'
            : 'outgoing',
      durationSeconds: dur,
      timestamp: new Date().toISOString(),
      isNpc: cur.isNpc,
    });
    setCallSession(null);
  }, []);

  const toggleMute = useCallback(() => {
    setCallSession((prev) => (prev ? { ...prev, muted: !prev.muted } : null));
  }, []);

  const toggleSpeaker = useCallback(() => {
    setCallSession((prev) => (prev ? { ...prev, speaker: !prev.speaker } : null));
  }, []);

  const sendInCallLine = useCallback((text: string) => {
    const cur = callSessionRef.current;
    const trimmed = text.trim();
    if (!cur || !trimmed) return;
    setCallSession((prev) =>
      prev
        ? {
            ...prev,
            lines: [...prev.lines, { id: `me_${Date.now()}`, sender: 'أنت', text: trimmed }],
          }
        : null
    );
    if (cur.isNpc) {
      window.setTimeout(() => {
        setCallSession((prev) =>
          prev
            ? {
                ...prev,
                lines: [
                  ...prev.lines,
                  {
                    id: `npcr_${Date.now()}`,
                    sender: prev.peerName,
                    text: 'مفهوم تماماً، سنتابع ذلك معك فوراً بالتوفيق!',
                  },
                ],
              }
            : null
        );
      }, 650);
    } else if (cur.peerAccountId && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'phone:call:chat',
          callId: cur.callId,
          toAccountId: cur.peerAccountId,
          text: trimmed,
        })
      );
    }
  }, []);

  const appendDirectMessageLocal = useCallback((msg: DirectChatMessage) => {
    setDirectMessages((prev) =>
      prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-200)
    );
  }, []);

  return {
    directMessages,
    unreadDirectCount,
    clearUnreadDirect: () => setUnreadDirectCount(0),
    liveBanner,
    dismissBanner: () => setLiveBanner(null),
    incomingRoomInvite,
    dismissRoomInvite: () => setIncomingRoomInvite(null),
    callSession,
    startCall,
    answerCall,
    endCall,
    toggleMute,
    toggleSpeaker,
    sendInCallLine,
    refreshDirectMessages,
    appendDirectMessageLocal,
  };
}
