import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BatteryCharging,
  Bookmark,
  Camera,
  CheckCircle2,
  Clapperboard,
  Clock,
  Download,
  Gamepad2,
  Hammer,
  Heart,
  Home,
  Instagram,
  Landmark,
  Lightbulb,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  Palette,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Play,
  Plus,
  Search,
  Send,
  Signal,
  Sparkles,
  Store,
  Tv,
  Unlock,
  User,
  UserPlus,
  Volume2,
  VolumeX,
  Wrench,
  X,
  XCircle,
  Youtube,
} from 'lucide-react';
import {
  CLUBS,
  INITIAL_CARS,
  INITIAL_PROPERTIES,
  LAND_BUILD_OPTIONS,
  POSITION_LABELS_AR,
} from '../data/clubs';
import {
  addWhatsAppGroupMemberApi,
  askRealAiApi,
  createWhatsAppGroupApi,
  DirectoryPlayerEntry,
  fetchInGameSocialFeedApi,
  fetchMySuggestionsApi,
  fetchPhoneDirectoryApi,
  fetchWhatsAppGroupsApi,
  lookupPhoneNumberApi,
  saveYouTubeChannelApi,
  searchRealGoogleApi,
  sendDirectMessageApi,
  sendSuggestionMessageApi,
  sendWhatsAppGroupMessageApi,
  submitSuggestionApi,
  uploadInGameInstagramPostApi,
  uploadInGameYouTubeVideoApi,
} from '../engine/accountStorage';
import { MarioBlockGameMaker, PhoneArcadeGames } from './PhoneArcadeAndMaker';
import {
  computeMarketValue,
  DEFAULT_INSTALLED_APPS,
  DEFAULT_NPC_CONTACTS,
  getClubById,
  getTotalWeeklyIncomeBreakdown,
  getWeeklyPassiveIncome,
  isTransferWindowOpen,
  normalizePhoneDigits,
  payBill,
  toggleSubscription,
} from '../engine/careerLogic';
import type { ActiveCallSession } from '../hooks/usePhoneSocket';
import {
  CareerState,
  DirectChatMessage,
  GameMakerProject,
  GameSuggestion,
  InGameInstagramPost,
  InGameYouTubeChannel,
  InGameYouTubeVideo,
  PhoneAppId,
  PhoneContact,
  PhoneState,
  SocialPost,
  SuggestionCategory,
  WhatsAppGroup,
} from '../types/career';
import { soundFX } from '../utils/audio';

export type PhoneScreenRoute = 'lock' | 'home' | 'store' | PhoneAppId;

interface PhoneModalProps {
  career: CareerState;
  token: string;
  initialRoute?: PhoneScreenRoute;
  directMessages?: DirectChatMessage[];
  unreadDirectCount?: number;
  onClearUnreadDirect?: () => void;
  callSession?: ActiveCallSession | null;
  onStartCall?: (target: { phoneNumber: string; name?: string; accountId?: string; isNpc?: boolean }) => void;
  onAnswerCall?: () => void;
  onEndCall?: () => void;
  onToggleCallMute?: () => void;
  onToggleCallSpeaker?: () => void;
  onSendInCallLine?: (text: string) => void;
  onDirectMessageSent?: (msg: DirectChatMessage) => void;
  onClose: () => void;
  onMarkMessagesRead: () => void;
  onOpenOffer: (offerId: string) => void;
  onPostSocial: (text: string, photoTag?: SocialPost['photoTag']) => void;
  onResolveSocialDilemma: (choiceId: 'humble' | 'bold' | 'viral') => void;
  onUpdatePhoneState: (updater: (prev: PhoneState) => PhoneState) => void;
  onWatchVideoReward?: (videoId: string) => void;
  isAdmin?: boolean;
  onOpenAdminPanel?: () => void;
  locationLabel?: string;
  myAccountId?: string;
  onUpdateCareer?: (updater: (prev: CareerState) => CareerState) => void;
}

interface AppCatalogEntry {
  id: PhoneAppId;
  name: string;
  subtitle: string;
  sizeMb: string;
  accentBg: string;
  badgeText?: string;
  minModel?: 'standard' | 'pro' | 'ultra' | 'gold';
}

const PHONE_TIER_RANK: Record<'standard' | 'pro' | 'ultra' | 'gold', number> = {
  standard: 0,
  pro: 1,
  ultra: 2,
  gold: 3,
};

const APP_CATALOG: AppCatalogEntry[] = [
  {
    id: 'dialer',
    name: 'الهاتف والاتصالات',
    subtitle: 'رقمك الشخصي، جهات الاتصال، والمكالمات',
    sizeMb: '16 MB',
    accentBg: 'bg-teal-600',
    minModel: 'standard',
  },
  {
    id: 'whatsapp',
    name: 'واتساب',
    subtitle: 'دردشة الأصدقاء، القروبات، وكيل الأعمال',
    sizeMb: '42 MB',
    accentBg: 'bg-emerald-600',
    minModel: 'standard',
  },
  {
    id: 'camera',
    name: 'الكاميرا',
    subtitle: 'التقط صوراً في البيت والعالم المفتوح',
    sizeMb: '28 MB',
    accentBg: 'bg-slate-700',
    minModel: 'standard',
  },
  {
    id: 'bank',
    name: 'المحفظة والبنك',
    subtitle: 'الرصيد، الرواتب، والقيمة السوقية',
    sizeMb: '24 MB',
    accentBg: 'bg-amber-600',
    minModel: 'standard',
  },
  {
    id: 'instagram',
    name: 'إنستغرام',
    subtitle: 'صور النجوم، الريلز، والقرارات الإعلامية',
    sizeMb: '68 MB',
    accentBg: 'bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600',
    minModel: 'pro',
  },
  {
    id: 'youtube',
    name: 'يوتيوب',
    subtitle: 'ملخصات الأهداف وحلقات غانم بوريال',
    sizeMb: '84 MB',
    accentBg: 'bg-rose-600',
    minModel: 'pro',
  },
  {
    id: 'minigame',
    name: 'ألعاب مصغرة',
    subtitle: 'تحدي المرمى السريع داخل الجوال',
    sizeMb: '19 MB',
    accentBg: 'bg-indigo-600',
    minModel: 'pro',
  },
  {
    id: 'gemini',
    name: 'جمناي الذكي',
    subtitle: 'مستشار تكتيكي ومالي لمسيرتك',
    sizeMb: '35 MB',
    accentBg: 'bg-gradient-to-tr from-sky-500 to-indigo-600',
    minModel: 'ultra',
  },
  {
    id: 'google',
    name: 'قوقل',
    subtitle: 'ابحث عن الأندية، المنافسين، والعقارات',
    sizeMb: '29 MB',
    accentBg: 'bg-sky-600',
    minModel: 'standard',
  },
  {
    id: 'gamemaker',
    name: 'صانع الألعاب',
    subtitle: 'صمّم لعبتك المصغرة وجربها فوراً',
    sizeMb: '54 MB',
    accentBg: 'bg-violet-600',
    minModel: 'ultra',
  },
  {
    id: 'suggestions',
    name: 'صندوق الأفكار VIP',
    subtitle: 'اقترح إضافات ودردش مع فريق التطوير',
    sizeMb: '18 MB',
    accentBg: 'bg-amber-500',
    minModel: 'gold',
  },
];

const WALLPAPER_STYLES: Record<NonNullable<PhoneState['wallpaper']>, { label: string; cls: string }> = {
  emerald: {
    label: 'أخضر الملعب',
    cls: 'bg-gradient-to-b from-emerald-950 via-[#08131d] to-[#060b12]',
  },
  midnight: {
    label: 'ليل احترافي',
    cls: 'bg-gradient-to-b from-slate-900 via-[#0b1329] to-[#050811]',
  },
  gold: {
    label: 'ذهبي الأسطورة',
    cls: 'bg-gradient-to-b from-amber-950/80 via-[#15120c] to-[#070a0f]',
  },
  sunset: {
    label: 'شفق الأضواء',
    cls: 'bg-gradient-to-b from-rose-950/75 via-[#140d1d] to-[#060a12]',
  },
};

export default function PhoneModal({
  career,
  token,
  initialRoute = 'lock',
  directMessages = [],
  unreadDirectCount = 0,
  onClearUnreadDirect,
  callSession = null,
  onStartCall,
  onAnswerCall,
  onEndCall,
  onToggleCallMute,
  onToggleCallSpeaker,
  onSendInCallLine,
  onDirectMessageSent,
  onClose,
  onMarkMessagesRead,
  onOpenOffer,
  onPostSocial,
  onResolveSocialDilemma,
  onUpdatePhoneState,
  onUpdateCareer,
  onWatchVideoReward,
  isAdmin = false,
  onOpenAdminPanel,
  locationLabel = 'في اللعبة',
  myAccountId,
}: PhoneModalProps) {
  const [route, setRoute] = useState<PhoneScreenRoute>(initialRoute);
  const [installingApp, setInstallingApp] = useState<PhoneAppId | null>(null);
  const [clockText, setClockText] = useState(() => {
    const d = new Date();
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  });

  useEffect(() => {
    const t = window.setInterval(() => {
      const d = new Date();
      setClockText(d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => window.clearInterval(t);
  }, []);

  const phoneState: PhoneState = career.phoneState ?? {
    installedApps: [...DEFAULT_INSTALLED_APPS],
    wallpaper: 'emerald',
    instagramLikes: {},
    instagramComments: {},
    watchedVideoIds: [],
    gameMakerProjects: [],
    miniGameHighScore: 0,
    whatsappReplies: {},
    contacts: [],
    callHistory: [],
  };

  const installedSet = useMemo(
    () => new Set<PhoneAppId>(phoneState.installedApps ?? DEFAULT_INSTALLED_APPS),
    [phoneState.installedApps]
  );

  // Dialer / Contacts / Call state
  const [dialerTab, setDialerTab] = useState<'contacts' | 'directory' | 'keypad' | 'history'>('contacts');
  const [directoryPlayers, setDirectoryPlayers] = useState<DirectoryPlayerEntry[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [dialInput, setDialInput] = useState('');
  const [addFriendNum, setAddFriendNum] = useState('');
  const [addFriendStatus, setAddFriendStatus] = useState<string | null>(null);
  const [addFriendLoading, setAddFriendLoading] = useState(false);
  const [copiedOwnNum, setCopiedOwnNum] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [inCallDraft, setInCallDraft] = useState('');

  // Real YouTube & Instagram Embed State
  const [ytChannelId, setYtChannelId] = useState('UCpcTrCXblq78GZrTUTLWeBw');
  const [ytLiveFeed, setYtLiveFeed] = useState<
    Array<{ id: string; videoId: string; title: string; channel: string; published: string }>
  >([]);
  const [ytLiveLoading, setYtLiveLoading] = useState(false);
  const [ytEmbedVideoId, setYtEmbedVideoId] = useState<string | null>(null);
  const [ytCustomUrl, setYtCustomUrl] = useState('');
  const [igCustomUrl, setIgCustomUrl] = useState('');
  const [igEmbedSrc, setIgEmbedSrc] = useState<string | null>(null);

  const extractYouTubeId = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    const m = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  };

  const extractInstagramEmbedUrl = (raw: string): string | null => {
    const m = raw.trim().match(/instagram\.com\/(p|reel|tv)\/([a-zA-Z0-9_-]+)/);
    return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed/` : null;
  };

  useEffect(() => {
    if (route !== 'youtube') return;
    let alive = true;
    setYtLiveLoading(true);
    fetch(`/api/media/youtube-feed?channelId=${encodeURIComponent(ytChannelId)}`)
      .then((r) => r.json())
      .then((d: { videos?: Array<{ id: string; videoId: string; title: string; channel: string; published: string }> }) => {
        if (!alive) return;
        setYtLiveFeed(Array.isArray(d.videos) ? d.videos : []);
      })
      .catch(() => {
        if (alive) setYtLiveFeed([]);
      })
      .finally(() => {
        if (alive) setYtLiveLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [route, ytChannelId]);

  // WhatsApp state
  const [waTab, setWaTab] = useState<'agent' | 'friends' | 'groups'>('friends');
  const [activeFriendNumber, setActiveFriendNumber] = useState<string | null>(null);
  const [friendMsgDraft, setFriendMsgDraft] = useState('');
  const [friendMsgSending, setFriendMsgSending] = useState(false);
  const [waReplyDrafts, setWaReplyDrafts] = useState<Record<string, string>>({});
  const [waGroups, setWaGroups] = useState<WhatsAppGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupPhones, setNewGroupPhones] = useState<string[]>([]);
  const [newGroupExtraPhone, setNewGroupExtraPhone] = useState('');
  const [groupMsgDraft, setGroupMsgDraft] = useState('');
  const [addMemberPhone, setAddMemberPhone] = useState('');
  const [waGroupStatus, setWaGroupStatus] = useState<string | null>(null);
  const [creatingGroupOpen, setCreatingGroupOpen] = useState(false);

  // Camera & In-Game Social Upload state
  const [camStatus, setCamStatus] = useState<string | null>(null);
  const [inGameChannels, setInGameChannels] = useState<InGameYouTubeChannel[]>([]);
  const [inGameYtVideos, setInGameYtVideos] = useState<InGameYouTubeVideo[]>([]);
  const [inGameIgPosts, setInGameIgPosts] = useState<InGameInstagramPost[]>([]);
  const [myYtChName, setMyYtChName] = useState('');
  const [myYtChHandle, setMyYtChHandle] = useState('');
  const [myYtChDesc, setMyYtChDesc] = useState('');
  const [ytUploadTitle, setYtUploadTitle] = useState('');
  const [ytUploadDesc, setYtUploadDesc] = useState('');
  const [ytUploadVideoData, setYtUploadVideoData] = useState<string | undefined>(undefined);
  const [ytUploadThumbData, setYtUploadThumbData] = useState<string | undefined>(undefined);
  const [ytUploading, setYtUploading] = useState(false);
  const [ytUploadStatus, setYtUploadStatus] = useState<string | null>(null);
  const [igMediaData, setIgMediaData] = useState<string | null>(null);
  const [igMediaType, setIgMediaType] = useState<'image' | 'video'>('image');
  const [igUploading, setIgUploading] = useState(false);
  const [igUploadStatus, setIgUploadStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!callSession || callSession.status !== 'active') {
      setCallSeconds(0);
      return;
    }
    const updateSec = () => {
      setCallSeconds(Math.max(0, Math.floor((Date.now() - callSession.startedAtMs) / 1000)));
    };
    updateSec();
    const iv = window.setInterval(updateSec, 1000);
    return () => window.clearInterval(iv);
  }, [callSession?.callId, callSession?.status, callSession?.startedAtMs]);

  // Instagram state
  const [igDraft, setIgDraft] = useState('');
  const [igTag, setIgTag] = useState<NonNullable<SocialPost['photoTag']>>('match');
  const [igCommentDrafts, setIgCommentDrafts] = useState<Record<string, string>>({});
  const [igNavTab, setIgNavTab] = useState<'home' | 'search' | 'create' | 'reels' | 'profile'>('home');
  const [igExploreQuery, setIgExploreQuery] = useState('');
  const [igSavedPosts, setIgSavedPosts] = useState<Record<string, boolean>>({});

  // YouTube state
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [ytTab, setYtTab] = useState<'home' | 'shorts' | 'subscriptions' | 'you'>('home');
  const [ytSearchOpen, setYtSearchOpen] = useState(false);
  const [ytSearchSubmitted, setYtSearchSubmitted] = useState('');

  // Mini-Game state
  const [mgRunning, setMgRunning] = useState(false);
  const [mgTimeLeft, setMgTimeLeft] = useState(20);
  const [mgScore, setMgScore] = useState(0);
  const [mgTargetPos, setMgTargetPos] = useState({ x: 50, y: 50 });

  // Gemini Advisor state
  const [geminiMessages, setGeminiMessages] = useState<Array<{ role: 'user' | 'bot'; text: string }>>([
    {
      role: 'bot',
      text: `أهلاً كابتن ${career.profile.fullName}! أنا مستشارك الذكي جمناي. اسألني أي سؤال عام أو رياضي وسأجيبك فوراً!`,
    },
  ]);
  const [geminiInput, setGeminiInput] = useState('');
  const [geminiLoading, setGeminiLoading] = useState(false);

  // Google Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [googleWebResults, setGoogleWebResults] = useState<
    Array<{ title: string; snippet: string; url: string; displayUrl: string }>
  >([]);
  const [googleInstant, setGoogleInstant] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);

  // Game Maker state
  const [gmTitle, setGmTitle] = useState('');
  const [gmGenre, setGmGenre] = useState<GameMakerProject['genre']>('كرة قدم أركيد');
  const [gmSpeed, setGmSpeed] = useState(5);
  const [gmDiff, setGmDiff] = useState(3);
  const [gmColor, setGmColor] = useState('#10b981');
  const [gmGoalPoints, setGmGoalPoints] = useState(12);
  const [playingGmProject, setPlayingGmProject] = useState<GameMakerProject | null>(null);
  const [gmPlayScore, setGmPlayScore] = useState(0);
  const [gmPlaySecs, setGmPlaySecs] = useState(15);
  const [gmTargetCoords, setGmTargetCoords] = useState({ x: 45, y: 48 });

  // Suggestions Chat state
  const [sugCategory, setSugCategory] = useState<SuggestionCategory>('game_feature');
  const [sugTitle, setSugTitle] = useState('');
  const [sugDetails, setSugDetails] = useState('');
  const [sugItems, setSugItems] = useState<GameSuggestion[]>([]);
  const [sugLoading, setSugLoading] = useState(false);
  const [sugSubmitting, setSugSubmitting] = useState(false);
  const [sugChatDrafts, setSugChatDrafts] = useState<Record<string, string>>({});
  const [sugSendingId, setSugSendingId] = useState<string | null>(null);
  const [sugStatusMsg, setSugStatusMsg] = useState<string | null>(null);

  const club = getClubById(career.contract.clubId);
  const passive = getWeeklyPassiveIncome(career);
  const windowStatus = isTransferWindowOpen(career.week, career.contract.yearsRemaining);
  const unreadMsgs = career.agentMessages.filter((m) => !m.read).length;
  const mv =
    career.marketValue ??
    computeMarketValue({
      ovr: career.ovr,
      profile: career.profile,
      fame: career.fame,
      trophiesCount: career.trophies.length,
      ballonDorsWon: career.ballonDorsWon,
      seasonGoals: career.seasonStats?.goals ?? 0,
    });

  // Mini-game timer
  useEffect(() => {
    if (!mgRunning) return;
    const iv = window.setInterval(() => {
      setMgTimeLeft((prev) => {
        if (prev <= 1) {
          setMgRunning(false);
          onUpdatePhoneState((ps) => ({
            ...ps,
            miniGameHighScore: Math.max(ps.miniGameHighScore ?? 0, mgScore),
          }));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [mgRunning, mgScore, onUpdatePhoneState]);

  // Move mini-game target periodically
  useEffect(() => {
    if (!mgRunning) return;
    const mvIv = window.setInterval(() => {
      setMgTargetPos({
        x: 15 + Math.round(Math.random() * 70),
        y: 18 + Math.round(Math.random() * 64),
      });
    }, 950);
    return () => window.clearInterval(mvIv);
  }, [mgRunning]);

  // Game Maker playable loop
  const gmScoreRef = useRef(0);
  gmScoreRef.current = gmPlayScore;
  useEffect(() => {
    if (!playingGmProject || gmPlaySecs <= 0) return;
    const iv = window.setInterval(() => {
      setGmPlaySecs((s) => {
        if (s <= 1) {
          const finalS = gmScoreRef.current;
          const projId = playingGmProject.id;
          onUpdatePhoneState((ps) => ({
            ...ps,
            gameMakerProjects: (ps.gameMakerProjects ?? []).map((p) =>
              p.id === projId
                ? { ...p, plays: p.plays + 1, highScore: Math.max(p.highScore, finalS) }
                : p
            ),
          }));
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    const jumpMs = Math.max(420, 1400 - playingGmProject.speed * 95);
    const moveIv = window.setInterval(() => {
      setGmTargetCoords({
        x: 14 + Math.round(Math.random() * 72),
        y: 16 + Math.round(Math.random() * 68),
      });
    }, jumpMs);
    return () => {
      window.clearInterval(iv);
      window.clearInterval(moveIv);
    };
  }, [playingGmProject, gmPlaySecs, onUpdatePhoneState]);

  // Suggestions polling when inside suggestions app
  const loadSuggestions = async (silent = false) => {
    if (!token) return;
    if (!silent) setSugLoading(true);
    try {
      const list = await fetchMySuggestionsApi(token);
      setSugItems(list);
    } catch (err) {
      if (!silent) {
        setSugStatusMsg(err instanceof Error ? err.message : 'تعذر تحميل الاقتراحات.');
      }
    } finally {
      if (!silent) setSugLoading(false);
    }
  };

  useEffect(() => {
    if (route === 'whatsapp') {
      onClearUnreadDirect?.();
    }
  }, [route, onClearUnreadDirect]);

  // Load WhatsApp groups when inside WhatsApp
  useEffect(() => {
    if (route !== 'whatsapp' || !token) return;
    let alive = true;
    const loadGroups = () => {
      fetchWhatsAppGroupsApi(token)
        .then((groups) => {
          if (alive) setWaGroups(groups);
        })
        .catch(() => {});
    };
    loadGroups();
    const iv = window.setInterval(loadGroups, 4000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [route, token]);

  // Load in-game YouTube channels/videos & in-game Instagram media
  const refreshInGameSocial = () => {
    if (!token) return;
    fetchInGameSocialFeedApi(token)
      .then((d) => {
        setInGameChannels(d.channels ?? []);
        setInGameYtVideos(d.videos ?? []);
        setInGameIgPosts(d.instagramPosts ?? []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (route !== 'youtube' && route !== 'instagram') return;
    refreshInGameSocial();
  }, [route, token]);

  const readFileAsDataUrl = (file: File, maxBytes: number): Promise<string> =>
    new Promise((resolve, reject) => {
      if (file.size > maxBytes) {
        reject(new Error(`حجم الملف كبير جداً (الحد الأقصى ${Math.round(maxBytes / (1024 * 1024))}MB).`));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('تعذر قراءة الملف.'));
      reader.readAsDataURL(file);
    });

  const capture3DPhoto = () => {
    const canvas = document.querySelector('canvas');
    if (!canvas) {
      setCamStatus('ادخل البيت أو العالم المفتوح أولاً لالتقاط صورة بالكاميرا.');
      return null;
    }
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      if (!dataUrl || dataUrl.length < 200) {
        setCamStatus('تعذر التقاط الصورة من الشاشة الحالية.');
        return null;
      }
      const photo = {
        id: `cam_${Date.now()}`,
        dataUrl,
        locationLabel,
        createdAt: new Date().toISOString(),
      };
      onUpdatePhoneState((ps) => ({
        ...ps,
        capturedPhotos: [photo, ...(ps.capturedPhotos ?? [])].slice(0, 15),
      }));
      soundFX.playChime();
      setCamStatus(`📸 تم التقاط صورة (${locationLabel}) وحفظها في الاستوديو!`);
      return photo;
    } catch {
      setCamStatus('تعذر التصوير في هذا المشهد.');
      return null;
    }
  };

  useEffect(() => {
    if (route !== 'suggestions') return;
    void loadSuggestions(false);
    const timer = window.setInterval(() => {
      void loadSuggestions(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [route, token]);

  const handleInstallAndOpen = (appId: PhoneAppId) => {
    if (installedSet.has(appId)) {
      setRoute(appId);
      return;
    }
    setInstallingApp(appId);
    soundFX.playChime();
    window.setTimeout(() => {
      onUpdatePhoneState((ps) => {
        const cur = new Set(ps.installedApps ?? DEFAULT_INSTALLED_APPS);
        cur.add(appId);
        return { ...ps, installedApps: Array.from(cur) };
      });
      setInstallingApp(null);
      setRoute(appId);
    }, 450);
  };

  const renderAppIcon = (id: PhoneAppId, size = 'w-5 h-5') => {
    switch (id) {
      case 'dialer':
        return <Phone className={size} />;
      case 'whatsapp':
        return <MessageCircle className={size} />;
      case 'camera':
        return <Camera className={size} />;
      case 'bank':
        return <Landmark className={size} />;
      case 'instagram':
        return <Instagram className={size} />;
      case 'youtube':
        return <Youtube className={size} />;
      case 'minigame':
        return <Gamepad2 className={size} />;
      case 'gemini':
        return <Sparkles className={size} />;
      case 'google':
        return <Search className={size} />;
      case 'gamemaker':
        return <Wrench className={size} />;
      case 'suggestions':
        return <Lightbulb className={size} />;
    }
  };

  const GHANIM_VIDEOS = useMemo(
    () => [
      {
        id: 'ghanim_ep08',
        title: 'غانم بوريال — الحلقة 8',
        channel: '@ghanim.1riyal',
        views: '142K مشاهدة',
        duration: '00:45',
        description: 'مغامرات غانم في التحدي اليومي — الحلقة 8 كاملة.',
        videoSrc: '/videos/ghanim-ep08.mp4',
      },
      {
        id: 'ghanim_ep09',
        title: 'غانم بوريال — الحلقة 9',
        channel: '@ghanim.1riyal',
        views: '168K مشاهدة',
        duration: '00:48',
        description: 'أحداث ومفاجآت الحلقة 9 من سلسلة غانم بوريال.',
        videoSrc: '/videos/ghanim-ep09.mp4',
      },
      {
        id: 'ghanim_ep10',
        title: 'غانم بوريال — الحلقة 10',
        channel: '@ghanim.1riyal',
        views: '195K مشاهدة',
        duration: '00:52',
        description: 'تحديات جديدة وقرارات الجمهور في الحلقة 10.',
        videoSrc: '/videos/ghanim-ep10.mp4',
      },
      {
        id: 'ghanim_ep11',
        title: 'غانم بوريال — الحلقة 11',
        channel: '@ghanim.1riyal',
        views: '210K مشاهدة',
        duration: '00:50',
        description: 'تصاعد الحماس في الحلقة 11 من السلسلة.',
        videoSrc: '/videos/ghanim-ep11.mp4',
      },
      {
        id: 'ghanim_ep12',
        title: 'غانم بوريال — الحلقة 12',
        channel: '@ghanim.1riyal',
        views: '248K مشاهدة',
        duration: '00:55',
        description: 'الحلقة 12 — تطورات غير متوقعة!',
        videoSrc: '/videos/ghanim-ep12.mp4',
      },
    ],
    []
  );

  // Dynamic YouTube highlights generated from career state + Real Videos
  const youtubeVideos = useMemo(() => {
    const rival = career.rivals?.[0];
    return [
      ...GHANIM_VIDEOS,
      {
        id: `yt_highlights_${career.season}`,
        title: `أفضل مهارات وأهداف ${career.profile.fullName} مع ${club.shortName} (الموسم ${career.season})`,
        channel: 'ملخصات الملاعب 4K',
        views: `${(120 + career.fame * 9 + career.totalGoals * 14).toLocaleString()}K مشاهدة`,
        duration: '04:18',
        description: `تحليل فني لتطور تقييمك (${career.ovr} OVR) وأبرز لمساتك الهجومية في ${club.leagueName}.`,
        videoSrc: undefined as string | undefined,
      },
      {
        id: `yt_rival_${career.season}`,
        title: rival
          ? `صراع العمالقة: ${career.profile.fullName} × ${rival.name} بالأرقام`
          : `رحلة ${career.profile.fullName} نحو النجومية العالمية`,
        channel: 'ستوديو التحليل الكروي',
        views: `${(85 + career.fame * 6).toLocaleString()}K مشاهدة`,
        duration: '06:42',
        description: rival
          ? `مقارنة رقمية بينك (${career.seasonStats?.goals ?? 0} هدف) ومنافسك المباشر ${rival.name} (${rival.seasonGoals} هدف).`
          : 'نظرة معمقة على تطور المهارات البدنية والفنية في التدريبات.',
        videoSrc: undefined as string | undefined,
      },
      {
        id: `yt_lifestyle_${career.season}`,
        title: `جولة داخل قصر الأسطورة ${career.profile.fullName} وقاعة البطولات`,
        channel: 'عالم النجوم اللايف',
        views: `${(64 + career.trophies.length * 40).toLocaleString()}K مشاهدة`,
        duration: '05:10',
        description: `استعراض لـ ${career.cars.filter((c) => c.owned).length} سيارات فاخرة و ${career.trophies.length} بطولة في الخزانة.`,
        videoSrc: undefined as string | undefined,
      },
    ];
  }, [career, club, GHANIM_VIDEOS]);

  // Google Search results
  const googleResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const clubsMatched = CLUBS.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.leagueName.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q)
    ).slice(0, 5);

    const assetsMatched = [
      ...INITIAL_PROPERTIES.map((p) => ({
        name: p.name,
        tag: p.kind === 'land' ? 'أرض للاستثمار' : 'منزل جاهز',
        price: p.price,
      })),
      ...LAND_BUILD_OPTIONS.map((b) => ({
        name: b.label,
        tag: `بناء أرض · دخل +$${b.weeklyIncome}/أسبوع`,
        price: b.cost,
      })),
      ...INITIAL_CARS.map((c) => ({
        name: c.name,
        tag: `${c.category} · ${c.topSpeedKmh} كم/س`,
        price: c.price,
      })),
    ]
      .filter((a) => !q || a.name.toLowerCase().includes(q) || a.tag.toLowerCase().includes(q))
      .slice(0, 5);

    const rivalsMatched = (career.rivals ?? []).filter(
      (r) => !q || r.name.toLowerCase().includes(q) || getClubById(r.clubId).name.toLowerCase().includes(q)
    );

    return { clubsMatched, assetsMatched, rivalsMatched };
  }, [searchQuery, career.rivals]);

  // Gemini Local Smart Analysis
  const generateGeminiAnswer = (promptText: string) => {
    const lower = promptText.toLowerCase();
    const attrs = career.attributes;
    const weakest = [
      { key: 'السرعة', val: attrs.pace },
      { key: 'التسديد', val: attrs.shooting },
      { key: 'التمرير', val: attrs.passing },
      { key: 'المراوغة', val: attrs.dribbling },
      { key: 'الدفاع', val: attrs.defending },
      { key: 'البدنية', val: attrs.physical },
    ].sort((a, b) => a.val - b.val);

    if (lower.includes('استثمار') || lower.includes('مال') || lower.includes('عقار') || lower.includes('مطعم')) {
      const affordableProp = career.properties.find((p) => !p.owned && career.bankBalance >= p.price);
      const unbuiltLand = career.properties.find((p) => p.owned && p.kind === 'land' && p.buildType === 'none');
      if (unbuiltLand) {
        return `لديك أرض مملوكة (${unbuiltLand.name}) جاهزة للبناء! أنصحك ببناء «مطعم فاخر باسمك» أو «محلات تجارية» في تبويب العقارات لتحصل على دخل أسبوعي مستمر وتقارير أرباح مباشرة.`;
      }
      if (affordableProp) {
        return `رصيدك الحالي ($${career.bankBalance.toLocaleString()}) يسمح بشراء «${affordableProp.name}» بسعر $${affordableProp.price.toLocaleString()}. الدخل السلبي الأسبوعي سيتجاوز مصاريفك مع الوقت!`;
      }
      return `رصيدك $${career.bankBalance.toLocaleString()} ودخلك السلبي الأسبوعي $${passive.toLocaleString()}. واصل تسجيل الأهداف وحملات الرعاية للوصول إلى $195,000 وشراء أول أرض تجارية!`;
    }

    if (lower.includes('انتقال') || lower.includes('عرض') || lower.includes('عقد')) {
      return windowStatus.open
        ? `سوق الانتقالات مفتوح الآن (${windowStatus.label})! قيمتك السوقية تبلغ $${mv.toLocaleString()} ولديك ${career.offers.length} عروض حالية. لا تتنازل عن راتب أقل من تقييمك (${career.ovr} OVR).`
        : `السوق مغلق حالياً (${windowStatus.label}). ارفع تقييمك إلى ${career.ovr + 2} OVR قبل الأسبوع 7 لتأتيك عروض أندية الصف الأول مع حفل تقديم جماهيري!`;
    }

    const posLabel = POSITION_LABELS_AR[career.profile.primaryPosition];
    const rival = career.rivals?.[0];
    return `توصية لمركزك (${posLabel}): أضعف مهاراتك حالياً «${weakest[0].key} (${weakest[0].val})» و«${weakest[1].key} (${weakest[1].val})». ركّز على التدريب ثلاثي الأبعاد لرفع جاهزيتك (${career.readiness}% حالياً).${
      rival
        ? ` منافسك المباشر ${rival.name} سجل ${rival.seasonGoals} هدفاً هذا الموسم مقابل ${career.seasonStats?.goals ?? 0} لك — تفوقك في المباريات القادمة سيحسم الجائزة الفردية!`
        : ''
    }`;
  };

  const handleSendGemini = async (textToSend?: string) => {
    const q = (textToSend ?? geminiInput).trim();
    if (!q || geminiLoading) return;
    if (!textToSend) setGeminiInput('');
    setGeminiMessages((prev) => [...prev, { role: 'user', text: q }]);
    setGeminiLoading(true);
    try {
      const summary = `الاسم: ${career.profile.fullName}، النادي: ${club.name}، التقييم: ${career.ovr} OVR، الرصيد: $${career.bankBalance.toLocaleString()}`;
      const res = await askRealAiApi(token, q, summary);
      const reply = res.reply?.trim() ? res.reply : generateGeminiAnswer(q);
      setGeminiMessages((prev) => [...prev, { role: 'bot', text: reply }]);
    } catch {
      const fallback = generateGeminiAnswer(q);
      setGeminiMessages((prev) => [...prev, { role: 'bot', text: fallback }]);
    } finally {
      setGeminiLoading(false);
    }
  };

  const wallpaperCls = WALLPAPER_STYLES[phoneState.wallpaper ?? 'emerald'].cls;
  const activeRouteMeta = APP_CATALOG.find((a) => a.id === route);
  const phoneModel = phoneState.phoneModel ?? 'standard';
  const chassisBorderCls =
    phoneModel === 'gold'
      ? 'border-amber-400 ring-2 ring-amber-300/50 shadow-[0_0_45px_rgba(251,191,36,0.35)]'
      : phoneModel === 'ultra'
        ? 'border-sky-400/80 ring-2 ring-sky-400/30 shadow-[0_0_40px_rgba(56,189,248,0.28)]'
        : phoneModel === 'pro'
          ? 'border-slate-300/75 ring-1 ring-white/25 shadow-[0_0_35px_rgba(226,232,240,0.2)]'
          : 'border-slate-700 ring-1 ring-white/10 shadow-2xl';
  const phoneModelBadge =
    phoneModel === 'gold'
      ? 'Legend 24K Gold'
      : phoneModel === 'ultra'
        ? 'Legend Ultra 5G'
        : phoneModel === 'pro'
          ? 'Legend Pro Titanium'
          : 'Legend One';

  const cycleWallpaper = () => {
    const keys: Array<NonNullable<PhoneState['wallpaper']>> = ['emerald', 'midnight', 'gold', 'sunset'];
    const curIdx = keys.indexOf(phoneState.wallpaper ?? 'emerald');
    const next = keys[(curIdx + 1) % keys.length];
    onUpdatePhoneState((ps) => ({ ...ps, wallpaper: next }));
    soundFX.playChime();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      {/* Realistic Flagship Smartphone Chassis with Side Hardware Buttons */}
      <div className="relative w-full max-w-[392px] h-[88vh] max-h-[780px] flex items-center justify-center">
        {/* Left Volume Buttons */}
        <div className="hidden sm:flex flex-col gap-2.5 absolute -left-1.5 top-28 z-10">
          <div className="w-1.5 h-10 rounded-l-md bg-slate-500/80" />
          <div className="w-1.5 h-10 rounded-l-md bg-slate-500/80" />
        </div>
        {/* Right Power Button */}
        <div className="hidden sm:block absolute -right-1.5 top-36 z-10 w-1.5 h-14 rounded-r-md bg-slate-500/80" />

        <div
          className={`w-full h-full ${wallpaperCls} border-[6px] ${chassisBorderCls} rounded-[3rem] overflow-hidden flex flex-col relative`}
        >
          {/* Top Real Status Bar + Dynamic Island */}
          <div className="px-6 pt-3 pb-2 bg-black/25 backdrop-blur-md flex items-center justify-between text-[11px] text-white shrink-0">
            <div className="flex items-center gap-1.5 font-mono-num font-bold min-w-[64px]">
              <span>{clockText}</span>
              {(unreadMsgs > 0 || career.pendingSocialDilemma || career.offers.length > 0) && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              )}
            </div>

            {/* Dynamic Island */}
            <div className="w-28 h-6 rounded-full bg-black border border-white/10 shadow-inner flex items-center justify-between px-2.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-600/60 flex items-center justify-center">
                <span className="w-1 h-1 rounded-full bg-sky-400/70" />
              </span>
            </div>

            <div className="flex items-center gap-1.5 min-w-[64px] justify-end">
              <Signal className="w-3.5 h-3.5 text-white" />
              <span className="font-mono-num text-[10px] font-bold">5G</span>
              <div className="flex items-center gap-0.5 px-1 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40">
                <BatteryCharging className="w-3 h-3 text-emerald-300" />
                <span className="font-mono-num text-[9px] font-bold text-emerald-200">96%</span>
              </div>
            </div>
          </div>

        {/* Sub-Header when inside an App or Store */}
        {route !== 'lock' && route !== 'home' && (
          <div className="px-4 py-2 bg-black/45 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPlayingGmProject(null);
                setActiveVideoId(null);
                setRoute('home');
              }}
              className="min-h-[34px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center gap-1"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              الرئيسية
            </button>
            <div className="text-xs font-extrabold text-white truncate">
              {route === 'store' ? 'متجر التطبيقات' : activeRouteMeta?.name}
            </div>
            <button
              type="button"
              onClick={() => {
                onMarkMessagesRead();
                onClose();
              }}
              className="min-w-[34px] min-h-[34px] rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 flex items-center justify-center"
              aria-label="إغلاق الجوال"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* SCREEN CONTENT */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* ACTIVE / INCOMING CALL OVERLAY */}
          {callSession && (
            <div className="h-full flex flex-col justify-between p-4 rounded-2xl bg-gradient-to-b from-slate-900 via-[#0a1929] to-black border border-teal-500/40">
              <div className="text-center space-y-2 pt-3">
                <div
                  className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center border-2 ${
                    callSession.status === 'active'
                      ? 'bg-emerald-600/30 border-emerald-400'
                      : 'bg-teal-600/30 border-teal-400 animate-pulse'
                  }`}
                >
                  <PhoneCall className="w-9 h-9 text-white" />
                </div>
                <div className="text-base font-extrabold text-white">{callSession.peerName}</div>
                <div className="text-xs font-mono-num text-teal-300">{callSession.peerPhoneNumber}</div>
                {callSession.peerClubName && (
                  <div className="text-[11px] text-slate-400">{callSession.peerClubName}</div>
                )}
                <div className="text-xs font-bold text-amber-300 font-mono-num">
                  {callSession.status === 'ringing_in'
                    ? 'مكالمة واردة...'
                    : callSession.status === 'ringing_out'
                      ? 'جارٍ الرنين...'
                      : `متصل · ${String(Math.floor(callSeconds / 60)).padStart(2, '0')}:${String(
                          callSeconds % 60
                        ).padStart(2, '0')}`}
                </div>
              </div>

              {/* Call transcript / voice dialogue */}
              <div className="my-3 flex-1 max-h-48 overflow-y-auto space-y-1.5 p-2.5 rounded-xl bg-black/50 border border-white/10">
                {callSession.lines.map((ln) => (
                  <div
                    key={ln.id}
                    className={`p-2 rounded-lg text-[11px] ${
                      ln.sender === 'أنت'
                        ? 'bg-emerald-600/25 text-emerald-100 text-left'
                        : ln.sender === 'النظام'
                          ? 'bg-slate-800/70 text-slate-300 text-center'
                          : 'bg-teal-700/25 text-teal-100'
                    }`}
                  >
                    {ln.sender !== 'النظام' && <strong>{ln.sender}: </strong>}
                    {ln.text}
                  </div>
                ))}
              </div>

              {callSession.status === 'active' && (
                <div className="space-y-2 mb-3">
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    {['أهلاً بك يا بطل!', 'جاهز للمباراة القادمة؟', 'نتقابل في الساحة!'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onSendInCallLine?.(q)}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] text-slate-200"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={inCallDraft}
                      onChange={(e) => setInCallDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && inCallDraft.trim()) {
                          onSendInCallLine?.(inCallDraft);
                          setInCallDraft('');
                        }
                      }}
                      placeholder="قل شيئاً أثناء المكالمة..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!inCallDraft.trim()) return;
                        onSendInCallLine?.(inCallDraft);
                        setInCallDraft('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-bold"
                    >
                      إرسال
                    </button>
                  </div>
                </div>
              )}

              {/* Call Controls */}
              <div className="flex items-center justify-center gap-4 pb-2">
                {callSession.status === 'ringing_in' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onAnswerCall?.()}
                      className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg"
                      title="رد"
                    >
                      <Phone className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEndCall?.()}
                      className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg"
                      title="رفض"
                    >
                      <PhoneOff className="w-6 h-6" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleCallMute?.()}
                      className={`w-12 h-12 rounded-full flex items-center justify-center ${
                        callSession.muted ? 'bg-amber-500 text-slate-950' : 'bg-white/15 text-white'
                      }`}
                      title="كتم الميكروفون"
                    >
                      {callSession.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEndCall?.()}
                      className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg"
                      title="إنهاء المكالمة"
                    >
                      <PhoneOff className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCallSpeaker?.()}
                      className={`w-12 h-12 rounded-full flex items-center justify-center ${
                        callSession.speaker ? 'bg-sky-600 text-white' : 'bg-white/15 text-white'
                      }`}
                      title="مكبر الصوت"
                    >
                      {callSession.speaker ? (
                        <Volume2 className="w-5 h-5" />
                      ) : (
                        <VolumeX className="w-5 h-5" />
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 1. LOCK SCREEN */}
          {!callSession && route === 'lock' && (
            <div className="h-full flex flex-col justify-between py-3 text-center">
              <div className="space-y-1 pt-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 backdrop-blur-md text-[10px] font-bold text-slate-200">
                  <Lock className="w-3 h-3 text-emerald-300" />
                  <span>{phoneModelBadge}</span>
                </div>
                <div className="text-6xl font-light font-mono-num text-white tracking-tight pt-1 drop-shadow">
                  {clockText}
                </div>
                <div className="text-xs text-slate-200 font-semibold">
                  الموسم {career.season} · الأسبوع {career.week} · {club.shortName}
                </div>
                {career.phoneNumber && (
                  <div className="text-[11px] font-mono-num text-teal-300">
                    📱 {career.phoneNumber}
                  </div>
                )}
              </div>

              {/* Lock Screen Notifications Preview */}
              <div className="space-y-2 text-right my-auto">
                {career.pendingSocialDilemma && (
                  <button
                    type="button"
                    onClick={() => {
                      handleInstallAndOpen('instagram');
                    }}
                    className="w-full p-3 rounded-2xl bg-white/12 backdrop-blur-xl border border-white/20 text-right space-y-0.5 hover:bg-white/20 transition"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold text-rose-300">
                      <span>إنستغرام · إشعار عاجل</span>
                      <span>الآن</span>
                    </div>
                    <div className="text-xs font-bold text-white">{career.pendingSocialDilemma.title}</div>
                  </button>
                )}

                {unreadMsgs > 0 && (
                  <button
                    type="button"
                    onClick={() => setRoute('whatsapp')}
                    className="w-full p-3 rounded-2xl bg-white/12 backdrop-blur-xl border border-white/20 text-right space-y-0.5 hover:bg-white/20 transition"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                      <span>واتساب · {unreadMsgs} رسائل جديدة</span>
                      <span>الوكيل</span>
                    </div>
                    <div className="text-xs text-slate-100 truncate">
                      {career.agentMessages[0]?.title}
                    </div>
                  </button>
                )}

                {career.offers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRoute('whatsapp')}
                    className="w-full p-3 rounded-2xl bg-white/12 backdrop-blur-xl border border-white/20 text-right space-y-0.5 hover:bg-white/20 transition"
                  >
                    <div className="text-[11px] font-bold text-amber-300">
                      سوق الانتقالات · {career.offers.length} عروض بانتظارك
                    </div>
                    <div className="text-xs text-slate-100">
                      اضغط لاستعراض العروض والتفاوض
                    </div>
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-2">
                  <button
                    type="button"
                    onClick={() => setRoute('dialer')}
                    className="w-11 h-11 rounded-full bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-white/25"
                    title="الهاتف"
                  >
                    <Phone className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playChime();
                      setRoute('home');
                    }}
                    className="px-6 py-3 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-xl border border-white/30 text-white text-xs font-extrabold flex items-center gap-2 shadow-lg"
                  >
                    <Unlock className="w-4 h-4 text-emerald-300" />
                    اسحب أو اضغط للفتح
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInstallAndOpen('instagram')}
                    className="w-11 h-11 rounded-full bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-white/25"
                    title="الكاميرا والصور"
                  >
                    <Camera className="w-5 h-5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-1.5 text-[11px] text-slate-300 hover:text-white"
                >
                  إغلاق الجوال
                </button>
              </div>
            </div>
          )}

          {/* 2. HOME SCREEN */}
          {!callSession && route === 'home' && (
            <div className="h-full flex flex-col justify-between gap-3">
              <div className="space-y-4">
                {/* Top iOS-style Smart Widget */}
                <div className="p-3.5 rounded-[1.5rem] bg-white/12 backdrop-blur-xl border border-white/20 flex items-center justify-between shadow-lg">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-white">
                        {career.profile.fullName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-[9px] font-bold text-amber-200">
                        {phoneModelBadge}
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-300 font-mono-num mt-0.5">
                      {career.ovr} OVR · ${career.bankBalance.toLocaleString()}
                    </div>
                    {career.phoneNumber && (
                      <div className="text-[10px] text-teal-200 font-mono-num mt-0.5">
                        📱 {career.phoneNumber}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={cycleWallpaper}
                      className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-amber-300"
                      title="تغيير الخلفية"
                    >
                      <Palette className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoute('lock')}
                      className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white"
                      title="قفل الشاشة"
                    >
                      <Lock className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {isAdmin && onOpenAdminPanel && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdminPanel();
                    }}
                    className="w-full py-2.5 px-3 rounded-2xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg"
                  >
                    <span>🛡️ لوحة تحكم الأدمن (PSK)</span>
                  </button>
                )}

                {/* 4-Column Smartphone Squircle App Grid */}
                <div className="grid grid-cols-4 gap-3">
                  {APP_CATALOG.filter((app) => installedSet.has(app.id)).map((app) => {
                    const badge =
                      app.id === 'whatsapp' && (unreadMsgs > 0 || career.offers.length > 0 || unreadDirectCount > 0)
                        ? unreadMsgs + career.offers.length + unreadDirectCount
                        : app.id === 'instagram' && career.pendingSocialDilemma
                          ? 1
                          : 0;
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => setRoute(app.id)}
                        className="flex flex-col items-center gap-1 group relative"
                      >
                        <div
                          className={`w-[54px] h-[54px] rounded-[1.15rem] ${app.accentBg} text-white shadow-lg ring-1 ring-white/25 flex items-center justify-center group-hover:scale-105 transition-transform relative`}
                        >
                          {renderAppIcon(app.id, 'w-6 h-6')}
                          {badge > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-mono-num font-extrabold flex items-center justify-center border-2 border-[#080d14]">
                              {badge}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-semibold text-white text-center leading-tight line-clamp-1">
                          {app.name}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setRoute('store')}
                    className="flex flex-col items-center gap-1 group"
                  >
                    <div className="w-[54px] h-[54px] rounded-[1.15rem] bg-gradient-to-tr from-sky-600 to-cyan-400 text-white shadow-lg ring-1 ring-white/25 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Store className="w-6 h-6" />
                    </div>
                    <span className="text-[10px] font-semibold text-white text-center leading-tight">
                      المتجر
                    </span>
                  </button>
                </div>

                {installedSet.size < APP_CATALOG.length && (
                  <button
                    type="button"
                    onClick={() => setRoute('store')}
                    className="w-full p-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 hover:bg-white/20 text-right flex items-center justify-between gap-2"
                  >
                    <div className="text-[11px] font-bold text-sky-200">
                      + {APP_CATALOG.length - installedSet.size} تطبيقات جاهزة للتحميل في المتجر
                    </div>
                    <Download className="w-4 h-4 text-sky-300 shrink-0" />
                  </button>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRoute('bank')}
                    className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/35 text-[10px] font-extrabold text-amber-200 text-center"
                  >
                    ⏰ المنبهات ({(phoneState.alarms ?? []).filter((a) => a.enabled).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoute('bank')}
                    className="p-2 rounded-xl bg-rose-500/20 border border-rose-400/35 text-[10px] font-extrabold text-rose-200 text-center"
                  >
                    🧾 الفواتير ({(career.pendingBills ?? []).filter((b) => !b.paid).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoute('bank')}
                    className="p-2 rounded-xl bg-sky-500/20 border border-sky-400/35 text-[10px] font-extrabold text-sky-200 text-center"
                  >
                    💻 الأعمال & TV
                  </button>
                </div>
              </div>

              {/* Frosted Glass Bottom Dock */}
              <div className="p-2.5 rounded-[1.6rem] bg-white/15 backdrop-blur-xl border border-white/20 grid grid-cols-4 gap-2 shadow-xl">
                <button
                  type="button"
                  onClick={() => setRoute('dialer')}
                  className="flex items-center justify-center h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-400 text-white shadow hover:scale-105 transition"
                  title="الهاتف"
                >
                  <Phone className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('whatsapp')}
                  className="flex items-center justify-center h-12 rounded-2xl bg-gradient-to-tr from-green-600 to-emerald-400 text-white shadow hover:scale-105 transition relative"
                  title="واتساب"
                >
                  <MessageCircle className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleInstallAndOpen('instagram')}
                  className="flex items-center justify-center h-12 rounded-2xl bg-gradient-to-tr from-pink-600 via-rose-500 to-amber-400 text-white shadow hover:scale-105 transition"
                  title="إنستغرام"
                >
                  <Instagram className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('store')}
                  className="flex items-center justify-center h-12 rounded-2xl bg-gradient-to-tr from-sky-600 to-cyan-400 text-white shadow hover:scale-105 transition"
                  title="متجر التطبيقات"
                >
                  <Store className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}

          {/* 3. APP STORE */}
          {!callSession && route === 'store' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-sky-950/50 border border-sky-500/35 text-xs text-sky-200">
                اختر أي تطبيق لتحميله فوراً وتجربته على شاشة جوالك!
              </div>
              {APP_CATALOG.map((app) => {
                const isInstalled = installedSet.has(app.id);
                const isInstalling = installingApp === app.id;
                const reqTier = app.minModel ?? 'standard';
                const unlockedByPhone =
                  isInstalled || PHONE_TIER_RANK[phoneModel] >= PHONE_TIER_RANK[reqTier];
                const reqLabel =
                  reqTier === 'gold' ? '24K Gold' : reqTier === 'ultra' ? 'Ultra 5G' : 'Pro';
                return (
                  <div
                    key={app.id}
                    className="p-3 rounded-2xl bg-black/50 border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-xl ${app.accentBg} text-white flex items-center justify-center shrink-0`}
                      >
                        {renderAppIcon(app.id, 'w-5 h-5')}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">{app.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">{app.subtitle}</div>
                        <div className="text-[10px] font-mono-num text-slate-500">
                          {app.sizeMb}
                          {!unlockedByPhone && (
                            <span className="text-amber-300 mr-2">· 🔒 يتطلب جوال {reqLabel}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isInstalling || !unlockedByPhone}
                      onClick={() => handleInstallAndOpen(app.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0 flex items-center gap-1 ${
                        !unlockedByPhone
                          ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
                          : isInstalled
                            ? 'bg-emerald-600/25 border border-emerald-500/40 text-emerald-300'
                            : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      {!unlockedByPhone ? (
                        `🔒 ${reqLabel}`
                      ) : isInstalling ? (
                        'جارٍ التثبيت...'
                      ) : isInstalled ? (
                        'فتح'
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          تحميل
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3.5 DIALER, CONTACTS & CALL HISTORY */}
          {!callSession && route === 'dialer' && (
            <div className="space-y-3">
              {/* Own Career Number Card */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-l from-teal-950/75 to-black/70 border border-teal-500/40 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-teal-300 font-bold">رقم جوال مسيرتك الخاص</div>
                  <div className="text-base font-extrabold font-mono-num text-white mt-0.5">
                    {career.phoneNumber ?? '055-100-9900'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (career.phoneNumber && navigator.clipboard) {
                      navigator.clipboard.writeText(career.phoneNumber).catch(() => {});
                    }
                    setCopiedOwnNum(true);
                    soundFX.playChime();
                    window.setTimeout(() => setCopiedOwnNum(false), 1800);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shrink-0"
                >
                  {copiedOwnNum ? 'تم النسخ ✓' : 'نسخ الرقم'}
                </button>
              </div>

              {/* Sub-tabs */}
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/50 border border-white/10">
                {(
                  [
                    { id: 'contacts', label: 'جهات الاتصال' },
                    { id: 'directory', label: 'دليل اللاعبين' },
                    { id: 'keypad', label: 'لوحة الأرقام' },
                    { id: 'history', label: 'السجل' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setDialerTab(t.id);
                      if (t.id === 'directory' && token) {
                        setDirectoryLoading(true);
                        fetchPhoneDirectoryApi(token)
                          .then((list) => setDirectoryPlayers(list))
                          .catch(() => {})
                          .finally(() => setDirectoryLoading(false));
                      }
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-bold ${
                      dialerTab === t.id ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {dialerTab === 'directory' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-extrabold text-teal-300">
                    <span>📖 جميع اللاعبين وأرقامهم ({directoryPlayers.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!token) return;
                        setDirectoryLoading(true);
                        fetchPhoneDirectoryApi(token)
                          .then((list) => setDirectoryPlayers(list))
                          .catch(() => {})
                          .finally(() => setDirectoryLoading(false));
                      }}
                      className="text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-200"
                    >
                      تحديث
                    </button>
                  </div>
                  {directoryLoading ? (
                    <div className="text-center text-xs text-slate-400 py-4">جاري تحميل الدليل...</div>
                  ) : directoryPlayers.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-4">لا يوجد لاعبون مسجلون آخرون بعد.</div>
                  ) : (
                    directoryPlayers.map((pl) => {
                      const isAlreadyFriend = (phoneState.contacts ?? []).some(
                        (c) => normalizePhoneDigits(c.phoneNumber) === normalizePhoneDigits(pl.phoneNumber)
                      );
                      return (
                        <div
                          key={`${pl.accountId}_${pl.careerId}`}
                          className="p-2.5 rounded-xl bg-black/55 border border-white/10 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">{pl.name}</div>
                            <div className="text-[10px] text-slate-400">
                              {pl.clubName} · {pl.ovr} OVR ·{' '}
                              <span className="font-mono-num text-teal-300">{pl.phoneNumber}</span>
                            </div>
                          </div>
                          {!isAlreadyFriend && (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdatePhoneState((ps) => {
                                  const existing = ps.contacts ?? [];
                                  if (
                                    existing.some(
                                      (c) =>
                                        normalizePhoneDigits(c.phoneNumber) ===
                                        normalizePhoneDigits(pl.phoneNumber)
                                    )
                                  ) {
                                    return ps;
                                  }
                                  return {
                                    ...ps,
                                    contacts: [
                                      {
                                        id: `dir_${pl.careerId}`,
                                        name: pl.name,
                                        phoneNumber: pl.phoneNumber,
                                        clubName: pl.clubName,
                                        ovr: pl.ovr,
                                        accountId: pl.accountId,
                                        careerId: pl.careerId,
                                      },
                                      ...existing,
                                    ],
                                  };
                                });
                                soundFX.playChime();
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[10px] font-extrabold shrink-0"
                            >
                              + إضافة صديق
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {dialerTab === 'contacts' && (
                <div className="space-y-3">
                  {/* Add Friend by Career Phone Number */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const clean = addFriendNum.trim();
                      if (normalizePhoneDigits(clean).length < 6) {
                        setAddFriendStatus('أدخل رقم جوال صحيح (مثال: 054-123-4567).');
                        return;
                      }
                      if (
                        career.phoneNumber &&
                        normalizePhoneDigits(clean) === normalizePhoneDigits(career.phoneNumber)
                      ) {
                        setAddFriendStatus('هذا هو رقم مسيرتك أنت!');
                        return;
                      }
                      setAddFriendLoading(true);
                      setAddFriendStatus(null);
                      try {
                        const found = await lookupPhoneNumberApi(token, clean);
                        onUpdatePhoneState((ps) => {
                          const existing = ps.contacts ?? [];
                          if (
                            existing.some(
                              (c) =>
                                normalizePhoneDigits(c.phoneNumber) ===
                                normalizePhoneDigits(found.phoneNumber)
                            )
                          ) {
                            return ps;
                          }
                          return { ...ps, contacts: [found, ...existing] };
                        });
                        soundFX.playChime();
                        setAddFriendNum('');
                        setAddFriendStatus(
                          `تمت إضافة ${found.name} بنجاح! يظهر الآن في جهات الاتصال والواتساب.`
                        );
                      } catch (err) {
                        setAddFriendStatus(
                          err instanceof Error ? err.message : 'لم يتم العثور على هذا الرقم.'
                        );
                      } finally {
                        setAddFriendLoading(false);
                      }
                    }}
                    className="p-3 rounded-2xl bg-black/55 border border-white/10 space-y-2"
                  >
                    <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <UserPlus className="w-4 h-4 text-teal-400" />
                      إضافة صديق برقم جوال مسيرته
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={addFriendNum}
                        onChange={(e) => setAddFriendNum(e.target.value)}
                        placeholder="مثال: 054-821-4930"
                        className="flex-1 px-2.5 py-2 rounded-xl bg-black/60 border border-slate-700 text-xs font-mono-num text-white"
                      />
                      <button
                        type="submit"
                        disabled={addFriendLoading}
                        className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold disabled:opacity-50"
                      >
                        {addFriendLoading ? '...' : 'إضافة'}
                      </button>
                    </div>
                    {addFriendStatus && (
                      <div className="text-[11px] text-teal-300 bg-teal-950/50 border border-teal-500/30 rounded-lg px-2.5 py-1.5">
                        {addFriendStatus}
                      </div>
                    )}
                  </form>

                  {/* Saved Friend Contacts */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-slate-400">
                      الأصدقاء المضافون ({(phoneState.contacts ?? []).length})
                    </div>
                    {(phoneState.contacts ?? []).length === 0 ? (
                      <div className="p-3 rounded-xl bg-black/40 border border-white/10 text-[11px] text-slate-400 text-center">
                        شارك رقم مسيرتك مع صديقك وأضف رقمه هنا للاتصال والدردشة عبر الواتساب!
                      </div>
                    ) : (
                      (phoneState.contacts ?? []).map((ct) => (
                        <div
                          key={ct.id}
                          className="p-3 rounded-xl bg-black/55 border border-white/10 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">{ct.name}</div>
                            <div className="text-[10px] font-mono-num text-teal-300">
                              {ct.phoneNumber}
                              {ct.clubName ? ` · ${ct.clubName}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setWaTab('friends');
                                setActiveFriendNumber(ct.phoneNumber);
                                setRoute('whatsapp');
                              }}
                              className="p-2 rounded-lg bg-emerald-600/25 border border-emerald-500/40 text-emerald-300"
                              title="مراسلة واتساب"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onStartCall?.({
                                  phoneNumber: ct.phoneNumber,
                                  name: ct.name,
                                  accountId: ct.accountId,
                                })
                              }
                              className="p-2 rounded-lg bg-teal-600 text-white"
                              title="اتصال هاتفي"
                            >
                              <Phone className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Built-in NPC Contacts */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-slate-400">جهات النادي والوكيل</div>
                    {DEFAULT_NPC_CONTACTS.map((npc) => (
                      <div
                        key={npc.id}
                        className="p-3 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-white">{npc.name}</div>
                          <div className="text-[10px] font-mono-num text-slate-400">
                            {npc.phoneNumber} · {npc.roleLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onStartCall?.({
                              phoneNumber: npc.phoneNumber,
                              name: npc.name,
                              isNpc: true,
                            })
                          }
                          className="p-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white"
                          title="اتصال"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {dialerTab === 'keypad' && (
                <div className="p-3 rounded-2xl bg-black/55 border border-white/10 space-y-3">
                  <div className="px-3 py-2.5 rounded-xl bg-black/60 border border-slate-700 text-center font-mono-num text-xl font-extrabold text-white tracking-wider min-h-[46px]">
                    {dialInput || '--- --- ----'}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          soundFX.playChime();
                          setDialInput((prev) => (prev.length < 14 ? prev + k : prev));
                        }}
                        className="min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white font-mono-num text-base font-extrabold"
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setDialInput((prev) => prev.slice(0, -1))}
                      className="min-h-[42px] rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                    >
                      مسح
                    </button>
                    <button
                      type="button"
                      disabled={normalizePhoneDigits(dialInput).length < 6}
                      onClick={() => onStartCall?.({ phoneNumber: dialInput })}
                      className="col-span-2 min-h-[42px] rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <Phone className="w-4 h-4" />
                      إجراء المكالمة
                    </button>
                  </div>
                </div>
              )}

              {dialerTab === 'history' && (
                <div className="space-y-2">
                  {(phoneState.callHistory ?? []).length === 0 ? (
                    <div className="p-4 rounded-xl bg-black/45 border border-white/10 text-center text-xs text-slate-400">
                      لا توجد مكالمات مسجلة بعد.
                    </div>
                  ) : (
                    (phoneState.callHistory ?? []).map((entry) => (
                      <div
                        key={entry.id}
                        className="p-3 rounded-xl bg-black/55 border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {entry.direction === 'missed' ? (
                            <PhoneMissed className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : entry.direction === 'incoming' ? (
                            <PhoneIncoming className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <PhoneOutgoing className="w-4 h-4 text-sky-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{entry.peerName}</div>
                            <div className="text-[10px] font-mono-num text-slate-400">
                              {entry.phoneNumber} ·{' '}
                              {entry.durationSeconds > 0 ? `${entry.durationSeconds}ث` : 'لم يُرد'}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onStartCall?.({
                              phoneNumber: entry.phoneNumber,
                              name: entry.peerName,
                              isNpc: entry.isNpc,
                            })
                          }
                          className="p-2 rounded-lg bg-teal-600/25 border border-teal-500/40 text-teal-300 shrink-0"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4. WHATSAPP (FRIENDS CROSS-CAREER + AGENT & OFFERS) */}
          {!callSession && route === 'whatsapp' && (() => {
            const myDigits = normalizePhoneDigits(career.phoneNumber ?? '');
            // Collect friend threads from saved contacts + incoming direct messages
            const friendMap = new Map<string, PhoneContact>();
            (phoneState.contacts ?? []).forEach((ct) => {
              friendMap.set(normalizePhoneDigits(ct.phoneNumber), ct);
            });
            directMessages.forEach((dm) => {
              const fromD = normalizePhoneDigits(dm.fromPhoneNumber);
              const toD = normalizePhoneDigits(dm.toPhoneNumber);
              const peerNum = fromD === myDigits ? dm.toPhoneNumber : dm.fromPhoneNumber;
              const peerDigits = normalizePhoneDigits(peerNum);
              if (peerDigits && peerDigits !== myDigits && !friendMap.has(peerDigits)) {
                friendMap.set(peerDigits, {
                  id: `auto_${peerDigits}`,
                  name: fromD === myDigits ? peerNum : dm.fromName,
                  phoneNumber: peerNum,
                  accountId: fromD === myDigits ? undefined : dm.fromAccountId,
                  careerId: fromD === myDigits ? undefined : dm.fromCareerId,
                });
              }
            });
            const friendThreads = Array.from(friendMap.values());
            const activePeer =
              friendThreads.find(
                (f) =>
                  activeFriendNumber &&
                  normalizePhoneDigits(f.phoneNumber) === normalizePhoneDigits(activeFriendNumber)
              ) ?? null;
            const activeThreadMessages = activePeer
              ? directMessages.filter((dm) => {
                  const pD = normalizePhoneDigits(activePeer.phoneNumber);
                  const fD = normalizePhoneDigits(dm.fromPhoneNumber);
                  const tD = normalizePhoneDigits(dm.toPhoneNumber);
                  return (fD === myDigits && tD === pD) || (fD === pD && tD === myDigits);
                })
              : [];

            return (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/50 border border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setWaTab('friends');
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${
                      waTab === 'friends' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    الأصدقاء ({friendThreads.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWaTab('groups');
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${
                      waTab === 'groups' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    القروبات ({waGroups.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWaTab('agent');
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${
                      waTab === 'agent' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    الوكيل ({career.offers.length})
                  </button>
                </div>

                {waTab === 'groups' ? (() => {
                  const activeGroup = waGroups.find((g) => g.id === activeGroupId) ?? null;
                  if (activeGroup) {
                    return (
                      <div className="space-y-2.5">
                        <div className="p-2.5 rounded-xl bg-black/55 border border-emerald-500/35 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveGroupId(null)}
                            className="text-xs text-slate-300 font-bold"
                          >
                            ← رجوع
                          </button>
                          <div className="text-center min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">{activeGroup.name}</div>
                            <div className="text-[10px] text-emerald-300 truncate">
                              {activeGroup.members.map((m) => m.name).join(' · ')}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-emerald-600/25 text-emerald-300 text-[10px] font-bold">
                            {activeGroup.members.length} أعضاء
                          </span>
                        </div>

                        {(!myAccountId || activeGroup.creatorAccountId === myAccountId) ? (
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={addMemberPhone}
                              onChange={(e) => setAddMemberPhone(e.target.value)}
                              placeholder="أضف عضو برقم جواله (مثال: 050-...)"
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-slate-700 text-[11px] text-white"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (!addMemberPhone.trim()) return;
                                try {
                                  const updated = await addWhatsAppGroupMemberApi(
                                    token,
                                    activeGroup.id,
                                    addMemberPhone.trim()
                                  );
                                  setWaGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
                                  setAddMemberPhone('');
                                  setWaGroupStatus('تمت إضافة العضو إلى القروب!');
                                } catch (err) {
                                  setWaGroupStatus(err instanceof Error ? err.message : 'تعذر إضافة العضو.');
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold shrink-0"
                            >
                              + إضافة
                            </button>
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400 text-center bg-white/5 py-1 rounded-lg">
                            🔒 فقط منشئ القروب يمكنه إضافة أعضاء جدد
                          </div>
                        )}

                        {waGroupStatus && (
                          <div className="text-[10px] text-amber-300 px-1">{waGroupStatus}</div>
                        )}

                        <div className="max-h-56 overflow-y-auto space-y-1.5 p-2.5 rounded-2xl bg-black/55 border border-white/10">
                          {activeGroup.messages.map((gm) => {
                            const isMe = gm.senderName === career.profile.fullName;
                            return (
                              <div
                                key={gm.id}
                                className={`p-2 rounded-xl text-xs max-w-[88%] ${
                                  gm.senderAccountId === 'system'
                                    ? 'bg-white/5 text-slate-400 text-[10px] mx-auto text-center'
                                    : isMe
                                      ? 'bg-emerald-700/45 border border-emerald-500/40 text-white mr-auto text-right'
                                      : 'bg-slate-800/90 border border-white/10 text-slate-100 ml-auto text-right'
                                }`}
                              >
                                {gm.senderAccountId !== 'system' && (
                                  <div className="text-[9px] font-bold text-emerald-300 mb-0.5">{gm.senderName}</div>
                                )}
                                <div>{gm.text}</div>
                              </div>
                            );
                          })}
                        </div>

                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!groupMsgDraft.trim()) return;
                            try {
                              const updated = await sendWhatsAppGroupMessageApi(
                                token,
                                activeGroup.id,
                                groupMsgDraft.trim()
                              );
                              setWaGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
                              setGroupMsgDraft('');
                              soundFX.playChime();
                            } catch {
                              // ignore
                            }
                          }}
                          className="flex gap-1.5"
                        >
                          <input
                            type="text"
                            value={groupMsgDraft}
                            onChange={(e) => setGroupMsgDraft(e.target.value)}
                            placeholder={`رسالة في ${activeGroup.name}...`}
                            className="flex-1 px-3 py-2 rounded-xl bg-black/60 border border-slate-700 text-xs text-white"
                          />
                          <button
                            type="submit"
                            className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                          >
                            إرسال
                          </button>
                        </form>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => setCreatingGroupOpen((v) => !v)}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                      >
                        {creatingGroupOpen ? 'إغلاق نموذج القروب' : '+ إنشاء قروب واتساب جديد'}
                      </button>

                      {creatingGroupOpen && (
                        <div className="p-3 rounded-2xl bg-black/60 border border-emerald-500/40 space-y-2.5">
                          <input
                            type="text"
                            value={newGroupName}
                            onChange={(e) => setNewGroupName(e.target.value)}
                            placeholder="اسم القروب (مثال: شلة الأساطير)"
                            className="w-full px-3 py-2 rounded-xl bg-[#0d1522] border border-slate-700 text-xs text-white"
                          />
                          {friendThreads.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] text-slate-400">اختر أصدقاء لإضافتهم:</div>
                              <div className="flex flex-wrap gap-1.5">
                                {friendThreads.map((f) => {
                                  const selected = newGroupPhones.includes(f.phoneNumber);
                                  return (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={() =>
                                        setNewGroupPhones((prev) =>
                                          selected
                                            ? prev.filter((p) => p !== f.phoneNumber)
                                            : [...prev, f.phoneNumber]
                                        )
                                      }
                                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                                        selected
                                          ? 'bg-emerald-600 border-emerald-400 text-white'
                                          : 'bg-black/40 border-slate-700 text-slate-300'
                                      }`}
                                    >
                                      {selected ? '✓ ' : '+ '}
                                      {f.name}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={newGroupExtraPhone}
                              onChange={(e) => setNewGroupExtraPhone(e.target.value)}
                              placeholder="أو أضف رقم لاعب آخر..."
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0d1522] border border-slate-700 text-[11px] text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const p = newGroupExtraPhone.trim();
                                if (p && !newGroupPhones.includes(p)) {
                                  setNewGroupPhones((prev) => [...prev, p]);
                                  setNewGroupExtraPhone('');
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold"
                            >
                              ضم
                            </button>
                          </div>
                          {waGroupStatus && (
                            <div className="text-[10px] text-amber-300">{waGroupStatus}</div>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              if (!newGroupName.trim()) {
                                setWaGroupStatus('اكتب اسم القروب أولاً.');
                                return;
                              }
                              try {
                                const created = await createWhatsAppGroupApi(token, {
                                  name: newGroupName.trim(),
                                  memberPhoneNumbers: newGroupPhones,
                                });
                                setWaGroups((prev) => [created, ...prev]);
                                setNewGroupName('');
                                setNewGroupPhones([]);
                                setCreatingGroupOpen(false);
                                setActiveGroupId(created.id);
                                setWaGroupStatus(null);
                                soundFX.playChime();
                              } catch (err) {
                                setWaGroupStatus(err instanceof Error ? err.message : 'تعذر إنشاء القروب.');
                              }
                            }}
                            className="w-full py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold"
                          >
                            تأكيد وإنشاء القروب ({newGroupPhones.length + 1} أعضاء)
                          </button>
                        </div>
                      )}

                      {waGroups.length === 0 ? (
                        <div className="p-4 rounded-2xl bg-black/50 border border-white/10 text-center text-xs text-slate-400">
                          لا توجد قروبات بعد. أنشئ قروباً وأضف أكثر من لاعب للدردشة الجماعية!
                        </div>
                      ) : (
                        waGroups.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => setActiveGroupId(g.id)}
                            className="w-full p-3 rounded-2xl bg-black/55 border border-white/10 hover:border-emerald-500/45 text-right flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">👥 {g.name}</div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {g.members.map((m) => m.name).join(' · ')}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-emerald-600/20 text-emerald-300 text-[10px] font-bold shrink-0">
                              فتح
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  );
                })() : waTab === 'friends' ? (
                  activePeer ? (
                    <div className="space-y-2.5">
                      <div className="p-2.5 rounded-xl bg-black/55 border border-emerald-500/35 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveFriendNumber(null)}
                          className="text-xs text-slate-300 font-bold"
                        >
                          ← رجوع
                        </button>
                        <div className="text-center min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">
                            {activePeer.name}
                          </div>
                          <div className="text-[10px] font-mono-num text-emerald-300">
                            {activePeer.phoneNumber}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onStartCall?.({
                              phoneNumber: activePeer.phoneNumber,
                              name: activePeer.name,
                              accountId: activePeer.accountId,
                            })
                          }
                          className="p-1.5 rounded-lg bg-teal-600 text-white"
                          title="اتصال"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="max-h-64 overflow-y-auto space-y-1.5 p-2.5 rounded-2xl bg-black/55 border border-white/10">
                        {activeThreadMessages.length === 0 ? (
                          <div className="text-center text-[11px] text-slate-400 py-6">
                            ابدأ المحادثة مع {activePeer.name}! ستصله رسائلك فوراً حتى وهو في مسيرته.
                          </div>
                        ) : (
                          activeThreadMessages.map((dm) => {
                            const isMe = normalizePhoneDigits(dm.fromPhoneNumber) === myDigits;
                            return (
                              <div
                                key={dm.id}
                                className={`p-2 rounded-xl text-xs max-w-[85%] ${
                                  isMe
                                    ? 'bg-emerald-700/45 border border-emerald-500/40 text-white mr-auto text-right'
                                    : 'bg-slate-800/90 border border-white/10 text-slate-100 ml-auto text-right'
                                }`}
                              >
                                <div>{dm.text}</div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const txt = friendMsgDraft.trim();
                          if (!txt || friendMsgSending) return;
                          setFriendMsgSending(true);
                          try {
                            const sent = await sendDirectMessageApi(
                              token,
                              career.id,
                              activePeer.phoneNumber,
                              txt
                            );
                            onDirectMessageSent?.(sent);
                            setFriendMsgDraft('');
                            soundFX.playChime();
                          } finally {
                            setFriendMsgSending(false);
                          }
                        }}
                        className="flex gap-1.5"
                      >
                        <input
                          type="text"
                          value={friendMsgDraft}
                          onChange={(e) => setFriendMsgDraft(e.target.value)}
                          placeholder={`رسالة إلى ${activePeer.name}...`}
                          className="flex-1 px-3 py-2 rounded-xl bg-black/60 border border-slate-700 text-xs text-white"
                        />
                        <button
                          type="submit"
                          disabled={friendMsgSending || !friendMsgDraft.trim()}
                          className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-45"
                        >
                          إرسال
                        </button>
                      </form>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {friendThreads.length === 0 ? (
                        <div className="p-4 rounded-2xl bg-black/50 border border-white/10 text-center space-y-2">
                          <div className="text-xs font-bold text-white">لا توجد محادثات أصدقاء بعد</div>
                          <p className="text-[11px] text-slate-400">
                            أضف رقم جوال صديقك من تطبيق «الهاتف والاتصالات» ليظهر هنا وتراسله مباشرة!
                          </p>
                          <button
                            type="button"
                            onClick={() => setRoute('dialer')}
                            className="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold"
                          >
                            إضافة صديق برقم الجوال
                          </button>
                        </div>
                      ) : (
                        friendThreads.map((fr) => {
                          const frDigits = normalizePhoneDigits(fr.phoneNumber);
                          const threadMsgs = directMessages.filter(
                            (dm) =>
                              normalizePhoneDigits(dm.fromPhoneNumber) === frDigits ||
                              normalizePhoneDigits(dm.toPhoneNumber) === frDigits
                          );
                          const lastMsg = threadMsgs[threadMsgs.length - 1];
                          return (
                            <button
                              key={fr.phoneNumber}
                              type="button"
                              onClick={() => setActiveFriendNumber(fr.phoneNumber)}
                              className="w-full p-3 rounded-2xl bg-black/55 border border-white/10 hover:border-emerald-500/45 text-right flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-white truncate">
                                  {fr.name}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {lastMsg ? lastMsg.text : `${fr.phoneNumber} · اضغط للدردشة`}
                                </div>
                              </div>
                              <span className="text-[10px] font-mono-num text-emerald-400 shrink-0">
                                {threadMsgs.length} رسائل
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )
                ) : (
                  <>
                    {/* Transfer window + quick offers */}
                    <div
                      className={`p-3 rounded-xl border text-xs ${
                        windowStatus.open
                          ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                          : 'bg-black/45 border-white/10 text-amber-200'
                      }`}
                    >
                      <div className="font-bold">{windowStatus.label}</div>
                    </div>

                    {career.offers.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-extrabold text-amber-300">
                          عروض العقود النشطة ({career.offers.length})
                        </div>
                        {career.offers.map((offer) => {
                          const oc = getClubById(offer.clubId);
                          return (
                            <div
                              key={offer.id}
                              className="p-3 rounded-xl bg-black/55 border border-amber-500/35 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div className="text-xs font-extrabold text-white">{oc.name}</div>
                                  <div className="text-[11px] text-slate-400">{oc.leagueName}</div>
                                </div>
                                <span className="text-xs font-mono-num font-bold text-emerald-400">
                                  ${offer.weeklySalary.toLocaleString()}/أسبوع
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-300">{offer.reason}</p>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenOffer(offer.id);
                                }}
                                className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                              >
                                دخول التفاوض 3D
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Messages with Quick/Custom Reply */}
                    <div className="space-y-2.5">
                      {career.agentMessages.map((m) => {
                        const replies = phoneState.whatsappReplies?.[m.id] ?? [];
                        const draft = waReplyDrafts[m.id] ?? '';
                        return (
                          <div
                            key={m.id}
                            className="p-3 rounded-2xl bg-black/55 border border-white/10 space-y-2"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-emerald-400 font-bold">{m.sender}</span>
                              <span className="text-slate-500 font-mono-num">
                                م{m.season} أ{m.week}
                              </span>
                            </div>
                            <div className="text-xs font-extrabold text-white">{m.title}</div>
                            <p className="text-xs text-slate-300 leading-relaxed">{m.body}</p>

                            {replies.length > 0 && (
                              <div className="space-y-1 pt-1">
                                {replies.map((r, i) => (
                                  <div
                                    key={i}
                                    className="px-2.5 py-1.5 rounded-xl bg-emerald-700/35 border border-emerald-500/40 text-xs text-emerald-100 text-left"
                                  >
                                    أنت: {r}
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {['تمام، مستعد للتحدي!', 'ابحث لي عن عرض أقوى'].map((quick) => (
                                <button
                                  key={quick}
                                  type="button"
                                  onClick={() => {
                                    soundFX.playChime();
                                    onUpdatePhoneState((ps) => ({
                                      ...ps,
                                      whatsappReplies: {
                                        ...(ps.whatsappReplies ?? {}),
                                        [m.id]: [...((ps.whatsappReplies ?? {})[m.id] ?? []), quick],
                                      },
                                    }));
                                  }}
                                  className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] text-slate-200"
                                >
                                  {quick}
                                </button>
                              ))}
                            </div>

                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={draft}
                                onChange={(e) =>
                                  setWaReplyDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                                }
                                placeholder="اكتب رداً..."
                                className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/50 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (!draft.trim()) return;
                                  const txt = draft.trim();
                                  onUpdatePhoneState((ps) => ({
                                    ...ps,
                                    whatsappReplies: {
                                      ...(ps.whatsappReplies ?? {}),
                                      [m.id]: [...((ps.whatsappReplies ?? {})[m.id] ?? []), txt],
                                    },
                                  }));
                                  setWaReplyDrafts((prev) => ({ ...prev, [m.id]: '' }));
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                              >
                                رد
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {/* CAMERA APP (HOUSE & OPEN WORLD 3D CAPTURE) */}
          {!callSession && route === 'camera' && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-gradient-to-b from-slate-900 to-black border border-white/15 text-center space-y-2.5">
                <div className="text-xs text-slate-300">
                  الموقع الحالي: <strong className="text-emerald-300">{locationLabel}</strong>
                </div>
                <button
                  type="button"
                  onClick={capture3DPhoto}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg"
                >
                  <Camera className="w-5 h-5" />
                  التقط صورة الآن
                </button>
                {camStatus && (
                  <div className="text-[11px] font-bold text-amber-300">{camStatus}</div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-extrabold text-white">
                  استوديو الصور ({(phoneState.capturedPhotos ?? []).length})
                </div>
                {(phoneState.capturedPhotos ?? []).length === 0 ? (
                  <div className="p-4 rounded-2xl bg-black/50 border border-white/10 text-center text-xs text-slate-400">
                    لا توجد صور ملتقطة بعد. افتح الكاميرا وأنت داخل البيت أو العالم المفتوح واضغط «التقط صورة الآن»!
                  </div>
                ) : (
                  (phoneState.capturedPhotos ?? []).map((ph) => (
                    <div
                      key={ph.id}
                      className="rounded-2xl bg-black/60 border border-white/10 overflow-hidden space-y-2 p-2.5"
                    >
                      <img
                        src={ph.dataUrl}
                        alt={ph.locationLabel}
                        className="w-full rounded-xl max-h-52 object-cover border border-white/10"
                      />
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>{ph.locationLabel}</span>
                        <span>{new Date(ph.createdAt).toLocaleTimeString('ar-SA')}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIgMediaData(ph.dataUrl);
                            setIgMediaType('image');
                            setIgNavTab('create');
                            setRoute('instagram');
                          }}
                          className="py-1.5 rounded-lg bg-rose-600 text-white text-[10px] font-bold"
                        >
                          📸 نشر في إنستقرام
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setYtUploadThumbData(ph.dataUrl);
                            setYtTab('you');
                            setRoute('youtube');
                          }}
                          className="py-1.5 rounded-lg bg-red-600 text-white text-[10px] font-bold"
                        >
                          ▶️ نشر في يوتيوب
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 5. INSTAGRAM (AUTHENTIC MOBILE UI) */}
          {!callSession && route === 'instagram' && (
            <div className="flex flex-col -mx-1 bg-black rounded-2xl border border-white/10 overflow-hidden">
              {/* Top Instagram Header */}
              <div className="px-3 py-2.5 bg-black/95 border-b border-white/10 flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center">
                    <Instagram className="w-3.5 h-3.5 text-white" />
                  </div>
                  <span className="text-sm font-extrabold tracking-tight text-white">Instagram</span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-200">
                  <button
                    type="button"
                    onClick={() => setIgNavTab('create')}
                    className="p-1 rounded-lg hover:bg-white/10"
                    title="إنشاء منشور"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIgNavTab('reels')}
                    className="p-1 rounded-lg hover:bg-white/10 relative"
                    title="ريلز"
                  >
                    <Heart className="w-4 h-4 text-rose-400" />
                    <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-rose-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIgNavTab('profile')}
                    className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono-num text-emerald-300"
                  >
                    {career.followers.toLocaleString()}
                  </button>
                </div>
              </div>

              {/* Instagram Content */}
              <div className="p-2.5 space-y-3 max-h-[58vh] overflow-y-auto">
                {igNavTab === 'home' && (
                  <>
                    {/* Stories Bar */}
                    <div className="flex items-center gap-2.5 overflow-x-auto pb-1.5 border-b border-white/10">
                      {[
                        { id: 'me', label: 'قصتك', ring: 'from-slate-600 to-slate-500', emoji: '⚽', action: () => setIgNavTab('create') },
                        { id: 'ghanim', label: 'غانم بوريال', ring: 'from-amber-400 via-rose-500 to-purple-600', emoji: '🎬', action: () => setIgNavTab('reels') },
                        { id: 'club', label: club.shortName, ring: 'from-emerald-400 to-sky-500', emoji: '🏟️', action: () => setIgNavTab('search') },
                        { id: 'agent', label: 'الوكيل', ring: 'from-pink-500 to-amber-500', emoji: '💼', action: () => setIgNavTab('profile') },
                      ].map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={st.action}
                          className="flex flex-col items-center gap-1 shrink-0"
                        >
                          <div className={`w-12 h-12 rounded-full p-[2px] bg-gradient-to-tr ${st.ring}`}>
                            <div className="w-full h-full rounded-full bg-slate-900 border-2 border-black flex items-center justify-center text-base">
                              {st.emoji}
                            </div>
                          </div>
                          <span className="text-[10px] text-slate-300 max-w-[54px] truncate">{st.label}</span>
                        </button>
                      ))}
                    </div>

                    {/* Social Dilemma Banner */}
                    {career.pendingSocialDilemma && (
                      <div className="p-3 rounded-2xl bg-gradient-to-b from-rose-950/70 to-black border border-rose-500/50 space-y-2">
                        <div className="text-[11px] font-extrabold text-rose-300">
                          ⚡ موقف إعلامي عاجل ({career.pendingSocialDilemma.platform})
                        </div>
                        <div className="text-xs font-bold text-white">{career.pendingSocialDilemma.title}</div>
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {career.pendingSocialDilemma.prompt}
                        </p>
                        <div className="space-y-1.5">
                          {career.pendingSocialDilemma.choices.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => {
                                soundFX.playChime();
                                onResolveSocialDilemma(ch.id);
                              }}
                              className="w-full p-2 rounded-xl bg-black/60 hover:border-rose-400 border border-white/15 text-right space-y-0.5"
                            >
                              <div className="text-[11px] font-bold text-white">{ch.label}</div>
                              <div className="text-[10px] text-emerald-300">{ch.description}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* In-Game Uploaded Instagram Photos & Videos (Shared Across Players) */}
                    {inGameIgPosts.map((post) => {
                      const liked = Boolean(phoneState.instagramLikes?.[post.id]);
                      const saved = Boolean(igSavedPosts[post.id]);
                      return (
                        <div key={post.id} className="rounded-xl bg-[#0a0a0a] border border-white/10 overflow-hidden">
                          <div className="px-3 py-2 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-pink-500 to-amber-500 flex items-center justify-center text-xs font-bold text-white">
                                {post.authorName.slice(0, 1)}
                              </div>
                              <div>
                                <div className="text-[11px] font-extrabold text-white">{post.authorName}</div>
                                <div className="text-[9px] text-slate-400 font-mono-num">{post.handle}</div>
                              </div>
                            </div>
                            <span className="text-[9px] text-pink-300">منشور لاعب</span>
                          </div>
                          {post.mediaType === 'video' ? (
                            <video src={post.mediaUrl} controls playsInline preload="metadata" className="w-full max-h-64 bg-black" />
                          ) : (
                            <img src={post.mediaUrl} alt={post.caption} className="w-full max-h-64 object-cover bg-black" />
                          )}
                          <div className="px-3 py-2 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundFX.playClick();
                                    onUpdatePhoneState((ps) => ({
                                      ...ps,
                                      instagramLikes: { ...(ps.instagramLikes ?? {}), [post.id]: !liked },
                                    }));
                                  }}
                                  className="flex items-center gap-1 text-xs text-slate-200"
                                >
                                  <Heart className={`w-4 h-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                                </button>
                                <Send className="w-4 h-4 text-slate-200" />
                              </div>
                              <button
                                type="button"
                                onClick={() => setIgSavedPosts((prev) => ({ ...prev, [post.id]: !saved }))}
                              >
                                <Bookmark className={`w-4 h-4 ${saved ? 'fill-white text-white' : 'text-slate-200'}`} />
                              </button>
                            </div>
                            {post.caption && (
                              <div className="text-[11px] text-white">
                                <strong className="ml-1">{post.handle}</strong>
                                {post.caption}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Video Reels Posts inside Home Feed (like real IG Feed) */}
                    {GHANIM_VIDEOS.slice(0, 3).map((reel) => {
                      const liked = Boolean(phoneState.instagramLikes?.[reel.id]);
                      const saved = Boolean(igSavedPosts[reel.id]);
                      return (
                        <div key={reel.id} className="rounded-xl bg-[#0a0a0a] border border-white/10 overflow-hidden">
                          <div className="px-3 py-2 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 flex items-center justify-center text-xs font-bold text-white">
                                غ
                              </div>
                              <div>
                                <div className="text-[11px] font-extrabold text-white flex items-center gap-1">
                                  {reel.channel} <span className="text-sky-400 text-[10px]">✓</span>
                                </div>
                                <div className="text-[9px] text-slate-400">ريلز مقترح · {reel.views}</div>
                              </div>
                            </div>
                            <span className="text-[10px] text-slate-500">•••</span>
                          </div>
                          <video
                            src={reel.videoSrc}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full max-h-64 bg-black"
                          />
                          <div className="px-3 py-2 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundFX.playClick();
                                    onUpdatePhoneState((ps) => ({
                                      ...ps,
                                      instagramLikes: { ...(ps.instagramLikes ?? {}), [reel.id]: !liked },
                                    }));
                                  }}
                                  className="flex items-center gap-1 text-xs text-slate-200"
                                >
                                  <Heart className={`w-4 h-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIgNavTab('reels')}
                                  className="text-slate-200"
                                >
                                  <MessageCircle className="w-4 h-4" />
                                </button>
                                <Send className="w-4 h-4 text-slate-200" />
                              </div>
                              <button
                                type="button"
                                onClick={() => setIgSavedPosts((prev) => ({ ...prev, [reel.id]: !saved }))}
                              >
                                <Bookmark className={`w-4 h-4 ${saved ? 'fill-white text-white' : 'text-slate-200'}`} />
                              </button>
                            </div>
                            <div className="text-[11px] text-white">
                              <strong className="ml-1">{reel.channel}</strong>
                              {reel.title} — {reel.description}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Career Photo Posts */}
                    {career.socialPosts.map((p) => {
                      const liked = Boolean(phoneState.instagramLikes?.[p.id]);
                      const saved = Boolean(igSavedPosts[p.id]);
                      const comments = phoneState.instagramComments?.[p.id] ?? [];
                      const cDraft = igCommentDrafts[p.id] ?? '';
                      const tagMeta =
                        p.photoTag === 'car'
                          ? { badge: '🏎️ استعراض سيارة فارهة', bg: 'from-amber-950 via-slate-900 to-black' }
                          : p.photoTag === 'house'
                            ? { badge: '🏡 من داخل القصر 3D', bg: 'from-emerald-950 via-slate-900 to-black' }
                            : p.photoTag === 'trophy'
                              ? { badge: '🏆 لحظة تتويج بالبطولة', bg: 'from-yellow-950 via-slate-900 to-black' }
                              : { badge: '⚽ لقطة حصرية من الملعب', bg: 'from-sky-950 via-slate-900 to-black' };
                      return (
                        <div key={p.id} className="rounded-xl bg-[#0a0a0a] border border-white/10 overflow-hidden">
                          <div className="px-3 py-2 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-rose-500 to-indigo-500 flex items-center justify-center text-[11px] font-bold text-white">
                                {p.author.slice(0, 1)}
                              </div>
                              <div>
                                <div className="text-[11px] font-bold text-white">{p.author}</div>
                                <div className="text-[9px] text-slate-400 font-mono-num">{p.handle}</div>
                              </div>
                            </div>
                            <span className="text-[9px] text-slate-500">م{p.season} أ{p.week}</span>
                          </div>
                          <div className={`h-36 bg-gradient-to-br ${tagMeta.bg} flex flex-col items-center justify-center p-4 text-center border-y border-white/5`}>
                            <div className="text-sm font-extrabold text-amber-200">{tagMeta.badge}</div>
                            <div className="text-[10px] text-slate-400 mt-1">{club.shortName} · PSK Sports</div>
                          </div>
                          <div className="px-3 py-2 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundFX.playChime();
                                    onUpdatePhoneState((ps) => ({
                                      ...ps,
                                      instagramLikes: { ...(ps.instagramLikes ?? {}), [p.id]: !liked },
                                    }));
                                  }}
                                  className={`flex items-center gap-1 text-xs font-mono-num ${
                                    liked ? 'text-rose-400 font-bold' : 'text-slate-200'
                                  }`}
                                >
                                  <Heart className={`w-4 h-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                                  {(p.likes + (liked ? 1 : 0)).toLocaleString()}
                                </button>
                                <MessageCircle className="w-4 h-4 text-slate-200" />
                                <Send className="w-4 h-4 text-slate-200" />
                              </div>
                              <button
                                type="button"
                                onClick={() => setIgSavedPosts((prev) => ({ ...prev, [p.id]: !saved }))}
                              >
                                <Bookmark className={`w-4 h-4 ${saved ? 'fill-white text-white' : 'text-slate-200'}`} />
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-100 leading-relaxed">
                              <strong className="ml-1">{p.handle}</strong>
                              {p.content}
                            </p>
                            {comments.length > 0 && (
                              <div className="space-y-1">
                                {comments.map((cm, idx) => (
                                  <div key={idx} className="text-[10px] text-slate-300 bg-white/5 px-2 py-1 rounded">
                                    <strong className="text-sky-300">أنت:</strong> {cm}
                                  </div>
                                ))}
                              </div>
                            )}
                            <div className="flex gap-1.5 pt-1">
                              <input
                                type="text"
                                value={cDraft}
                                onChange={(e) =>
                                  setIgCommentDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                                }
                                placeholder="أضف تعليقاً..."
                                className="flex-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (!cDraft.trim()) return;
                                  const txt = cDraft.trim();
                                  onUpdatePhoneState((ps) => ({
                                    ...ps,
                                    instagramComments: {
                                      ...(ps.instagramComments ?? {}),
                                      [p.id]: [...((ps.instagramComments ?? {})[p.id] ?? []), txt],
                                    },
                                  }));
                                  setIgCommentDrafts((prev) => ({ ...prev, [p.id]: '' }));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[10px] font-bold"
                              >
                                نشر
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}

                {igNavTab === 'search' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/10">
                      <Search className="w-4 h-4 text-slate-400" />
                      <input
                        type="text"
                        value={igExploreQuery}
                        onChange={(e) => setIgExploreQuery(e.target.value)}
                        placeholder="ابحث في ريلز ومنشورات إنستقرام..."
                        className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {GHANIM_VIDEOS.filter((v) =>
                        !igExploreQuery.trim()
                          ? true
                          : `${v.title} ${v.channel} ${v.description}`
                              .toLowerCase()
                              .includes(igExploreQuery.trim().toLowerCase())
                      ).map((reel) => (
                        <button
                          key={reel.id}
                          type="button"
                          onClick={() => setIgNavTab('reels')}
                          className="rounded-xl overflow-hidden bg-slate-900 border border-white/10 text-right group"
                        >
                          <div className="relative h-28 bg-black">
                            <video
                              src={reel.videoSrc}
                              preload="metadata"
                              muted
                              className="w-full h-full object-cover opacity-85"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2">
                              <span className="text-[10px] font-bold text-white line-clamp-1">{reel.title}</span>
                            </div>
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-white">
                              🎬 ريلز
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {igNavTab === 'create' && (
                  <div className="space-y-3">
                    {/* Upload Real Photo / Video or Camera Shot to In-Game Instagram */}
                    <div className="p-3 rounded-2xl bg-[#111] border border-pink-500/35 space-y-2.5">
                      <div className="text-xs font-extrabold text-pink-300 flex items-center gap-1.5">
                        <Camera className="w-4 h-4" />
                        رفع صورة أو فيديو على إنستقرام اللعبة
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <label className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold cursor-pointer">
                          📁 اختيار من الجهاز
                          <input
                            type="file"
                            accept="image/*,video/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const dataUrl = await readFileAsDataUrl(f, 8 * 1024 * 1024);
                                setIgMediaData(dataUrl);
                                setIgMediaType(f.type.startsWith('video/') ? 'video' : 'image');
                                setIgUploadStatus(null);
                              } catch (err) {
                                setIgUploadStatus(err instanceof Error ? err.message : 'تعذر قراءة الملف.');
                              }
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const ph = capture3DPhoto();
                            if (ph) {
                              setIgMediaData(ph.dataUrl);
                              setIgMediaType('image');
                              setIgUploadStatus(null);
                            } else {
                              setIgUploadStatus('ادخل البيت أو العالم المفتوح لالتقاط صورة بالكاميرا.');
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/30 border border-emerald-400/50 text-emerald-200 text-[10px] font-bold"
                        >
                          📸 تصوير بالكاميرا الآن
                        </button>
                      </div>
                      {igMediaData && (
                        <div className="rounded-xl overflow-hidden border border-white/15 bg-black">
                          {igMediaType === 'video' ? (
                            <video src={igMediaData} controls className="w-full max-h-40 bg-black" />
                          ) : (
                            <img src={igMediaData} alt="preview" className="w-full max-h-40 object-cover" />
                          )}
                        </div>
                      )}
                      {igUploadStatus && (
                        <div className="text-[10px] text-amber-300">{igUploadStatus}</div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={igDraft}
                          onChange={(e) => setIgDraft(e.target.value)}
                          placeholder="اكتب وصف الصورة أو الفيديو..."
                          className="flex-1 px-2.5 py-2 rounded-xl bg-black/60 border border-slate-700 text-xs text-white focus:outline-none focus:border-pink-500"
                        />
                        <button
                          type="button"
                          disabled={igUploading}
                          onClick={async () => {
                            if (igMediaData) {
                              setIgUploading(true);
                              try {
                                const post = await uploadInGameInstagramPostApi(token, {
                                  caption: igDraft.trim(),
                                  mediaType: igMediaType,
                                  mediaUrl: igMediaData,
                                });
                                setInGameIgPosts((prev) => [post, ...prev]);
                                setIgDraft('');
                                setIgMediaData(null);
                                setIgUploadStatus(null);
                                setIgNavTab('home');
                                soundFX.playChime();
                              } catch (err) {
                                setIgUploadStatus(err instanceof Error ? err.message : 'تعذر النشر.');
                              } finally {
                                setIgUploading(false);
                              }
                            } else if (igDraft.trim()) {
                              onPostSocial(igDraft.trim(), igTag);
                              setIgDraft('');
                              setIgNavTab('home');
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 text-white text-xs font-extrabold disabled:opacity-50"
                        >
                          {igUploading ? '...' : 'نشر'}
                        </button>
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-[#111] border border-white/10 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                        <Camera className="w-4 h-4 text-rose-400" />
                        نشر حالة نصية سريعة
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'match', label: '⚽ من الملعب' },
                            { id: 'trophy', label: '🏆 مع الكأس' },
                            { id: 'car', label: '🏎️ سيارتي' },
                            { id: 'house', label: '🏡 منزلي' },
                          ] as const
                        ).map((tag) => (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => setIgTag(tag.id)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                              igTag === tag.id
                                ? 'bg-rose-600/30 border-rose-400 text-rose-200'
                                : 'bg-black/40 border-slate-700 text-slate-400'
                            }`}
                          >
                            {tag.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={igDraft}
                          onChange={(e) => setIgDraft(e.target.value)}
                          placeholder="اكتب تعليقاً للصورة..."
                          className="flex-1 px-2.5 py-2 rounded-xl bg-black/60 border border-slate-700 text-xs text-white focus:outline-none focus:border-rose-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!igDraft.trim()) return;
                            onPostSocial(igDraft.trim(), igTag);
                            setIgDraft('');
                            setIgNavTab('home');
                          }}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                        >
                          نشر
                        </button>
                      </div>
                    </div>

                    {/* Real Instagram Post / Reel Embed Bar */}
                    <div className="p-3 rounded-2xl bg-[#111] border border-pink-500/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-pink-300">
                          🔗 عرض ريلز / منشور من إنستقرام الحقيقي
                        </span>
                        <a
                          href="https://www.instagram.com/"
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] font-bold text-sky-300 underline"
                        >
                          فتح إنستقرام
                        </a>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={igCustomUrl}
                          onChange={(e) => setIgCustomUrl(e.target.value)}
                          placeholder="الصق رابط منشور أو ريلز إنستقرام..."
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-black border border-slate-700 text-[11px] text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const src = extractInstagramEmbedUrl(igCustomUrl);
                            if (src) setIgEmbedSrc(src);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-[11px] font-extrabold shrink-0"
                        >
                          عرض
                        </button>
                      </div>
                      {igEmbedSrc && (
                        <div className="space-y-1.5">
                          <iframe
                            src={igEmbedSrc}
                            title="Instagram Embed"
                            className="w-full h-72 rounded-xl bg-white border border-white/15"
                            allowFullScreen
                          />
                          <button
                            type="button"
                            onClick={() => setIgEmbedSrc(null)}
                            className="w-full py-1 rounded-lg bg-slate-800 text-[11px] text-slate-300 font-bold"
                          >
                            إغلاق المنشور
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {igNavTab === 'reels' && (
                  <div className="space-y-3">
                    {GHANIM_VIDEOS.map((reel) => {
                      const liked = Boolean(phoneState.instagramLikes?.[reel.id]);
                      return (
                        <div
                          key={reel.id}
                          className="rounded-2xl bg-[#0a0a0a] border border-white/15 overflow-hidden"
                        >
                          <div className="relative bg-black">
                            <video
                              src={reel.videoSrc}
                              controls
                              playsInline
                              preload="metadata"
                              className="w-full max-h-80 bg-black"
                            />
                          </div>
                          <div className="p-3 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">{reel.title}</div>
                              <div className="text-[10px] text-rose-300 font-mono-num">
                                {reel.channel} · {reel.views}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playClick();
                                onUpdatePhoneState((ps) => ({
                                  ...ps,
                                  instagramLikes: {
                                    ...(ps.instagramLikes ?? {}),
                                    [reel.id]: !liked,
                                  },
                                }));
                              }}
                              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold shrink-0 ${
                                liked ? 'bg-rose-500/25 text-rose-300' : 'bg-white/10 text-slate-200'
                              }`}
                            >
                              <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400 text-rose-400' : ''}`} />
                              {liked ? 'أعجبني' : 'إعجاب'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {igNavTab === 'profile' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-2xl bg-[#0c0c0c] border border-white/10 space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 p-0.5 shrink-0">
                          <div className="w-full h-full rounded-full bg-slate-900 flex items-center justify-center text-xl font-extrabold text-white">
                            {career.profile.fullName.slice(0, 1)}
                          </div>
                        </div>
                        <div className="flex-1 grid grid-cols-3 text-center">
                          <div>
                            <div className="text-sm font-extrabold text-white font-mono-num">{career.socialPosts.length}</div>
                            <div className="text-[10px] text-slate-400">منشور</div>
                          </div>
                          <div>
                            <div className="text-sm font-extrabold text-white font-mono-num">{career.followers.toLocaleString()}</div>
                            <div className="text-[10px] text-slate-400">متابع</div>
                          </div>
                          <div>
                            <div className="text-sm font-extrabold text-rose-400 font-mono-num">{career.fame}/100</div>
                            <div className="text-[10px] text-slate-400">الشهرة</div>
                          </div>
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-extrabold text-white">{career.profile.fullName}</div>
                        <div className="text-[11px] text-slate-400">
                          لاعب {club.shortName} · التقييم {career.ovr} OVR · 🏆 {career.trophies.length} بطولات
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {career.socialPosts.map((p) => (
                        <div
                          key={p.id}
                          className="aspect-square bg-gradient-to-br from-slate-800 to-slate-950 border border-white/10 rounded-lg p-1.5 flex flex-col justify-between"
                        >
                          <span className="text-[9px] text-amber-300 font-bold">
                            {p.photoTag === 'car' ? '🏎️' : p.photoTag === 'house' ? '🏡' : p.photoTag === 'trophy' ? '🏆' : '⚽'}
                          </span>
                          <span className="text-[9px] text-slate-200 line-clamp-2">{p.content}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky Instagram Bottom Navigation Bar */}
              <div className="px-2 py-2 bg-black border-t border-white/15 grid grid-cols-5 gap-1">
                {(
                  [
                    { id: 'home', label: 'الرئيسية', Icon: Home },
                    { id: 'search', label: 'بحث', Icon: Search },
                    { id: 'create', label: 'نشر', Icon: Plus },
                    { id: 'reels', label: 'ريلز', Icon: Clapperboard },
                    { id: 'profile', label: 'حسابي', Icon: User },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = igNavTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setIgNavTab(id)}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg transition ${
                        active ? 'text-white' : 'text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'stroke-[2.5]' : ''}`} />
                      <span className="text-[9px] font-bold">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6. YOUTUBE (AUTHENTIC MOBILE UI) */}
          {!callSession && route === 'youtube' && (() => {
            const qLower = ytSearchSubmitted.trim().toLowerCase();
            const matchedLocalVideos = qLower
              ? youtubeVideos.filter((v) =>
                  `${v.title} ${v.channel} ${v.description}`.toLowerCase().includes(qLower)
                )
              : youtubeVideos;
            return (
            <div className="flex flex-col -mx-1 bg-[#0f0f0f] rounded-2xl border border-white/10 overflow-hidden">
              {/* Top YouTube Header */}
              <div className="px-3 py-2.5 bg-[#0f0f0f]/95 border-b border-white/10 space-y-2 sticky top-0 z-10">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <div className="w-7 h-5 rounded-md bg-red-600 flex items-center justify-center">
                      <Play className="w-3 h-3 text-white fill-white" />
                    </div>
                    <span className="text-sm font-extrabold tracking-tight text-white">YouTube</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setYtSearchOpen((v) => !v)}
                      className={`p-1.5 rounded-full transition ${
                        ytSearchOpen ? 'bg-white/20 text-white' : 'hover:bg-white/10 text-slate-200'
                      }`}
                      title="بحث في يوتيوب"
                    >
                      <Search className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setYtTab('you')}
                      className="w-6 h-6 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center"
                    >
                      {career.profile.fullName.slice(0, 1)}
                    </button>
                  </div>
                </div>

                {/* Search Input Bar */}
                {(ytSearchOpen || ytSearchSubmitted) && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const q = ytCustomUrl.trim();
                      if (!q) {
                        setYtSearchSubmitted('');
                        return;
                      }
                      const directVid = extractYouTubeId(q);
                      if (directVid) {
                        setActiveVideoId(null);
                        setYtEmbedVideoId(directVid);
                        return;
                      }
                      setYtSearchSubmitted(q);
                      setYtTab('home');
                      setYtLiveLoading(true);
                      try {
                        const r = await fetch(`/api/media/youtube-search?q=${encodeURIComponent(q)}`);
                        const d = (await r.json()) as {
                          videos?: Array<{
                            id: string;
                            videoId: string;
                            title: string;
                            channel: string;
                            published: string;
                          }>;
                        };
                        setYtLiveFeed(Array.isArray(d.videos) ? d.videos : []);
                      } catch {
                        // keep local search results
                      } finally {
                        setYtLiveLoading(false);
                      }
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={ytCustomUrl}
                      onChange={(e) => {
                        setYtCustomUrl(e.target.value);
                        if (!e.target.value.trim()) setYtSearchSubmitted('');
                      }}
                      placeholder="ابحث في يوتيوب (أهداف، غانم...) أو الصق رابط"
                      className="flex-1 px-3 py-1.5 rounded-full bg-[#222222] border border-white/15 text-xs text-white focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="submit"
                      disabled={ytLiveLoading}
                      className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-[11px] font-extrabold shrink-0"
                    >
                      {ytLiveLoading ? '...' : 'بحث'}
                    </button>
                    {ytSearchSubmitted && (
                      <button
                        type="button"
                        onClick={() => {
                          setYtCustomUrl('');
                          setYtSearchSubmitted('');
                        }}
                        className="px-2 py-1.5 rounded-full bg-white/10 text-slate-300 text-[11px]"
                      >
                        ✕
                      </button>
                    )}
                  </form>
                )}

                {/* Category Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {[
                    { id: 'all', label: 'الكل', channelId: 'UCpcTrCXblq78GZrTUTLWeBw' },
                    { id: 'ghanim', label: 'غانم بوريال', channelId: '' },
                    { id: 'fifa', label: 'FIFA الرسمية', channelId: 'UCpcTrCXblq78GZrTUTLWeBw' },
                    { id: 'rm', label: 'ريال مدريد', channelId: 'UCWV3obpZVGgJ3j9FVhEjF2Q' },
                    { id: 'fcb', label: 'برشلونة', channelId: 'UC14UlmYlSNiQCBe9Eookf_A' },
                    { id: 'spl', label: 'دوري روشن', channelId: 'UC_B6g1tB1e4N_1J9pA6X-0Q' },
                  ].map((chip) => {
                    const isSelected =
                      chip.id === 'ghanim'
                        ? ytSearchSubmitted === 'غانم'
                        : chip.id === 'all'
                          ? !ytSearchSubmitted && ytChannelId === chip.channelId
                          : ytChannelId === chip.channelId;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          if (chip.id === 'ghanim') {
                            setYtCustomUrl('غانم');
                            setYtSearchSubmitted('غانم');
                            setYtTab('home');
                          } else {
                            setYtSearchSubmitted('');
                            setYtChannelId(chip.channelId);
                            setYtTab('home');
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 transition ${
                          isSelected
                            ? 'bg-white text-black'
                            : 'bg-[#272727] text-slate-200 hover:bg-[#333333]'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Video Player (Local MP4 or Real YouTube Embed) */}
              {ytEmbedVideoId && (
                <div className="p-2.5 bg-black border-b border-white/15 space-y-2">
                  <iframe
                    src={`https://www.youtube.com/embed/${ytEmbedVideoId}?autoplay=1`}
                    title="Real YouTube Player"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-48 rounded-xl bg-black border border-white/10"
                  />
                  <button
                    type="button"
                    onClick={() => setYtEmbedVideoId(null)}
                    className="w-full py-1.5 rounded-lg bg-[#272727] text-[11px] text-slate-200 font-bold"
                  >
                    إغلاق الفيديو
                  </button>
                </div>
              )}

              {activeVideoId && (() => {
                const inGameVid = inGameYtVideos.find((v) => v.id === activeVideoId);
                if (inGameVid) {
                  return (
                    <div className="p-2.5 bg-black border-b border-white/15 space-y-2">
                      {inGameVid.videoUrl ? (
                        <video
                          src={inGameVid.videoUrl}
                          controls
                          autoPlay
                          playsInline
                          className="w-full rounded-xl max-h-56 bg-black"
                        />
                      ) : inGameVid.thumbnailUrl ? (
                        <img
                          src={inGameVid.thumbnailUrl}
                          alt={inGameVid.title}
                          className="w-full rounded-xl max-h-56 object-cover"
                        />
                      ) : null}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-white">{inGameVid.title}</div>
                          <div className="text-[10px] text-slate-400">
                            {inGameVid.channelName} ({inGameVid.channelHandle})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveVideoId(null)}
                          className="px-2.5 py-1 rounded-lg bg-[#272727] text-[10px] text-slate-200 font-bold shrink-0"
                        >
                          إغلاق
                        </button>
                      </div>
                    </div>
                  );
                }
                const vid = youtubeVideos.find((v) => v.id === activeVideoId);
                if (!vid) return null;
                return (
                  <div className="p-2.5 bg-black border-b border-white/15 space-y-2">
                    {vid.videoSrc ? (
                      <video
                        src={vid.videoSrc}
                        controls
                        autoPlay
                        playsInline
                        className="w-full rounded-xl max-h-56 bg-black"
                      />
                    ) : (
                      <div className="h-36 rounded-xl bg-gradient-to-tr from-rose-950 via-slate-900 to-emerald-950 flex flex-col items-center justify-center p-3 text-center">
                        <Play className="w-9 h-9 text-red-500 mb-1" />
                        <div className="text-xs font-extrabold text-white line-clamp-2">{vid.title}</div>
                        <div className="text-[10px] text-emerald-300 mt-1">قيد التشغيل الآن · {vid.duration}</div>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-white">{vid.title}</div>
                        <div className="text-[10px] text-slate-400">{vid.channel} · {vid.views}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveVideoId(null)}
                        className="px-2.5 py-1 rounded-lg bg-[#272727] text-[10px] text-slate-200 font-bold shrink-0"
                      >
                        إغلاق
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Scrollable YouTube Feed */}
              <div className="p-2.5 space-y-3 max-h-[54vh] overflow-y-auto">
                {ytTab === 'home' && (
                  <>
                    {/* In-Game Player Channels & Uploaded Videos (In-Game ONLY) */}
                    {inGameYtVideos
                      .filter((v) =>
                        !qLower
                          ? true
                          : `${v.title} ${v.channelName} ${v.description}`.toLowerCase().includes(qLower)
                      )
                      .map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setYtEmbedVideoId(null);
                            setActiveVideoId(v.id);
                            soundFX.playChime();
                          }}
                          className="w-full text-right space-y-2 group"
                        >
                          <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10">
                            {v.thumbnailUrl ? (
                              <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                            ) : v.videoUrl ? (
                              <video src={v.videoUrl} preload="metadata" muted playsInline className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-slate-900">
                                <Play className="w-10 h-10 text-red-500" />
                              </div>
                            )}
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/85 text-white text-[10px] font-mono-num">
                              {v.duration}
                            </span>
                            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[9px] font-bold">
                              قناة لاعب
                            </span>
                          </div>
                          <div className="flex items-start gap-2.5 px-0.5">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-emerald-500 to-sky-500 flex items-center justify-center text-xs font-extrabold text-white shrink-0">
                              {v.channelName.slice(0, 1)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white line-clamp-2 leading-snug">{v.title}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {v.channelName} ({v.channelHandle}) · {v.views} مشاهدة
                              </div>
                            </div>
                          </div>
                        </button>
                      ))}

                    {/* Local & Ghanim Videos with Real Video Preview Thumbnails */}
                    {matchedLocalVideos.map((v) => {
                      const watched = (phoneState.watchedVideoIds ?? []).includes(v.id);
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setYtEmbedVideoId(null);
                            setActiveVideoId(v.id);
                            soundFX.playChime();
                            if (!watched) {
                              onUpdatePhoneState((ps) => ({
                                ...ps,
                                watchedVideoIds: [...(ps.watchedVideoIds ?? []), v.id],
                              }));
                              onWatchVideoReward?.(v.id);
                            }
                          }}
                          className="w-full text-right space-y-2 group"
                        >
                          <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-gradient-to-tr from-slate-900 via-zinc-900 to-rose-950 border border-white/10">
                            {v.videoSrc ? (
                              <video
                                src={v.videoSrc}
                                preload="metadata"
                                muted
                                playsInline
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center">
                                <Play className="w-10 h-10 text-red-500/90 mb-1" />
                                <span className="text-[11px] font-bold text-slate-200 line-clamp-1">{v.channel}</span>
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                              <div className="w-10 h-10 rounded-full bg-red-600/90 flex items-center justify-center">
                                <Play className="w-5 h-5 text-white fill-white" />
                              </div>
                            </div>
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/85 text-white text-[10px] font-mono-num">
                              {v.duration}
                            </span>
                          </div>
                          <div className="flex items-start gap-2.5 px-0.5">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-red-600 to-amber-500 flex items-center justify-center text-xs font-extrabold text-white shrink-0">
                              {v.channel.slice(0, 1)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white line-clamp-2 leading-snug">{v.title}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {v.channel} · {v.views} {watched ? '· ✓ تمت المشاهدة' : ''}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {/* Real YouTube Videos with Real Thumbnails */}
                    {ytLiveFeed.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveVideoId(null);
                          setYtEmbedVideoId(item.videoId);
                          soundFX.playChime();
                        }}
                        className="w-full text-right space-y-2 group"
                      >
                        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10">
                          <img
                            src={`https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`}
                            alt={item.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                            <div className="w-10 h-10 rounded-full bg-red-600/90 flex items-center justify-center">
                              <Play className="w-5 h-5 text-white fill-white" />
                            </div>
                          </div>
                          <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold">
                            YouTube
                          </span>
                        </div>
                        <div className="flex items-start gap-2.5 px-0.5">
                          <div className="w-8 h-8 rounded-full bg-[#272727] flex items-center justify-center text-xs font-extrabold text-red-400 shrink-0">
                            ▶
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white line-clamp-2 leading-snug">{item.title}</div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {item.channel} · {item.published || 'مقترح لك'}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </>
                )}

                {ytTab === 'shorts' && (
                  <div className="space-y-3">
                    <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <Clapperboard className="w-4 h-4 text-red-500" />
                      يوتيوب شورتس (YouTube Shorts)
                    </div>
                    {GHANIM_VIDEOS.map((short) => {
                      const liked = Boolean(phoneState.instagramLikes?.[short.id]);
                      return (
                        <div key={short.id} className="rounded-2xl bg-black border border-white/15 overflow-hidden">
                          <video
                            src={short.videoSrc}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full max-h-80 bg-black"
                          />
                          <div className="p-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{short.title}</div>
                              <div className="text-[10px] text-slate-400">{short.channel} · {short.views}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playClick();
                                onUpdatePhoneState((ps) => ({
                                  ...ps,
                                  instagramLikes: { ...(ps.instagramLikes ?? {}), [short.id]: !liked },
                                }));
                              }}
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                                liked ? 'bg-red-600 text-white' : 'bg-[#272727] text-slate-200'
                              }`}
                            >
                              👍 {liked ? 'أعجبني' : 'إعجاب'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {ytTab === 'subscriptions' && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 overflow-x-auto pb-2 border-b border-white/10">
                      {[
                        { id: 'ghanim', label: 'غانم بوريال', emoji: '🎬' },
                        { id: 'UCpcTrCXblq78GZrTUTLWeBw', label: 'FIFA', emoji: '⚽' },
                        { id: 'UCWV3obpZVGgJ3j9FVhEjF2Q', label: 'ريال مدريد', emoji: '👑' },
                        { id: 'UC14UlmYlSNiQCBe9Eookf_A', label: 'برشلونة', emoji: '🔵' },
                        { id: 'UC_B6g1tB1e4N_1J9pA6X-0Q', label: 'دوري روشن', emoji: '🇸🇦' },
                      ].map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            if (sub.id === 'ghanim') {
                              setYtSearchSubmitted('غانم');
                              setYtTab('home');
                            } else {
                              setYtSearchSubmitted('');
                              setYtChannelId(sub.id);
                              setYtTab('home');
                            }
                          }}
                          className="flex flex-col items-center gap-1 shrink-0"
                        >
                          <div className="w-11 h-11 rounded-full bg-[#272727] border border-white/15 flex items-center justify-center text-base">
                            {sub.emoji}
                          </div>
                          <span className="text-[10px] text-slate-300 max-w-[56px] truncate">{sub.label}</span>
                        </button>
                      ))}
                    </div>
                    {ytLiveFeed.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveVideoId(null);
                          setYtEmbedVideoId(item.videoId);
                        }}
                        className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-[#181818] border border-white/10 text-right"
                      >
                        <img
                          src={`https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`}
                          alt={item.title}
                          className="w-28 aspect-video rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-bold text-white line-clamp-2">{item.title}</div>
                          <div className="text-[9px] text-slate-400 mt-1">{item.channel} · {item.published}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {ytTab === 'you' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-2xl bg-[#181818] border border-white/10 flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-red-600 text-white text-lg font-extrabold flex items-center justify-center shrink-0">
                        {career.profile.fullName.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-white truncate">{career.profile.fullName}</div>
                        <div className="text-[11px] text-slate-400">
                          السجل: {(phoneState.watchedVideoIds ?? []).length} فيديو مشاهد · قنوات اللعبة: {inGameChannels.length}
                        </div>
                      </div>
                    </div>

                    {/* Open / Edit In-Game YouTube Channel */}
                    <div className="p-3 rounded-2xl bg-[#181818] border border-red-500/35 space-y-2">
                      <div className="text-xs font-extrabold text-red-400">📺 قناتي في يوتيوب اللعبة (داخل اللعبة فقط)</div>
                      <input
                        type="text"
                        value={myYtChName}
                        onChange={(e) => setMyYtChName(e.target.value)}
                        placeholder={`اسم القناة (مثلاً: قناة ${career.profile.fullName})`}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-white/15 text-xs text-white"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={myYtChHandle}
                          onChange={(e) => setMyYtChHandle(e.target.value)}
                          placeholder="@المعرف"
                          className="px-2.5 py-1.5 rounded-lg bg-black border border-white/15 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={myYtChDesc}
                          onChange={(e) => setMyYtChDesc(e.target.value)}
                          placeholder="وصف القناة"
                          className="px-2.5 py-1.5 rounded-lg bg-black border border-white/15 text-xs text-white"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const ch = await saveYouTubeChannelApi(token, {
                              name: myYtChName.trim() || career.profile.fullName,
                              handle: myYtChHandle.trim(),
                              description: myYtChDesc.trim(),
                            });
                            setInGameChannels((prev) => [ch, ...prev.filter((c) => c.accountId !== ch.accountId)]);
                            setYtUploadStatus(`✅ تم حفظ/فتح قناة "${ch.name}" (${ch.handle}) داخل اللعبة!`);
                          } catch (err) {
                            setYtUploadStatus(err instanceof Error ? err.message : 'تعذر فتح القناة.');
                          }
                        }}
                        className="w-full py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold"
                      >
                        فتح / تحديث القناة
                      </button>
                    </div>

                    {/* Upload Video to In-Game YouTube ONLY */}
                    <div className="p-3 rounded-2xl bg-[#181818] border border-white/15 space-y-2">
                      <div className="text-xs font-extrabold text-white">⬆️ نشر فيديو جديد في يوتيوب اللعبة</div>
                      <input
                        type="text"
                        value={ytUploadTitle}
                        onChange={(e) => setYtUploadTitle(e.target.value)}
                        placeholder="عنوان الفيديو..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-white/15 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={ytUploadDesc}
                        onChange={(e) => setYtUploadDesc(e.target.value)}
                        placeholder="وصف الفيديو (اختياري)..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-white/15 text-xs text-white"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <label className="px-2.5 py-1.5 rounded-lg bg-white/10 text-white text-[10px] font-bold cursor-pointer">
                          🎬 اختر فيديو من جهازك
                          <input
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const dataUrl = await readFileAsDataUrl(f, 10 * 1024 * 1024);
                                setYtUploadVideoData(dataUrl);
                                setYtUploadStatus(`تم تجهيز الفيديو: ${f.name}`);
                              } catch (err) {
                                setYtUploadStatus(err instanceof Error ? err.message : 'حجم الفيديو كبير.');
                              }
                            }}
                          />
                        </label>
                        <label className="px-2.5 py-1.5 rounded-lg bg-white/10 text-white text-[10px] font-bold cursor-pointer">
                          🖼️ صورة مصغرة
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const dataUrl = await readFileAsDataUrl(f, 4 * 1024 * 1024);
                                setYtUploadThumbData(dataUrl);
                              } catch (err) {
                                setYtUploadStatus(err instanceof Error ? err.message : 'تعذر قراءة الصورة.');
                              }
                            }}
                          />
                        </label>
                      </div>
                      {ytUploadThumbData && (
                        <img src={ytUploadThumbData} alt="thumb" className="w-full h-24 object-cover rounded-lg border border-white/15" />
                      )}
                      {ytUploadStatus && (
                        <div className="text-[10px] text-amber-300">{ytUploadStatus}</div>
                      )}
                      <button
                        type="button"
                        disabled={ytUploading}
                        onClick={async () => {
                          if (!ytUploadTitle.trim()) {
                            setYtUploadStatus('اكتب عنوان الفيديو أولاً.');
                            return;
                          }
                          setYtUploading(true);
                          try {
                            const res = await uploadInGameYouTubeVideoApi(token, {
                              title: ytUploadTitle.trim(),
                              description: ytUploadDesc.trim(),
                              videoUrl: ytUploadVideoData,
                              thumbnailUrl: ytUploadThumbData,
                            });
                            setInGameYtVideos((prev) => [res.video, ...prev]);
                            setYtUploadTitle('');
                            setYtUploadDesc('');
                            setYtUploadVideoData(undefined);
                            setYtUploadThumbData(undefined);
                            setYtUploadStatus('✅ تم نشر الفيديو في يوتيوب اللعبة فقط!');
                            setYtTab('home');
                            soundFX.playChime();
                          } catch (err) {
                            setYtUploadStatus(err instanceof Error ? err.message : 'تعذر نشر الفيديو.');
                          } finally {
                            setYtUploading(false);
                          }
                        }}
                        className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold disabled:opacity-50"
                      >
                        {ytUploading ? 'جاري النشر...' : 'نشر في يوتيوب اللعبة'}
                      </button>
                    </div>

                    <div className="text-xs font-bold text-slate-300">سجل المشاهدة</div>
                    {youtubeVideos
                      .filter((v) => (phoneState.watchedVideoIds ?? []).includes(v.id))
                      .map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setActiveVideoId(v.id)}
                          className="w-full p-2.5 rounded-xl bg-[#181818] border border-white/10 text-right flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{v.title}</div>
                            <div className="text-[10px] text-slate-400">{v.channel}</div>
                          </div>
                          <span className="text-[10px] text-red-400 font-bold shrink-0">▶ إعادة</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* Sticky YouTube Bottom Navigation Bar */}
              <div className="px-2 py-2 bg-[#0f0f0f] border-t border-white/15 grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'home', label: 'الرئيسية', Icon: Home },
                    { id: 'shorts', label: 'شورتس', Icon: Clapperboard },
                    { id: 'subscriptions', label: 'الاشتراكات', Icon: Tv },
                    { id: 'you', label: 'أنت', Icon: User },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = ytTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setYtTab(id)}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg transition ${
                        active ? 'text-white' : 'text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'stroke-[2.5]' : ''}`} />
                      <span className="text-[9px] font-bold">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })()}

          {/* 7. MINI-GAME (REAL 2D ARCADE GAMES) */}
          {!callSession && route === 'minigame' && (
            <PhoneArcadeGames
              highScore={phoneState.miniGameHighScore ?? 0}
              onNewHighScore={(s) =>
                onUpdatePhoneState((ps) => ({
                  ...ps,
                  miniGameHighScore: Math.max(ps.miniGameHighScore ?? 0, s),
                }))
              }
            />
          )}

          {/* 8. GEMINI SMART ADVISOR */}
          {!callSession && route === 'gemini' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  'كيف أرفع تقييمي بسرعة؟',
                  'ما أفضل استثمار عقاري لرصيدي؟',
                  'متى أطلب عرض انتقال أكبر؟',
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleSendGemini(chip)}
                    className="px-2.5 py-1 rounded-xl bg-sky-600/25 border border-sky-400/40 text-[11px] font-bold text-sky-200 hover:bg-sky-600/40"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto p-2.5 rounded-2xl bg-black/55 border border-white/10">
                {geminiMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-emerald-600/30 border border-emerald-500/40 text-emerald-100 mr-6'
                        : 'bg-sky-950/65 border border-sky-500/35 text-slate-100 ml-4'
                    }`}
                  >
                    <div className="text-[10px] font-bold opacity-75 mb-0.5">
                      {msg.role === 'user' ? 'أنت' : 'جمناي الذكي'}
                    </div>
                    {msg.text}
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={geminiInput}
                  onChange={(e) => setGeminiInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendGemini();
                  }}
                  placeholder="اسأل عن التدريب، الانتقالات، أو المال..."
                  className="flex-1 px-3 py-2 rounded-xl bg-black/55 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  disabled={geminiLoading}
                  onClick={() => void handleSendGemini()}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {geminiLoading ? '...' : 'إرسال'}
                </button>
              </div>
            </div>
          )}

          {/* 9. REAL GOOGLE SEARCH */}
          {!callSession && route === 'google' && (
            <div className="space-y-3">
              <div className="text-center pt-1">
                <span className="text-2xl font-extrabold tracking-tight" dir="ltr">
                  <span className="text-blue-400">G</span>
                  <span className="text-red-400">o</span>
                  <span className="text-yellow-400">o</span>
                  <span className="text-blue-400">g</span>
                  <span className="text-green-400">l</span>
                  <span className="text-red-400">e</span>
                </span>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const q = searchQuery.trim();
                  if (!q) return;
                  setGoogleLoading(true);
                  try {
                    const res = await searchRealGoogleApi(q);
                    setGoogleWebResults(res.results ?? []);
                    setGoogleInstant(res.instantAnswer ?? '');
                  } catch {
                    setGoogleWebResults([]);
                  } finally {
                    setGoogleLoading(false);
                  }
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-full bg-[#202124] border border-slate-600"
              >
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث في قوقل عن أي شيء..."
                  className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={googleLoading}
                  className="px-3 py-1 rounded-full bg-blue-600 text-white text-[11px] font-bold"
                >
                  {googleLoading ? '...' : 'بحث'}
                </button>
              </form>

              {googleInstant && (
                <div className="p-3 rounded-2xl bg-blue-950/40 border border-blue-500/35 text-xs text-slate-100 leading-relaxed">
                  <div className="text-[10px] font-bold text-blue-300 mb-1">💡 ملخص فوري</div>
                  {googleInstant}
                </div>
              )}

              {googleWebResults.length > 0 && (
                <div className="space-y-2">
                  {googleWebResults.map((res, idx) => (
                    <a
                      key={idx}
                      href={res.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block p-3 rounded-xl bg-[#171717] border border-white/10 hover:border-blue-400/50 space-y-1 text-right"
                    >
                      <div className="text-[10px] text-emerald-400 truncate" dir="ltr">{res.displayUrl}</div>
                      <div className="text-xs font-extrabold text-blue-400">{res.title}</div>
                      <p className="text-[11px] text-slate-300 line-clamp-2">{res.snippet}</p>
                    </a>
                  ))}
                </div>
              )}

              {googleResults.rivalsMatched.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-amber-300">المنافسون في الدوري</div>
                  {googleResults.rivalsMatched.map((r) => (
                    <div
                      key={r.id}
                      className="p-2.5 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-white">{r.name}</div>
                        <div className="text-[10px] text-slate-400">{getClubById(r.clubId).name}</div>
                      </div>
                      <span className="font-mono-num text-emerald-400 font-bold">
                        {r.ovr} OVR · {r.seasonGoals} هدف
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-sky-300">أندية عالمية</div>
                {googleResults.clubsMatched.map((c) => (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{c.name}</div>
                      <div className="text-[10px] text-slate-400">{c.leagueName}</div>
                    </div>
                    <span className="font-mono-num text-amber-300 font-bold">قوة {c.ovr}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 10. 2D MARIO BLOCK GAME MAKER */}
          {!callSession && route === 'gamemaker' && <MarioBlockGameMaker />}

          {/* 11. SUGGESTIONS CHAT APP (CONNECTED TO SERVER + ADMIN) */}
          {!callSession && route === 'suggestions' && (
            <div className="space-y-3">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!sugTitle.trim() || !sugDetails.trim()) return;
                  setSugSubmitting(true);
                  setSugStatusMsg(null);
                  try {
                    const created = await submitSuggestionApi(
                      token,
                      sugCategory,
                      sugTitle.trim(),
                      sugDetails.trim()
                    );
                    setSugItems((prev) => [created, ...prev]);
                    setSugTitle('');
                    setSugDetails('');
                    setSugStatusMsg('تم إرسال اقتراحك لفريق التطوير ويمكنك الدردشة حوله أدناه!');
                  } catch (err) {
                    setSugStatusMsg(err instanceof Error ? err.message : 'تعذر إرسال الاقتراح.');
                  } finally {
                    setSugSubmitting(false);
                  }
                }}
                className="p-3 rounded-2xl bg-black/55 border border-amber-500/35 space-y-2.5"
              >
                <div className="text-xs font-extrabold text-amber-300">
                  اقترح ميزة أو لعبة جديدة وتابع التنفيذ
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSugCategory('game_feature')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                      sugCategory === 'game_feature'
                        ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                        : 'bg-black/40 border-slate-700 text-slate-400'
                    }`}
                  >
                    إضافة لنفس اللعبة
                  </button>
                  <button
                    type="button"
                    onClick={() => setSugCategory('new_game')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                      sugCategory === 'new_game'
                        ? 'bg-sky-600/25 border-sky-400 text-sky-200'
                        : 'bg-black/40 border-slate-700 text-slate-400'
                    }`}
                  >
                    فكرة لعبة جديدة
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={sugTitle}
                  onChange={(e) => setSugTitle(e.target.value)}
                  placeholder="عنوان الفكرة..."
                  className="w-full px-2.5 py-2 rounded-lg bg-black/55 border border-slate-700 text-xs text-white"
                />
                <textarea
                  required
                  rows={2}
                  value={sugDetails}
                  onChange={(e) => setSugDetails(e.target.value)}
                  placeholder="اشرح فكرتك بوضوح..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/55 border border-slate-700 text-xs text-white"
                />
                {sugStatusMsg && (
                  <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-[11px] text-emerald-200">
                    {sugStatusMsg}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={sugSubmitting}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sugSubmitting ? 'جارٍ الإرسال...' : 'إرسال الاقتراح'}
                </button>
              </form>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">اقتراحاتي والدردشة ({sugItems.length})</span>
                  <button
                    type="button"
                    onClick={() => void loadSuggestions(false)}
                    className="text-sky-400 font-bold text-[11px]"
                  >
                    تحديث
                  </button>
                </div>

                {sugLoading ? (
                  <div className="text-center text-xs text-slate-400 py-4">جارٍ التحميل...</div>
                ) : sugItems.length === 0 ? (
                  <div className="text-center text-xs text-slate-400 py-4 bg-black/40 rounded-xl">
                    لا توجد اقتراحات مرسلة بعد.
                  </div>
                ) : (
                  sugItems.map((item) => {
                    const msgs = item.messages ?? [];
                    const draft = sugChatDrafts[item.id] ?? '';
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-2xl bg-black/55 border border-white/10 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-extrabold text-white">{item.title}</div>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-amber-300 shrink-0 flex items-center gap-1">
                            {item.status === 'implemented' ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                نُفذت
                              </>
                            ) : item.status === 'in_progress' ? (
                              <>
                                <Hammer className="w-3 h-3 text-sky-400" />
                                قيد الإنشاء
                              </>
                            ) : item.status === 'rejected' ? (
                              <>
                                <XCircle className="w-3 h-3 text-rose-400" />
                                مرفوضة
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3 text-amber-400" />
                                مراجعة
                              </>
                            )}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300">{item.details}</p>

                        {msgs.length > 0 && (
                          <div className="space-y-1 max-h-36 overflow-y-auto p-2 rounded-xl bg-black/50 border border-white/10">
                            {msgs.map((msg) => (
                              <div
                                key={msg.id}
                                className={`p-1.5 rounded-lg text-[11px] ${
                                  msg.senderRole === 'admin'
                                    ? 'bg-amber-500/15 text-amber-100'
                                    : 'bg-emerald-600/20 text-emerald-100 text-left'
                                }`}
                              >
                                <strong>{msg.senderRole === 'admin' ? 'إدارة اللعبة: ' : 'أنت: '}</strong>
                                {msg.text}
                              </div>
                            ))}
                          </div>
                        )}

                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!draft.trim()) return;
                            setSugSendingId(item.id);
                            try {
                              const updated = await sendSuggestionMessageApi(
                                token,
                                item.id,
                                draft.trim()
                              );
                              setSugItems((prev) =>
                                prev.map((it) => (it.id === item.id ? updated : it))
                              );
                              setSugChatDrafts((prev) => ({ ...prev, [item.id]: '' }));
                            } finally {
                              setSugSendingId(null);
                            }
                          }}
                          className="flex gap-1.5"
                        >
                          <input
                            type="text"
                            value={draft}
                            onChange={(e) =>
                              setSugChatDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder="رد في المحادثة..."
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-slate-700 text-[11px] text-white"
                          />
                          <button
                            type="submit"
                            disabled={sugSendingId === item.id || !draft.trim()}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold disabled:opacity-45"
                          >
                            إرسال
                          </button>
                        </form>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* 12. BANK / WALLET */}
          {!callSession && route === 'bank' && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-black/55 border border-emerald-500/35">
                <div className="text-xs text-slate-400">الرصيد البنكي المتاح</div>
                <div className="text-2xl font-extrabold font-mono-num text-emerald-400 mt-1">
                  ${career.bankBalance.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-black/55 border border-white/10 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">القيمة السوقية للاعب</span>
                  <span className="font-mono-num font-bold text-amber-300">
                    ${mv.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">راتبك مع {club.shortName}</span>
                  <span className="font-mono-num text-white">
                    ${career.contract.weeklySalary.toLocaleString()}/أسبوع
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">عوائد الرعاية والعقارات والمشاريع</span>
                  <span className="font-mono-num text-emerald-400">
                    +${passive.toLocaleString()}/أسبوع
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">مكافأة الهدف الواحد</span>
                  <span className="font-mono-num text-amber-400">
                    ${career.contract.goalBonus.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Alarms */}
              <div className="p-3.5 rounded-2xl bg-black/55 border border-amber-500/35 space-y-2 text-xs">
                <div className="font-extrabold text-amber-300">⏰ منبهات الجوال (تمنع التأخر عن المباراة)</div>
                {(phoneState.alarms ?? [
                  { id: 'al1', time: '06:30', label: 'منبه التمرين والمباراة المبكر', enabled: true },
                  { id: 'al2', time: '08:00', label: 'منبه الصباح', enabled: false },
                ]).map((al) => (
                  <div key={al.id} className="flex items-center justify-between p-2 rounded-xl bg-slate-900/70">
                    <div>
                      <div className="font-bold text-white">{al.time} — {al.label}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePhoneState((ps) => {
                          const base = ps.alarms ?? [
                            { id: 'al1', time: '06:30', label: 'منبه التمرين والمباراة المبكر', enabled: true },
                            { id: 'al2', time: '08:00', label: 'منبه الصباح', enabled: false },
                          ];
                          return {
                            ...ps,
                            alarms: base.map((item) =>
                              item.id === al.id ? { ...item, enabled: !item.enabled } : item
                            ),
                          };
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg font-bold ${
                        al.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {al.enabled ? 'مفعّل ✓' : 'معطّل'}
                    </button>
                  </div>
                ))}
              </div>

              {/* Subscriptions */}
              {onUpdateCareer && (
                <div className="p-3.5 rounded-2xl bg-black/55 border border-sky-500/35 space-y-2 text-xs">
                  <div className="font-extrabold text-sky-300">📺 الاشتراكات الرقمية</div>
                  {[
                    { key: 'beinSports' as const, label: 'beIN SPORTS (مباريات وبث مباشر)', cost: 250 },
                    { key: 'netflix' as const, label: 'Netflix (أفلام ومسلسلات على TV)', cost: 180 },
                    { key: 'youtubePremium' as const, label: 'YouTube Premium (بدون إعلانات)', cost: 120 },
                  ].map((sub) => {
                    const active = Boolean(career.subscriptions?.[sub.key]);
                    return (
                      <div key={sub.key} className="flex items-center justify-between p-2 rounded-xl bg-slate-900/70">
                        <div>
                          <div className="font-bold text-white">{sub.label}</div>
                          <div className="text-[10px] text-amber-400">${sub.cost}/أسبوع</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUpdateCareer?.((prev) => toggleSubscription(prev, sub.key, sub.cost))}
                          className={`px-2.5 py-1 rounded-lg font-bold ${
                            active ? 'bg-emerald-600 text-white' : 'bg-sky-600 text-white'
                          }`}
                        >
                          {active ? 'مشترك ✓' : 'اشتراك'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bills */}
              {onUpdateCareer && (
                <div className="p-3.5 rounded-2xl bg-black/55 border border-rose-500/35 space-y-2 text-xs">
                  <div className="font-extrabold text-rose-300">🧾 الفواتير المستحقة</div>
                  {(career.pendingBills ?? []).filter((b) => !b.paid).length === 0 ? (
                    <div className="text-slate-400">لا توجد فواتير غير مدفوعة حالياً ✓</div>
                  ) : (
                    (career.pendingBills ?? [])
                      .filter((b) => !b.paid)
                      .map((bill) => (
                        <div key={bill.id} className="flex items-center justify-between p-2 rounded-xl bg-slate-900/70">
                          <div>
                            <div className="font-bold text-white">{bill.title}</div>
                            <div className="text-[10px] text-rose-300">${bill.amount.toLocaleString()}</div>
                          </div>
                          <button
                            type="button"
                            disabled={career.bankBalance < bill.amount}
                            onClick={() => onUpdateCareer?.((prev) => payBill(prev, bill.id))}
                            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 text-white font-bold"
                          >
                            دفع
                          </button>
                        </div>
                      ))
                  )}
                </div>
              )}

              {/* PC / Laptop Business Organizer */}
              <div className="p-3.5 rounded-2xl bg-black/55 border border-purple-500/35 space-y-1.5 text-xs">
                <div className="font-extrabold text-purple-300">💻 منظم الأعمال (PC / لابتوب)</div>
                {(career.electronicsOwned ?? []).some((e) => e === 'gaming_pc' || e === 'laptop') ? (
                  <div className="space-y-1 text-[11px] text-slate-200">
                    <div>صافي الدخل الأسبوعي العام: <strong className="text-emerald-400">+${getTotalWeeklyIncomeBreakdown(career).total.toLocaleString()}</strong></div>
                    <div>الأندية المملوكة: <strong className="text-amber-300">{career.ownedClubs?.length ?? (career.clubOwnership ? 1 : 0)}</strong> · الشركات المستثمر فيها: <strong className="text-sky-300">{career.companyInvestments?.length ?? 0}</strong></div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    اشترِ PC أو لابتوب من متجر الإلكترونيات في الساحة لتفعيل منظم الأعمال الكامل!
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Home Gesture Bar */}
        <div className="px-6 py-2 bg-black/40 backdrop-blur-md border-t border-white/10 flex items-center justify-around shrink-0">
          <button
            type="button"
            onClick={() => {
              setPlayingGmProject(null);
              setActiveVideoId(null);
              setRoute('home');
            }}
            className="p-1.5 rounded-full text-slate-300 hover:text-white"
            aria-label="الشاشة الرئيسية"
          >
            <Home className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setRoute('home')}
            className="w-28 h-1 rounded-full bg-white/60 hover:bg-white transition"
            aria-label="شريط النظام"
          />
          <button
            type="button"
            onClick={() => setRoute('store')}
            className="p-1.5 rounded-full text-slate-300 hover:text-white"
            aria-label="المتجر"
          >
            <Store className="w-4 h-4" />
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
