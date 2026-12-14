import { useEffect, useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  Calendar,
  Car,
  Check,
  Compass,
  Download,
  Heart,
  Home,
  Lightbulb,
  Menu,
  SkipForward,
  Smartphone,
  Swords,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  CLUBS,
  INVESTABLE_COMPANIES,
  LAND_BUILD_OPTIONS,
  POSITION_LABELS_AR,
  WEDDING_HALL_TIERS,
  getClubPurchasePrice,
} from '../data/clubs';
import {
  FamilyActivityType,
  computeMarketValue,
  createCustomClub,
  getClubById,
  getCurrentFixture,
  getNationalMatchInfo,
  getPrivateTrainingBonus,
  getTotalWeeklyIncomeBreakdown,
  getWeeklyPassiveIncome,
  investInCompany,
  isTransferWindowOpen,
  marryWithWedding,
  performPrayer,
  registerChildInAcademy,
  retireInternationally,
  togglePropertyRent,
} from '../engine/careerLogic';
import {
  GlobalClubOwnershipMap,
  claimGlobalClubOwnershipApi,
  fetchGlobalClubOwnershipApi,
} from '../engine/accountStorage';
import { tryUnlockOrientation } from '../engine/deviceControl';
import {
  CareerState,
  LandBuildType,
  TrainingDrillType,
  WeatherCondition,
} from '../types/career';
import { ControlSettingsButton, DeviceSwitcherCompact } from './DeviceControlSelector';
import type { PhoneScreenRoute } from './PhoneModal';

interface CareerHubViewProps {
  token: string;
  myAccountId?: string;
  career: CareerState;
  onUpdateCareer?: (updater: (prev: CareerState) => CareerState) => void;
  muted: boolean;
  onToggleMute: () => void;
  onStartTraining: (drill: TrainingDrillType) => void;
  onStartMatch: (isNationalTeam?: boolean, isManagerMode?: boolean) => void;
  onStartFamilyMatch?: () => void;
  onSkipWeek: () => void;
  nextWeather: WeatherCondition;
  onChangeWeather: (w: WeatherCondition) => void;
  onOpenCeremonyOrPress: () => void;
  onOpenSeasonAwards: () => void;
  onOpenHouse3D: () => void;
  onOpenGrounds3D?: () => void;
  onOpenPhone: (route?: PhoneScreenRoute) => void;
  unreadDirectCount?: number;
  onOpenOffer: (offerId: string) => void;
  onRenewContract: () => void;
  onRespondRivalQuote: (rivalId: string, tone: 'respect' | 'challenge') => void;
  onResolveSocialDilemma: (choiceId: 'humble' | 'bold' | 'viral') => void;
  onResolveBusinessEvent: (optionId: 'invest' | 'safe' | 'promo') => void;
  onMentorChild: (childId: string, focus: 'technique' | 'mentality' | 'academy') => void;
  onMarrySpouse: (spouseName?: string) => void;
  onRequestChild: (gender?: 'boy' | 'girl') => void;
  onConfirmChildName: (name: string) => void;
  onFamilyActivity: (
    activity: FamilyActivityType,
    childId?: string
  ) => void;
  onBuyClub?: (clubId: string) => void;
  onSignSonToClub?: (childId: string) => void;
  onToggleOwnedClubStarter?: (playerId: string) => void;
  onCompleteAdminMission?: (missionId: string) => void;
  lastSavedAt?: number;
  onSignSponsor: (sponsorId: string) => void;
  onShootAd: (sponsorId: string) => void;
  onBuyCar: (carId: string) => void;
  onBuyProperty: (propId: string) => void;
  onBuildOnLand: (propId: string, buildType: Exclude<LandBuildType, 'none'>) => void;
  onSetActiveHouse: (propId: string) => void;
  onRetireChoose: (mode: 'manager' | 'retired_life') => void;
  onAdvanceRetiredWeek: () => void;
  onUpdateManagerSettings: (
    formation: '4-3-3' | '4-2-3-1' | '3-5-2' | '4-4-2',
    mentality: 'defensive' | 'balanced' | 'attacking' | 'gegenpress'
  ) => void;
  onManagerSignPlayer: (player: { name: string; pos: 'ST' | 'CM' | 'CB'; ovr: number; price: number }) => void;
  accountName: string;
  savedCareersCount: number;
  maxCareers: number;
  onOpenCareersManager: () => void;
  onNewCareer: () => void;
  onOpenOnlineCareer: () => void;
}

type HubTab = 'overview' | 'seasons' | 'transfers' | 'realestate' | 'lifestyle' | 'family';

export default function CareerHubView(props: CareerHubViewProps) {
  const { career } = props;
  const [tab, setTab] = useState<HubTab>('overview');
  const [retireModal, setRetireModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [deadlineClock, setDeadlineClock] = useState(118);
  const [spouseInput, setSpouseInput] = useState('سارة العتيبي');
  const [babyNameInput, setBabyNameInput] = useState('');
  const [familyFeedback, setFamilyFeedback] = useState<string | null>(null);
  const [globalClubsOwnership, setGlobalClubsOwnership] = useState<GlobalClubOwnershipMap>({});
  const [customClubName, setCustomClubName] = useState('نادي النخبة الرياضي');
  const [customStadiumName, setCustomStadiumName] = useState('استاد الأبطال');
  const [customClubColor, setCustomClubColor] = useState('#10b981');
  const [selectedWeddingTierId, setSelectedWeddingTierId] = useState(WEDDING_HALL_TIERS[0].id);

  useEffect(() => {
    if (!props.token) return;
    fetchGlobalClubOwnershipApi(props.token)
      .then((res) => setGlobalClubsOwnership(res ?? {}))
      .catch(() => {});
  }, [props.token]);

  useEffect(() => {
    if (career.family.pendingNewChildPrompt) {
      setBabyNameInput(career.family.pendingNewChildPrompt.suggestedName);
    }
  }, [career.family.pendingNewChildPrompt]);

  const handleExportCareerJson = () => {
    const blob = new Blob([JSON.stringify(career, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `legend-career-${career.profile.fullName.replace(/\s+/g, '_')}-s${career.season}w${career.week}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    tryUnlockOrientation();
  }, []);

  const club = getClubById(career.contract.clubId);
  const currentFixture = getCurrentFixture(career);
  const nextOpponent = getClubById(currentFixture.opponentId);
  const natInfo = getNationalMatchInfo(career);
  const windowStatus = isTransferWindowOpen(career.week, career.contract.yearsRemaining);
  const passiveIncome = getWeeklyPassiveIncome(career);
  const privateBonus = getPrivateTrainingBonus(career);
  const unreadMsgs = career.agentMessages.filter((m) => !m.read).length;
  const sortedStandings = [...career.standings].sort(
    (a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga)
  );

  const marketValue =
    career.marketValue ??
    computeMarketValue({
      ovr: career.ovr,
      profile: career.profile,
      fame: career.fame,
      trophiesCount: career.trophies.length,
      ballonDorsWon: career.ballonDorsWon,
      seasonGoals: career.seasonStats?.goals ?? 0,
    });

  const seasonStats = career.seasonStats ?? {
    season: career.season,
    matches: 0,
    goals: 0,
    assists: 0,
    ratingSum: 0,
    cleanSheets: 0,
    yellowCards: 0,
    cupStage: 'quarter' as const,
    continentalStage: club.tier <= 2 ? ('group' as const) : ('none' as const),
  };

  const seasonAvgRating =
    seasonStats.matches > 0 ? (seasonStats.ratingSum / seasonStats.matches).toFixed(2) : career.avgRating.toFixed(2);

  const primaryRival =
    (career.rivals ?? []).find((r) => r.clubId === nextOpponent.id) ?? career.rivals?.[0] ?? null;

  useEffect(() => {
    if (!windowStatus.isDeadlineDay) return;
    const t = window.setInterval(() => {
      setDeadlineClock((s) => (s > 15 ? s - 1 : 15));
    }, 1000);
    return () => window.clearInterval(t);
  }, [windowStatus.isDeadlineDay]);

  const transferTargets = [
    { name: 'فيكتور سيلفا', pos: 'ST' as const, ovr: 82, price: 3200000 },
    { name: 'طارق المالكي', pos: 'CM' as const, ovr: 79, price: 2100000 },
    { name: 'لوكاس ماركيز', pos: 'CB' as const, ovr: 81, price: 2600000 },
  ];

  const navTabs: Array<{ id: HubTab; label: string }> = [
    { id: 'overview', label: career.phase === 'manager' ? 'الإدارة الفنية' : 'الملعب والمباريات' },
    { id: 'seasons', label: 'المواسم والجوائز' },
    { id: 'transfers', label: `المفاوضات (${career.offers.length})` },
    { id: 'realestate', label: 'الاستثمار والعقارات' },
    { id: 'lifestyle', label: 'الرعاية والسيارات' },
    { id: 'family', label: 'العائلة والصحافة' },
  ];

  const phoneNotificationsCount =
    unreadMsgs +
    (props.unreadDirectCount ?? 0) +
    (career.pendingSocialDilemma ? 1 : 0) +
    (career.offers.length > 0 ? 1 : 0);

  return (
    <div className="min-h-screen bg-[#080d14] text-slate-100 flex flex-col">
      {/* Clean Compact Top Bar */}
      <header className="px-4 sm:px-6 py-3 border-b border-slate-800/90 bg-[#0a101a] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base sm:text-lg font-extrabold font-display text-white whitespace-nowrap shrink-0">
            مسيرة أسطورة 3D
          </span>
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono-num font-bold whitespace-nowrap">
            العمر {career.profile.age} سنة
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-emerald-400 whitespace-nowrap">
            <Check className="w-3 h-3" />
            حفظ تلقائي {props.lastSavedAt ? 'محدث' : 'متصل'}
          </span>
          <span className="hidden 2xl:inline text-xs text-slate-400 truncate">
            {career.profile.fullName} · {club.shortName} · م{career.season} أ{career.week}
          </span>
        </div>

        {/* Desktop 6-Section Navigation */}
        <nav className="hidden xl:flex items-center gap-4 text-xs font-medium">
          {navTabs.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`py-1.5 px-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                tab === item.id
                  ? 'border-emerald-400 text-white font-bold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Desktop Quick Actions */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
          <DeviceSwitcherCompact compact />
          <ControlSettingsButton compact />
          <button
            type="button"
            onClick={() => props.onOpenPhone('lock')}
            className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap flex items-center gap-1.5"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>الجوال {phoneNotificationsCount > 0 ? `(${phoneNotificationsCount})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={props.onOpenHouse3D}
            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap flex items-center gap-1.5"
          >
            <Home className="w-3.5 h-3.5" />
            <span>المنزل 3D</span>
          </button>
          {props.onOpenGrounds3D && (
            <button
              type="button"
              onClick={props.onOpenGrounds3D}
              className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold whitespace-nowrap flex items-center gap-1.5"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>الساحة المفتوحة 3D</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => props.onOpenPhone('suggestions')}
            className="px-2.5 py-2 rounded-lg bg-[#0d1522] border border-amber-500/40 text-amber-300 text-xs font-bold whitespace-nowrap flex items-center gap-1"
            title="فتح تطبيق الأفكار والاقتراحات"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>أفكار</span>
          </button>
          <button
            type="button"
            onClick={props.onOpenOnlineCareer}
            className="px-2.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold whitespace-nowrap"
          >
            أونلاين
          </button>
          <button
            type="button"
            onClick={props.onOpenCareersManager}
            className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 whitespace-nowrap"
          >
            المهن ({props.savedCareersCount}/{props.maxCareers})
          </button>
          <button
            type="button"
            onClick={props.onToggleMute}
            className="px-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
          >
            {props.muted ? 'صامت' : 'صوت'}
          </button>
        </div>

        {/* Mobile Compact Bar Actions */}
        <div className="flex lg:hidden items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => props.onOpenPhone('lock')}
            className="min-h-[38px] px-2.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1"
          >
            <Smartphone className="w-3.5 h-3.5" />
            {phoneNotificationsCount > 0 && (
              <span className="font-mono-num">{phoneNotificationsCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={props.onOpenHouse3D}
            className="min-h-[38px] px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
          {props.onOpenGrounds3D && (
            <button
              type="button"
              onClick={props.onOpenGrounds3D}
              className="min-h-[38px] px-2.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1"
              title="الساحة المفتوحة 3D"
            >
              <Compass className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="min-w-[40px] min-h-[38px] px-2.5 rounded-lg bg-slate-800 border border-slate-700 text-white flex items-center justify-center gap-1 text-xs font-bold"
            aria-label="القائمة"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Collapsible Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden px-4 py-3 border-b border-slate-800 bg-[#0b1320] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <DeviceSwitcherCompact compact />
            <ControlSettingsButton compact />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                props.onOpenPhone('store');
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold"
            >
              متجر التطبيقات والجوال
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                props.onOpenHouse3D();
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              دخول المنزل 3D
            </button>
            {props.onOpenGrounds3D && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  props.onOpenGrounds3D?.();
                }}
                className="col-span-2 min-h-[42px] px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                <Compass className="w-4 h-4" />
                الساحة المفتوحة 3D (السيارات، المتاجر، ومنازل اللاعبين)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                props.onOpenOnlineCareer();
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
            >
              مهنة أونلاين
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                props.onOpenPhone('suggestions');
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs font-bold"
            >
              صندوق الأفكار بالهاتف
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                props.onOpenCareersManager();
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold"
            >
              المهن ({props.savedCareersCount}/{props.maxCareers})
            </button>
            <button
              type="button"
              onClick={props.onToggleMute}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold"
            >
              الصوت: {props.muted ? 'صامت' : 'مفعل'}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Scrollable Tab Bar */}
      <div className="xl:hidden flex overflow-x-auto gap-2 px-4 py-2 border-b border-slate-800 bg-[#0b121e]">
        {navTabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 ${
              tab === item.id ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-900 text-slate-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-5">
        {/* Pending Ceremonies / Season Awards / Press Conference Banners */}
        {(career.pendingSeasonAwards || career.pendingBallonDor || career.pendingPressEvent) && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {career.pendingSeasonAwards && (
              <div className="p-4 rounded-2xl bg-gradient-to-l from-emerald-950/60 to-[#0d1522] border border-emerald-500/50 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold text-emerald-400">
                    🏆 حفل ختام الموسم {career.pendingSeasonAwards.season}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    توزيع الجوائز الفردية والألقاب الجماعية جاهز!
                  </div>
                </div>
                <button
                  type="button"
                  onClick={props.onOpenSeasonAwards}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold whitespace-nowrap"
                >
                  استلام الجوائز
                </button>
              </div>
            )}

            {(career.pendingBallonDor || career.pendingPressEvent) && (
              <div className="p-4 rounded-2xl bg-gradient-to-l from-amber-950/60 to-[#0d1522] border border-amber-500/50 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold text-amber-400">
                    {career.pendingBallonDor ? '🏆 حفل الكرة الذهبية!' : '🎙️ مقابلة صحفية سريعة'}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    {career.pendingBallonDor
                      ? `ترشيحك الرسمي لموسم ${career.pendingBallonDor.season} أمام الإعلام والرعاة`
                      : career.pendingPressEvent?.headline}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={props.onOpenCeremonyOrPress}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold whitespace-nowrap"
                >
                  {career.pendingBallonDor ? 'حضور الحفل' : 'الرد على الصحافة'}
                </button>
              </div>
            )}
          </section>
        )}

        {/* Clear Organized Player Status Bar */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <div className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>التقييم والعمر</span>
              <span className="font-mono-num font-bold text-emerald-300">{career.profile.age} سنة</span>
            </div>
            <div className="text-xl font-extrabold font-mono-num text-emerald-400 mt-0.5">
              {career.phase === 'active'
                ? `${career.ovr} OVR`
                : career.phase === 'manager'
                  ? 'مدير فني'
                  : 'معتزل'}
            </div>
            <div className="text-[10px] font-mono-num text-amber-300">
              ${(marketValue / 1000000).toFixed(2)}M القيمة السوقية
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">الطاقة والجاهزية</div>
            <div className="text-lg font-extrabold font-mono-num text-sky-400 mt-0.5">
              {career.fitness}% · {career.readiness}%
            </div>
            <div className="mt-1.5 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-sky-500" style={{ width: `${career.fitness}%` }} />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">الرصيد البنكي</div>
            <div className="text-lg font-extrabold font-mono-num text-amber-400 mt-0.5">
              ${career.bankBalance.toLocaleString()}
            </div>
            <div className="text-[10px] text-emerald-400 font-mono-num">
              +${(career.phase === 'active' ? career.contract.weeklySalary + passiveIncome : passiveIncome).toLocaleString()}/أسبوع
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">الموسم والبطولة</div>
            <div className="text-base font-extrabold font-mono-num text-white mt-0.5">
              موسم {career.season} · أسبوع {career.week}/14
            </div>
            <div className="text-[11px] text-emerald-300 truncate">
              {currentFixture.competitionLabel}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">أرقام الموسم الحالي</div>
            <div className="text-lg font-extrabold font-mono-num text-white mt-0.5">
              {seasonStats.goals} هدف · {seasonStats.assists} أسيست
            </div>
            <div className="text-[10px] text-slate-400 font-mono-num">
              تقييم {seasonAvgRating} ({seasonStats.matches} مباراة)
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800">
            <div className="text-[11px] text-slate-400">العلاقات والشهرة</div>
            <div className="text-base font-extrabold font-mono-num text-white mt-0.5">
              مدرب {career.managerTrust}% · صحافة {career.pressMood ?? 65}%
            </div>
            <div className="text-[10px] text-sky-400 font-mono-num">
              جمهور {career.dressingRoomMorale}% · شهرة {career.fame}/100
            </div>
          </div>
        </section>

        {/* TAB 1: OVERVIEW (MATCH, TRAINING, RIVAL, STANDINGS) */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 space-y-5">
              {career.phase === 'active' && (
                <>
                  {/* Next Match Card */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-emerald-400 font-bold">
                          {currentFixture.isKnockout ? '🔥 مواجهة إقصائية · ' : 'الجولة القادمة · '}
                          {currentFixture.competitionLabel}
                        </div>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                          {club.name} × {nextOpponent.name}
                        </h2>
                        <div className="text-xs text-slate-400 mt-1">
                          الملعب: {club.stadiumName} · قوة الخصم: {nextOpponent.ovr} · الصعوبة:{' '}
                          {career.difficulty === 'easy'
                            ? 'سهل'
                            : career.difficulty === 'medium'
                              ? 'متوسط'
                              : 'صعب'}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
                        <button
                          onClick={() => props.onStartMatch(false, false)}
                          className="min-h-[46px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm"
                        >
                          خوض المباراة 3D الآن
                        </button>
                        <button
                          type="button"
                          onClick={props.onSkipWeek}
                          className="min-h-[46px] px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5"
                          title="تجاوز هذه المباراة وتقدم أسبوعاً لاستعادة اللياقة وحياة العائلة والمدينة"
                        >
                          <SkipForward className="w-4 h-4 text-sky-400" />
                          <span>راحة وتخطي الأسبوع</span>
                        </button>
                        {natInfo.available && (
                          <button
                            onClick={() => props.onStartMatch(true, false)}
                            className="min-h-[46px] px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm"
                          >
                            {natInfo.stageLabel}: ضد {natInfo.awayTeam.shortName}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Weather & Lighting Selector */}
                    <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-300">طقس وإضاءة الملعب:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'clear', label: '☀️ نهاري صافي' },
                            { id: 'night', label: '🌙 ليلي أضواء كاشفة' },
                            { id: 'rain', label: '🌧️ أمطار وانزلاق عشب' },
                          ] as const
                        ).map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => props.onChangeWeather(w.id)}
                            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                              props.nextWeather === w.id
                                ? 'bg-sky-600/25 border-sky-400 text-sky-200'
                                : 'bg-[#0d1522] border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Rival Comparison Card (Head-to-Head + Media Quotes) */}
                    {primaryRival && (
                      <div className="p-4 rounded-xl bg-gradient-to-l from-rose-950/35 to-[#080d14] border border-rose-500/35 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Swords className="w-4 h-4 text-rose-400" />
                            <span className="text-xs font-extrabold text-rose-300">
                              منافسك المباشر (العدو اللدود): {primaryRival.name} —{' '}
                              {getClubById(primaryRival.clubId).shortName}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono-num text-amber-300">
                            واجهات مباشرة: فزت {primaryRival.headToHeadWins} · خسرت{' '}
                            {primaryRival.headToHeadLosses}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="p-2 rounded-lg bg-[#0d1522] border border-slate-800">
                            <div className="text-[10px] text-slate-400">الأهداف بالموسم</div>
                            <div className="font-mono-num font-extrabold text-white">
                              <span className="text-emerald-400">{seasonStats.goals}</span> ×{' '}
                              <span className="text-rose-400">{primaryRival.seasonGoals}</span>
                            </div>
                          </div>
                          <div className="p-2 rounded-lg bg-[#0d1522] border border-slate-800">
                            <div className="text-[10px] text-slate-400">الصناعة بالموسم</div>
                            <div className="font-mono-num font-extrabold text-white">
                              <span className="text-emerald-400">{seasonStats.assists}</span> ×{' '}
                              <span className="text-rose-400">{primaryRival.seasonAssists}</span>
                            </div>
                          </div>
                          <div className="p-2 rounded-lg bg-[#0d1522] border border-slate-800">
                            <div className="text-[10px] text-slate-400">التقييم / OVR</div>
                            <div className="font-mono-num font-extrabold text-white">
                              <span className="text-emerald-400">{career.ovr}</span> ×{' '}
                              <span className="text-rose-400">{primaryRival.ovr}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <p className="text-slate-300 italic">{primaryRival.latestQuote}</p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => props.onRespondRivalQuote(primaryRival.id, 'respect')}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[11px]"
                            >
                              تصريح محترم
                            </button>
                            <button
                              type="button"
                              onClick={() => props.onRespondRivalQuote(primaryRival.id, 'challenge')}
                              className="px-3 py-1.5 rounded-lg bg-rose-600/25 border border-rose-500/45 hover:bg-rose-600/40 text-rose-200 font-bold text-[11px]"
                            >
                              رد بتحدٍ ناري!
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3D Pre-Match Training Drills */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-lg font-bold text-white">
                          التدريبات الفردية والجماعية (3D)
                        </h3>
                        <p className="text-xs text-slate-400">
                          العب التمرين ثلاثي الأبعاد لرفع الجاهزية وتطوير المهارات
                          {privateBonus > 0 ? ` (+${privateBonus}% مكافأة ملعبك الخاص)` : ''}
                        </p>
                      </div>
                      {career.trainingDoneThisWeek && (
                        <span className="text-xs text-emerald-400 font-semibold">
                          ✓ تم التدريب هذا الأسبوع
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                      {(
                        [
                          { id: 'shooting', title: 'إنهاء الهجمات', stat: career.attributes.shooting, note: 'استلام وتصويب في الزوايا' },
                          { id: 'passing', title: 'الروندو والتمرير', stat: career.attributes.passing, note: 'تبادل الكرات وتجاوز القاطع' },
                          { id: 'dribbling', title: 'المراوغة والضغط', stat: career.attributes.dribbling, note: 'تجاوز الأقماع والمدافعين' },
                          { id: 'fitness', title: 'اللياقة والسرعة', stat: career.attributes.physical, note: 'سباق التمركز مع الفريق' },
                          { id: 'freekick', title: 'الركلات الحرة', stat: career.attributes.shooting, note: 'تجاوز حائط الصد للشباك' },
                          { id: 'crossing', title: 'العرضيات والهجوم', stat: career.attributes.passing, note: 'صناعة الأهداف للمهاجمين' },
                          { id: 'defending', title: 'الضغط والافتكاك', stat: career.attributes.defending, note: 'مواجهة 1 ضد 1' },
                        ] as const
                      ).map((d) => (
                        <button
                          key={d.id}
                          onClick={() => props.onStartTraining(d.id)}
                          className="p-3.5 rounded-xl bg-[#080d14] border border-slate-800 hover:border-emerald-500 text-right transition-colors space-y-1"
                        >
                          <div className="text-sm font-bold text-white">{d.title}</div>
                          <div className="text-[11px] text-slate-400">{d.note}</div>
                          <div className="text-xs font-mono-num text-emerald-400">
                            المستوى: {d.stat} · بدء 3D
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* Special PSK Clubs Membership, Match Alerts & Admin Missions */}
              {((career.specialClubs && career.specialClubs.length > 0) ||
                (career.specialMatchAlerts && career.specialMatchAlerts.length > 0) ||
                (career.adminMissions && career.adminMissions.some((m) => !m.completed))) && (
                <div className="space-y-3">
                  {career.specialClubs && career.specialClubs.length > 0 && (
                    <div className="p-4 rounded-2xl bg-gradient-to-l from-yellow-950/60 to-[#0d1522] border border-yellow-400/60 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-yellow-300">
                        👑 عضوية الأندية الذهبية الخاصة (مع احتفاظك بناديك الحالي):{' '}
                        {career.specialClubs.map((s) => s.name).join(' · ')}
                      </div>
                    </div>
                  )}

                  {career.specialMatchAlerts && career.specialMatchAlerts.length > 0 && (
                    <div className="p-4 rounded-2xl bg-amber-950/45 border border-amber-400/60 space-y-2">
                      <div className="text-xs font-extrabold text-amber-300">
                        📣 إشعارات مباريات الأندية الخاصة (محددة من الإدارة):
                      </div>
                      {career.specialMatchAlerts.slice(0, 3).map((m) => (
                        <div
                          key={m.id}
                          className="p-2.5 rounded-xl bg-[#080d14] border border-amber-500/40 flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-white">
                            {m.homeClubName} × {m.awayClubName}
                          </span>
                          <span className="text-yellow-300 font-mono-num font-bold">
                            يوم {m.matchDay} · الساعة {m.matchTime}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {career.adminMissions && career.adminMissions.some((m) => !m.completed) && (
                    <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/50 space-y-2.5">
                      <div className="text-xs font-extrabold text-emerald-300">
                        🎯 مهام مخصصة من الإدارة وجوائزها:
                      </div>
                      {career.adminMissions
                        .filter((m) => !m.completed)
                        .map((m) => (
                          <div
                            key={m.id}
                            className="p-3 rounded-xl bg-[#080d14] border border-emerald-500/35 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <div className="text-sm font-extrabold text-white">{m.title}</div>
                              <div className="text-[11px] text-slate-400">{m.description}</div>
                              <div className="text-[11px] text-amber-300 font-bold mt-0.5">
                                الجائزة: ${m.rewardCash.toLocaleString()}
                                {m.rewardOvr ? ` · +${m.rewardOvr} OVR` : ''}
                                {m.rewardFame ? ` · +${m.rewardFame} شهرة` : ''}
                                {m.rewardText ? ` · 🎁 ${m.rewardText}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => props.onCompleteAdminMission?.(m.id)}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                            >
                              تم الإنجاز — استلام الجائزة 🎁
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {career.phase === 'manager' && career.managerState && (
                <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-amber-400 font-semibold">مسيرة ما بعد الاعتزال — المدير الفني</div>
                      <h2 className="text-2xl font-extrabold text-white mt-1">
                        قيادة نادي {getClubById(career.managerState.clubId).name}
                      </h2>
                      <div className="text-xs text-slate-400 mt-1 font-mono-num">
                        سجل التدريب: {career.managerState.wins} فوز · {career.managerState.draws} تعادل ·{' '}
                        {career.managerState.losses} خسارة | ميزانية التعاقدات: $
                        {career.managerState.transferBudget.toLocaleString()}
                      </div>
                    </div>
                    <button
                      onClick={() => props.onStartMatch(false, true)}
                      className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm"
                    >
                      قيادة المباراة من خط التماس 3D
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800">
                    <div className="space-y-2">
                      <div className="text-xs text-slate-400">الخطة والتشكيل</div>
                      <div className="flex gap-2">
                        {(['4-3-3', '4-2-3-1', '3-5-2', '4-4-2'] as const).map((f) => (
                          <button
                            key={f}
                            onClick={() =>
                              props.onUpdateManagerSettings(f, career.managerState!.mentality)
                            }
                            className={`px-3 py-2 rounded-lg font-mono-num text-xs font-bold ${
                              career.managerState?.formation === f
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#080d14] border border-slate-800 text-slate-300'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="text-xs text-slate-400">الأسلوب التكتيكي</div>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { id: 'defensive', label: 'دفاعي' },
                            { id: 'balanced', label: 'متوازن' },
                            { id: 'attacking', label: 'هجومي' },
                            { id: 'gegenpress', label: 'ضغط عالٍ' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            onClick={() =>
                              props.onUpdateManagerSettings(career.managerState!.formation, m.id)
                            }
                            className={`px-3 py-2 rounded-lg text-xs font-bold ${
                              career.managerState?.mentality === m.id
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-[#080d14] border border-slate-800 text-slate-300'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-white">سوق التعاقدات لتعزيز فريقك</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {transferTargets.map((tp) => {
                        const signed = career.managerState?.signedPlayers.some(
                          (s) => s.name === tp.name
                        );
                        return (
                          <div
                            key={tp.name}
                            className="p-3 rounded-xl bg-[#080d14] border border-slate-800 flex items-center justify-between"
                          >
                            <div>
                              <div className="text-xs font-bold text-white">{tp.name}</div>
                              <div className="text-[11px] text-slate-400 font-mono-num">
                                {tp.pos} · {tp.ovr} OVR · ${(tp.price / 1000000).toFixed(1)}M
                              </div>
                            </div>
                            <button
                              disabled={signed || (career.managerState?.transferBudget ?? 0) < tp.price}
                              onClick={() => props.onManagerSignPlayer(tp)}
                              className="px-2.5 py-1.5 rounded bg-emerald-600 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold"
                            >
                              {signed ? 'تم الضم' : 'تعاقد'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {career.phase === 'retired_life' && (
                <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
                  <div className="text-xs text-amber-400 font-semibold">حياة التقاعد والاستقرار</div>
                  <h2 className="text-2xl font-extrabold text-white">
                    إرث الأسطورة {career.profile.fullName}
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    تستمتع الآن بثروتك وعقاراتك وعائلتك في منزلك الفاخر وقاعة البطولات 3D.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={props.onOpenHouse3D}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold"
                    >
                      التجول في منزلك وقاعة الجوائز 3D
                    </button>
                    <button
                      onClick={props.onAdvanceRetiredWeek}
                      className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold"
                    >
                      تقدم أسبوعاً وتحصيل الأرباح (+${passiveIncome.toLocaleString()})
                    </button>
                  </div>
                </div>
              )}

              {/* Owned Football Club Management Panel */}
              {career.clubOwnership && (
                <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-l from-amber-950/35 to-[#0d1522] border border-amber-500/45 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-extrabold text-amber-400 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4" />
                        ملكيتك الخاصة — إدارة نادي {career.clubOwnership.clubName}
                      </div>
                      <div className="text-xs text-slate-300 font-mono-num mt-1">
                        ميزانية النادي: ${career.clubOwnership.clubBudget.toLocaleString()} · عائد التذاكر: +$
                        {career.clubOwnership.weeklyRevenue.toLocaleString()}/أسبوع · السجل: {career.clubOwnership.wins}ف{' '}
                        {career.clubOwnership.draws}ت {career.clubOwnership.losses}خ
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => props.onStartMatch(false, true)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                    >
                      قيادة ناديك من خط التماس 3D ⚽
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-300">
                      تشكيلة النادي (الأساسيون: {career.clubOwnership.squad.filter((p) => p.starter).length} · انقر للتبديل بين أساسي واحتياطي):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-56 overflow-y-auto">
                      {career.clubOwnership.squad.map((sq) => (
                        <button
                          key={sq.id}
                          type="button"
                          onClick={() => props.onToggleOwnedClubStarter?.(sq.id)}
                          className={`p-2.5 rounded-xl border text-right flex items-center justify-between gap-2 transition-colors ${
                            sq.starter
                              ? 'bg-emerald-950/40 border-emerald-500/50 text-white'
                              : 'bg-[#080d14] border-slate-800 text-slate-400'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              #{sq.jerseyNumber} {sq.name} {sq.isSon ? '⭐ (ابنك)' : ''}
                            </div>
                            <div className="text-[10px] font-mono-num text-slate-400">
                              {sq.pos} · {sq.ovr} OVR
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              sq.starter ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {sq.starter ? 'أساسي' : 'دكة'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Attributes & Recent Matches */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
                  <h3 className="text-base font-bold text-white">القدرات الفنية</h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    {[
                      { label: 'السرعة', val: career.attributes.pace },
                      { label: 'التسديد', val: career.attributes.shooting },
                      { label: 'التمرير', val: career.attributes.passing },
                      { label: 'المراوغة', val: career.attributes.dribbling },
                      { label: 'الدفاع', val: career.attributes.defending },
                      { label: 'البدنية', val: career.attributes.physical },
                    ].map((a) => (
                      <div key={a.label} className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-400">{a.label}</span>
                          <span className="font-mono-num font-bold text-white">{a.val}</span>
                        </div>
                        <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500" style={{ width: `${a.val}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
                  <h3 className="text-base font-bold text-white">آخر المباريات</h3>
                  {career.recentMatches.length === 0 ? (
                    <div className="text-xs text-slate-400 py-6 text-center">
                      لم تخض أي مباراة رسمية بعد. ابدأ أول مباراة 3D!
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {career.recentMatches.slice(0, 6).map((m, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-lg bg-[#080d14] border border-slate-800 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-bold text-white">
                              ضد {getClubById(m.awayClubId).shortName} ({m.homeScore} - {m.awayScore})
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {m.competition} · أهداف {m.playerGoals} · صناعة {m.playerAssists}
                            </div>
                          </div>
                          <span className="font-mono-num font-bold text-amber-400">
                            {m.playerRating.toFixed(1)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sidebar: Standings & Quick Shortcuts */}
            <div className="lg:col-span-4 space-y-5">
              <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
                <h3 className="text-base font-bold text-white">ترتيب {club.leagueName}</h3>
                <table className="w-full text-xs text-right">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="py-1.5">#</th>
                      <th className="py-1.5">النادي</th>
                      <th className="py-1.5">لعب</th>
                      <th className="py-1.5">نقاط</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedStandings.map((row, idx) => (
                      <tr
                        key={row.clubId}
                        className={`border-b border-slate-800/50 ${
                          row.clubId === club.id ? 'text-emerald-400 font-bold' : 'text-slate-300'
                        }`}
                      >
                        <td className="py-1.5 font-mono-num">{idx + 1}</td>
                        <td className="py-1.5">{row.clubName}</td>
                        <td className="py-1.5 font-mono-num">{row.played}</td>
                        <td className="py-1.5 font-mono-num">{row.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-2.5">
                <h3 className="text-base font-bold text-white">روابط المسيرة السريعة</h3>
                <button
                  type="button"
                  onClick={() => props.onOpenPhone('home')}
                  className="w-full min-h-[42px] py-2 rounded-xl bg-sky-600/20 border border-sky-500/40 hover:bg-sky-600/30 text-sky-300 text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4" />
                  فتح الجوال التفاعلي ومتجر التطبيقات
                </button>
                <button
                  type="button"
                  onClick={props.onOpenHouse3D}
                  className="w-full min-h-[42px] py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Trophy className="w-4 h-4" />
                  دخول المنزل وقاعة الجوائز 3D
                </button>
                {props.onOpenGrounds3D && (
                  <button
                    type="button"
                    onClick={props.onOpenGrounds3D}
                    className="w-full min-h-[42px] py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 hover:bg-amber-500/30 text-amber-300 text-xs font-extrabold flex items-center justify-center gap-2"
                  >
                    <Compass className="w-4 h-4" />
                    الساحة المفتوحة 3D — The Grounds
                  </button>
                )}
                {career.phase === 'active' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setRetireModal(true)}
                      className="w-full py-2.5 rounded-xl bg-amber-600/20 border border-amber-500/40 hover:bg-amber-600/30 text-amber-300 text-xs font-bold"
                    >
                      إعلان الاعتزال الكامل واختيار مسار ما بعد الملاعب
                    </button>
                    {!career.internationalRetired && props.onUpdateCareer && (
                      <button
                        type="button"
                        onClick={() => props.onUpdateCareer?.((prev) => retireInternationally(prev))}
                        className="w-full py-2 rounded-xl bg-rose-600/15 border border-rose-500/40 hover:bg-rose-600/25 text-rose-300 text-xs font-bold"
                      >
                        الاعتزال الدولي فقط (الاستمرار مع النادي)
                      </button>
                    )}
                    {career.internationalRetired && (
                      <div className="text-[11px] text-center py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400">
                        معتزل دولياً (تركيز كامل على النادي)
                      </div>
                    )}
                  </>
                )}
                {props.onUpdateCareer && (
                  <div className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800 space-y-1.5">
                    <div className="text-[11px] font-bold text-amber-300">📣 النادي المفضل للتشجيع:</div>
                    <select
                      value={career.favoriteClubId ?? ''}
                      onChange={(e) =>
                        props.onUpdateCareer?.((prev) => ({
                          ...prev,
                          favoriteClubId: e.target.value || undefined,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="">اختر ناديك المفضل...</option>
                      {CLUBS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {career.profile.isMuslim && props.onUpdateCareer && (
                  <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/35 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                      <span>🕌 الصلوات الخمس اليوم ({Object.values(career.prayersToday ?? {}).filter(Boolean).length}/5)</span>
                      {career.week >= 9 && career.week <= 12 && (
                        <span className="text-amber-300">🌙 رمضان: {career.fastingRamadan ? 'صائم' : 'غير صائم'}</span>
                      )}
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const).map((p) => {
                        const labels = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
                        const done = Boolean(!Array.isArray(career.prayersToday) && career.prayersToday?.[p]);
                        return (
                          <button
                            key={p}
                            type="button"
                            disabled={done}
                            onClick={() => props.onUpdateCareer?.((prev) => performPrayer(prev, p))}
                            className={`py-1 rounded text-[10px] font-bold ${
                              done
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-900 hover:bg-emerald-900/50 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {labels[p]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={props.onOpenOnlineCareer}
                  className="w-full py-2.5 rounded-xl bg-indigo-600/20 border border-indigo-500/40 hover:bg-indigo-600/30 text-indigo-300 text-xs font-bold"
                >
                  دخول المهنة الأونلاين (مع خويك)
                </button>
                <button
                  type="button"
                  onClick={handleExportCareerJson}
                  className="w-full py-2 rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  تصدير نسخة احتياطية (JSON)
                </button>
                <button
                  type="button"
                  onClick={props.onNewCareer}
                  className="w-full py-2 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-300 text-xs"
                >
                  بدء مسيرة جديدة من عمر 18
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SEASONS, CALENDAR, STATS & TROPHIES */}
        {tab === 'seasons' && (
          <div className="space-y-6">
            {/* Accurate Seasonal vs Career Totals */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                    <Award className="w-5 h-5 text-emerald-400" />
                    إحصائيات الموسم {career.season}
                  </h2>
                  <span className="text-xs font-mono-num text-slate-400">
                    {seasonStats.matches} مباراة
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                    <div className="text-[11px] text-slate-400">الأهداف</div>
                    <div className="text-xl font-extrabold font-mono-num text-emerald-400">
                      {seasonStats.goals}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                    <div className="text-[11px] text-slate-400">الصناعة</div>
                    <div className="text-xl font-extrabold font-mono-num text-sky-400">
                      {seasonStats.assists}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                    <div className="text-[11px] text-slate-400">متوسط التقييم</div>
                    <div className="text-xl font-extrabold font-mono-num text-amber-400">
                      {seasonAvgRating}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div className="p-2.5 rounded-lg bg-[#080d14] border border-slate-800 flex justify-between">
                    <span className="text-slate-400">شباك نظيفة / بطاقات</span>
                    <span className="font-mono-num text-white">
                      {seasonStats.cleanSheets} / 🟨 {seasonStats.yellowCards}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#080d14] border border-slate-800 flex justify-between">
                    <span className="text-slate-400">الكأس والقاري</span>
                    <span className="text-amber-300 font-bold">
                      {seasonStats.cupStage === 'won'
                        ? 'بطل الكأس'
                        : seasonStats.cupStage === 'eliminated'
                          ? 'ودّع الكأس'
                          : 'مستمر'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-400" />
                  خزانة الألقاب وإجمالي المسيرة
                </h2>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                    <div className="text-[11px] text-slate-400">كل المباريات</div>
                    <div className="text-xl font-extrabold font-mono-num text-white">
                      {career.totalMatches}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                    <div className="text-[11px] text-slate-400">إجمالي الأهداف</div>
                    <div className="text-xl font-extrabold font-mono-num text-amber-400">
                      {career.totalGoals}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800">
                    <div className="text-[11px] text-slate-400">البطولات</div>
                    <div className="text-xl font-extrabold font-mono-num text-emerald-400">
                      {career.trophies.length}
                    </div>
                  </div>
                </div>
                {career.trophies.length > 0 ? (
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    {career.trophies.map((t) => (
                      <div
                        key={t.id}
                        className="p-2 rounded-lg bg-[#080d14] border border-amber-500/30 text-xs flex justify-between"
                      >
                        <span className="font-bold text-amber-300">{t.title}</span>
                        <span className="text-slate-400">
                          {t.clubName} · م{t.season}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 text-center py-2">
                    ألقابك تُعرض ثلاثية الأبعاد داخل قاعة الجوائز في منزلك!
                  </div>
                )}
              </div>
            </div>

            {/* 14-Week Calendar */}
            <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-sky-400" />
                  تقويم الموسم {career.season} (14 جولة متسلسلة: دوري، كأس، وبطولة قارية)
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {(career.schedule ?? []).map((fx) => {
                  const opp = getClubById(fx.opponentId);
                  const isCurrent = fx.week === career.week;
                  const matchDate = new Date(2026 + (career.season - 1), 7, 15 + (fx.week - 1) * 7);
                  const dateLabel = matchDate.toLocaleDateString('ar-SA', { day: 'numeric', month: 'short' });
                  return (
                    <div
                      key={fx.week}
                      className={`p-3 rounded-xl border text-right space-y-1 ${
                        isCurrent
                          ? 'bg-emerald-950/45 border-emerald-400'
                          : fx.played
                            ? 'bg-[#080d14]/70 border-slate-800 opacity-80'
                            : 'bg-[#080d14] border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-mono-num font-bold text-slate-400">أ{fx.week} · {dateLabel}</span>
                        <span
                          className={`font-bold ${
                            fx.competition === 'cup'
                              ? 'text-amber-400'
                              : fx.competition === 'continental'
                                ? 'text-sky-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {fx.competition === 'cup'
                            ? 'كأس'
                            : fx.competition === 'continental'
                              ? 'قاري'
                              : 'دوري'}
                        </span>
                      </div>
                      <div className="text-xs font-extrabold text-white truncate">{opp.shortName}</div>
                      <div className="text-[10px] font-mono-num text-slate-300">
                        {fx.played
                          ? `النتيجة: ${fx.resultText}`
                          : isCurrent
                            ? '⚡ مباراتك الحالية'
                            : 'قادمة'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TRANSFERS, DEADLINE DAY & AGENT */}
        {tab === 'transfers' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
              <div className="text-xs text-sky-400 font-bold">عقدك الحالي والقيمة السوقية</div>
              <h2 className="text-xl font-extrabold text-white">{club.name}</h2>
              <div className="space-y-2 text-sm border-y border-slate-800 py-4">
                <div className="flex justify-between">
                  <span className="text-slate-400">القيمة السوقية</span>
                  <span className="font-mono-num font-bold text-amber-400">
                    ${marketValue.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">الراتب الأسبوعي</span>
                  <span className="font-mono-num font-bold text-emerald-400">
                    ${career.contract.weeklySalary.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">مكافأة الهدف</span>
                  <span className="font-mono-num text-amber-400">
                    ${career.contract.goalBonus.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">رقم القميص</span>
                  <span className="font-mono-num font-bold text-white">#{career.contract.jerseyNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">المدة المتبقية</span>
                  <span className="font-mono-num text-white">
                    {career.contract.yearsRemaining} سنوات
                  </span>
                </div>
              </div>
              <button
                onClick={props.onRenewContract}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
              >
                طلب التفاوض على تجديد العقد ورفع الراتب
              </button>
            </div>

            <div className="lg:col-span-7 p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-white">عروض الأندية والميركاتو</h2>
                <div className="flex items-center gap-2">
                  {windowStatus.isDeadlineDay && (
                    <span className="px-2.5 py-1 rounded-lg bg-rose-600/25 border border-rose-500/45 text-rose-200 text-xs font-mono-num font-extrabold">
                      إغلاق السوق خلال {String(Math.floor(deadlineClock / 60)).padStart(2, '0')}:
                      {String(deadlineClock % 60).padStart(2, '0')}
                    </span>
                  )}
                  <span
                    className={`text-xs font-bold ${
                      windowStatus.open ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {windowStatus.label}
                  </span>
                </div>
              </div>

              {career.offers.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center leading-relaxed">
                  {windowStatus.open
                    ? 'لا توجد عروض مناسبة هذا الأسبوع. خض المباراة القادمة أو قدّم أداءً قوياً لتصلك العروض!'
                    : 'سوق الانتقالات مغلق حالياً وعقدك لا يزال سارياً. تصل العروض في الأسابيع 1-2 و 7-8 أو عند انتهاء عقدك.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {career.offers.map((offer) => {
                    const oc = getClubById(offer.clubId);
                    const isGolden = Boolean(offer.isGolden || offer.isSpecialClubOffer);
                    return (
                      <div
                        key={offer.id}
                        className={`p-4 rounded-xl space-y-3 ${
                          isGolden
                            ? 'bg-gradient-to-b from-yellow-950/70 to-[#0d1522] border-2 border-yellow-400 shadow-[0_0_25px_rgba(250,204,21,0.28)]'
                            : offer.isDeadlineOffer
                              ? 'bg-[#080d14] border border-amber-500/60'
                              : 'bg-[#080d14] border border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className={`font-bold text-base ${isGolden ? 'text-yellow-300' : 'text-white'}`}>
                              {isGolden ? `👑 ${offer.clubName || oc.name} (نادي خاص ذهبي)` : offer.clubName || oc.name}
                            </div>
                            <div className="text-xs text-slate-400">
                              {isGolden
                                ? 'تنضم للنادي الخاص مع احتفاظك بناديك الحالي!'
                                : `${oc.leagueName} · قوة ${oc.ovr}`}
                            </div>
                          </div>
                          <span
                            className="w-4 h-4 rounded-full"
                            style={{ backgroundColor: oc.primaryColor }}
                          />
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{offer.reason}</p>
                        {(offer.signingBonus ?? 0) > 0 && (
                          <div className="text-[11px] font-mono-num text-amber-300 font-bold">
                            مكافأة توقيع فورية: +${(offer.signingBonus ?? 0).toLocaleString()}
                          </div>
                        )}
                        <div className="flex justify-between text-xs font-mono-num pt-1 border-t border-slate-800">
                          <span className="text-emerald-400 font-bold">
                            ${offer.weeklySalary.toLocaleString()}/أسبوع
                          </span>
                          <span className="text-slate-400">القميص #{offer.suggestedJersey}</span>
                        </div>
                        <button
                          onClick={() => props.onOpenOffer(offer.id)}
                          className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                        >
                          دخول اجتماع التفاوض
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: REAL ESTATE, COMMERCIAL PROJECTS & PROFIT REPORTS */}
        {tab === 'realestate' && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-emerald-400" />
                  العقارات، المطاعم، والمشاريع الاستثمارية
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  اشترِ منازل أو أراضي وابنِ عليها قصراً أو مطعماً باسمك أو محلات تجارية أو ملعب تدريب خاص!
                </p>
              </div>
              <button
                onClick={props.onOpenHouse3D}
                className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm"
              >
                الدخول لمنزلك وقاعة الجوائز 3D
              </button>
            </div>

            {/* Interactive Business Challenge Event */}
            {career.pendingBusinessEvent && (
              <div className="p-5 rounded-2xl bg-gradient-to-l from-amber-950/50 to-[#0d1522] border border-amber-500/50 space-y-3">
                <div className="text-xs font-extrabold text-amber-400 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  قرار استثماري عاجل — {career.pendingBusinessEvent.propertyName}
                </div>
                <div className="text-base font-extrabold text-white">
                  {career.pendingBusinessEvent.title}
                </div>
                <p className="text-xs text-slate-300">{career.pendingBusinessEvent.description}</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {career.pendingBusinessEvent.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={career.bankBalance < opt.cost}
                      onClick={() => props.onResolveBusinessEvent(opt.id)}
                      className="p-3.5 rounded-xl bg-[#080d14] hover:border-amber-400 border border-slate-700 disabled:opacity-45 text-right space-y-1"
                    >
                      <div className="text-xs font-extrabold text-white">{opt.label}</div>
                      <div className="text-[11px] text-emerald-400">{opt.summary}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Buy / Own Multiple Football Clubs + Global Lock + Create Custom Club */}
            <div className="p-5 sm:p-6 rounded-2xl bg-[#0d1522] border border-amber-500/40 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-amber-400" />
                    شراء وامتلاك الأندية وتأسيس نادٍ جديد
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    يمكنك شراء عدة أندية حول العالم، أو تأسيس ناديك الخاص وبناء ملعبه، والأندية المملوكة للاعبين آخرين تظهر مقفلة!
                  </p>
                </div>
                {(career.ownedClubs?.length ?? (career.clubOwnership ? 1 : 0)) > 0 && (
                  <span className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 text-xs font-extrabold">
                    تمتلك الآن: {career.ownedClubs?.length ?? 1} نادٍ
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto pr-1">
                {CLUBS.map((cl) => {
                  const price = getClubPurchasePrice(cl);
                  const isOwnedByMe =
                    career.clubOwnership?.clubId === cl.id ||
                    (career.ownedClubs ?? []).some((oc) => oc.clubId === cl.id);
                  const globalOwner = globalClubsOwnership[cl.id];
                  const ownedByOther = Boolean(
                    globalOwner && props.myAccountId && globalOwner.ownerAccountId !== props.myAccountId
                  );
                  return (
                    <div
                      key={cl.id}
                      className={`p-3.5 rounded-xl bg-[#080d14] border flex flex-col justify-between gap-2.5 ${
                        isOwnedByMe
                          ? 'border-emerald-500'
                          : ownedByOther
                            ? 'border-rose-500/50 opacity-80'
                            : 'border-slate-800'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-extrabold text-white">{cl.name}</span>
                          <span
                            className="w-3.5 h-3.5 rounded-full"
                            style={{ backgroundColor: cl.primaryColor }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {cl.leagueName} · قوة {cl.ovr} OVR · سعة {cl.stadiumCapacity.toLocaleString()}
                        </div>
                        <div className="text-xs font-mono-num font-bold text-amber-400 mt-1">
                          سعر الاستحواذ: ${price.toLocaleString()}
                        </div>
                        {ownedByOther && (
                          <div className="text-[11px] font-bold text-rose-400 mt-1">
                            🔒 مملوك لـ {globalOwner.ownerName}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isOwnedByMe || ownedByOther || career.bankBalance < price}
                        onClick={() => {
                          props.onBuyClub?.(cl.id);
                          if (props.token) {
                            claimGlobalClubOwnershipApi(props.token, {
                              clubId: cl.id,
                              clubName: cl.name,
                              ownerName: career.profile.fullName,
                            })
                              .then((res) => setGlobalClubsOwnership(res ?? {}))
                              .catch(() => {});
                          }
                        }}
                        className="w-full min-h-[38px] py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold"
                      >
                        {isOwnedByMe
                          ? 'ناديك المملوك ✓'
                          : ownedByOther
                            ? `مملوك لـ ${globalOwner.ownerName}`
                            : 'شراء وامتلاك النادي'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {props.onUpdateCareer && (
                <div className="p-4 rounded-xl bg-[#080d14] border border-sky-500/35 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-extrabold text-sky-300">
                      🏗️ تأسيس نادي كرة قدم جديد وبناء ملعبه ولاعبيه
                    </div>
                    <span className="text-xs font-mono-num font-bold text-amber-400">التكلفة: $4,500,000</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={customClubName}
                      onChange={(e) => setCustomClubName(e.target.value)}
                      placeholder="اسم النادي الجديد"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={customStadiumName}
                      onChange={(e) => setCustomStadiumName(e.target.value)}
                      placeholder="اسم الملعب"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={customClubColor}
                        onChange={(e) => setCustomClubColor(e.target.value)}
                        className="h-9 w-12 rounded bg-slate-900 border border-slate-700"
                      />
                      <button
                        type="button"
                        disabled={career.bankBalance < 4500000 || !customClubName.trim()}
                        onClick={() =>
                          props.onUpdateCareer?.((prev) =>
                            createCustomClub(prev, customClubName.trim(), customStadiumName.trim() || 'ملعب النخبة', customClubColor)
                          )
                        }
                        className="flex-1 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold"
                      >
                        تأسيس النادي الآن
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Company Investments & Total Income Summary */}
            {props.onUpdateCareer && (
              <div className="p-5 sm:p-6 rounded-2xl bg-[#0d1522] border border-emerald-500/35 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-extrabold text-white">📈 الاستثمار في الشركات والمشاريع</h3>
                    <p className="text-xs text-slate-400">
                      استثمر أموالك في شركات عالمية واحصل على عائد أسبوعي مستمر!
                    </p>
                  </div>
                  <div className="text-xs font-mono-num font-extrabold text-emerald-400">
                    إجمالي الدخل العام الأسبوعي: +${getTotalWeeklyIncomeBreakdown(career).total.toLocaleString()}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {INVESTABLE_COMPANIES.map((comp) => {
                    const existing = (career.companyInvestments ?? []).find((c) => c.id === comp.id);
                    return (
                      <div key={comp.id} className="p-3.5 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-extrabold text-white">{comp.name}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            +{(comp.weeklyReturnRate * 100).toFixed(1)}%/أسبوع
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          الحد الأدنى: ${comp.minInvest.toLocaleString()}
                          {existing ? ` · مستثمر: $${existing.investedAmount.toLocaleString()}` : ''}
                        </div>
                        <button
                          type="button"
                          disabled={career.bankBalance < comp.minInvest}
                          onClick={() =>
                            props.onUpdateCareer?.((prev) => investInCompany(prev, comp, comp.minInvest))
                          }
                          className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold"
                        >
                          استثمار ${comp.minInvest.toLocaleString()}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Properties Grid (Houses, Multi-Floor Mansions & 6 Buildable Lands) */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {career.properties.map((prop) => {
                const isActive = career.activeHouseId === prop.id;
                return (
                  <div
                    key={prop.id}
                    className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white text-base">{prop.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {prop.multiFloor && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold">
                              طابقين ومصعد
                            </span>
                          )}
                          <span className="text-[11px] text-emerald-400">
                            {prop.kind === 'land' ? 'أرض استثمارية' : 'منزل جاهز'}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{prop.description}</p>
                      <div className="text-xs font-mono-num text-amber-400">
                        {prop.owned ? 'مملوكة' : `السعر: $${prop.price.toLocaleString()}`}
                      </div>
                      {prop.weeklyIncome > 0 && (
                        <div className="text-xs text-emerald-400 font-mono-num">
                          أرباح أسبوعية صافية: +${prop.weeklyIncome.toLocaleString()}
                        </div>
                      )}
                      {prop.trainingBonus > 0 && (
                        <div className="text-xs text-sky-400 font-mono-num">
                          مكافأة تدريب: +{prop.trainingBonus}%
                        </div>
                      )}
                    </div>

                    {!prop.owned ? (
                      <button
                        disabled={career.bankBalance < prop.price}
                        onClick={() => props.onBuyProperty(prop.id)}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold"
                      >
                        شراء العقار
                      </button>
                    ) : prop.kind === 'land' && prop.buildType === 'none' ? (
                      <div className="space-y-2 pt-2 border-t border-slate-800">
                        <div className="text-xs font-bold text-white">اختر مشروع البناء (يظهر في الساحة 3D):</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {LAND_BUILD_OPTIONS.map((opt) => (
                            <button
                              key={opt.type}
                              disabled={career.bankBalance < opt.cost}
                              onClick={() => props.onBuildOnLand(prop.id, opt.type)}
                              className="w-full p-2 rounded-lg bg-[#080d14] hover:border-emerald-500 border border-slate-800 text-right disabled:opacity-45"
                            >
                              <div className="flex justify-between gap-1 text-[11px] font-bold text-white">
                                <span className="truncate">{opt.label}</span>
                                <span className="font-mono-num text-amber-400 shrink-0">
                                  ${(opt.cost / 1000).toFixed(0)}K
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{opt.description}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : prop.buildType === 'small_house' || prop.buildType === 'luxury_mansion' || prop.kind === 'ready_house' ? (
                      <div className="space-y-1.5">
                        <button
                          onClick={() => props.onSetActiveHouse(prop.id)}
                          className={`w-full py-2.5 rounded-xl text-xs font-bold ${
                            isActive
                              ? 'bg-emerald-950/70 border border-emerald-500 text-emerald-300'
                              : 'bg-slate-800 hover:bg-slate-700 text-white'
                          }`}
                        >
                          {isActive ? 'السكن الرئيسي الحالي' : 'الانتقال للسكن هنا'}
                        </button>
                        {!isActive && props.onUpdateCareer && (
                          <button
                            type="button"
                            onClick={() => props.onUpdateCareer?.((prev) => togglePropertyRent(prev, prop.id))}
                            className={`w-full py-1.5 rounded-lg text-[11px] font-bold border ${
                              prop.rentedOut
                                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                                : 'bg-slate-900 border-slate-700 text-slate-300'
                            }`}
                          >
                            {prop.rentedOut ? 'مؤجّر حالياً (إيقاف الإيجار)' : 'تأجير العقار لكسب دخل أسبوعي'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-emerald-400 font-semibold text-center py-2 bg-[#080d14] rounded-lg">
                        مشروع تجاري نشط ويدر أرباحاً (مبني بالمدينة 3D)
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Weekly Profit Reports */}
            {(career.businessReports ?? []).length > 0 && (
              <div className="p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
                <h3 className="text-base font-extrabold text-white">تقارير أرباح مشاريعك التجارية</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(career.businessReports ?? []).slice(0, 6).map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-xl bg-[#080d14] border border-slate-800 space-y-1 text-xs"
                    >
                      <div className="flex justify-between">
                        <span className="font-bold text-white">{rep.propertyName}</span>
                        <span className="font-mono-num font-bold text-emerald-400">
                          {rep.revenue >= 0 ? `+$${rep.revenue.toLocaleString()}` : `-$${Math.abs(rep.revenue).toLocaleString()}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        م{rep.season} أ{rep.week} · {rep.note}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: SPONSORS & CARS */}
        {tab === 'lifestyle' && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-white">عقود الرعاية والإعلانات التجارية</h2>
                <span className="text-xs font-mono-num text-amber-300 font-bold">
                  مضاعف الرعاية الحالي: ×{(career.sponsorMultiplier ?? 1).toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {career.sponsors.map((sp) => {
                  const eligible = career.ovr >= sp.minOvr && career.fame >= sp.minFame;
                  return (
                    <div
                      key={sp.id}
                      className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white text-sm">{sp.brandName}</span>
                        <span className="text-[11px] text-slate-400">{sp.category}</span>
                      </div>
                      <div className="text-xs text-slate-300 font-mono-num">
                        دخل أسبوعي: ${sp.weeklyIncome.toLocaleString()} · مكافأة إعلان: $
                        {sp.shootBonus.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        المطلوب: {sp.minOvr} OVR · {sp.minFame} شهرة
                      </div>
                      {sp.active ? (
                        <button
                          onClick={() => props.onShootAd(sp.id)}
                          className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                        >
                          تصوير حملة إعلانية (+${sp.shootBonus.toLocaleString()})
                        </button>
                      ) : (
                        <button
                          disabled={!eligible}
                          onClick={() => props.onSignSponsor(sp.id)}
                          className="w-full py-2 rounded-lg bg-emerald-600 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold"
                        >
                          {eligible ? `توقيع العقد (+$${sp.signingBonus.toLocaleString()})` : 'غير مؤهل بعد'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
              <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
                <Car className="w-5 h-5 text-sky-400" />
                معرض السيارات الفارهة (تظهر أمام منزلك 3D)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {career.cars.map((car) => (
                  <div
                    key={car.id}
                    className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-sm">{car.name}</span>
                      <span
                        className="w-5 h-3 rounded"
                        style={{ backgroundColor: car.colorHex }}
                      />
                    </div>
                    <div className="text-xs text-slate-400">
                      {car.category} · السرعة القصوى {car.topSpeedKmh} كم/س
                    </div>
                    <div className="text-sm font-mono-num font-bold text-amber-400">
                      ${car.price.toLocaleString()}
                    </div>
                    <button
                      disabled={car.owned || career.bankBalance < car.price}
                      onClick={() => props.onBuyCar(car.id)}
                      className="w-full py-2 rounded-lg bg-emerald-600 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold"
                    >
                      {car.owned ? 'مملوكة في المرآب' : 'شراء السيارة'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: FAMILY, SON HERITAGE & PRESS */}
        {tab === 'family' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-emerald-400" />
                  العائلة والحياة اليومية
                </h2>
                {career.family.maritalStatus === 'married' && (
                  <span className="text-xs font-mono-num px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-bold">
                    سعادة الأسرة {career.family.happiness}%
                  </span>
                )}
              </div>

              {career.adoptedByAdmin && (
                <div className="p-4 rounded-xl bg-gradient-to-l from-amber-950/60 to-[#080d14] border border-amber-500/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-extrabold text-amber-300">
                      👨‍👦 أبوك في اللعبة: {career.adoptedByAdmin.parentName}
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-200">
                      ابن متبنّى رسمياً
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    أنت الآن مسجل كابن لـ <strong className="text-white">{career.adoptedByAdmin.parentName}</strong>! عند ضغط زر المنزل ستدخل مباشرة إلى بيت أبيك للعيش واللعب معه.
                  </p>
                  <button
                    type="button"
                    onClick={props.onOpenHouse3D}
                    className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                  >
                    🏠 دخول بيت أبي ({career.adoptedByAdmin.parentName}) الآن
                  </button>
                </div>
              )}

              {familyFeedback && (
                <div className="p-3 rounded-xl bg-emerald-950/55 border border-emerald-500/45 text-xs text-emerald-200 font-bold">
                  {familyFeedback}
                </div>
              )}

              {career.family.maritalStatus === 'single' ? (
                <div className="space-y-4">
                  {career.profile.age < 22 ? (
                    <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
                      <div className="text-sm font-bold text-amber-300">
                        الزواج وتكوين العائلة يفتح في عمر 22 سنة
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        عمرك الحالي {career.profile.age} سنة (متبقي {22 - career.profile.age} مواسم). عند وصولك لعمر 22 يمكنك الزواج وإنجاب الأبناء (أولاد وبنات) والتفاعل معهم داخل المنزل 3D والمدينة!
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-gradient-to-l from-emerald-950/45 to-[#080d14] border border-emerald-500/45 space-y-3">
                      <div className="flex items-center gap-2 text-emerald-400 text-xs font-extrabold">
                        <Heart className="w-4 h-4" />
                        الزواج متاح الآن بعمر {career.profile.age} سنة!
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        كوّن عائلتك الآن لتظهر الزوجة في المنزل 3D وتبدأ رحلة الأبناء (توصيل للمدرسة، طاولة الطعام، النوم، والتسوق).
                      </p>
                      <div className="space-y-2">
                        <label className="block text-[11px] text-slate-400">اسم الزوجة:</label>
                        <input
                          type="text"
                          value={spouseInput}
                          onChange={(e) => setSpouseInput(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-white"
                          placeholder="اسم الزوجة"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {['سارة العتيبي', 'ليلى المنصور', 'نورة السبيعي', 'مريم الراشد'].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setSpouseInput(n)}
                              className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-amber-300">اختر قاعة العرس 3D والمهر والعشاء:</div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {WEDDING_HALL_TIERS.map((tier) => {
                            const totalCost = tier.hallCost + tier.dinnerCost + tier.dowryCost;
                            return (
                              <button
                                key={tier.id}
                                type="button"
                                onClick={() => setSelectedWeddingTierId(tier.id)}
                                className={`p-2.5 rounded-xl border text-right text-[11px] ${
                                  selectedWeddingTierId === tier.id
                                    ? 'bg-amber-500/20 border-amber-400 text-white'
                                    : 'bg-slate-900 border-slate-800 text-slate-300'
                                }`}
                              >
                                <div className="font-extrabold">{tier.label}</div>
                                <div className="text-amber-400 font-mono-num">${totalCost.toLocaleString()}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const tier = WEDDING_HALL_TIERS.find((t) => t.id === selectedWeddingTierId) ?? WEDDING_HALL_TIERS[0];
                          const totalCost = tier.hallCost + tier.dinnerCost + tier.dowryCost;
                          if (props.onUpdateCareer) {
                            props.onUpdateCareer((prev) =>
                              marryWithWedding(prev, spouseInput, tier.label, totalCost, tier.dowryCost)
                            );
                          } else {
                            props.onMarrySpouse(spouseInput);
                          }
                          setFamilyFeedback('مبارك الزواج! تم تجهيز حفل الزفاف 3D والمهر والقاعة!');
                        }}
                        className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                      >
                        إتمام الزواج وإقامة العرس 3D 💍
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-emerald-400">
                        الزوجات ({(career.family.spouses ?? [{ name: career.family.spouseName ?? '' }]).length}/4)
                      </div>
                      <div className="text-base font-bold text-white">
                        {(career.family.spouses ?? []).length > 0
                          ? (career.family.spouses ?? []).map((s) => s.name).join(' · ')
                          : career.family.spouseName}
                      </div>
                      <div className="text-xs text-slate-400">
                        متزوج منذ عمر {career.family.marriageAge ?? 22} سنة · الأبناء: {career.family.children.length}
                      </div>
                    </div>
                    <div className="text-[11px] px-3 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-300">
                      الأبناء يولدون عشوائياً مع مرور الأسابيع 👶
                    </div>
                  </div>
                  {(career.family.spouses?.length ?? 1) < 4 && props.onUpdateCareer && (
                    <div className="p-3.5 rounded-xl bg-[#080d14] border border-amber-500/30 space-y-2">
                      <div className="text-xs font-bold text-amber-300">
                        💍 زواج إضافي (الحد الأقصى 4 زوجات) مع حفل عرس 3D:
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={spouseInput}
                          onChange={(e) => setSpouseInput(e.target.value)}
                          placeholder="اسم الزوجة الجديدة"
                          className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const tier = WEDDING_HALL_TIERS.find((t) => t.id === selectedWeddingTierId) ?? WEDDING_HALL_TIERS[0];
                            const totalCost = tier.hallCost + tier.dinnerCost + tier.dowryCost;
                            props.onUpdateCareer?.((prev) =>
                              marryWithWedding(prev, spouseInput, tier.label, totalCost, tier.dowryCost)
                            );
                            setFamilyFeedback('مبارك الزواج! تم إضافة الزوجة وتجهيز العرس 3D.');
                          }}
                          className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                        >
                          {(() => {
                            const tier = WEDDING_HALL_TIERS.find((t) => t.id === selectedWeddingTierId) ?? WEDDING_HALL_TIERS[0];
                            const totalCost = tier.hallCost + tier.dinnerCost + tier.dowryCost;
                            return `عقد القران والعرس ($${totalCost.toLocaleString()})`;
                          })()}
                        </button>
                      </div>
                    </div>
                  )}

                  {career.family.activeFamilyEvent && (
                    <div className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-500/40 space-y-1">
                      <div className="text-xs font-extrabold text-amber-300">
                        📌 حدث عائلي اليوم: {career.family.activeFamilyEvent.title}
                      </div>
                      <p className="text-[11px] text-slate-300">
                        {career.family.activeFamilyEvent.description}
                      </p>
                    </div>
                  )}

                  {/* Daily & Expanded Family Interactions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        props.onFamilyActivity('meal');
                        setFamilyFeedback('اجتمعت مع عائلتك على طاولة الطعام وارتفعت السعادة واللياقة!');
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#080d14] hover:border-emerald-400 border border-slate-700 text-xs font-bold text-emerald-300"
                    >
                      🍽️ أكل على طاولة الطعام
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        props.onFamilyActivity('shop');
                        setFamilyFeedback('أخذت العائلة لجولة تسوق ممتعة! يمكنك تنفيذها بالسيارة في المدينة 3D.');
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#080d14] hover:border-amber-400 border border-slate-700 text-xs font-bold text-amber-300"
                    >
                      🛍️ التسوق مع العائلة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        props.onFamilyActivity('picnic');
                        setFamilyFeedback('نزهة عائلية رائعة على الكورنيش والطبيعة! (+سعادة ولياقة)');
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#080d14] hover:border-sky-400 border border-slate-700 text-xs font-bold text-sky-300"
                    >
                      🏖️ نزهة عائلية على الكورنيش
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        props.onFamilyActivity('celebration');
                        setFamilyFeedback('احتفال عائلي سعيد زاد من ترابط الأسرة والشهرة!');
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#080d14] hover:border-amber-400 border border-slate-700 text-xs font-bold text-amber-200"
                    >
                      🎉 احتفال عائلي بالمنزل
                    </button>
                    {career.family.children.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            props.onFamilyActivity('school');
                            setFamilyFeedback('تم توصيل الأبناء للمدرسة بنجاح! افتح الساحة 3D لخوض التوصيل بالسيارة.');
                          }}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[#080d14] hover:border-sky-400 border border-slate-700 text-xs font-bold text-sky-300"
                        >
                          🏫 توصيل للمدرسة
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            props.onFamilyActivity('sleep');
                            setFamilyFeedback('تم تنويم الأبناء في غرفهم بهدوء واطمئنان.');
                          }}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[#080d14] hover:border-indigo-400 border border-slate-700 text-xs font-bold text-indigo-300"
                        >
                          🛏️ تنويم الأبناء في غرفهم
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            props.onFamilyActivity('home_game');
                            setFamilyFeedback('لعبت ألعاباً ترفيهية ممتعة مع أبنائك في البيت!');
                          }}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[#080d14] hover:border-purple-400 border border-slate-700 text-xs font-bold text-purple-300"
                        >
                          🎮 اللعب معهم داخل المنزل
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onStartFamilyMatch?.()}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                        >
                          ⚽ العب مع أبنائي في الملعب 3D
                        </button>
                      </>
                    )}
                  </div>

                  {career.family.children.map((ch) => {
                    const stageLabel =
                      ch.age <= 5 ? 'طفل صغير' : ch.age <= 12 ? 'مرحلة النمو' : 'مراهق / شباب';
                    return (
                      <div
                        key={ch.id}
                        className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-white flex flex-wrap items-center gap-2">
                              <span>
                                {ch.gender === 'girl' ? '👧' : '👦'} {ch.name} ({ch.age} سنة)
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] text-sky-300 font-bold">
                                {stageLabel}
                              </span>
                              {ch.signedToClubId && (
                                <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-extrabold">
                                  محترف في {getClubById(ch.signedToClubId).shortName} ⭐
                                </span>
                              )}
                              {!ch.signedToClubId && ch.proDebuted && (
                                <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                                  لاعب شباب صاعد!
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {ch.gender === 'girl' ? 'ابنة' : 'ابن'} · طاعة وانضباط: {ch.obedience ?? 75}% ·{' '}
                              {ch.academyClub ?? 'في المنزل'}
                            </div>
                            {props.onUpdateCareer && !ch.academyTier && (
                              <div className="flex flex-wrap gap-1.5 mt-1.5">
                                <button
                                  type="button"
                                  disabled={career.bankBalance < 15000}
                                  onClick={() =>
                                    props.onUpdateCareer?.((prev) =>
                                      registerChildInAcademy(prev, ch.id, 'neighborhood', 'أكاديمية المدينة', 15000)
                                    )
                                  }
                                  className="px-2 py-1 rounded bg-sky-600/20 border border-sky-500/40 text-sky-300 text-[10px] font-bold"
                                >
                                  تسجيل أكاديمية محلية ($15K)
                                </button>
                                <button
                                  type="button"
                                  disabled={career.bankBalance < 65000}
                                  onClick={() =>
                                    props.onUpdateCareer?.((prev) =>
                                      registerChildInAcademy(prev, ch.id, 'pro_youth', 'أكاديمية النخبة العالمية', 65000)
                                    )
                                  }
                                  className="px-2 py-1 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-bold"
                                >
                                  تسجيل أكاديمية نخبة ($65K)
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="text-left font-mono-num">
                            <div className="text-xs font-extrabold text-emerald-400">
                              موهبة {ch.youthRating}
                            </div>
                            <div className="text-[10px] text-sky-300">شغف {ch.footballPassion}%</div>
                          </div>
                        </div>

                        {ch.mentalityNote && (
                          <div className="text-[11px] text-amber-200 bg-[#0d1522] px-2.5 py-1.5 rounded-lg">
                            {ch.mentalityNote}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              props.onFamilyActivity('discipline', ch.id);
                              setFamilyFeedback(`تم توجيه وتأديب ${ch.name} بأسلوب تربوي، ارتفع انضباطه!`);
                            }}
                            className="py-2 px-3 rounded-lg bg-rose-600/25 border border-rose-500/45 hover:bg-rose-600/40 text-rose-200 text-[11px] font-bold"
                          >
                            ⭐ توجيه وتأديب
                          </button>
                          {ch.age >= 6 && (
                            <>
                              <button
                                type="button"
                                onClick={() => props.onMentorChild(ch.id, 'technique')}
                                className="py-2 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                              >
                                تدريب المهارة
                              </button>
                              <button
                                type="button"
                                onClick={() => props.onMentorChild(ch.id, 'mentality')}
                                className="py-2 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold"
                              >
                                العقلية والشغف
                              </button>
                              <button
                                type="button"
                                disabled={career.bankBalance < 15000}
                                onClick={() => props.onMentorChild(ch.id, 'academy')}
                                className="py-2 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-[11px] font-extrabold"
                              >
                                أكاديمية النادي ($15K)
                              </button>
                            </>
                          )}
                          {ch.gender === 'boy' &&
                            ch.age >= 18 &&
                            !ch.signedToClubId &&
                            (career.clubOwnership || career.phase === 'manager') && (
                              <button
                                type="button"
                                onClick={() => {
                                  props.onSignSonToClub?.(ch.id);
                                  setFamilyFeedback(`تم توقيع عقد احترافي لابنك ${ch.name} في ناديك! ⚽`);
                                }}
                                className="py-2 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-extrabold"
                              >
                                ⚽ ضم الابن لناديك (فريق أول)
                              </button>
                            )}
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={props.onOpenHouse3D}
                    className="w-full min-h-[42px] py-2.5 rounded-xl bg-emerald-600/25 border border-emerald-500/50 hover:bg-emerald-600/40 text-emerald-200 text-xs font-extrabold"
                  >
                    دخول المنزل 3D للتفاعل مع العائلة والأبناء والسباحة والبلياردو والمصعد
                  </button>
                </div>
              )}
            </div>

            <div className="p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-extrabold text-white">أخبار الصحافة والإعلام</h2>
                <span className="text-xs font-mono-num text-amber-400 font-bold">
                  علاقة الصحافة: {career.pressMood ?? 65}%
                </span>
              </div>
              <div className="space-y-3 max-h-[440px] overflow-y-auto">
                {career.news.map((n) => (
                  <div
                    key={n.id}
                    className="p-3.5 rounded-xl bg-[#080d14] border border-slate-800 space-y-1"
                  >
                    <div className="text-[11px] text-amber-400">
                      {n.outlet} · الموسم {n.season} الأسبوع {n.week}
                    </div>
                    <div className="font-bold text-sm text-white">{n.headline}</div>
                    <p className="text-xs text-slate-300">{n.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Retirement Choice Modal */}
      {retireModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#0f172a] border border-slate-700 rounded-2xl p-6 space-y-5">
            <div className="text-center space-y-1">
              <div className="text-xs text-amber-400 font-bold">وداعاً للملاعب كلاعب</div>
              <h2 className="text-2xl font-extrabold text-white">اختر مسارك بعد الاعتزال</h2>
              <p className="text-xs text-slate-400">
                أنهيت مسيرتك بـ {career.totalGoals} هدفاً و {career.trophies.length} بطولة. ماذا ستفعل الآن؟
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                onClick={() => {
                  setRetireModal(false);
                  props.onRetireChoose('manager');
                }}
                className="p-5 rounded-xl bg-[#080d14] border border-emerald-500/50 hover:border-emerald-400 text-right space-y-2"
              >
                <div className="text-base font-extrabold text-emerald-400">التحول إلى مدير فني (مدرب)</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  قُد الأندية فنياً، ضع الخطط والتشكيلات، تعاقد مع اللاعبين، وشاهد فريقك ينتصر في مباريات 3D من خط التماس.
                </p>
              </button>
              <button
                onClick={() => {
                  setRetireModal(false);
                  props.onRetireChoose('retired_life');
                }}
                className="p-5 rounded-xl bg-[#080d14] border border-amber-500/50 hover:border-amber-400 text-right space-y-2"
              >
                <div className="text-base font-extrabold text-amber-400">حياة التقاعد والاستقرار</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  استمتع بمنزلك 3D وقاعة الجوائز وثروتك وعائلتك، وأدر عقاراتك ومطعمك التجاري.
                </p>
              </button>
            </div>
            <button
              onClick={() => setRetireModal(false)}
              className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
            >
              تراجع والاستمرار في اللعب
            </button>
          </div>
        </div>
      )}

      {/* Baby Naming Modal */}
      {career.family.pendingNewChildPrompt && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0f172a] border border-emerald-500/60 rounded-2xl p-6 space-y-4">
            <div className="text-center space-y-1">
              <div className="text-xs font-extrabold text-emerald-400">🎉 خبر عائلي سعيد!</div>
              <h2 className="text-xl font-extrabold text-white">
                {career.family.pendingNewChildPrompt.gender === 'boy'
                  ? 'رُزقتما بمولود ذكر! اختر اسمه'
                  : 'رُزقتما بمولودة أنثى! اختر اسمها'}
              </h2>
              <p className="text-xs text-slate-300">
                سيظهر المولود الآن في منزلك ثلاثي الأبعاد ويكبر عبر المواسم (طفل ثم يافع ثم شاب).
              </p>
            </div>
            <input
              type="text"
              value={babyNameInput}
              onChange={(e) => setBabyNameInput(e.target.value)}
              placeholder={career.family.pendingNewChildPrompt.suggestedName}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#080d14] border border-slate-700 text-sm text-white text-center font-bold focus:outline-none focus:border-emerald-500"
            />
            <div className="flex flex-wrap justify-center gap-1.5">
              {(career.family.pendingNewChildPrompt.gender === 'boy'
                ? ['ريان', 'فيصل', 'سلمان', 'عمر', 'سعود']
                : ['جود', 'لمار', 'تالا', 'سارة', 'ليان']
              ).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setBabyNameInput(n)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  {n}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                props.onConfirmChildName(babyNameInput);
                setFamilyFeedback(
                  `أهلاً بـ ${babyNameInput.trim() || career.family.pendingNewChildPrompt?.suggestedName} في العائلة!`
                );
              }}
              className="w-full min-h-[46px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold"
            >
              تأكيد الاسم والترحيب بالمولود
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
