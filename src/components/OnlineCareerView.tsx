import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CloudRain,
  Copy,
  Globe,
  LogOut,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Send,
  Star,
  Sun,
  Swords,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import { CLASSIC_LEGENDS, CLUBS, POSITION_LABELS_AR } from '../data/clubs';
import {
  ConnectedOnlinePlayer,
  fetchConnectedPlayersApi,
  sendOnlineRoomInviteApi,
} from '../engine/accountStorage';
import { getClubById } from '../engine/careerLogic';
import {
  OnlineLegendMember,
  OnlineMatchRule,
  OnlineMatchSnapshot,
  OnlineRoomMode,
  OnlineRoomState,
  UserAccount,
  WeatherCondition,
} from '../types/career';
import { ControlSettingsButton, DeviceSwitcherCompact } from './DeviceControlSelector';
import OnlineMatch3D from './three/OnlineMatch3D';

interface OnlineCareerViewProps {
  token: string;
  account: UserAccount;
  initialRoomCode?: string | null;
  onBack: () => void;
}

const MODE_LABELS: Record<OnlineRoomMode, string> = {
  friendly: 'مباراة عادية',
  league: 'بطولة دوري',
  cup: 'كأس إقصائي',
  legends: 'الأساطير والاعتزال ⭐',
};

const WEATHER_OPTIONS: Array<{ id: WeatherCondition; label: string; icon: typeof Sun }> = [
  { id: 'clear', label: 'صحو نهاري ☀️', icon: Sun },
  { id: 'night', label: 'أضواء ليلية 🌙', icon: Moon },
  { id: 'rain', label: 'مطر وانزلاق 🌧️', icon: CloudRain },
];

const RULE_OPTIONS: Array<{ id: OnlineMatchRule; label: string; desc: string }> = [
  { id: 'standard', label: 'مباراة تقليدية', desc: 'قوانين كرة القدم المعتادة' },
  { id: 'mystery_ball', label: 'الكرة الغامضة 🔮', desc: 'قوة الكرة تتغير كل 14ث (سرعة / تسديد / هدف ×2 و ×3)' },
  { id: 'no_rules', label: 'بدون قوانين 💥', desc: 'تدخلات عنيفة ودفع بلا أخطاء أو بطاقات' },
  { id: 'headers_volleys', label: 'رأسيات وطائرات ✈️', desc: 'تحتسب الأهداف فقط إذا كانت الكرة مرتفعة عن الأرض' },
  { id: 'long_range', label: 'تسديد بعيد ×2 🚀', desc: 'أي هدف من خارج منطقة الجزاء يحسب بهدفين' },
];

export default function OnlineCareerView({
  token,
  account,
  initialRoomCode = null,
  onBack,
}: OnlineCareerViewProps) {
  const [wsReady, setWsReady] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [room, setRoom] = useState<OnlineRoomState | null>(null);
  const [liveMatch, setLiveMatch] = useState<OnlineMatchSnapshot | null>(null);
  const liveMatchRef = useRef<OnlineMatchSnapshot | null>(null);
  const lastHudSigRef = useRef<string>('');

  const [selectedCareerId, setSelectedCareerId] = useState<string>(
    account.activeCareerId ?? account.careers[0]?.id ?? ''
  );
  const [selectedMode, setSelectedMode] = useState<OnlineRoomMode>('friendly');
  const [selectedRule, setSelectedRule] = useState<OnlineMatchRule>('standard');
  const [selectedWeather, setSelectedWeather] = useState<WeatherCondition>('clear');
  const [selectedClubId, setSelectedClubId] = useState<string>(
    account.careers.find((c) => c.id === selectedCareerId)?.contract.clubId ?? 'al_hilal'
  );
  const [selectedOpponentId, setSelectedOpponentId] = useState<string>(() => {
    const initial =
      account.careers.find((c) => c.id === (account.activeCareerId ?? account.careers[0]?.id))
        ?.contract.clubId ?? 'al_hilal';
    return initial === 'al_nassr' ? 'al_hilal' : 'al_nassr';
  });
  const [creatorTeam, setCreatorTeam] = useState<'home' | 'away'>('home');
  const [tournamentTitle, setTournamentTitle] = useState('');
  const [cupSize, setCupSize] = useState<4 | 8>(4);
  const [extraClubs, setExtraClubs] = useState<string[]>(['al_ittihad', 'real_madrid']);

  const availableLegendsPool: OnlineLegendMember[] = useMemo(() => {
    const careerLegends: OnlineLegendMember[] = account.careers.map((c) => ({
      id: `car_${c.id}`,
      name: `${c.profile.fullName}${c.phase !== 'active' ? ' (معتزل ⭐)' : ''}`,
      position: c.profile.primaryPosition,
      ovr: c.ovr,
      jerseyNumber: c.contract.jerseyNumber,
      appearance: c.profile.appearance,
    }));
    const classic: OnlineLegendMember[] = CLASSIC_LEGENDS.map((cl) => ({
      id: cl.id,
      name: cl.name,
      position: cl.position,
      ovr: cl.ovr,
      jerseyNumber: cl.jerseyNumber,
      appearance: cl.appearance,
    }));
    return [...careerLegends, ...classic];
  }, [account.careers]);

  const [myLegendSquad, setMyLegendSquad] = useState<OnlineLegendMember[]>(() =>
    availableLegendsPool.slice(0, 6)
  );

  const [joinCode, setJoinCode] = useState(initialRoomCode ?? '');
  const [joinTeam, setJoinTeam] = useState<'home' | 'away'>('away');
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);
  const [onlinePlayers, setOnlinePlayers] = useState<ConnectedOnlinePlayer[]>([]);
  const [invitedAccounts, setInvitedAccounts] = useState<Record<string, boolean>>({});
  const [inviteToast, setInviteToast] = useState<string | null>(null);
  const [hudCollapsed, setHudCollapsed] = useState(false);

  const refreshOnlinePlayers = async () => {
    try {
      const res = await fetchConnectedPlayersApi(token);
      setOnlinePlayers(res.players ?? []);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    if (liveMatch?.active) return;
    void refreshOnlinePlayers();
    const iv = window.setInterval(() => {
      if (!liveMatchRef.current?.active) {
        void refreshOnlinePlayers();
      }
    }, 6000);
    return () => window.clearInterval(iv);
  }, [token, liveMatch?.active]);

  const wsRef = useRef<WebSocket | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  roomCodeRef.current = room?.code ?? null;
  const autoJoinedCodeRef = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (!alive) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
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
        if (msg.type === 'auth:ok') {
          setWsReady(true);
          setWsError(null);
          const targetCode =
            roomCodeRef.current ??
            (initialRoomCode && autoJoinedCodeRef.current !== initialRoomCode
              ? initialRoomCode
              : null);
          if (targetCode) {
            autoJoinedCodeRef.current = targetCode;
            ws.send(
              JSON.stringify({
                type: 'room:join',
                code: targetCode,
                careerId: selectedCareerId,
              })
            );
          }
        } else if (msg.type === 'room:state' && msg.room) {
          const nextRoom = msg.room as OnlineRoomState;
          liveMatchRef.current = nextRoom.match;
          setRoom(nextRoom);
          setLiveMatch(nextRoom.match);
          setWsError(null);
        } else if (msg.type === 'match:state' && msg.match) {
          const nextM = msg.match as OnlineMatchSnapshot;
          liveMatchRef.current = nextM;
          const sig = `${nextM.active}|${nextM.ended}|${nextM.homeGoals}|${nextM.awayGoals}|${nextM.minute}|${nextM.banner ?? ''}|${nextM.mysteryBoost ?? ''}|${nextM.penaltyShootout?.active ?? false}|${nextM.penaltyShootout?.homeScore ?? 0}|${nextM.penaltyShootout?.awayScore ?? 0}`;
          if (sig !== lastHudSigRef.current) {
            lastHudSigRef.current = sig;
            setLiveMatch(nextM);
          }
        } else if (msg.type === 'error' && typeof msg.error === 'string') {
          setWsError(msg.error);
        }
      };

      ws.onclose = () => {
        setWsReady(false);
        if (alive) {
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    };

    connect();

    return () => {
      alive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'room:leave' }));
        wsRef.current.close();
      }
    };
  }, [token, initialRoomCode]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  if (room && liveMatch && (liveMatch.active || liveMatch.ended)) {
    return (
      <OnlineMatch3D
        room={room}
        match={liveMatch}
        liveMatchRef={liveMatchRef}
        myAccountId={account.id}
        isHost={room.hostAccountId === account.id}
        onSendInput={(inp) => sendWs({ type: 'match:input', ...inp })}
        onSendPenaltyKick={(corner) => sendWs({ type: 'penalty:kick', corner })}
        onSendPenaltyDive={(corner) => sendWs({ type: 'penalty:dive', corner })}
        onCloseMatch={() => sendWs({ type: 'match:close' })}
      />
    );
  }

  const chosenCareer =
    account.careers.find((c) => c.id === selectedCareerId) ?? account.careers[0] ?? null;

  const toggleExtraClub = (clubId: string) => {
    if (clubId === selectedClubId || clubId === selectedOpponentId) return;
    setExtraClubs((prev) => {
      if (prev.includes(clubId)) return prev.filter((id) => id !== clubId);
      const maxExtra = selectedMode === 'cup' && cupSize === 8 ? 6 : 2;
      if (prev.length >= maxExtra) {
        return [...prev.slice(1), clubId];
      }
      return [...prev, clubId];
    });
  };

  const buildTournamentClubList = (
    c1: string,
    c2: string,
    mode: OnlineRoomMode,
    size: 4 | 8,
    extras: string[]
  ): string[] => {
    const out = [c1, c2];
    extras.forEach((id) => {
      if (!out.includes(id)) out.push(id);
    });
    const target = mode === 'cup' && size === 8 ? 8 : 4;
    for (const c of CLUBS) {
      if (out.length >= target) break;
      if (!out.includes(c.id)) out.push(c.id);
    }
    return out.slice(0, target);
  };

  const isHost = room ? room.hostAccountId === account.id : false;
  const homeClub = room ? getClubById(room.clubId) : null;
  const awayClub = room ? getClubById(room.opponentId) : null;
  const homePlayers = room ? room.players.filter((p) => p.team === 'home') : [];
  const awayPlayers = room ? room.players.filter((p) => p.team === 'away') : [];
  const mySlot = room ? room.players.find((p) => p.accountId === account.id) : undefined;

  return (
    <div className="min-h-screen bg-[#080d14] text-slate-100 flex flex-col">
      <header className="px-4 sm:px-6 py-3 border-b border-slate-800/80 bg-[#0a101a] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-lg font-extrabold font-display text-white truncate">
              الأونلاين — مع خويك أو ضده
            </div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Wifi className={`w-3.5 h-3.5 ${wsReady ? 'text-emerald-400' : 'text-amber-400'}`} />
              <span>{wsReady ? 'متصل بالخادم الفوري' : 'جارٍ الاتصال...'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setHudCollapsed((v) => !v)}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#080d14] border border-slate-700 text-[11px] font-bold text-slate-200"
          >
            {hudCollapsed ? '👁️ إظهار الأعلى' : '👁️ إخفاء الأعلى'}
          </button>
          <DeviceSwitcherCompact compact />
          <ControlSettingsButton compact />
          <button
            type="button"
            onClick={() => {
              if (room) {
                sendWs({ type: 'room:leave' });
                setRoom(null);
                setLiveMatch(null);
              } else {
                onBack();
              }
            }}
            className="min-h-[40px] px-3 sm:px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            {room ? 'مغادرة' : 'رجوع'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
        {wsError && (
          <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-xs text-rose-200">
            {wsError}
          </div>
        )}

        {/* Live Connected Players & Room Invite Bar */}
        {!hudCollapsed && (
        <section className="p-4 rounded-2xl bg-[#0d1522] border border-emerald-500/35 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-300">
              <Users className="w-4 h-4" />
              <span>اللاعبون المتصلون الآن ({onlinePlayers.length})</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshOnlinePlayers()}
              className="px-2.5 py-1 rounded-lg bg-[#080d14] border border-slate-700 hover:border-emerald-400 text-[11px] font-bold text-slate-300 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              تحديث
            </button>
          </div>
          {inviteToast && (
            <div className="px-3 py-1.5 rounded-lg bg-sky-950/60 border border-sky-500/40 text-[11px] font-bold text-sky-200">
              {inviteToast}
            </div>
          )}
          {onlinePlayers.length === 0 ? (
            <div className="text-xs text-slate-400">
              لا يوجد لاعبون آخرون متصلون في هذه اللحظة.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {onlinePlayers.map((op) => {
                const club = getClubById(op.clubId);
                const alreadySent = !!invitedAccounts[op.accountId];
                return (
                  <div
                    key={op.accountId}
                    className="px-3 py-2 rounded-xl bg-[#080d14] border border-slate-800 flex items-center gap-2.5 text-xs"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <div>
                      <div className="font-bold text-white">
                        {op.playerName}{' '}
                        <span className="text-[10px] text-slate-400">({op.displayName})</span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {club.name} · OVR {op.ovr}
                        {op.inRoomCode ? ` · غرفة ${op.inRoomCode}` : ''}
                      </div>
                    </div>
                    {room ? (
                      <button
                        type="button"
                        disabled={alreadySent}
                        onClick={async () => {
                          try {
                            await sendOnlineRoomInviteApi(token, {
                              toAccountId: op.accountId,
                              roomCode: room.code,
                              modeLabel: MODE_LABELS[room.mode],
                            });
                            setInvitedAccounts((prev) => ({ ...prev, [op.accountId]: true }));
                            setInviteToast(`📨 تم إرسال دعوة الغرفة إلى ${op.playerName}`);
                            window.setTimeout(() => {
                              setInvitedAccounts((prev) => ({ ...prev, [op.accountId]: false }));
                            }, 5000);
                          } catch (err) {
                            setInviteToast(err instanceof Error ? err.message : 'تعذر إرسال الدعوة.');
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-emerald-700 text-white text-[11px] font-extrabold shrink-0"
                      >
                        {alreadySent ? 'تم الإرسال ✅' : '📨 دعوة للغرفة'}
                      </button>
                    ) : (
                      <span className="text-[10px] text-amber-300 font-bold">
                        افتح غرفة لدعوته
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
        )}

        {!room ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Create Room */}
            <div className="lg:col-span-7 p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-5">
              <div>
                <h1 className="text-xl font-extrabold text-white">إنشاء غرفة أونلاين جديدة</h1>
                <p className="text-xs text-slate-400 mt-1">
                  حدد نوع اللعب (مباراة عادية أو بطولة دوري أو كأس إقصائي) واختر الناديين اللذين سيلعبان ضد بعضهما.
                </p>
              </div>

              {account.careers.length > 0 && (
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-400">اختر مسيرة اللاعب الذي ستشارك به</span>
                  <select
                    value={chosenCareer?.id ?? ''}
                    onChange={(e) => setSelectedCareerId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white"
                  >
                    {account.careers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.profile.fullName} · {POSITION_LABELS_AR[c.profile.primaryPosition]} · {c.ovr} OVR
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Competition Mode */}
              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">نظام اللعب</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'friendly', label: 'مباراة عادية', icon: Swords },
                      { id: 'league', label: 'بطولة دوري', icon: Trophy },
                      { id: 'cup', label: 'كأس إقصائي', icon: Award },
                      { id: 'legends', label: 'الأساطير والاعتزال ⭐', icon: Star },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMode(m.id)}
                        className={`min-h-[44px] py-2 px-2.5 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1.5 transition-colors ${
                          selectedMode === m.id
                            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                            : 'bg-[#080d14] border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Weather & Lighting Selector */}
              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">الطقس والإضاءة</span>
                <div className="grid grid-cols-3 gap-2">
                  {WEATHER_OPTIONS.map((w) => {
                    const Icon = w.icon;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setSelectedWeather(w.id)}
                        className={`min-h-[42px] py-2 px-2 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1.5 transition-colors ${
                          selectedWeather === w.id
                            ? 'bg-sky-600/20 border-sky-400 text-sky-200'
                            : 'bg-[#080d14] border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{w.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* FC-Style Special Match Rule */}
              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">نمط وقوانين المباراة (أطوار ممتعة)</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {RULE_OPTIONS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRule(r.id)}
                      title={r.desc}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border text-right transition-colors ${
                        selectedRule === r.id
                          ? 'bg-sky-600/20 border-sky-400 text-sky-200'
                          : 'bg-[#080d14] border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div>{r.label}</div>
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-slate-400">
                  {RULE_OPTIONS.find((r) => r.id === selectedRule)?.desc}
                </div>
              </div>

              {/* Dual Club Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs text-emerald-400 font-bold">النادي الأول (المضيف)</span>
                  <select
                    value={selectedClubId}
                    onChange={(e) => {
                      const v = e.target.value;
                      setSelectedClubId(v);
                      if (v === selectedOpponentId) {
                        const alt = CLUBS.find((c) => c.id !== v)?.id ?? CLUBS[0].id;
                        setSelectedOpponentId(alt);
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white"
                  >
                    {CLUBS.map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.name} (قوة {cl.ovr})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-rose-400 font-bold">النادي الثاني (الضيف)</span>
                  <select
                    value={selectedOpponentId}
                    onChange={(e) => setSelectedOpponentId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white"
                  >
                    {CLUBS.filter((c) => c.id !== selectedClubId).map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.name} (قوة {cl.ovr})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Creator side choice */}
              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">في أي فريق ستلعب أنت؟</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatorTeam('home')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${
                      creatorTeam === 'home'
                        ? 'bg-emerald-600/20 border-emerald-500 text-white'
                        : 'bg-[#080d14] border-slate-800 text-slate-400'
                    }`}
                  >
                    {getClubById(selectedClubId).shortName} (المضيف)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatorTeam('away')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${
                      creatorTeam === 'away'
                        ? 'bg-rose-600/20 border-rose-500 text-white'
                        : 'bg-[#080d14] border-slate-800 text-slate-400'
                    }`}
                  >
                    {getClubById(selectedOpponentId).shortName} (الضيف)
                  </button>
                </div>
              </div>

              {/* Extra tournament setup if league or cup */}
              {(selectedMode === 'league' || selectedMode === 'cup') && (
                <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-300">
                      إعداد {selectedMode === 'league' ? 'البطولة (4 أندية)' : `الكأس (${cupSize} أندية)`}
                    </span>
                    {selectedMode === 'cup' && (
                      <div className="flex gap-1.5">
                        {([4, 8] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setCupSize(sz)}
                            className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                              cupSize === sz ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {sz} أندية
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    type="text"
                    value={tournamentTitle}
                    onChange={(e) => setTournamentTitle(e.target.value)}
                    placeholder={
                      selectedMode === 'league' ? 'اسم البطولة (اختياري)' : 'اسم الكأس (اختياري)'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-white"
                  />
                  <div className="text-[11px] text-slate-400">
                    اختر الأندية الإضافية المشاركة مع الناديين المحددين:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CLUBS.filter((c) => c.id !== selectedClubId && c.id !== selectedOpponentId).map(
                      (cl) => {
                        const picked = extraClubs.includes(cl.id);
                        return (
                          <button
                            key={cl.id}
                            type="button"
                            onClick={() => toggleExtraClub(cl.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                              picked
                                ? 'bg-sky-600/25 border-sky-400 text-sky-200'
                                : 'bg-[#0d1522] border-slate-800 text-slate-400'
                            }`}
                          >
                            {cl.shortName}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!wsReady || !chosenCareer}
                onClick={() =>
                  sendWs({
                    type: 'room:create',
                    careerId: chosenCareer?.id,
                    careerSnapshot: chosenCareer,
                    clubId: selectedClubId,
                    opponentId: selectedOpponentId,
                    team: creatorTeam,
                    mode: selectedMode,
                    rule: selectedRule,
                    weather: selectedWeather,
                    homeLegends: creatorTeam === 'home' ? myLegendSquad : undefined,
                    awayLegends: creatorTeam === 'away' ? myLegendSquad : undefined,
                    tournamentTitle,
                    tournamentClubs:
                      selectedMode === 'friendly' || selectedMode === 'legends'
                        ? undefined
                        : buildTournamentClubList(
                            selectedClubId,
                            selectedOpponentId,
                            selectedMode,
                            cupSize,
                            extraClubs
                          ),
                  })
                }
                className="w-full min-h-[48px] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                إنشاء الغرفة ({MODE_LABELS[selectedMode]})
              </button>
            </div>

            {/* Join Room with Code */}
            <div className="lg:col-span-5 p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-5">
              <div>
                <h2 className="text-xl font-extrabold text-white">انضم إلى غرفة خويك</h2>
                <p className="text-xs text-slate-400 mt-1">
                  أدخل رمز الغرفة واختر هل تريد اللعب مع خويك في نفس الفريق أم ضده في الفريق المنافس!
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">رمز الغرفة</span>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="مثال: K7M4P2"
                  maxLength={8}
                  className="w-full px-4 py-3 rounded-lg bg-[#080d14] border border-slate-700 text-center text-lg font-mono-num font-extrabold tracking-widest text-white uppercase focus:outline-none focus:border-sky-500"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">اختر جانبك المبدئي (ويمكن تغييره داخل الغرفة)</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setJoinTeam('home')}
                    className={`py-2.5 rounded-xl text-xs font-bold border ${
                      joinTeam === 'home'
                        ? 'bg-emerald-600/20 border-emerald-500 text-white'
                        : 'bg-[#080d14] border-slate-800 text-slate-400'
                    }`}
                  >
                    الفريق المضيف (معه)
                  </button>
                  <button
                    type="button"
                    onClick={() => setJoinTeam('away')}
                    className={`py-2.5 rounded-xl text-xs font-bold border ${
                      joinTeam === 'away'
                        ? 'bg-rose-600/20 border-rose-500 text-white'
                        : 'bg-[#080d14] border-slate-800 text-slate-400'
                    }`}
                  >
                    الفريق الضيف (ضده)
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={!wsReady || joinCode.trim().length < 4 || !chosenCareer}
                onClick={() =>
                  sendWs({
                    type: 'room:join',
                    code: joinCode.trim(),
                    careerId: chosenCareer?.id,
                    careerSnapshot: chosenCareer,
                    team: joinTeam,
                  })
                }
                className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-extrabold text-sm"
              >
                دخول الغرفة الآن
              </button>
            </div>
          </div>
        ) : (
          /* INSIDE ONLINE ROOM LOBBY */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              {/* Matchup Header + Room Code */}
              <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-sky-400 font-bold flex flex-wrap items-center gap-2">
                      <span>
                        {MODE_LABELS[room.mode]}
                        {room.tournament ? ` · ${room.tournament.title}` : ''} · الموسم {room.season}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300 text-[10px]">
                        {RULE_OPTIONS.find((r) => r.id === (room.rule ?? 'standard'))?.label}
                      </span>
                    </div>
                    <h2 className="text-2xl font-extrabold text-white mt-1 flex items-center gap-2.5">
                      <span
                        className="w-3 h-5 rounded-sm inline-block"
                        style={{ backgroundColor: homeClub?.primaryColor }}
                      />
                      <span>{homeClub?.name}</span>
                      <span className="text-slate-500 text-lg">×</span>
                      <span>{awayClub?.name}</span>
                      <span
                        className="w-3 h-5 rounded-sm inline-block"
                        style={{ backgroundColor: awayClub?.primaryColor }}
                      />
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(room.code).catch(() => {});
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1800);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#080d14] border border-sky-500/40 flex items-center gap-2.5 hover:border-sky-400"
                  >
                    <span className="text-xs text-slate-400">رمز الغرفة:</span>
                    <span className="font-mono-num font-extrabold text-base tracking-widest text-sky-400">
                      {room.code}
                    </span>
                    {copied ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                </div>

                {/* Host Match / Club / Mode Configuration */}
                {isHost && (
                  <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-300">
                        إعدادات قائد الغرفة (الناديين والنظام)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['friendly', 'league', 'cup', 'legends'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              sendWs({
                                type: 'room:configure',
                                mode: m,
                                clubId: room.clubId,
                                opponentId: room.opponentId,
                                resetTournament: m === 'league' || m === 'cup',
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${
                              room.mode === m
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#0d1522] border border-slate-700 text-slate-300'
                            }`}
                          >
                            {MODE_LABELS[m]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                      <span className="text-[11px] text-amber-300 font-bold">الطقس والإضاءة:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {WEATHER_OPTIONS.map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() =>
                              sendWs({
                                type: 'room:configure',
                                mode: room.mode,
                                weather: w.id,
                                clubId: room.clubId,
                                opponentId: room.opponentId,
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                              (room.weather ?? 'clear') === w.id
                                ? 'bg-sky-600 text-white'
                                : 'bg-[#0d1522] border border-slate-700 text-slate-300'
                            }`}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                      <span className="text-[11px] text-sky-300 font-bold">نمط المباراة الخاص:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {RULE_OPTIONS.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() =>
                              sendWs({
                                type: 'room:configure',
                                mode: room.mode,
                                rule: r.id,
                                clubId: room.clubId,
                                opponentId: room.opponentId,
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                              (room.rule ?? 'standard') === r.id
                                ? 'bg-sky-600 text-white'
                                : 'bg-[#0d1522] border border-slate-700 text-slate-300'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {room.mode === 'friendly' || room.mode === 'legends' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <span className="text-[11px] text-emerald-400">تغيير النادي المضيف</span>
                          <select
                            value={room.clubId}
                            onChange={(e) =>
                              sendWs({
                                type: 'room:configure',
                                mode: room.mode,
                                clubId: e.target.value,
                                opponentId:
                                  e.target.value === room.opponentId ? undefined : room.opponentId,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-white"
                          >
                            {CLUBS.map((cl) => (
                              <option key={cl.id} value={cl.id}>
                                {cl.name} ({cl.ovr} OVR)
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] text-rose-400">تغيير النادي الضيف</span>
                          <select
                            value={room.opponentId}
                            onChange={(e) =>
                              sendWs({
                                type: 'room:configure',
                                mode: room.mode,
                                clubId: room.clubId,
                                opponentId: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-white"
                          >
                            {CLUBS.filter((c) => c.id !== room.clubId).map((cl) => (
                              <option key={cl.id} value={cl.id}>
                                {cl.name} ({cl.ovr} OVR)
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                        <span>
                          يمكنك تحديد المباراة القادمة من الجدول أدناه أو إعادة قرعة{' '}
                          {room.mode === 'league' ? 'البطولة' : 'الكأس'}.
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            sendWs({
                              type: 'room:configure',
                              mode: room.mode,
                              clubId: room.clubId,
                              opponentId: room.opponentId,
                              resetTournament: true,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          إعادة إنشاء {room.mode === 'league' ? 'البطولة' : 'الكأس'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Custom Legends & Retired Stars Squad Builder (mode === 'legends') */}
                {room.mode === 'legends' && (
                  <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/40 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                          <Star className="w-4 h-4" />
                          تشكيلة نجوم مسيرتك والأساطير ({mySlot?.team === 'away' ? 'الفريق الضيف' : 'الفريق المضيف'})
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          اختر حتى 6 نجوم من مسيراتك المعتزلة والأساطير لتمثيل فريقك في الملعب 3D!
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          sendWs({
                            type: 'room:setLegendsTeam',
                            team: mySlot?.team ?? 'home',
                            members: myLegendSquad,
                          })
                        }
                        className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                      >
                        تثبيت التشكيلة ({myLegendSquad.length}/6) ✓
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {availableLegendsPool.map((leg) => {
                        const selected = myLegendSquad.some((m) => m.id === leg.id);
                        return (
                          <button
                            key={leg.id}
                            type="button"
                            onClick={() => {
                              setMyLegendSquad((prev) => {
                                const exists = prev.some((m) => m.id === leg.id);
                                if (exists) {
                                  return prev.length > 1 ? prev.filter((m) => m.id !== leg.id) : prev;
                                }
                                if (prev.length >= 6) return [...prev.slice(1), leg];
                                return [...prev, leg];
                              });
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                              selected
                                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                : 'bg-[#080d14] border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            {leg.name} · {leg.ovr}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                      <div className="p-2.5 rounded-lg bg-[#080d14] border border-slate-800">
                        <span className="text-emerald-400 font-bold block mb-1">
                          أساطير المضيف ({homeClub?.shortName}):
                        </span>
                        <span className="text-slate-300">
                          {(room.homeLegends ?? []).map((m) => m.name).join(' · ') || 'التشكيلة الافتراضية'}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#080d14] border border-slate-800">
                        <span className="text-rose-400 font-bold block mb-1">
                          أساطير الضيف ({awayClub?.shortName}):
                        </span>
                        <span className="text-slate-300">
                          {(room.awayLegends ?? []).map((m) => m.name).join(' · ') || 'التشكيلة الافتراضية'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Team Sides Selector (Play Together OR Against Each Other) */}
                <div className="space-y-2.5 pt-2 border-t border-slate-800">
                  <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-emerald-400" />
                      اختيار الفريق لكل لاعب ({room.players.length} / 6)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      اختر نفس الفريق للعب مع خويك أو الفريق المقابل للعب ضده
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* HOME SIDE */}
                    <div
                      className={`p-3.5 rounded-xl bg-[#080d14] border space-y-3 ${
                        mySlot?.team === 'home' ? 'border-emerald-500/70' : 'border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: homeClub?.primaryColor }}
                          />
                          <span className="font-bold text-sm text-white truncate">
                            {homeClub?.name} (المضيف)
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={mySlot?.team === 'home'}
                          onClick={() => sendWs({ type: 'room:setTeam', team: 'home' })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                            mySlot?.team === 'home'
                              ? 'bg-emerald-600/25 text-emerald-300'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          {mySlot?.team === 'home' ? 'فريقك الحالي' : 'العب هنا'}
                        </button>
                      </div>

                      {homePlayers.length === 0 ? (
                        <div className="text-[11px] text-slate-500 py-2 text-center">
                          يقوده الذكاء الاصطناعي بالكامل
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {homePlayers.map((p) => (
                            <div
                              key={p.accountId}
                              className="p-2.5 rounded-lg bg-[#0d1522] border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-white truncate">
                                  {p.playerName}
                                  {p.accountId === room.hostAccountId ? ' (القائد)' : ''}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {p.displayName} · {p.position} · {p.ovr} OVR · {p.goals} هدف
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                  !p.online
                                    ? 'bg-slate-800 text-slate-500'
                                    : p.ready
                                      ? 'bg-emerald-600/25 text-emerald-300'
                                      : 'bg-amber-600/20 text-amber-300'
                                }`}
                              >
                                {!p.online ? 'غائب' : p.ready ? 'جاهز' : 'ينتظر'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* AWAY SIDE */}
                    <div
                      className={`p-3.5 rounded-xl bg-[#080d14] border space-y-3 ${
                        mySlot?.team === 'away' ? 'border-rose-500/70' : 'border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: awayClub?.primaryColor }}
                          />
                          <span className="font-bold text-sm text-white truncate">
                            {awayClub?.name} (الضيف)
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={mySlot?.team === 'away'}
                          onClick={() => sendWs({ type: 'room:setTeam', team: 'away' })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                            mySlot?.team === 'away'
                              ? 'bg-rose-600/25 text-rose-300'
                              : 'bg-rose-600 hover:bg-rose-500 text-white'
                          }`}
                        >
                          {mySlot?.team === 'away' ? 'فريقك الحالي' : 'العب هنا'}
                        </button>
                      </div>

                      {awayPlayers.length === 0 ? (
                        <div className="text-[11px] text-slate-500 py-2 text-center">
                          يقوده الذكاء الاصطناعي بالكامل
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {awayPlayers.map((p) => (
                            <div
                              key={p.accountId}
                              className="p-2.5 rounded-lg bg-[#0d1522] border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-white truncate">
                                  {p.playerName}
                                  {p.accountId === room.hostAccountId ? ' (القائد)' : ''}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {p.displayName} · {p.position} · {p.ovr} OVR · {p.goals} هدف
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                  !p.online
                                    ? 'bg-slate-800 text-slate-500'
                                    : p.ready
                                      ? 'bg-emerald-600/25 text-emerald-300'
                                      : 'bg-amber-600/20 text-amber-300'
                                }`}
                              >
                                {!p.online ? 'غائب' : p.ready ? 'جاهز' : 'ينتظر'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Ready & Launch Match */}
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'room:ready' })}
                    className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
                  >
                    تبديل حالة الجاهزية
                  </button>
                  {isHost ? (
                    <button
                      type="button"
                      disabled={Boolean(room.tournament?.championClubId)}
                      onClick={() => sendWs({ type: 'match:start' })}
                      className="flex-1 py-3 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-extrabold flex items-center justify-center gap-2"
                    >
                      <Play className="w-4 h-4" />
                      {room.tournament?.championClubId
                        ? 'انتهت البطولة — أعد إنشاء بطولة جديدة'
                        : `بدء المباراة 3D (${homeClub?.shortName} × ${awayClub?.shortName})`}
                    </button>
                  ) : (
                    <div className="flex-1 py-3 px-4 rounded-xl bg-[#080d14] border border-slate-800 text-xs text-slate-400 flex items-center justify-center">
                      بانتظار قائد الغرفة لبدء المباراة 3D...
                    </div>
                  )}
                </div>
              </div>

              {/* LEAGUE STANDINGS & CUP BRACKET */}
              {room.tournament && (
                <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                      {room.tournament.mode === 'league' ? (
                        <Trophy className="w-5 h-5 text-amber-400" />
                      ) : (
                        <Award className="w-5 h-5 text-amber-400" />
                      )}
                      {room.tournament.title}
                    </h3>
                    {room.tournament.championClubId && (
                      <span className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-extrabold">
                        البطل: {getClubById(room.tournament.championClubId).name}
                      </span>
                    )}
                  </div>

                  {room.tournament.mode === 'league' && (
                    <table className="w-full text-xs text-right">
                      <thead>
                        <tr className="text-slate-400 border-b border-slate-800">
                          <th className="py-2">#</th>
                          <th className="py-2">النادي</th>
                          <th className="py-2">لعب</th>
                          <th className="py-2">ف</th>
                          <th className="py-2">ت</th>
                          <th className="py-2">خ</th>
                          <th className="py-2">فارق</th>
                          <th className="py-2">نقاط</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...room.tournament.standings]
                          .sort(
                            (a, b) =>
                              b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf
                          )
                          .map((row, idx) => (
                            <tr
                              key={row.clubId}
                              className={`border-b border-slate-800/60 ${
                                idx === 0 ? 'text-emerald-400 font-bold' : 'text-slate-200'
                              }`}
                            >
                              <td className="py-2 font-mono-num">{idx + 1}</td>
                              <td className="py-2">{row.clubName}</td>
                              <td className="py-2 font-mono-num">{row.played}</td>
                              <td className="py-2 font-mono-num">{row.won}</td>
                              <td className="py-2 font-mono-num">{row.drawn}</td>
                              <td className="py-2 font-mono-num">{row.lost}</td>
                              <td className="py-2 font-mono-num">{row.gf - row.ga}</td>
                              <td className="py-2 font-mono-num font-bold">{row.points}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-300">
                      {room.tournament.mode === 'league' ? 'جدول مباريات البطولة' : 'مواجهات الكأس الإقصائية'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {room.tournament.fixtures.map((fix) => {
                        const h = getClubById(fix.homeClubId);
                        const a = getClubById(fix.awayClubId);
                        const isCurrent = room.tournament?.currentFixtureId === fix.id;
                        return (
                          <div
                            key={fix.id}
                            className={`p-3 rounded-xl bg-[#080d14] border space-y-2 text-xs ${
                              isCurrent
                                ? 'border-emerald-500/70'
                                : 'border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span>{fix.roundLabel}</span>
                              {isCurrent && !fix.played && (
                                <span className="text-emerald-400 font-bold">المباراة القادمة</span>
                              )}
                              {fix.played && <span className="text-slate-500">انتهت</span>}
                            </div>

                            <div className="flex items-center justify-between font-bold text-white">
                              <span>{h.shortName}</span>
                              {fix.played ? (
                                <span className="font-mono-num text-amber-400">
                                  {fix.homeGoals} - {fix.awayGoals}
                                  {fix.penaltyHome !== undefined
                                    ? ` (${fix.penaltyHome}-${fix.penaltyAway} ر.ت)`
                                    : ''}
                                </span>
                              ) : (
                                <span className="text-slate-500">×</span>
                              )}
                              <span>{a.shortName}</span>
                            </div>

                            {!fix.played && isHost && (
                              <div className="flex gap-1.5 pt-1">
                                {!isCurrent && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      sendWs({
                                        type: 'room:configure',
                                        selectFixtureId: fix.id,
                                      })
                                    }
                                    className="flex-1 py-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 text-[11px] font-bold"
                                  >
                                    تحديد للعب 3D
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    sendWs({
                                      type: 'tournament:simFixture',
                                      fixtureId: fix.id,
                                    })
                                  }
                                  className="flex-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                                >
                                  محاكاة سريعة
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Room Match History */}
              {room.history.length > 0 && (
                <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
                  <div className="text-sm font-bold text-white">سجل مباريات الغرفة</div>
                  <div className="space-y-2">
                    {room.history.map((h, i) => (
                      <div
                        key={i}
                        className="p-2.5 rounded-lg bg-[#080d14] border border-slate-800 flex items-center justify-between text-xs"
                      >
                        <span>
                          {h.modeLabel ? `${h.modeLabel} · ` : ''}
                          {getClubById(h.homeClubId).shortName} × {getClubById(h.opponentId).shortName}
                        </span>
                        <span className="font-mono-num font-bold text-emerald-400">
                          {h.homeGoals} - {h.awayGoals}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Live Room Chat */}
            <div className="lg:col-span-5 p-6 rounded-2xl bg-[#0d1522] border border-slate-800 flex flex-col h-[520px]">
              <h3 className="text-base font-bold text-white pb-3 border-b border-slate-800">
                دردشة الغرفة المباشرة
              </h3>
              <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
                {room.chat.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800/80 text-xs">
                    <div className="font-bold text-sky-400">{c.senderName}</div>
                    <div className="text-slate-200 mt-0.5">{c.text}</div>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  sendWs({ type: 'room:chat', text: chatText });
                  setChatText('');
                }}
                className="flex gap-2 pt-3 border-t border-slate-800"
              >
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="اكتب رسالة لخويك..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#080d14] border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
