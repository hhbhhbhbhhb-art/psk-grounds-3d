import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, Phone, PhoneOff, X } from 'lucide-react';
import AccountCareersView from './components/AccountCareersView';
import AdminDashboardView from './components/AdminDashboardView';
import CareerHubView from './components/CareerHubView';
import CeremonyAndPressModal from './components/CeremonyAndPressModal';
import CreatePlayerView from './components/CreatePlayerView';
import { DevicePickerModal } from './components/DeviceControlSelector';
import NegotiationView from './components/NegotiationView';
import OnlineCareerView from './components/OnlineCareerView';
import PhoneModal, { PhoneScreenRoute } from './components/PhoneModal';
import SeasonAwardsModal from './components/SeasonAwardsModal';
import House3D, { HouseVisitorConfig } from './components/three/House3D';
import Grounds3D from './components/three/Grounds3D';
import Match3D from './components/three/Match3D';
import TrainingDrill3D from './components/three/TrainingDrill3D';
import Unveiling3D from './components/three/Unveiling3D';
import { LAND_BUILD_OPTIONS } from './data/clubs';
import { AdminForceMatchPayload, usePhoneSocket } from './hooks/usePhoneSocket';
import {
  clearAuthSession,
  createCareerApi,
  deleteCareerApi,
  fetchMeApi,
  fetchParentHouseApi,
  getActiveCareer,
  getCachedOnlineAccount,
  getLegacyLocalCareers,
  getOrCreateOfflineSoloAccount,
  isOfflineToken,
  loadAuthSession,
  loginAccountApi,
  MAX_CAREERS_PER_ACCOUNT,
  registerAccountApi,
  restoreAccountCareersApi,
  saveAuthSession,
  saveLocalAccountSnapshot,
  selectCareerApi,
  selectLocalCareer,
  setUnauthorizedHandler,
  updateCareerApi,
} from './engine/accountStorage';
import {
  applyTrainingResult,
  buyFootballClub,
  collectSecretReward,
  completeDailyCityMission,
  completeMatchAndAdvanceWeek,
  confirmNewChildName,
  createInitialSchedule,
  createLeagueStandings,
  createNewCareer,
  createTransferPressEvent,
  DEFAULT_INSTALLED_APPS,
  generateRivalsForClub,
  getClubById,
  getCurrentFixture,
  getNationalMatchInfo,
  getWeeklyPassiveIncome,
  marrySpouse,
  mentorYouthChild,
  normalizeCareerState,
  performFamilyActivity,
  requestNewChildPrompt,
  resolveBusinessEvent,
  resolveCeremonyOrPressAnswer,
  resolveSocialDilemma,
  respondToRivalQuote,
  restAtHomeBed,
  signSonToOwnedClub,
  skipMatchWeek,
  toggleOwnedClubStarter,
  updateCarCustomization,
  updateCarVitals,
} from './engine/careerLogic';
import { hasChosenDeviceBefore, markDeviceChosen } from './engine/deviceControl';
import {
  CareerState,
  Difficulty,
  GameScreen,
  PlayerProfile,
  TrainingDrillType,
  UserAccount,
  WeatherCondition,
} from './types/career';
import { soundFX } from './utils/audio';

interface AdminSession {
  token: string;
  name: string;
  email: string;
}

function getInitialRestoredSession(): {
  token: string | null;
  account: UserAccount | null;
  adminSession: AdminSession | null;
  screen: GameScreen;
} {
  const saved = loadAuthSession();
  if (!saved) {
    return { token: null, account: null, adminSession: null, screen: 'auth' };
  }
  const tok = saved.token;
  let acc: UserAccount | null = null;
  if (tok) {
    acc = isOfflineToken(tok) ? getOrCreateOfflineSoloAccount() : getCachedOnlineAccount();
  }
  if (!acc && !saved.adminSession) {
    return { token: null, account: null, adminSession: null, screen: 'auth' };
  }
  const nextScreen: GameScreen = acc
    ? acc.activeCareerId
      ? 'hub'
      : 'careers'
    : saved.adminSession
      ? 'admin'
      : 'auth';
  return {
    token: tok,
    account: acc,
    adminSession: saved.adminSession,
    screen: nextScreen,
  };
}

export default function App() {
  const initialSession = useMemo(() => getInitialRestoredSession(), []);
  const [token, setToken] = useState<string | null>(initialSession.token);
  const [currentAccount, setCurrentAccount] = useState<UserAccount | null>(initialSession.account);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(initialSession.adminSession);
  const [screen, setScreen] = useState<GameScreen>(initialSession.screen);

  const [limitWarning, setLimitWarning] = useState(false);
  const [activeDrill, setActiveDrill] = useState<TrainingDrillType>('shooting');
  const [activeOfferId, setActiveOfferId] = useState<string | null>(null);
  const [isNationalMatch, setIsNationalMatch] = useState(false);
  const [isManagerMatch, setIsManagerMatch] = useState(false);
  const [isFamilyMatch, setIsFamilyMatch] = useState(false);
  const [forcedAdminMatch, setForcedAdminMatch] = useState<AdminForceMatchPayload | null>(null);
  const [adoptedParentHouse, setAdoptedParentHouse] = useState<HouseVisitorConfig | null>(null);
  const [liveVisitHouse, setLiveVisitHouse] = useState<HouseVisitorConfig | null>(null);
  const [realHouseInvite, setRealHouseInvite] = useState<HouseVisitorConfig | null>(null);
  const appHouseWsRef = useRef<WebSocket | null>(null);
  const [challengeRoomCode, setChallengeRoomCode] = useState<string | null>(null);
  const [matchWeather, setMatchWeather] = useState<WeatherCondition>('clear');
  const [ceremonyModalOpen, setCeremonyModalOpen] = useState(false);
  const [seasonAwardsOpen, setSeasonAwardsOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneInitialRoute, setPhoneInitialRoute] = useState<PhoneScreenRoute>('lock');
  const [muted, setMuted] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number>(Date.now());
  const [showInitialDevicePicker, setShowInitialDevicePicker] = useState(
    () => !hasChosenDeviceBefore()
  );

  const legacyLocalCareers = useMemo(() => getLegacyLocalCareers(), []);

  useEffect(() => {
    if (!token || isOfflineToken(token)) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    appHouseWsRef.current = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type?: string; host?: HouseVisitorConfig };
        if (msg.type === 'house:invite_incoming' && msg.host) {
          setRealHouseInvite(msg.host);
          soundFX.playChime();
        }
      } catch {
        // ignore
      }
    };
    return () => {
      appHouseWsRef.current = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
    };
  }, [token]);
  const rawCareer = getActiveCareer(currentAccount);
  const career = useMemo(() => (rawCareer ? normalizeCareerState(rawCareer) : null), [rawCareer]);

  const currentAccountRef = useRef<UserAccount | null>(null);
  currentAccountRef.current = currentAccount;
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      clearAuthSession();
      setToken(null);
      setCurrentAccount(null);
      currentAccountRef.current = null;
      tokenRef.current = null;
      setAdminSession(null);
      setActiveOfferId(null);
      setPhoneOpen(false);
      setSessionNotice(msg);
      setScreen('auth');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Refresh saved account session from server on startup without forcing logout on transient errors
  useEffect(() => {
    if (!initialSession.token || isOfflineToken(initialSession.token)) return;
    const tok = initialSession.token;
    const cached = initialSession.account;
    let active = true;
    fetchMeApi(tok)
      .then(async (res) => {
        if (!active) return;
        const serverAcc = res.account;
        if (
          cached &&
          cached.careers.length > 0 &&
          (!serverAcc || serverAcc.careers.length < cached.careers.length)
        ) {
          try {
            const restored = await restoreAccountCareersApi(tok, cached);
            if (!active) return;
            saveLocalAccountSnapshot(restored);
            currentAccountRef.current = restored;
            setCurrentAccount(restored);
            return;
          } catch {
            // keep cached
          }
        }
        if (serverAcc) {
          saveLocalAccountSnapshot(serverAcc);
          currentAccountRef.current = serverAcc;
          setCurrentAccount(serverAcc);
        }
      })
      .catch(async () => {
        if (!active || !cached || cached.careers.length === 0) return;
        try {
          const restored = await restoreAccountCareersApi(tok, cached);
          if (!active) return;
          saveLocalAccountSnapshot(restored);
          currentAccountRef.current = restored;
          setCurrentAccount(restored);
        } catch {
          // Keep cached session if offline or transient error
        }
      });
    return () => {
      active = false;
    };
  }, [initialSession.token, initialSession.account]);

  const setCareer = (
    updater: CareerState | null | ((prev: CareerState | null) => CareerState | null)
  ) => {
    const acc = currentAccountRef.current;
    const tok = tokenRef.current;
    if (!acc) return;
    const prevRaw = getActiveCareer(acc);
    const prevCareer = prevRaw ? normalizeCareerState(prevRaw) : null;
    const nextCareer = typeof updater === 'function' ? updater(prevCareer) : updater;
    if (!nextCareer) return;

    const updatedAccount: UserAccount = {
      ...acc,
      activeCareerId: nextCareer.id,
      careers: acc.careers.map((c) => (c.id === nextCareer.id ? nextCareer : c)),
    };
    currentAccountRef.current = updatedAccount;
    setCurrentAccount(updatedAccount);
    saveLocalAccountSnapshot(updatedAccount);
    setLastSavedAt(Date.now());

    if (tok) {
      saveChainRef.current = saveChainRef.current
        .then(async () => {
          await updateCareerApi(tok, nextCareer);
        })
        .catch(() => {
          // Transient sync errors do not freeze client gameplay
        });
    }
  };

  const handleToggleMute = () => {
    soundFX.muted = !muted;
    setMuted(!muted);
  };

  const openPhoneAt = (route: PhoneScreenRoute = 'lock') => {
    setPhoneInitialRoute(route);
    setPhoneOpen(true);
  };

  const phoneSocket = usePhoneSocket({
    token,
    career,
    onLogCallHistory: (entry) => {
      setCareer((prev) => {
        if (!prev) return prev;
        const prevPs = prev.phoneState ?? {
          installedApps: [...DEFAULT_INSTALLED_APPS],
          wallpaper: 'emerald' as const,
          instagramLikes: {},
          instagramComments: {},
          watchedVideoIds: [],
          gameMakerProjects: [],
          miniGameHighScore: 0,
          whatsappReplies: {},
          contacts: [],
          callHistory: [],
        };
        return {
          ...prev,
          phoneState: {
            ...prevPs,
            callHistory: [entry, ...(prevPs.callHistory ?? [])].slice(0, 30),
          },
        };
      });
    },
    onAdminForceMatch: (payload) => {
      setForcedAdminMatch(payload);
      setIsNationalMatch(false);
      setIsManagerMatch(false);
      setIsFamilyMatch(false);
      setPhoneOpen(false);
      setScreen('match3d');
    },
    onAdminForceOnlineRoom: (payload) => {
      setForcedAdminMatch(null);
      setPhoneOpen(false);
      setChallengeRoomCode(payload.roomCode);
      setScreen('online');
    },
    onAdminAdopted: (payload) => {
      setCareer((prev) =>
        prev
          ? {
              ...prev,
              adoptedByAdmin: {
                parentAccountId: payload.parentAccountId,
                parentCareerId: payload.parentCareerId,
                parentName: payload.parentName,
                adoptedAt: new Date().toISOString(),
              },
            }
          : prev
      );
    },
  });

  useEffect(() => {
    const parentId = career?.adoptedByAdmin?.parentAccountId;
    if (!parentId || !token) {
      setAdoptedParentHouse(null);
      return;
    }
    let active = true;
    fetchParentHouseApi(token, parentId)
      .then((h) => {
        if (!active) return;
        setAdoptedParentHouse({
          ownerAccountId: h.ownerAccountId,
          ownerName: h.ownerName,
          clubId: h.clubId,
          jerseyNumber: h.jerseyNumber,
          houseTier: h.houseTier,
          houseName: h.houseName,
          trophiesCount: h.trophiesCount,
        });
      })
      .catch(() => {
        // ignore transient fetch failure
      });
    return () => {
      active = false;
    };
  }, [career?.adoptedByAdmin?.parentAccountId, token]);

  const handleStartCareer = async (
    profile: PlayerProfile,
    difficulty: Difficulty,
    startingClubId: string
  ) => {
    if (!currentAccountRef.current || !tokenRef.current) {
      setScreen('auth');
      return;
    }
    if (currentAccountRef.current.careers.length >= MAX_CAREERS_PER_ACCOUNT) {
      setLimitWarning(true);
      setScreen('careers');
      return;
    }
    const newState = createNewCareer(profile, difficulty, startingClubId);
    try {
      const updatedAccount = await createCareerApi(tokenRef.current, newState);
      currentAccountRef.current = updatedAccount;
      setCurrentAccount(updatedAccount);
      setLimitWarning(false);
      setScreen('hub');
    } catch {
      setLimitWarning(true);
      setScreen('careers');
    }
  };

  const handleLogout = () => {
    clearAuthSession();
    setToken(null);
    setCurrentAccount(null);
    currentAccountRef.current = null;
    tokenRef.current = null;
    setAdminSession(null);
    setLimitWarning(false);
    setActiveOfferId(null);
    setPhoneOpen(false);
    setScreen('auth');
  };

  const renderMainScreen = () => {
    // --- ADMIN CONTROL PANEL ---
    if (screen === 'admin' && adminSession) {
      return (
        <AdminDashboardView
          token={adminSession.token}
          adminInfo={{ name: adminSession.name, email: adminSession.email }}
          onLogout={handleLogout}
          onBackToGame={() => setScreen(career ? 'hub' : 'careers')}
          onAdminAccountUpdated={(updatedAcc) => {
            saveLocalAccountSnapshot(updatedAcc);
            currentAccountRef.current = updatedAcc;
            setCurrentAccount(updatedAcc);
          }}
          onEnterPlayerCareer={(userToken, targetAccount, careerId, joinRoomCode, openGrounds) => {
            saveLocalAccountSnapshot(targetAccount);
            tokenRef.current = userToken;
            currentAccountRef.current = targetAccount;
            setToken(userToken);
            setCurrentAccount(targetAccount);
            const targetCareer =
              (careerId ? targetAccount.careers.find((c) => c.id === careerId) : null) ??
              targetAccount.careers[0] ??
              null;
            if (targetCareer) {
              setCareer(targetCareer);
              if (openGrounds) {
                setScreen('grounds3d');
              } else if (joinRoomCode) {
                setChallengeRoomCode(joinRoomCode);
                setScreen('online');
              } else {
                setScreen('hub');
              }
            } else {
              setCareer(null);
              setScreen('careers');
            }
          }}
        />
      );
    }

    // --- ONLINE CO-OP CAREER ROOM & 3D MATCH ---
    if (screen === 'online' && currentAccount && token) {
      return (
        <OnlineCareerView
          token={token}
          account={currentAccount}
          initialRoomCode={challengeRoomCode}
          onBack={() => {
            setChallengeRoomCode(null);
            setScreen(career ? 'hub' : 'careers');
          }}
        />
      );
    }

    // --- AUTH OR 5-SLOT CAREERS VIEW ---
    if (screen === 'auth' || screen === 'careers' || !currentAccount || !token) {
      return (
        <>
          {showInitialDevicePicker && (
            <DevicePickerModal
              onSelect={(mode) => {
                markDeviceChosen(mode);
                setShowInitialDevicePicker(false);
              }}
            />
          )}
          <AccountCareersView
            token={token}
            currentAccount={screen === 'auth' ? null : currentAccount}
            limitWarning={limitWarning}
            sessionNotice={sessionNotice}
            legacyLocalCareers={legacyLocalCareers}
            onRegister={async (name, email, password) => {
              try {
                setSessionNotice(null);
                const res = await registerAccountApi(name, email, password);
                if (res.role === 'admin' && res.admin) {
                  const nextAdmin = {
                    token: res.token,
                    name: res.admin.name,
                    email: res.admin.email,
                  };
                  setAdminSession(nextAdmin);
                  if (res.account) {
                    const uTok = res.userToken ?? res.token;
                    saveAuthSession({ token: uTok, adminSession: nextAdmin });
                    saveLocalAccountSnapshot(res.account);
                    tokenRef.current = uTok;
                    currentAccountRef.current = res.account;
                    setToken(uTok);
                    setCurrentAccount(res.account);
                    setLimitWarning(false);
                    setScreen('careers');
                  } else {
                    saveAuthSession({ token: null, adminSession: nextAdmin });
                    setToken(null);
                    setCurrentAccount(null);
                    setLimitWarning(false);
                    setScreen('admin');
                  }
                  return null;
                }
                if (res.account) {
                  saveAuthSession({ token: res.token, adminSession: null });
                  saveLocalAccountSnapshot(res.account);
                  setToken(res.token);
                  setCurrentAccount(res.account);
                  setAdminSession(null);
                  setLimitWarning(false);
                  setScreen('careers');
                  return null;
                }
                return 'تعذر إنشاء الحساب.';
              } catch (err) {
                return err instanceof Error ? err.message : 'تعذر إنشاء الحساب.';
              }
            }}
            onLogin={async (name, email, password) => {
              try {
                setSessionNotice(null);
                const res = await loginAccountApi(name, email, password);
                if (res.role === 'admin' && res.admin) {
                  const nextAdmin = {
                    token: res.token,
                    name: res.admin.name,
                    email: res.admin.email,
                  };
                  setAdminSession(nextAdmin);
                  if (res.account) {
                    const uTok = res.userToken ?? res.token;
                    saveAuthSession({ token: uTok, adminSession: nextAdmin });
                    saveLocalAccountSnapshot(res.account);
                    tokenRef.current = uTok;
                    currentAccountRef.current = res.account;
                    setToken(uTok);
                    setCurrentAccount(res.account);
                    setLimitWarning(false);
                    setScreen('careers');
                  } else {
                    saveAuthSession({ token: null, adminSession: nextAdmin });
                    setToken(null);
                    setCurrentAccount(null);
                    setLimitWarning(false);
                    setScreen('admin');
                  }
                  return null;
                }
                if (res.account) {
                  saveAuthSession({ token: res.token, adminSession: null });
                  saveLocalAccountSnapshot(res.account);
                  setToken(res.token);
                  setCurrentAccount(res.account);
                  setAdminSession(null);
                  setLimitWarning(false);
                  setScreen('careers');
                  return null;
                }
                return 'بيانات الدخول غير صحيحة.';
              } catch (err) {
                return err instanceof Error ? err.message : 'بيانات الدخول غير صحيحة.';
              }
            }}
            onLogout={handleLogout}
            isAdmin={Boolean(adminSession)}
            onOpenAdminPanel={() => setScreen('admin')}
            onSelectCareer={async (careerId) => {
              if (!tokenRef.current || !currentAccountRef.current) return;
              try {
                const updatedAccount = await selectCareerApi(tokenRef.current, careerId);
                currentAccountRef.current = updatedAccount;
                setCurrentAccount(updatedAccount);
                setLimitWarning(false);
                setScreen('hub');
              } catch {
                const updatedAccount = selectLocalCareer(currentAccountRef.current, careerId);
                currentAccountRef.current = updatedAccount;
                setCurrentAccount(updatedAccount);
                setScreen('hub');
              }
            }}
            onDeleteCareer={async (careerId) => {
              if (!tokenRef.current || !currentAccountRef.current) return;
              try {
                const updatedAccount = await deleteCareerApi(tokenRef.current, careerId);
                currentAccountRef.current = updatedAccount;
                setCurrentAccount(updatedAccount);
                setLimitWarning(false);
              } catch {
                // ignore transient delete error
              }
            }}
            onImportLegacyCareer={async (legacyCareer) => {
              if (!tokenRef.current || !currentAccountRef.current) {
                return 'يجب تسجيل الدخول أولاً.';
              }
              try {
                const updatedAccount = await createCareerApi(
                  tokenRef.current,
                  normalizeCareerState(legacyCareer)
                );
                currentAccountRef.current = updatedAccount;
                setCurrentAccount(updatedAccount);
                setLimitWarning(false);
                return null;
              } catch (err) {
                return err instanceof Error ? err.message : 'تعذر استيراد المسيرة.';
              }
            }}
            onCreateNewCareer={() => {
              if (!currentAccount) return;
              if (currentAccount.careers.length >= MAX_CAREERS_PER_ACCOUNT) {
                setLimitWarning(true);
                return;
              }
              setLimitWarning(false);
              setScreen('create');
            }}
            onOpenOnlineCareer={() => {
              if (!tokenRef.current) return;
              setLimitWarning(false);
              setScreen('online');
            }}
          />
        </>
      );
    }

    if (screen === 'create' || !career) {
      return (
        <CreatePlayerView
          onStartCareer={handleStartCareer}
          accountName={currentAccount.displayName}
          savedCount={currentAccount.careers.length}
          maxCareers={MAX_CAREERS_PER_ACCOUNT}
          onBackToCareers={() => {
            setLimitWarning(false);
            setScreen('careers');
          }}
        />
      );
    }

    const currentFixture = getCurrentFixture(career);
    const clubOpponent = getClubById(currentFixture.opponentId);

    if (screen === 'training3d') {
      return (
        <TrainingDrill3D
          career={career}
          drill={activeDrill}
          onCancel={() => setScreen('hub')}
          onFinish={(scorePct) => {
            setCareer((prev) => (prev ? applyTrainingResult(prev, activeDrill, scorePct) : prev));
            setScreen('hub');
          }}
        />
      );
    }

    if (screen === 'match3d') {
      const natInfo = getNationalMatchInfo(career);
      const makeClubFallback = (id: string, name: string): ReturnType<typeof getClubById> => {
        const found = getClubById(id);
        if (found.id === id) return found;
        return {
          ...found,
          id,
          name,
          shortName: name.slice(0, 3),
          primaryColor: '#d4af37',
          secondaryColor: '#111827',
        };
      };
      const playerIsAwayInForced =
        !!forcedAdminMatch &&
        (career.contract.clubId === forcedAdminMatch.awayClubId ||
          (career.specialClubs ?? []).some((sc) => sc.id === forcedAdminMatch.awayClubId));
      const forcedHome = forcedAdminMatch
        ? makeClubFallback(
            playerIsAwayInForced ? forcedAdminMatch.awayClubId : forcedAdminMatch.homeClubId,
            playerIsAwayInForced ? forcedAdminMatch.awayClubName : forcedAdminMatch.homeClubName
          )
        : undefined;
      const forcedOpp = forcedAdminMatch
        ? makeClubFallback(
            playerIsAwayInForced ? forcedAdminMatch.homeClubId : forcedAdminMatch.awayClubId,
            playerIsAwayInForced ? forcedAdminMatch.homeClubName : forcedAdminMatch.awayClubName
          )
        : undefined;
      const matchOpponent = forcedOpp ?? (isNationalMatch ? natInfo.awayTeam : clubOpponent);
      const matchHome = forcedHome ?? (isNationalMatch
        ? natInfo.homeTeam
        : (isManagerMatch || isFamilyMatch) && career.clubOwnership
          ? getClubById(career.clubOwnership.clubId)
          : isManagerMatch && career.managerState
            ? getClubById(career.managerState.clubId)
            : undefined);
      const isKnockout = forcedAdminMatch
        ? true
        : isNationalMatch
          ? natInfo.stage === 'quarter' || natInfo.stage === 'semi' || natInfo.stage === 'final'
          : currentFixture.isKnockout;
      const rivalForMatch =
        !forcedAdminMatch && !isNationalMatch && !isFamilyMatch
          ? (career.rivals ?? []).find((r) => r.clubId === matchOpponent.id) ?? null
          : null;

      return (
        <Match3D
          key={forcedAdminMatch ? `admin_${forcedAdminMatch.match.id}` : 'career_match'}
          career={career}
          opponent={matchOpponent}
          homeTeamOverride={matchHome}
          competitionLabel={
            forcedAdminMatch
              ? `⚡ مباراة رسمية من الإدارة (${forcedAdminMatch.homeClubName} × ${forcedAdminMatch.awayClubName})`
              : isFamilyMatch
                ? 'مباراة العائلة والأبناء الودية ⚽'
                : isNationalMatch
                  ? natInfo.stageLabel
                  : currentFixture.competitionLabel
          }
          isNationalTeam={isNationalMatch && !forcedAdminMatch}
          isManagerMode={isManagerMatch && !forcedAdminMatch}
          isFamilyMatch={isFamilyMatch && !forcedAdminMatch}
          kidsTeammates={career.family.children}
          weather={matchWeather}
          isKnockout={isKnockout}
          rival={rivalForMatch}
          onMatchComplete={(res) => {
            if (forcedAdminMatch) {
              setForcedAdminMatch(null);
              soundFX.playChime();
              setCareer((prev) =>
                prev
                  ? {
                      ...prev,
                      bankBalance: prev.bankBalance + 15000 + res.playerGoals * 2500,
                      fame: Math.min(100, prev.fame + 3),
                    }
                  : prev
              );
              setScreen('hub');
              return;
            }
            if (isFamilyMatch) {
              setIsFamilyMatch(false);
              soundFX.playChime();
              setCareer((prev) => (prev ? performFamilyActivity(prev, 'sports_train') : prev));
              setScreen('hub');
              return;
            }
            let triggeredAwards = false;
            let triggeredCeremonyOrPress = false;
            setCareer((prev) => {
              if (!prev) return prev;
              if (isManagerMatch && (prev.managerState || prev.clubOwnership)) {
                const won = res.playerScore > res.opponentScore;
                const drawn = res.playerScore === res.opponentScore;
                const nextWeek = prev.week >= 14 ? 1 : prev.week + 1;
                const nextSeason = prev.week >= 14 ? prev.season + 1 : prev.season;
                const clubRev = prev.clubOwnership?.weeklyRevenue ?? 0;
                return {
                  ...prev,
                  season: nextSeason,
                  week: nextWeek,
                  bankBalance: prev.bankBalance + getWeeklyPassiveIncome(prev) + 25000 + clubRev,
                  managerState: prev.managerState
                    ? {
                        ...prev.managerState,
                        wins: prev.managerState.wins + (won ? 1 : 0),
                        draws: prev.managerState.draws + (drawn ? 1 : 0),
                        losses: prev.managerState.losses + (!won && !drawn ? 1 : 0),
                      }
                    : prev.managerState,
                  clubOwnership: prev.clubOwnership
                    ? {
                        ...prev.clubOwnership,
                        clubBudget: prev.clubOwnership.clubBudget + clubRev,
                        wins: prev.clubOwnership.wins + (won ? 1 : 0),
                        draws: prev.clubOwnership.draws + (drawn ? 1 : 0),
                        losses: prev.clubOwnership.losses + (!won && !drawn ? 1 : 0),
                      }
                    : prev.clubOwnership,
                };
              }
              const nextState = completeMatchAndAdvanceWeek(prev, {
                opponentId: matchOpponent.id,
                playerScore: res.playerScore,
                opponentScore: res.opponentScore,
                playerGoals: res.playerGoals,
                playerAssists: res.playerAssists,
                matchRating: res.matchRating,
                minutesPlayed: res.minutesPlayed,
                injuryWeeks: res.injuryWeeks,
                yellowCards: res.yellowCards,
                isNationalTeam: isNationalMatch,
                isWorldCup: isNationalMatch && natInfo.isWorldCup,
              });
              if (nextState.pendingSeasonAwards) {
                triggeredAwards = true;
              } else if (nextState.pendingBallonDor || nextState.pendingPressEvent) {
                triggeredCeremonyOrPress = true;
              }
              return nextState;
            });
            setScreen('hub');
            if (triggeredAwards) {
              setSeasonAwardsOpen(true);
            } else if (triggeredCeremonyOrPress) {
              setCeremonyModalOpen(true);
            }
          }}
        />
      );
    }

    if (screen === 'unveiling3d' && career.pendingUnveilingClubId) {
      return (
        <Unveiling3D
          career={career}
          clubId={career.pendingUnveilingClubId}
          onComplete={() => {
            const hasPendingPress = Boolean(career.pendingPressEvent);
            setCareer((prev) => (prev ? { ...prev, pendingUnveilingClubId: null } : prev));
            setScreen('hub');
            if (hasPendingPress) {
              setCeremonyModalOpen(true);
            }
          }}
        />
      );
    }

    if (screen === 'negotiation' && activeOfferId) {
      const offer = career.offers.find((o) => o.id === activeOfferId);
      if (offer) {
        return (
          <NegotiationView
            career={career}
            offer={offer}
            onWalkAway={(id) => {
              setCareer((prev) =>
                prev ? { ...prev, offers: prev.offers.filter((o) => o.id !== id) } : prev
              );
              setActiveOfferId(null);
              setScreen('hub');
            }}
            onAcceptContract={(signed) => {
              const newClub = getClubById(signed.clubId);
              const isSpecial = Boolean(offer.isSpecialClubOffer);
              const specialName = offer.clubName || newClub.name;
              setCareer((prev) => {
                if (!prev) return prev;
                if (isSpecial) {
                  const prevSpecials = prev.specialClubs ?? [];
                  const nextSpecials = prevSpecials.some((s) => s.id === offer.clubId)
                    ? prevSpecials
                    : [...prevSpecials, { id: offer.clubId, name: specialName }];
                  return {
                    ...prev,
                    bankBalance: prev.bankBalance + (signed.signingBonus ?? 0),
                    specialClubs: nextSpecials,
                    offers: prev.offers.filter((o) => o.id !== activeOfferId),
                    fame: Math.min(100, prev.fame + 10),
                    followers: prev.followers + 100000,
                    news: [
                      {
                        id: `tr_sp_${Date.now()}`,
                        outlet: 'شبكة أساطير PSK',
                        headline: `👑 انضمام ذهبي: ${prev.profile.fullName} ينضم إلى ${specialName} مع احتفاظه بناديه!`,
                        summary: `وقّع النجم ${prev.profile.fullName} عقداً خاصاً مع ${specialName} مع بقائه رسمياً في صفوف ناديه الحالي.`,
                        season: prev.season,
                        week: prev.week,
                        category: 'انتقالات' as const,
                      },
                      ...prev.news,
                    ].slice(0, 20),
                  };
                }
                const prevClubHistory = prev.careerClubIds ?? [prev.contract.clubId];
                const nextClubHistory = prevClubHistory.includes(signed.clubId)
                  ? prevClubHistory
                  : [...prevClubHistory, signed.clubId];
                const transferPress = createTransferPressEvent(prev, newClub);
                return {
                  ...prev,
                  bankBalance: prev.bankBalance + (signed.signingBonus ?? 0),
                  careerClubIds: nextClubHistory,
                  contract: {
                    clubId: signed.clubId,
                    weeklySalary: signed.weeklySalary,
                    goalBonus: signed.goalBonus,
                    yearsRemaining: signed.years,
                    jerseyNumber: signed.jerseyNumber,
                    squadRole: signed.role,
                  },
                  standings: createLeagueStandings(newClub.leagueId),
                  schedule: createInitialSchedule(signed.clubId, prev.season),
                  rivals: generateRivalsForClub(signed.clubId, prev.profile.primaryPosition, prev.ovr),
                  offers: prev.offers.filter((o) => o.id !== activeOfferId),
                  fame: Math.min(100, prev.fame + (signed.isMajorUnveiling ? 12 : 4)),
                  followers: prev.followers + (signed.isMajorUnveiling ? 120000 : 12000),
                  pendingUnveilingClubId: signed.isMajorUnveiling ? signed.clubId : null,
                  pendingPressEvent: transferPress,
                  news: [
                    {
                      id: `tr_${Date.now()}`,
                      outlet: 'شبكة الانتقالات العالمية',
                      headline: `رسمياً: ${prev.profile.fullName} يوقّع لصفوف ${newClub.name} بالقميص #${signed.jerseyNumber}`,
                      summary: `أتم ${newClub.name} التعاقد مع النجم ${prev.profile.fullName} بعقد يمتد لـ ${signed.years} سنوات وبراتب أسبوعي $${signed.weeklySalary.toLocaleString()}.`,
                      season: prev.season,
                      week: prev.week,
                      category: 'انتقالات' as const,
                    },
                    ...prev.news,
                  ].slice(0, 20),
                };
              });
              setActiveOfferId(null);
              if (signed.isMajorUnveiling) {
                setScreen('unveiling3d');
              } else {
                setScreen('hub');
                setCeremonyModalOpen(true);
              }
            }}
          />
        );
      }
    }

    return (
      <>
        {screen === 'house3d' ? (
          <House3D
            career={career}
            token={token}
            myAccountId={currentAccount.id}
            visitorConfig={liveVisitHouse ?? adoptedParentHouse}
            onUpdateCareer={(updater) => setCareer((prev) => (prev ? updater(prev) : prev))}
            onExit={() => {
              setLiveVisitHouse(null);
              setScreen('hub');
            }}
            onOpenPhone={() => openPhoneAt('lock')}
            onTrainSon={() => {
              setCareer((prev) => {
                if (!prev) return prev;
                const firstBoy = prev.family.children.find((c) => c.gender === 'boy') ?? prev.family.children[0];
                if (!firstBoy) return prev;
                return mentorYouthChild(prev, firstBoy.id, 'technique');
              });
              soundFX.playChime();
            }}
            onPlayerSleep={() => {
              soundFX.playChime();
              setCareer((prev) => (prev ? restAtHomeBed(prev) : prev));
            }}
            onPlayWithKidsPitch={() => {
              setIsNationalMatch(false);
              setIsManagerMatch(false);
              setIsFamilyMatch(true);
              setScreen('match3d');
            }}
            onFamilyActivity={(activity, childId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? performFamilyActivity(prev, activity, childId) : prev));
            }}
            onBilliardOrArcadeReward={(ovrDelta, moraleDelta) => {
              soundFX.playChime();
              setCareer((prev) => {
                if (!prev) return prev;
                const nextProg = prev.ovrProgress + ovrDelta;
                const levelUp = nextProg >= 100 && prev.ovr < 99 ? 1 : 0;
                return {
                  ...prev,
                  ovr: prev.ovr + levelUp,
                  ovrProgress: levelUp ? nextProg - 100 : nextProg,
                  dressingRoomMorale: Math.min(100, prev.dressingRoomMorale + moraleDelta),
                };
              });
            }}
          />
        ) : screen === 'grounds3d' ? (
          <Grounds3D
            career={career}
            token={token}
            onUpdateCareer={(updater) => setCareer((prev) => (prev ? updater(prev) : prev))}
            onExit={() => setScreen('hub')}
            onOpenPhone={() => openPhoneAt('lock')}
            onOpenOwnHouse={() => setScreen('house3d')}
            onBuyPhoneModel={(model, cost) => {
              if (!career || career.bankBalance < cost) return false;
              const fameBonus = model === 'gold' ? 12 : model === 'ultra' ? 6 : model === 'pro' ? 3 : 0;
              const tierUnlockedApps: Array<
                'dialer' | 'whatsapp' | 'bank' | 'google' | 'instagram' | 'youtube' | 'minigame' | 'gemini' | 'gamemaker' | 'suggestions'
              > =
                model === 'gold'
                  ? ['dialer', 'whatsapp', 'bank', 'google', 'instagram', 'youtube', 'minigame', 'gemini', 'gamemaker', 'suggestions']
                  : model === 'ultra'
                    ? ['dialer', 'whatsapp', 'bank', 'google', 'instagram', 'youtube', 'minigame', 'gemini', 'gamemaker']
                    : model === 'pro'
                      ? ['dialer', 'whatsapp', 'bank', 'google', 'instagram', 'youtube', 'minigame']
                      : ['dialer', 'whatsapp', 'bank', 'google'];
              setCareer((prev) => {
                if (!prev || prev.bankBalance < cost) return prev;
                const prevApps = prev.phoneState?.installedApps ?? ['dialer', 'whatsapp'];
                const mergedApps = Array.from(new Set([...prevApps, ...tierUnlockedApps]));
                return {
                  ...prev,
                  bankBalance: prev.bankBalance - cost,
                  fame: Math.min(100, prev.fame + fameBonus),
                  phoneState: {
                    ...(prev.phoneState ?? { installedApps: mergedApps }),
                    installedApps: mergedApps,
                    phoneModel: model,
                  },
                };
              });
              return true;
            }}
            onPlayerSleep={() => {
              soundFX.playChime();
              setCareer((prev) => (prev ? restAtHomeBed(prev) : prev));
            }}
            onPlayWithKidsPitch={() => {
              setIsNationalMatch(false);
              setIsManagerMatch(false);
              setIsFamilyMatch(true);
              setScreen('match3d');
            }}
            onCollectSecret={(secretId, rewardCash, rewardFame) => {
              setCareer((prev) =>
                prev ? collectSecretReward(prev, secretId, rewardCash, rewardFame, 4) : prev
              );
            }}
            onJoinChallengeRoom={(roomCode) => {
              setChallengeRoomCode(roomCode);
              setScreen('online');
            }}
            onFamilyActivity={(activity, childId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? performFamilyActivity(prev, activity, childId) : prev));
            }}
            onCompleteDailyMission={() => {
              soundFX.playChime();
              setCareer((prev) => (prev ? completeDailyCityMission(prev) : prev));
            }}
            onCustomizeCar={(carId, colorHex, accent) => {
              soundFX.playChime();
              setCareer((prev) =>
                prev ? updateCarCustomization(prev, carId, colorHex, accent) : prev
              );
            }}
            onUpdateCarVitals={(carId, fuel, condition) => {
              setCareer((prev) => (prev ? updateCarVitals(prev, carId, fuel, condition) : prev));
            }}
            onBuyCar={(carId) => {
              setCareer((prev) => {
                if (!prev) return prev;
                const car = prev.cars.find((c) => c.id === carId);
                if (!car || car.owned || prev.bankBalance < car.price) return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  bankBalance: prev.bankBalance - car.price,
                  fame: Math.min(100, prev.fame + car.prestigeGain),
                  cars: prev.cars.map((c) => (c.id === carId ? { ...c, owned: true } : c)),
                };
              });
            }}
            onCityPurchase={(upd) => {
              if (!career || career.bankBalance < upd.cost) return false;
              setCareer((prev) => {
                if (!prev || prev.bankBalance < upd.cost) return prev;
                const nextProg = prev.ovrProgress + (upd.ovrProgressDelta ?? 0);
                const levelUp = nextProg >= 100 && prev.ovr < 99 ? 1 : 0;
                return {
                  ...prev,
                  bankBalance: prev.bankBalance - upd.cost,
                  fitness: Math.min(100, prev.fitness + (upd.fitnessDelta ?? 0)),
                  readiness: Math.min(100, prev.readiness + (upd.readinessDelta ?? 0)),
                  dressingRoomMorale: Math.min(100, prev.dressingRoomMorale + (upd.moraleDelta ?? 0)),
                  fame: Math.min(100, prev.fame + (upd.fameDelta ?? 0)),
                  ovr: prev.ovr + levelUp,
                  ovrProgress: levelUp ? nextProg - 100 : nextProg,
                };
              });
              return true;
            }}
            onMiniPitchGoal={() => {
              setCareer((prev) => {
                if (!prev) return prev;
                const nextProg = prev.ovrProgress + 6;
                const levelUp = nextProg >= 100 && prev.ovr < 99 ? 1 : 0;
                return {
                  ...prev,
                  bankBalance: prev.bankBalance + 1500,
                  ovr: prev.ovr + levelUp,
                  ovrProgress: levelUp ? nextProg - 100 : nextProg,
                };
              });
            }}
          />
        ) : (
          <CareerHubView
            token={token}
            myAccountId={currentAccount.id}
            career={career}
            onUpdateCareer={(updater) => setCareer((prev) => (prev ? updater(prev) : prev))}
            muted={muted}
            lastSavedAt={lastSavedAt}
            accountName={currentAccount.displayName}
            savedCareersCount={currentAccount.careers.length}
            maxCareers={MAX_CAREERS_PER_ACCOUNT}
            nextWeather={matchWeather}
            onChangeWeather={setMatchWeather}
            onOpenCeremonyOrPress={() => setCeremonyModalOpen(true)}
            onOpenSeasonAwards={() => setSeasonAwardsOpen(true)}
            onOpenCareersManager={() => {
              setLimitWarning(false);
              setScreen('careers');
            }}
            onOpenOnlineCareer={() => {
              setScreen('online');
            }}
            onToggleMute={handleToggleMute}
            onStartTraining={(drill) => {
              setActiveDrill(drill);
              setScreen('training3d');
            }}
            onStartMatch={(nt = false, mgr = false) => {
              setIsNationalMatch(nt);
              setIsManagerMatch(mgr);
              setIsFamilyMatch(false);
              setScreen('match3d');
            }}
            onStartFamilyMatch={() => {
              setIsNationalMatch(false);
              setIsManagerMatch(false);
              setIsFamilyMatch(true);
              setScreen('match3d');
            }}
            onBuyClub={(clubId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? buyFootballClub(prev, clubId) : prev));
            }}
            onSignSonToClub={(childId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? signSonToOwnedClub(prev, childId) : prev));
            }}
            onToggleOwnedClubStarter={(playerId) => {
              soundFX.playClick();
              setCareer((prev) => (prev ? toggleOwnedClubStarter(prev, playerId) : prev));
            }}
            onCompleteAdminMission={(missionId) => {
              setCareer((prev) => {
                if (!prev) return prev;
                const target = (prev.adminMissions ?? []).find((m) => m.id === missionId);
                if (!target || target.completed) return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  bankBalance: prev.bankBalance + target.rewardCash,
                  ovr: Math.min(99, prev.ovr + (target.rewardOvr ?? 0)),
                  fame: Math.min(100, prev.fame + (target.rewardFame ?? 0)),
                  adminMissions: (prev.adminMissions ?? []).map((m) =>
                    m.id === missionId ? { ...m, completed: true } : m
                  ),
                };
              });
            }}
            onSkipWeek={() => {
              soundFX.playChime();
              setCareer((prev) => (prev ? skipMatchWeek(prev) : prev));
            }}
            onMarrySpouse={(spouseName) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? marrySpouse(prev, spouseName) : prev));
            }}
            onRequestChild={(gender) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? requestNewChildPrompt(prev, gender) : prev));
            }}
            onConfirmChildName={(name) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? confirmNewChildName(prev, name) : prev));
            }}
            onFamilyActivity={(activity, childId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? performFamilyActivity(prev, activity, childId) : prev));
            }}
            onOpenHouse3D={() => setScreen('house3d')}
            onOpenGrounds3D={() => setScreen('grounds3d')}
            onOpenPhone={(route = 'lock') => openPhoneAt(route)}
            unreadDirectCount={phoneSocket.unreadDirectCount}
            onOpenOffer={(offerId) => {
              setActiveOfferId(offerId);
              setScreen('negotiation');
            }}
            onRenewContract={() => {
              const c = getClubById(career.contract.clubId);
              const renewOffer = {
                id: `renew_${Date.now()}`,
                clubId: c.id,
                weeklySalary: Math.round(career.contract.weeklySalary * 1.25),
                goalBonus: Math.round(career.contract.goalBonus * 1.2),
                years: 3,
                suggestedJersey: career.contract.jerseyNumber,
                role: career.contract.squadRole,
                expiresInWeeks: 2,
                isMajorUnveiling: false,
                reason: `مفاوضات تجديد عقدك وتحسين شروطك المالية مع ${c.name}.`,
              };
              setCareer((prev) =>
                prev ? { ...prev, offers: [renewOffer, ...prev.offers] } : prev
              );
              setActiveOfferId(renewOffer.id);
              setScreen('negotiation');
            }}
            onRespondRivalQuote={(rivalId, tone) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? respondToRivalQuote(prev, rivalId, tone) : prev));
            }}
            onResolveSocialDilemma={(choiceId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? resolveSocialDilemma(prev, choiceId) : prev));
            }}
            onResolveBusinessEvent={(optionId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? resolveBusinessEvent(prev, optionId) : prev));
            }}
            onMentorChild={(childId, focus) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? mentorYouthChild(prev, childId, focus) : prev));
            }}
            onSignSponsor={(spId) => {
              setCareer((prev) => {
                if (!prev) return prev;
                const sp = prev.sponsors.find((s) => s.id === spId);
                if (!sp || sp.active) return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  bankBalance: prev.bankBalance + sp.signingBonus,
                  fame: Math.min(100, prev.fame + 3),
                  sponsors: prev.sponsors.map((s) => (s.id === spId ? { ...s, active: true } : s)),
                };
              });
            }}
            onShootAd={(spId) => {
              setCareer((prev) => {
                if (!prev) return prev;
                const sp = prev.sponsors.find((s) => s.id === spId);
                if (!sp || !sp.active) return prev;
                soundFX.playCameraShutter();
                return {
                  ...prev,
                  bankBalance: prev.bankBalance + sp.shootBonus,
                  fame: Math.min(100, prev.fame + 2),
                  followers: prev.followers + 18000,
                  sponsors: prev.sponsors.map((s) =>
                    s.id === spId ? { ...s, shootsCompleted: s.shootsCompleted + 1 } : s
                  ),
                };
              });
            }}
            onBuyCar={(carId) => {
              setCareer((prev) => {
                if (!prev) return prev;
                const car = prev.cars.find((c) => c.id === carId);
                if (!car || car.owned || prev.bankBalance < car.price) return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  bankBalance: prev.bankBalance - car.price,
                  fame: Math.min(100, prev.fame + car.prestigeGain),
                  cars: prev.cars.map((c) => (c.id === carId ? { ...c, owned: true } : c)),
                };
              });
            }}
            onBuyProperty={(propId) => {
              setCareer((prev) => {
                if (!prev) return prev;
                const prop = prev.properties.find((p) => p.id === propId);
                if (!prop || prop.owned || prev.bankBalance < prop.price) return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  bankBalance: prev.bankBalance - prop.price,
                  fame: Math.min(100, prev.fame + prop.prestigeBonus),
                  activeHouseId:
                    prop.kind === 'ready_house' ? prop.id : prev.activeHouseId,
                  properties: prev.properties.map((p) =>
                    p.id === propId ? { ...p, owned: true } : p
                  ),
                };
              });
            }}
            onBuildOnLand={(propId, buildType) => {
              const opt = LAND_BUILD_OPTIONS.find((o) => o.type === buildType);
              if (!opt) return;
              setCareer((prev) => {
                if (!prev || prev.bankBalance < opt.cost) return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  bankBalance: prev.bankBalance - opt.cost,
                  fame: Math.min(100, prev.fame + opt.prestigeBonus),
                  activeHouseId:
                    buildType === 'small_house' || buildType === 'luxury_mansion'
                      ? propId
                      : prev.activeHouseId,
                  properties: prev.properties.map((p) =>
                    p.id === propId
                      ? {
                          ...p,
                          buildType,
                          name: `${p.name} — ${opt.label}`,
                          weeklyIncome: opt.weeklyIncome,
                          trainingBonus: opt.trainingBonus,
                          tier: buildType === 'luxury_mansion' ? 4 : p.tier,
                          multiFloor: buildType === 'luxury_mansion' ? true : p.multiFloor,
                        }
                      : p
                  ),
                };
              });
            }}
            onSetActiveHouse={(propId) => {
              setCareer((prev) => (prev ? { ...prev, activeHouseId: propId } : prev));
            }}
            onRetireChoose={(mode) => {
              setCareer((prev) => {
                if (!prev) return prev;
                soundFX.playWhistle(true);
                return {
                  ...prev,
                  phase: mode,
                  managerState:
                    mode === 'manager'
                      ? {
                          clubId: prev.contract.clubId,
                          formation: '4-3-3',
                          mentality: 'balanced',
                          transferBudget: 12000000,
                          wins: 0,
                          draws: 0,
                          losses: 0,
                          trophiesWon: 0,
                          signedPlayers: [],
                        }
                      : null,
                  news: [
                    {
                      id: `ret_${Date.now()}`,
                      outlet: 'صحيفة الكرة العالمية',
                      headline:
                        mode === 'manager'
                          ? `الأسطورة ${prev.profile.fullName} يعتزل اللعب ويتولى الإدارة الفنية!`
                          : `بعد مسيرة حافلة: ${prev.profile.fullName} يودّع الملاعب`,
                      summary: `أنهى ${prev.profile.fullName} مسيرته الاحترافية بعد تسجيل ${prev.totalGoals} هدفاً في ${prev.totalMatches} مباراة.`,
                      season: prev.season,
                      week: prev.week,
                      category: 'انتقالات' as const,
                    },
                    ...prev.news,
                  ],
                };
              });
            }}
            onAdvanceRetiredWeek={() => {
              setCareer((prev) => {
                if (!prev) return prev;
                const passive = getWeeklyPassiveIncome(prev);
                const nextWeek = prev.week >= 14 ? 1 : prev.week + 1;
                const nextSeason = prev.week >= 14 ? prev.season + 1 : prev.season;
                const aged = nextWeek === 1 ? 1 : 0;
                return {
                  ...prev,
                  season: nextSeason,
                  week: nextWeek,
                  profile: { ...prev.profile, age: prev.profile.age + aged },
                  bankBalance: prev.bankBalance + passive,
                  family: {
                    ...prev.family,
                    children: prev.family.children.map((ch) => ({
                      ...ch,
                      age: ch.age + aged,
                      youthRating:
                        aged && ch.footballPassion > 60
                          ? Math.min(94, ch.youthRating + 2)
                          : ch.youthRating,
                    })),
                  },
                };
              });
            }}
            onUpdateManagerSettings={(formation, mentality) => {
              setCareer((prev) =>
                prev && prev.managerState
                  ? { ...prev, managerState: { ...prev.managerState, formation, mentality } }
                  : prev
              );
            }}
            onManagerSignPlayer={(tp) => {
              setCareer((prev) => {
                if (!prev || !prev.managerState || prev.managerState.transferBudget < tp.price)
                  return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  managerState: {
                    ...prev.managerState,
                    transferBudget: prev.managerState.transferBudget - tp.price,
                    signedPlayers: [
                      ...prev.managerState.signedPlayers,
                      { id: `mp_${Date.now()}`, ...tp },
                    ],
                  },
                };
              });
            }}
            onNewCareer={() => {
              if (currentAccount.careers.length >= MAX_CAREERS_PER_ACCOUNT) {
                setLimitWarning(true);
                setScreen('careers');
              } else {
                setLimitWarning(false);
                setScreen('create');
              }
            }}
          />
        )}

        {phoneOpen && (
          <PhoneModal
            career={career}
            token={token}
            myAccountId={currentAccount.id}
            onUpdateCareer={(updater) => setCareer((prev) => (prev ? updater(prev) : prev))}
            locationLabel={
              screen === 'house3d'
                ? 'في البيت 🏡'
                : screen === 'grounds3d'
                  ? 'العالم المفتوح 🌍'
                  : 'القائمة الرئيسية'
            }
            isAdmin={Boolean(adminSession)}
            onOpenAdminPanel={() => setScreen('admin')}
            initialRoute={phoneInitialRoute}
            directMessages={phoneSocket.directMessages}
            unreadDirectCount={phoneSocket.unreadDirectCount}
            onClearUnreadDirect={phoneSocket.clearUnreadDirect}
            callSession={phoneSocket.callSession}
            onStartCall={phoneSocket.startCall}
            onAnswerCall={phoneSocket.answerCall}
            onEndCall={phoneSocket.endCall}
            onToggleCallMute={phoneSocket.toggleMute}
            onToggleCallSpeaker={phoneSocket.toggleSpeaker}
            onSendInCallLine={phoneSocket.sendInCallLine}
            onDirectMessageSent={phoneSocket.appendDirectMessageLocal}
            onClose={() => setPhoneOpen(false)}
            onMarkMessagesRead={() =>
              setCareer((prev) =>
                prev
                  ? {
                      ...prev,
                      agentMessages: prev.agentMessages.map((m) => ({ ...m, read: true })),
                    }
                  : prev
              )
            }
            onOpenOffer={(offerId) => {
              setActiveOfferId(offerId);
              setScreen('negotiation');
            }}
            onPostSocial={(text, photoTag = 'match') => {
              setCareer((prev) => {
                if (!prev) return prev;
                soundFX.playChime();
                return {
                  ...prev,
                  followers: prev.followers + 1800 + prev.fame * 85,
                  fame: Math.min(100, prev.fame + 1),
                  socialPosts: [
                    {
                      id: `soc_p_${Date.now()}`,
                      author: prev.profile.fullName,
                      handle: '@official_star',
                      content: text,
                      likes: 450 + prev.fame * 90,
                      season: prev.season,
                      week: prev.week,
                      isPlayerPost: true,
                      photoTag,
                    },
                    ...prev.socialPosts,
                  ].slice(0, 20),
                };
              });
            }}
            onResolveSocialDilemma={(choiceId) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? resolveSocialDilemma(prev, choiceId) : prev));
            }}
            onUpdatePhoneState={(updater) => {
              setCareer((prev) => {
                if (!prev) return prev;
                const currentPs = prev.phoneState ?? {
                  installedApps: [...DEFAULT_INSTALLED_APPS],
                  wallpaper: 'emerald' as const,
                  instagramLikes: {},
                  instagramComments: {},
                  watchedVideoIds: [],
                  gameMakerProjects: [],
                  miniGameHighScore: 0,
                  whatsappReplies: {},
                };
                return {
                  ...prev,
                  phoneState: updater(currentPs),
                };
              });
            }}
            onWatchVideoReward={() => {
              setCareer((prev) =>
                prev
                  ? {
                      ...prev,
                      dressingRoomMorale: Math.min(100, prev.dressingRoomMorale + 2),
                      fame: Math.min(100, prev.fame + 1),
                    }
                  : prev
              );
            }}
          />
        )}

        {realHouseInvite && (
          <div className="fixed inset-0 z-[95] bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#091220] border-2 border-emerald-400 rounded-2xl p-5 text-center space-y-3 shadow-2xl">
              <div className="text-3xl">🏡✨</div>
              <h3 className="text-base font-extrabold text-emerald-300">دعوة لزيارة منزل لاعب حقيقي</h3>
              <p className="text-xs text-slate-200">
                يدعوك <strong className="text-white">{realHouseInvite.ownerName}</strong> للدخول إلى منزله 3D ومقابلة عائلته!
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const inv = realHouseInvite;
                    if (appHouseWsRef.current?.readyState === WebSocket.OPEN && inv.ownerAccountId) {
                      appHouseWsRef.current.send(
                        JSON.stringify({ type: 'house:invite_accept', hostAccountId: inv.ownerAccountId })
                      );
                    }
                    setLiveVisitHouse(inv);
                    setRealHouseInvite(null);
                    setScreen('house3d');
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                >
                  قبول ودخول البيت
                </button>
                <button
                  type="button"
                  onClick={() => setRealHouseInvite(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                >
                  رفض
                </button>
              </div>
            </div>
          </div>
        )}

        {seasonAwardsOpen && career.pendingSeasonAwards && (
          <SeasonAwardsModal
            awards={career.pendingSeasonAwards}
            onClaim={() => {
              soundFX.playChime();
              const hasBallonDor = Boolean(career.pendingBallonDor);
              setCareer((prev) =>
                prev ? { ...prev, pendingSeasonAwards: null } : prev
              );
              setSeasonAwardsOpen(false);
              if (hasBallonDor) {
                setCeremonyModalOpen(true);
              }
            }}
          />
        )}

        {ceremonyModalOpen && (career.pendingBallonDor || career.pendingPressEvent) && (
          <CeremonyAndPressModal
            career={career}
            onSelectAnswer={(tone) => {
              soundFX.playChime();
              setCareer((prev) => (prev ? resolveCeremonyOrPressAnswer(prev, tone) : prev));
              setCeremonyModalOpen(false);
            }}
            onClose={() => setCeremonyModalOpen(false)}
          />
        )}
      </>
    );
  };

  return (
    <>
      {renderMainScreen()}

      {/* Global Live Incoming Call / Direct Message Floating Banner */}
      {!phoneOpen && phoneSocket.callSession?.status === 'ringing_in' && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[92vw] max-w-sm rounded-2xl bg-[#091524] border-2 border-teal-400/70 shadow-2xl p-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-teal-300">مكالمة واردة الآن</div>
            <div className="text-sm font-extrabold text-white truncate">
              {phoneSocket.callSession.peerName}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400">
              {phoneSocket.callSession.peerPhoneNumber}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                phoneSocket.answerCall();
                openPhoneAt('dialer');
              }}
              className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center"
              title="رد"
            >
              <Phone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={phoneSocket.endCall}
              className="w-10 h-10 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center"
              title="رفض"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {phoneSocket.incomingRoomInvite && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[75] w-[92vw] max-w-md rounded-2xl bg-[#0b1629] border-2 border-sky-400 shadow-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-extrabold text-sky-300">
              📨 دعوة غرفة أونلاين من {phoneSocket.incomingRoomInvite.fromName}
            </div>
            <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 font-mono-num text-xs font-bold">
              {phoneSocket.incomingRoomInvite.roomCode}
            </span>
          </div>
          <div className="text-xs text-slate-300">
            الطور: <strong className="text-white">{phoneSocket.incomingRoomInvite.modeLabel}</strong> — هل تريد قبول الدعوة ودخول الغرفة الآن؟
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const code = phoneSocket.incomingRoomInvite?.roomCode;
                phoneSocket.dismissRoomInvite();
                if (code) {
                  setPhoneOpen(false);
                  setChallengeRoomCode(code);
                  setScreen('online');
                }
              }}
              className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
            >
              ✅ قبول ودخول الغرفة
            </button>
            <button
              type="button"
              onClick={phoneSocket.dismissRoomInvite}
              className="flex-1 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-extrabold"
            >
              ❌ رفض
            </button>
          </div>
        </div>
      )}

      {!phoneOpen &&
        phoneSocket.liveBanner &&
        phoneSocket.callSession?.status !== 'ringing_in' && (
          <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[92vw] max-w-sm rounded-2xl bg-[#0a1628] border border-emerald-500/60 shadow-2xl p-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const target = phoneSocket.liveBanner?.kind === 'call' ? 'dialer' : 'whatsapp';
                phoneSocket.dismissBanner();
                openPhoneAt(target);
              }}
              className="flex items-center gap-2.5 text-right min-w-0 flex-1"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-600/30 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">
                  {phoneSocket.liveBanner.title}
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {phoneSocket.liveBanner.subtitle}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={phoneSocket.dismissBanner}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
    </>
  );
}
