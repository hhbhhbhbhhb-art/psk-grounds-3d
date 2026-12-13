import { useEffect, useMemo, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Hammer,
  Home,
  Lightbulb,
  LogOut,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trophy,
  User,
  Users,
  Wifi,
  XCircle,
} from 'lucide-react';
import { CLUBS, POSITION_LABELS_AR } from '../data/clubs';
import {
  adminAdoptPlayerApi,
  adminAssignMissionApi,
  adminDirectMessageApi,
  adminEditCareerApi,
  adminEnterGroundsApi,
  adminScheduleSpecialMatchApi,
  adminSendOfferApi,
  createSpecialClubApi,
  fetchAdminAccountsApi,
  fetchAdminSuggestionsApi,
  fetchSpecialClubsApi,
  impersonateAccountApi,
  reviewAdminSuggestionApi,
  sendSuggestionMessageApi,
} from '../engine/accountStorage';
import { getClubById } from '../engine/careerLogic';
import {
  AdminOverviewAccount,
  AdminOverviewData,
  CareerState,
  GameSuggestion,
  SpecialAdminClub,
  SpecialMatchSchedule,
  UserAccount,
} from '../types/career';

interface AdminDashboardViewProps {
  token: string;
  adminInfo: { name: string; email: string };
  onLogout: () => void;
  onBackToGame?: () => void;
  onAdminAccountUpdated?: (account: UserAccount) => void;
  onEnterPlayerCareer?: (
    userToken: string,
    account: UserAccount,
    careerId: string | null,
    joinRoomCode?: string | null,
    openGrounds?: boolean
  ) => void;
}

export default function AdminDashboardView({
  token,
  adminInfo,
  onLogout,
  onBackToGame,
  onAdminAccountUpdated,
  onEnterPlayerCareer,
}: AdminDashboardViewProps) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [suggestions, setSuggestions] = useState<GameSuggestion[]>([]);
  const [activeTab, setActiveTab] = useState<'accounts' | 'suggestions' | 'special_clubs'>('accounts');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [dmDraft, setDmDraft] = useState('');
  const [dmFeedback, setDmFeedback] = useState<string | null>(null);
  const [enteringCareer, setEnteringCareer] = useState(false);

  // Special PSK Clubs & Matches
  const [specialClubs, setSpecialClubs] = useState<SpecialAdminClub[]>([]);
  const [specialMatches, setSpecialMatches] = useState<SpecialMatchSchedule[]>([]);
  const [newSpecialClubName, setNewSpecialClubName] = useState('');
  const [matchHomeId, setMatchHomeId] = useState('psk_legends');
  const [matchAwayId, setMatchAwayId] = useState('al_hilal');
  const [matchDay, setMatchDay] = useState('الجمعة');
  const [matchTime, setMatchTime] = useState('21:00');
  const [matchStartNow, setMatchStartNow] = useState(true);
  const [lastMatchRoomCode, setLastMatchRoomCode] = useState<string | null>(null);
  const [adminAlias, setAdminAlias] = useState('psk');
  const [adminActionToast, setAdminActionToast] = useState<string | null>(null);

  // Selected career edit, offer & mission controls
  const [editSalary, setEditSalary] = useState('');
  const [editBank, setEditBank] = useState('');
  const [editOvr, setEditOvr] = useState('');
  const [editFame, setEditFame] = useState('');
  const [offerClubId, setOfferClubId] = useState('psk_legends');
  const [offerSalary, setOfferSalary] = useState('75000');
  const [offerBonus, setOfferBonus] = useState('150000');
  const [missionTitle, setMissionTitle] = useState('');
  const [missionDesc, setMissionDesc] = useState('');
  const [missionCash, setMissionCash] = useState('50000');
  const [missionOvr, setMissionOvr] = useState('1');
  const [missionPrizeText, setMissionPrizeText] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [sendingMsgId, setSendingMsgId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedCareerId, setSelectedCareerId] = useState<string | null>(null);

  const loadOverview = async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [res, sugList, spRes] = await Promise.all([
        fetchAdminAccountsApi(token),
        fetchAdminSuggestionsApi(token).catch(() => [] as GameSuggestion[]),
        fetchSpecialClubsApi(token).catch(() => ({ specialClubs: [], specialMatches: [] })),
      ]);
      setData(res);
      setSuggestions(sugList);
      setSpecialClubs(spRes.specialClubs as SpecialAdminClub[]);
      setSpecialMatches(spRes.specialMatches as SpecialMatchSchedule[]);
      if (res.accounts.length > 0) {
        setSelectedAccountId((prev) =>
          prev && res.accounts.some((a) => a.id === prev) ? prev : res.accounts[0].id
        );
      }
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات الحسابات.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadOverview(false);
  }, [token]);

  useEffect(() => {
    if (activeTab !== 'suggestions') return;
    const timer = window.setInterval(() => {
      void fetchAdminSuggestionsApi(token)
        .then((sugList) => setSuggestions(sugList))
        .catch(() => {
          // ignore silent poll errors
        });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeTab, token]);

  const handleReviewSuggestion = async (
    id: string,
    status: 'in_progress' | 'implemented' | 'rejected'
  ) => {
    setReviewingId(id);
    setError(null);
    try {
      const updated = await reviewAdminSuggestionApi(token, id, status);
      setSuggestions((prev) => prev.map((s) => (s.id === id ? updated : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الاقتراح.');
    } finally {
      setReviewingId(null);
    }
  };

  const handleSendAdminReply = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const text = (replyDrafts[id] ?? '').trim();
    if (!text) return;
    setSendingMsgId(id);
    setError(null);
    try {
      const updated = await sendSuggestionMessageApi(token, id, text);
      setSuggestions((prev) => prev.map((s) => (s.id === id ? updated : s)));
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الرسالة.');
    } finally {
      setSendingMsgId(null);
    }
  };

  const pendingSuggestionsCount = suggestions.filter((s) => s.status === 'pending').length;
  const inProgressSuggestionsCount = suggestions.filter((s) => s.status === 'in_progress').length;

  const filteredAccounts = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    if (!q) return data.accounts;
    return data.accounts.filter(
      (acc) =>
        acc.displayName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.careers.some((c) => c.profile.fullName.toLowerCase().includes(q))
    );
  }, [data, query]);

  const selectedAccount: AdminOverviewAccount | null =
    filteredAccounts.find((a) => a.id === selectedAccountId) ?? filteredAccounts[0] ?? null;

  const selectedCareer: CareerState | null =
    selectedAccount?.careers.find((c) => c.id === selectedCareerId) ??
    selectedAccount?.careers[0] ??
    null;

  return (
    <div className="min-h-screen bg-[#080d14] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="px-3 sm:px-6 py-3 sm:py-4 border-b border-slate-800/80 bg-[#0a101a] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-extrabold font-display text-white truncate">
              لوحة تحكم الإدارة — مسيرة أسطورة 3D
            </div>
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">
              المشرف: <strong className="text-amber-300">{adminInfo.name}</strong> ({adminInfo.email}) ·
              مراقبة جميع الحسابات والأعمال والاقتراحات
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onBackToGame && (
            <button
              type="button"
              onClick={onBackToGame}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
            >
              <span>🎮 العودة للعبة والمسيرات</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث مباشر
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Global Summary Strip */}
        <section className="p-4 rounded-2xl bg-gradient-to-l from-amber-950/40 via-[#0d1522] to-emerald-950/30 border border-amber-500/35 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-extrabold text-amber-300">
              🌍 دخول العالم المفتوح كأدمن ({adminInfo.name}) أو باسم مستعار
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              ادخل العالم المفتوح وقصرك مباشرة باسمك أو بأي اسم مستعار، والعب مع أي لاعب أو أوصل أبناءك المتبنين للمدرسة.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={adminAlias}
              onChange={(e) => setAdminAlias(e.target.value)}
              placeholder="الاسم أو الاسم المستعار (مثل: psk)"
              className="px-3 py-2 rounded-xl bg-[#080d14] border border-slate-700 text-xs text-white w-52"
            />
            <button
              type="button"
              disabled={enteringCareer}
              onClick={async () => {
                try {
                  setEnteringCareer(true);
                  const res = await adminEnterGroundsApi(token, adminAlias.trim() || 'psk');
                  onEnterPlayerCareer?.(res.token, res.account, res.careerId, null, true);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'تعذر دخول العالم المفتوح.');
                } finally {
                  setEnteringCareer(false);
                }
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
            >
              🌍 دخول العالم المفتوح الآن
            </button>
          </div>
        </section>

        <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="p-4 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              إجمالي الحسابات المسجلة
            </div>
            <div className="text-2xl font-extrabold font-mono-num text-white mt-1">
              {data?.stats.totalAccounts ?? 0}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">إجمالي المسيرات المفتوحة</div>
            <div className="text-2xl font-extrabold font-mono-num text-emerald-400 mt-1">
              {data?.stats.totalCareers ?? 0}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">الأهداف المسجلة عالمياً</div>
            <div className="text-2xl font-extrabold font-mono-num text-amber-400 mt-1">
              {data?.stats.totalGoals ?? 0}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">أعلى تقييم OVR</div>
            <div className="text-2xl font-extrabold font-mono-num text-sky-400 mt-1">
              {data?.stats.highestOvr ?? 0}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-sky-400" />
              غرف الأونلاين النشطة
            </div>
            <div className="text-2xl font-extrabold font-mono-num text-white mt-1">
              {data?.stats.totalOnlineRooms ?? 0}
            </div>
          </div>
        </section>

        {/* Admin Section Switcher */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('accounts')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 border ${
              activeTab === 'accounts'
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : 'bg-[#0d1522] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Users className="w-4 h-4" />
            الحسابات والمسيرات ({data?.stats.totalAccounts ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('suggestions')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 border ${
              activeTab === 'suggestions'
                ? 'bg-amber-600 border-amber-500 text-white'
                : 'bg-[#0d1522] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Lightbulb className="w-4 h-4" />
            اقتراحات اللاعبين ({suggestions.length})
            {pendingSuggestionsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-mono-num">
                {pendingSuggestionsCount} جديد
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('special_clubs')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 border ${
              activeTab === 'special_clubs'
                ? 'bg-yellow-600 border-yellow-400 text-slate-950'
                : 'bg-[#0d1522] border-slate-800 text-yellow-300 hover:border-yellow-500/50'
            }`}
          >
            <Trophy className="w-4 h-4" />
            👑 أندية أساطير PSK والمباريات ({specialClubs.length})
          </button>
        </div>

        {adminActionToast && (
          <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/60 text-emerald-200 text-xs font-bold">
            {adminActionToast}
          </div>
        )}

        {activeTab === 'special_clubs' && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-2xl bg-[#0d1522] border border-yellow-500/40 space-y-4">
              <h2 className="text-lg font-extrabold text-yellow-300">👑 الأندية الذهبية الخاصة (PSK)</h2>
              <p className="text-xs text-slate-400">
                هذه الأندية لا يلعب فيها أحد إلا بدعوة من الإدارة، وتصل عروضها للاعبين باللون الذهبي مع احتفاظهم بأنديتهم السابقة!
              </p>
              <div className="space-y-2">
                {specialClubs.map((sc) => (
                  <div
                    key={sc.id}
                    className="p-3 rounded-xl bg-gradient-to-l from-yellow-950/40 to-[#080d14] border border-yellow-500/40 flex items-center justify-between"
                  >
                    <span className="font-extrabold text-yellow-300 text-sm">👑 {sc.name}</span>
                    <span className="text-[11px] font-mono-num text-slate-400">{sc.id}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-2 border-t border-slate-800">
                <input
                  type="text"
                  value={newSpecialClubName}
                  onChange={(e) => setNewSpecialClubName(e.target.value)}
                  placeholder="اسم نادي جديد (مثل: نجوم المملكة PSK)..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[#080d14] border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newSpecialClubName.trim()) return;
                    const res = await createSpecialClubApi(token, newSpecialClubName.trim());
                    setSpecialClubs(res.specialClubs as SpecialAdminClub[]);
                    setNewSpecialClubName('');
                    setAdminActionToast(`✓ تم إنشاء النادي الذهبي: ${res.club.name}`);
                  }}
                  className="px-4 py-2 rounded-xl bg-yellow-500 hover:bg-yellow-400 text-slate-950 text-xs font-extrabold"
                >
                  + فتح نادي جديد
                </button>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
              <h2 className="text-lg font-extrabold text-white">📅 جدولة مباراة للأندية الخاصة وإشعار الأعضاء</h2>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="text-slate-400 block mb-1">النادي الأول</label>
                  <select
                    value={matchHomeId}
                    onChange={(e) => setMatchHomeId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#080d14] border border-slate-700 text-white"
                  >
                    {specialClubs.map((sc) => (
                      <option key={sc.id} value={sc.id}>{sc.name} (خاص)</option>
                    ))}
                    {CLUBS.map((cl) => (
                      <option key={cl.id} value={cl.id}>{cl.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">النادي المنافس</label>
                  <select
                    value={matchAwayId}
                    onChange={(e) => setMatchAwayId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#080d14] border border-slate-700 text-white"
                  >
                    {specialClubs.map((sc) => (
                      <option key={sc.id} value={sc.id}>{sc.name} (خاص)</option>
                    ))}
                    {CLUBS.map((cl) => (
                      <option key={cl.id} value={cl.id}>{cl.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">يوم المباراة</label>
                  <input
                    type="text"
                    value={matchDay}
                    onChange={(e) => setMatchDay(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#080d14] border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">الساعة</label>
                  <input
                    type="text"
                    value={matchTime}
                    onChange={(e) => setMatchTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#080d14] border border-slate-700 text-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-amber-300 font-bold cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={matchStartNow}
                  onChange={(e) => setMatchStartNow(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
                ⚡ تبدأ فوراً الآن (سحب جميع أعضاء الفريقين المتصلين إلى الملعب مباشرة حتى لو كانوا في مباراة ثانية)
              </label>
              <button
                type="button"
                onClick={async () => {
                  const res = await adminScheduleSpecialMatchApi(token, {
                    homeClubId: matchHomeId,
                    awayClubId: matchAwayId,
                    matchDay: matchStartNow ? 'الآن فوراً ⚡' : matchDay,
                    matchTime: matchStartNow ? 'مباشر' : matchTime,
                    startImmediately: matchStartNow,
                  });
                  if (res.roomCode) {
                    setLastMatchRoomCode(res.roomCode);
                  }
                  setAdminActionToast(
                    matchStartNow
                      ? `⚡ تم فتح غرفة المباراة (${res.roomCode ?? ''}) وإدخال ${res.startedNowCount ?? res.notifiedCount} لاعب متصل! ادخل الغرفة لبدء المباراة.`
                      : `📣 تم جدولة المباراة وإرسال إشعار لـ ${res.notifiedCount} لاعب في النادي!`
                  );
                  void loadOverview(true);
                }}
                className={`w-full py-2.5 rounded-xl text-white text-xs font-extrabold ${
                  matchStartNow
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {matchStartNow
                  ? '⚡ فتح غرفة المباراة وإدخال الفريقين الآن'
                  : 'اعتماد المباراة وإرسال الإشعار للأعضاء 🔔'}
              </button>
              {lastMatchRoomCode && (
                <button
                  type="button"
                  disabled={enteringCareer}
                  onClick={async () => {
                    try {
                      setEnteringCareer(true);
                      const u = await adminEnterGroundsApi(token, adminAlias.trim() || 'psk');
                      onEnterPlayerCareer?.(u.token, u.account, u.careerId, lastMatchRoomCode, false);
                    } finally {
                      setEnteringCareer(false);
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold"
                >
                  ⚔️ دخول غرفة المباراة الآن ({lastMatchRoomCode}) وبدء اللعب
                </button>
              )}

              {specialMatches.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-800 max-h-48 overflow-y-auto">
                  <div className="text-xs font-bold text-slate-300">المباريات المجدولة:</div>
                  {specialMatches.map((m) => (
                    <div key={m.id} className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800 text-xs flex justify-between">
                      <span className="text-white font-bold">{m.homeClubName} × {m.awayClubName}</span>
                      <span className="text-amber-300 font-mono-num">{m.matchDay} · {m.matchTime}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'suggestions' ? (
          <section className="p-4 sm:p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-white">
                  صندوق اقتراحات اللاعبين والدردشة المباشرة
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  دردش مع صاحب الاقتراح مباشرة، وحدّد حالة المشروع (قيد الإنشاء، تم التنفيذ، أو مرفوض) لتصله فوراً.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono-num font-bold">
                <span className="text-amber-400">جديد: {pendingSuggestionsCount}</span>
                <span className="text-sky-400">قيد الإنشاء: {inProgressSuggestionsCount}</span>
              </div>
            </div>

            {suggestions.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                لم يرسل اللاعبون أي اقتراحات حتى الآن.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {suggestions.map((sug) => {
                  const statusBadge =
                    sug.status === 'implemented'
                      ? { label: 'تم التنفيذ ✓', cls: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' }
                      : sug.status === 'in_progress'
                        ? { label: 'قيد الإنشاء 🔨', cls: 'bg-sky-500/20 border-sky-500/40 text-sky-300' }
                        : sug.status === 'rejected'
                          ? { label: 'مرفوض ✗', cls: 'bg-rose-500/20 border-rose-500/40 text-rose-300' }
                          : { label: 'قيد المراجعة', cls: 'bg-amber-500/20 border-amber-500/40 text-amber-300' };

                  const messages = Array.isArray(sug.messages) ? sug.messages : [];
                  const draft = replyDrafts[sug.id] ?? '';

                  return (
                    <div
                      key={sug.id}
                      className="p-4 rounded-xl bg-[#080d14] border border-slate-800 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-block px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-bold mb-1">
                              {sug.category === 'new_game' ? '🎮 فكرة لعبة جديدة' : '✨ إضافة لنفس اللعبة'}
                            </span>
                            <h3 className="text-sm font-extrabold text-white">{sug.title}</h3>
                          </div>
                          <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                        </div>

                        <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {sug.details}
                        </p>

                        <div className="text-[11px] text-slate-500 flex flex-wrap gap-3 pt-1">
                          <span>من: <strong className="text-slate-300">{sug.authorName}</strong></span>
                          <span className="font-mono-num">
                            {new Date(sug.createdAt).toLocaleString('ar-SA')}
                          </span>
                        </div>

                        {sug.adminNote && (
                          <div className="p-2 rounded-lg bg-[#0d1522] border border-amber-500/30 text-[11px] text-amber-200">
                            ملاحظة سابقة: {sug.adminNote}
                          </div>
                        )}
                      </div>

                      {/* Two-Way Conversation Thread */}
                      <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                          <MessageCircle className="w-3.5 h-3.5 text-amber-400" />
                          <span>محادثة الاقتراح ({messages.length})</span>
                        </div>

                        {messages.length > 0 && (
                          <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 rounded-lg bg-[#0a101a] border border-slate-800">
                            {messages.map((msg) => {
                              const fromAdmin = msg.senderRole === 'admin';
                              return (
                                <div
                                  key={msg.id}
                                  className={`flex flex-col ${
                                    fromAdmin ? 'items-end' : 'items-start'
                                  }`}
                                >
                                  <div
                                    className={`max-w-[88%] px-3 py-1.5 rounded-xl border text-xs space-y-0.5 ${
                                      fromAdmin
                                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-100'
                                        : 'bg-sky-600/20 border-sky-500/40 text-sky-50'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 text-[10px] font-bold opacity-85">
                                      <span>{fromAdmin ? 'أنت (إدارة اللعبة)' : sug.authorName}</span>
                                      <span className="font-mono-num text-[9px] text-slate-400">
                                        {new Date(msg.createdAt).toLocaleTimeString('ar-SA', {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}
                                      </span>
                                    </div>
                                    <div className="leading-relaxed whitespace-pre-wrap break-words">
                                      {msg.text}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => void handleSendAdminReply(e, sug.id)}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            maxLength={500}
                            value={draft}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [sug.id]: e.target.value }))
                            }
                            placeholder="اكتب ردك للاعب في الدردشة..."
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500"
                          />
                          <button
                            type="submit"
                            disabled={sendingMsgId === sug.id || !draft.trim()}
                            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>إرسال</span>
                          </button>
                        </form>

                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            disabled={reviewingId === sug.id}
                            onClick={() => void handleReviewSuggestion(sug.id, 'in_progress')}
                            className={`min-h-[42px] px-2 py-2 rounded-lg text-white text-xs font-extrabold flex items-center justify-center gap-1 transition-colors ${
                              sug.status === 'in_progress'
                                ? 'bg-sky-600 ring-2 ring-sky-300/70'
                                : 'bg-sky-600/80 hover:bg-sky-500'
                            } disabled:opacity-50`}
                          >
                            <Hammer className="w-3.5 h-3.5 shrink-0" />
                            <span>قيد الإنشاء</span>
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === sug.id}
                            onClick={() => void handleReviewSuggestion(sug.id, 'implemented')}
                            className={`min-h-[42px] px-2 py-2 rounded-lg text-white text-xs font-extrabold flex items-center justify-center gap-1 transition-colors ${
                              sug.status === 'implemented'
                                ? 'bg-emerald-600 ring-2 ring-emerald-300/70'
                                : 'bg-emerald-600/80 hover:bg-emerald-500'
                            } disabled:opacity-50`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>تم التنفيذ ✓</span>
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === sug.id}
                            onClick={() => void handleReviewSuggestion(sug.id, 'rejected')}
                            className={`min-h-[42px] px-2 py-2 rounded-lg text-white text-xs font-extrabold flex items-center justify-center gap-1 transition-colors ${
                              sug.status === 'rejected'
                                ? 'bg-rose-600 ring-2 ring-rose-300/70'
                                : 'bg-rose-600/80 hover:bg-rose-500'
                            } disabled:opacity-50`}
                          >
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>رفض ✗</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
        /* Main Split Layout: Accounts List & Full Account/Career Inspector */
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Accounts Column */}
          <div className="lg:col-span-4 p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">كل الحسابات في اللعبة</h2>
              <span className="text-xs font-mono-num text-slate-400">{filteredAccounts.length}</span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث بالاسم أو الايميل أو اسم اللاعب..."
                className="w-full pr-9 pl-3 py-2 rounded-lg bg-[#080d14] border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            {filteredAccounts.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                لا توجد حسابات مطابقة بعد.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[640px] overflow-y-auto">
                {filteredAccounts.map((acc) => {
                  const active = selectedAccount?.id === acc.id;
                  const accSugCount = suggestions.filter((s) => s.authorAccountId === acc.id).length;
                  const openedNames = acc.careers.map((c) => c.profile.fullName).join('، ');
                  return (
                    <button
                      type="button"
                      key={acc.id}
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        setSelectedCareerId(acc.careers[0]?.id ?? null);
                      }}
                      className={`w-full p-3.5 rounded-xl text-right border transition-colors ${
                        active
                          ? 'bg-emerald-950/45 border-emerald-500'
                          : 'bg-[#080d14] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm text-white truncate flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              acc.isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
                            }`}
                            title={acc.isOnline ? 'متصل الآن' : 'غير متصل'}
                          />
                          {acc.displayName}
                        </div>
                        <span className="text-xs font-mono-num text-emerald-400 shrink-0">
                          {acc.careers.length} / 5 مهن
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono-num truncate mt-0.5 flex items-center justify-between">
                        <span>{acc.email}</span>
                        {acc.isOnline && (
                          <span className="text-[10px] text-emerald-300 font-bold">
                            {acc.inGrounds ? 'في الساحة' : acc.onlineRoomCode ? `غرفة ${acc.onlineRoomCode}` : 'متصل'}
                          </span>
                        )}
                      </div>
                      {openedNames && (
                        <div className="text-[11px] text-sky-300 truncate mt-1">
                          المفتوح: {openedNames}
                        </div>
                      )}
                      <div className="text-[10px] text-slate-500 mt-1 font-mono-num flex items-center justify-between gap-2">
                        <span>التسجيل: {new Date(acc.createdAt).toLocaleDateString('ar-SA')}</span>
                        {accSugCount > 0 && (
                          <span className="text-amber-400">{accSugCount} اقتراح</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Inspector Column */}
          <div className="lg:col-span-8 space-y-6">
            {!selectedAccount ? (
              <div className="p-12 rounded-2xl bg-[#0d1522] border border-slate-800 text-center text-sm text-slate-400">
                اختر حساباً من القائمة لعرض مسيراته وجميع بياناته.
              </div>
            ) : (
              <>
                {/* Account Header + Saved Careers Selector */}
                <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                        <User className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-xl font-extrabold text-white">
                            {selectedAccount.displayName}
                          </h2>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              selectedAccount.isOnline
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {selectedAccount.isOnline ? '🟢 متصل الآن' : '⚪ غير متصل'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 font-mono-num">
                          الايميل: <span className="text-white">{selectedAccount.email}</span> · الرمز:{' '}
                          <span className="text-amber-300 font-bold">
                            {selectedAccount.passwordPlain ?? 'غير مسجل'}
                          </span>{' '}
                          · المعرف: {selectedAccount.id}
                        </div>
                        {selectedAccount.careers.some((c) => c.phoneNumber) && (
                          <div className="text-xs text-teal-300 font-mono-num mt-1">
                            📱 أرقام الجوال:{' '}
                            {selectedAccount.careers
                              .map((c) => (c.phoneNumber ? `${c.profile.fullName}: ${c.phoneNumber}` : null))
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-left text-xs text-slate-400 font-mono-num">
                      <div>تاريخ الإنشاء: {new Date(selectedAccount.createdAt).toLocaleString('ar-SA')}</div>
                      {selectedAccount.lastLoginAt && (
                        <div>آخر دخول: {new Date(selectedAccount.lastLoginAt).toLocaleString('ar-SA')}</div>
                      )}
                    </div>
                  </div>

                  {/* Careers Tabs for this account */}
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-slate-300">
                      المسيرات المفتوحة في هذا الحساب ({selectedAccount.careers.length} / 5)
                    </div>
                    {selectedAccount.careers.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 text-xs text-slate-400">
                        لم يفتح هذا الحساب أي مسيرة بعد.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {selectedAccount.careers.map((c) => {
                          const club = getClubById(c.contract.clubId);
                          const isSelected = selectedCareer?.id === c.id;
                          return (
                            <button
                              type="button"
                              key={c.id}
                              onClick={() => setSelectedCareerId(c.id)}
                              className={`p-3 rounded-xl text-right border transition-colors ${
                                isSelected
                                  ? 'bg-emerald-950/50 border-emerald-500'
                                  : 'bg-[#080d14] border-slate-800 hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-sm text-white truncate">
                                  {c.profile.fullName}
                                </span>
                                <span className="font-mono-num text-xs font-extrabold text-emerald-400">
                                  {c.ovr} OVR
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                {club.name} · {c.profile.primaryPosition} · {c.profile.age} سنة
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono-num mt-1">
                                م{c.season} أ{c.week} · {c.totalGoals} هدف · ${c.bankBalance.toLocaleString()}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Full Career Deep Data Inspector */}
                {selectedCareer && (
                  <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                      <div>
                        <div className="text-xs text-emerald-400 font-semibold">
                          البيانات الكاملة للمسيرة ·{' '}
                          {selectedCareer.phase === 'active'
                            ? 'لاعب نشط'
                            : selectedCareer.phase === 'manager'
                              ? 'مدير فني'
                              : 'معتزل'}
                          {selectedCareer.phoneNumber && (
                            <span className="text-teal-300 font-mono-num mr-2">
                              · 📱 {selectedCareer.phoneNumber}
                            </span>
                          )}
                        </div>
                        <h3 className="text-2xl font-extrabold text-white mt-0.5">
                          {selectedCareer.profile.fullName} ({selectedCareer.profile.nationality})
                        </h3>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button
                            type="button"
                            disabled={enteringCareer}
                            onClick={async () => {
                              try {
                                setEnteringCareer(true);
                                const res = await impersonateAccountApi(
                                  token,
                                  selectedAccount.id,
                                  selectedCareer.id
                                );
                                onEnterPlayerCareer?.(
                                  res.token,
                                  res.account,
                                  res.careerId,
                                  selectedAccount.onlineRoomCode
                                );
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'تعذر دخول المهنة.');
                              } finally {
                                setEnteringCareer(false);
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                          >
                            🎮 دخول هذه المهنة واللعب فيها
                          </button>
                          {selectedAccount.onlineRoomCode && (
                            <button
                              type="button"
                              disabled={enteringCareer}
                              onClick={async () => {
                                try {
                                  setEnteringCareer(true);
                                  const res = await impersonateAccountApi(
                                    token,
                                    selectedAccount.id,
                                    selectedCareer.id
                                  );
                                  onEnterPlayerCareer?.(
                                    res.token,
                                    res.account,
                                    res.careerId,
                                    selectedAccount.onlineRoomCode
                                  );
                                } finally {
                                  setEnteringCareer(false);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold"
                            >
                              ⚔️ دخول الغرفة ({selectedAccount.onlineRoomCode}) واللعب معه
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await adminAdoptPlayerApi(token, {
                                  targetAccountId: selectedAccount.id,
                                  targetCareerId: selectedCareer.id,
                                });
                                if (res.updatedAdminAccount) {
                                  onAdminAccountUpdated?.(res.updatedAdminAccount);
                                }
                                setAdminActionToast(`👶 ${res.message} (إجمالي أبنائك الآن: ${res.childrenCount})`);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'تعذر تبنّي اللاعب.');
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold"
                          >
                            👶 تبنّي اللاعب كابني فوراً (يسكن معي وأوديه المدرسة)
                          </button>
                        </div>
                        {/* Direct Message to Player from Admin */}
                        <div className="flex gap-2 mt-2.5 max-w-md">
                          <input
                            type="text"
                            value={dmDraft}
                            onChange={(e) => setDmDraft(e.target.value)}
                            placeholder={`راسل ${selectedCareer.profile.fullName} مباشرة على جواله...`}
                            className="flex-1 px-3 py-1.5 rounded-lg bg-[#080d14] border border-slate-700 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (!dmDraft.trim()) return;
                              try {
                                await adminDirectMessageApi(
                                  token,
                                  selectedAccount.id,
                                  selectedCareer.phoneNumber ?? '',
                                  dmDraft.trim()
                                );
                                setDmDraft('');
                                setDmFeedback(`✓ تم إرسال الرسالة إلى ${selectedCareer.profile.fullName}`);
                                window.setTimeout(() => setDmFeedback(null), 3000);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'تعذر إرسال الرسالة.');
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1"
                          >
                            <Send className="w-3.5 h-3.5" />
                            إرسال
                          </button>
                        </div>
                        {dmFeedback && (
                          <div className="text-[11px] text-emerald-400 font-bold mt-1">{dmFeedback}</div>
                        )}

                        {/* Super-Admin Edit Career / Send Offer / Assign Mission */}
                        <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 mt-4">
                          {/* 1. Edit Career Stats & Salary */}
                          <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800 space-y-2 text-xs">
                            <div className="font-extrabold text-amber-300">✏️ تعديل الراتب والبيانات</div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="number"
                                value={editSalary}
                                onChange={(e) => setEditSalary(e.target.value)}
                                placeholder={`الراتب (${selectedCareer.contract.weeklySalary})`}
                                className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                              <input
                                type="number"
                                value={editBank}
                                onChange={(e) => setEditBank(e.target.value)}
                                placeholder={`البنك (${selectedCareer.bankBalance})`}
                                className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                              <input
                                type="number"
                                value={editOvr}
                                onChange={(e) => setEditOvr(e.target.value)}
                                placeholder={`OVR (${selectedCareer.ovr})`}
                                className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                              <input
                                type="number"
                                value={editFame}
                                onChange={(e) => setEditFame(e.target.value)}
                                placeholder={`الشهرة (${selectedCareer.fame})`}
                                className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminEditCareerApi(token, {
                                  accountId: selectedAccount.id,
                                  careerId: selectedCareer.id,
                                  ...(editSalary ? { weeklySalary: Number(editSalary) } : {}),
                                  ...(editBank ? { bankBalance: Number(editBank) } : {}),
                                  ...(editOvr ? { ovr: Number(editOvr) } : {}),
                                  ...(editFame ? { fame: Number(editFame) } : {}),
                                });
                                setAdminActionToast(`✓ تم تعديل بيانات ${selectedCareer.profile.fullName}`);
                                void loadOverview(true);
                              }}
                              className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold"
                            >
                              حفظ التعديلات
                            </button>
                          </div>

                          {/* 2. Send Offer from ANY Club or PSK Legends */}
                          <div className="p-3 rounded-xl bg-[#080d14] border border-yellow-500/40 space-y-2 text-xs">
                            <div className="font-extrabold text-yellow-300">👑 إرسال عرض نادي / أساطير PSK</div>
                            <select
                              value={offerClubId}
                              onChange={(e) => setOfferClubId(e.target.value)}
                              className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                            >
                              {specialClubs.map((sc) => (
                                <option key={sc.id} value={sc.id}>👑 {sc.name} (عرض ذهبي)</option>
                              ))}
                              {CLUBS.map((cl) => (
                                <option key={cl.id} value={cl.id}>{cl.name}</option>
                              ))}
                            </select>
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="number"
                                value={offerSalary}
                                onChange={(e) => setOfferSalary(e.target.value)}
                                placeholder="الراتب الأسبوعي"
                                className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                              <input
                                type="number"
                                value={offerBonus}
                                onChange={(e) => setOfferBonus(e.target.value)}
                                placeholder="مكافأة التوقيع"
                                className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminSendOfferApi(token, {
                                  accountId: selectedAccount.id,
                                  careerId: selectedCareer.id,
                                  clubId: offerClubId,
                                  weeklySalary: Number(offerSalary) || 50000,
                                  goalBonus: 5000,
                                  signingBonus: Number(offerBonus) || 100000,
                                  years: 3,
                                });
                                setAdminActionToast(`👑 تم إرسال العرض إلى ${selectedCareer.profile.fullName}!`);
                                void loadOverview(true);
                              }}
                              className="w-full py-1.5 rounded-lg bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-extrabold"
                            >
                              إرسال العرض للاعب 📩
                            </button>
                          </div>

                          {/* 3. Assign Custom Mission */}
                          <div className="p-3 rounded-xl bg-[#080d14] border border-emerald-500/40 space-y-2 text-xs">
                            <div className="font-extrabold text-emerald-300">🎯 إرسال مهمة مخصصة بجائزة</div>
                            <input
                              type="text"
                              value={missionTitle}
                              onChange={(e) => setMissionTitle(e.target.value)}
                              placeholder="عنوان المهمة..."
                              className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                            />
                            <div className="grid grid-cols-3 gap-1">
                              <input
                                type="number"
                                value={missionCash}
                                onChange={(e) => setMissionCash(e.target.value)}
                                placeholder="جائزة $"
                                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                              <input
                                type="number"
                                value={missionOvr}
                                onChange={(e) => setMissionOvr(e.target.value)}
                                placeholder="+OVR"
                                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                              <input
                                type="text"
                                value={missionPrizeText}
                                onChange={(e) => setMissionPrizeText(e.target.value)}
                                placeholder="جائزة أخرى"
                                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminAssignMissionApi(token, {
                                  accountId: selectedAccount.id,
                                  careerId: selectedCareer.id,
                                  title: missionTitle || 'مهمة خاصة من الإدارة',
                                  description: missionDesc || 'أنجز المهمة واستلم الجائزة فوراً!',
                                  rewardCash: Number(missionCash) || 25000,
                                  rewardOvr: Number(missionOvr) || 0,
                                  rewardText: missionPrizeText,
                                });
                                setMissionTitle('');
                                setMissionDesc('');
                                setAdminActionToast(`🎯 تم إرسال المهمة إلى ${selectedCareer.profile.fullName}`);
                                void loadOverview(true);
                              }}
                              className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                            >
                              إرسال المهمة والجائزة 🎁
                            </button>
                          </div>
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          المركز: {POSITION_LABELS_AR[selectedCareer.profile.primaryPosition]} · الطول:{' '}
                          {selectedCareer.profile.heightCm} سم · الوزن: {selectedCareer.profile.weightKg} كجم ·
                          القدم:{' '}
                          {selectedCareer.profile.preferredFoot === 'right'
                            ? 'يمنى'
                            : selectedCareer.profile.preferredFoot === 'left'
                              ? 'يسرى'
                              : 'كلتاهما'}{' '}
                          · الصعوبة:{' '}
                          {selectedCareer.difficulty === 'easy'
                            ? 'سهل'
                            : selectedCareer.difficulty === 'medium'
                              ? 'متوسط'
                              : 'صعب'}
                        </div>
                      </div>
                      <div className="px-4 py-2 rounded-xl bg-[#080d14] border border-emerald-500/40 text-center">
                        <div className="text-[10px] text-slate-400">التقييم العام</div>
                        <div className="text-2xl font-extrabold font-mono-num text-emerald-400">
                          {selectedCareer.ovr} OVR
                        </div>
                      </div>
                    </div>

                    {/* KPI & Finances Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                        <div className="text-slate-400">النادي والعقد</div>
                        <div className="font-bold text-white mt-1">
                          {getClubById(selectedCareer.contract.clubId).name}
                        </div>
                        <div className="text-[11px] text-emerald-400 font-mono-num">
                          ${selectedCareer.contract.weeklySalary.toLocaleString()}/أسبوع · #
                          {selectedCareer.contract.jerseyNumber} ({selectedCareer.contract.yearsRemaining} سنين)
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                        <div className="text-slate-400">الرصيد البنكي</div>
                        <div className="font-extrabold text-amber-400 text-base font-mono-num mt-1">
                          ${selectedCareer.bankBalance.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          المتابعون: {selectedCareer.followers.toLocaleString()}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                        <div className="text-slate-400">الإحصائيات</div>
                        <div className="font-bold text-white font-mono-num mt-1">
                          {selectedCareer.totalMatches} م · {selectedCareer.totalGoals} هدف ·{' '}
                          {selectedCareer.totalAssists} صناعة
                        </div>
                        <div className="text-[11px] text-sky-400 font-mono-num">
                          متوسط التقييم: {selectedCareer.avgRating.toFixed(1)} · الشهرة:{' '}
                          {selectedCareer.fame}/100
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                        <div className="text-slate-400">المنتخب وكأس العالم</div>
                        <div className="font-bold text-white mt-1">
                          {selectedCareer.nationalTeamCalledUp ? 'مستدعى دولياً' : 'لم يُستدعَ بعد'}
                        </div>
                        <div className="text-[11px] text-amber-300 font-mono-num">
                          {selectedCareer.nationalCaps} مباراة · {selectedCareer.nationalGoals} هدف ·{' '}
                          {selectedCareer.worldCupsWon ?? 0} كأس عالم
                        </div>
                      </div>
                    </div>

                    {/* Attributes & Assets */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2.5">
                        <div className="text-xs font-bold text-white">المؤشرات الفنية الكاملة</div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                          {[
                            { label: 'السرعة', val: selectedCareer.attributes.pace },
                            { label: 'التسديد', val: selectedCareer.attributes.shooting },
                            { label: 'التمرير', val: selectedCareer.attributes.passing },
                            { label: 'المراوغة', val: selectedCareer.attributes.dribbling },
                            { label: 'الدفاع', val: selectedCareer.attributes.defending },
                            { label: 'البدنية', val: selectedCareer.attributes.physical },
                            { label: 'الحراسة', val: selectedCareer.attributes.goalkeeping },
                            { label: 'اللياقة', val: selectedCareer.fitness },
                          ].map((at) => (
                            <div key={at.label} className="flex justify-between border-b border-slate-800/60 pb-1">
                              <span className="text-slate-400">{at.label}</span>
                              <span className="font-mono-num font-bold text-emerald-400">{at.val}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2.5 text-xs">
                        <div className="font-bold text-white">الممتلكات والعائلة والبطولات</div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <Car className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>
                            السيارات المملوكة:{' '}
                            {selectedCareer.cars
                              .filter((c) => c.owned)
                              .map((c) => c.name)
                              .join('، ') || 'لا يوجد'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <Home className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>
                            العقارات المملوكة:{' '}
                            {selectedCareer.properties
                              .filter((p) => p.owned)
                              .map((p) => p.name)
                              .join('، ') || 'لا يوجد'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>
                            البطولات ({selectedCareer.trophies.length}):{' '}
                            {selectedCareer.trophies.map((t) => t.title).join('، ') || 'لا توجد بطولات بعد'}
                          </span>
                        </div>
                        <div className="text-slate-300">
                          الحالة الاجتماعية:{' '}
                          {selectedCareer.family.maritalStatus === 'married'
                            ? `متزوج من ${selectedCareer.family.spouseName} (${selectedCareer.family.children.length} أبناء)`
                            : 'أعزب'}
                        </div>
                        <div className="text-slate-300">
                          عقود الرعاية النشطة:{' '}
                          {selectedCareer.sponsors
                            .filter((s) => s.active)
                            .map((s) => s.brandName)
                            .join('، ') || 'لا يوجد'}
                        </div>
                      </div>
                    </div>

                    {/* Recent Matches */}
                    {selectedCareer.recentMatches.length > 0 && (
                      <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
                        <div className="text-xs font-bold text-white">سجل آخر المباريات</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {selectedCareer.recentMatches.slice(0, 6).map((m, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg bg-[#0d1522] border border-slate-800 flex items-center justify-between text-xs"
                            >
                              <span>
                                ضد {getClubById(m.awayClubId).shortName} ({m.homeScore}-{m.awayScore}) ·{' '}
                                {m.playerGoals} هدف
                              </span>
                              <span className="font-mono-num font-bold text-amber-400">
                                {m.playerRating.toFixed(1)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
        )}
      </main>
    </div>
  );
}
