export type Difficulty = 'easy' | 'medium' | 'hard';

export type Position =
  | 'ST'
  | 'LW'
  | 'RW'
  | 'CAM'
  | 'CM'
  | 'CDM'
  | 'CB'
  | 'LB'
  | 'RB'
  | 'GK';

export type PreferredFoot = 'right' | 'left' | 'both';

export type HairStyle = 'short' | 'fade' | 'curly' | 'long' | 'bald' | 'afro';
export type FacialHair = 'none' | 'stubble' | 'beard';

export interface PlayerAppearance {
  skinTone: string;
  hairStyle: HairStyle;
  hairColor: string;
  facialHair: FacialHair;
  bootColor: string;
}

export interface PlayerAttributes {
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  goalkeeping: number;
}

export interface PlayerProfile {
  fullName: string;
  nationality: string;
  age: number;
  heightCm: number;
  weightKg: number;
  preferredFoot: PreferredFoot;
  primaryPosition: Position;
  secondaryPositions: Position[];
  appearance: PlayerAppearance;
  isMuslim?: boolean;
}

export interface Club {
  id: string;
  name: string;
  shortName: string;
  leagueId: string;
  leagueName: string;
  country: string;
  tier: 1 | 2 | 3 | 4; // 1 = Elite global, 2 = Top division, 3 = Mid/Lower division, 4 = Development/2nd tier
  prestige: number; // 40 - 98
  ovr: number; // 58 - 90
  primaryColor: string;
  secondaryColor: string;
  stadiumName: string;
  stadiumCapacity: number;
  takenNumbers: number[];
}

export type SquadRole = 'prospect' | 'rotation' | 'starter' | 'star';

export interface Contract {
  clubId: string;
  weeklySalary: number;
  goalBonus: number;
  yearsRemaining: number;
  jerseyNumber: number;
  squadRole: SquadRole;
}

export interface TransferOffer {
  id: string;
  clubId: string;
  clubName?: string;
  weeklySalary: number;
  goalBonus: number;
  years: number;
  suggestedJersey: number;
  role: SquadRole;
  expiresInWeeks: number;
  isMajorUnveiling: boolean;
  reason: string;
  isDeadlineOffer?: boolean;
  signingBonus?: number;
  isSpecialClubOffer?: boolean;
  isGolden?: boolean;
  fromAdmin?: boolean;
}

export interface SpecialAdminClub {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  createdAt: string;
}

export interface SpecialMatchSchedule {
  id: string;
  homeClubId: string;
  homeClubName: string;
  awayClubId: string;
  awayClubName: string;
  matchDay: string;
  matchTime: string;
  createdAt: string;
}

export interface AdminAssignedMission {
  id: string;
  title: string;
  description: string;
  rewardCash: number;
  rewardOvr?: number;
  rewardFame?: number;
  rewardText?: string;
  completed: boolean;
  createdAt: string;
}

export interface SponsorDeal {
  id: string;
  brandName: string;
  category: 'أحذية رياضية' | 'ملابس رياضية' | 'مشروبات طاقة' | 'إلكترونيات' | 'ساعات فاخرة' | 'طيران';
  minOvr: number;
  minFame: number;
  weeklyIncome: number;
  signingBonus: number;
  shootBonus: number;
  active: boolean;
  shootsCompleted: number;
  color: string;
}

export interface CarItem {
  id: string;
  name: string;
  brand: string;
  category: string;
  price: number;
  prestigeGain: number;
  colorHex: string;
  topSpeedKmh: number;
  owned: boolean;
  seats?: number;
  customColorHex?: string;
  customAccent?: 'none' | 'stripes' | 'spoiler';
  fuel?: number;
  condition?: number;
}

export type LandBuildType =
  | 'none'
  | 'small_house'
  | 'luxury_mansion'
  | 'commercial_shops'
  | 'restaurant'
  | 'private_pitch'
  | 'cafe'
  | 'gym'
  | 'showroom'
  | 'apartment_building';

export interface PropertyItem {
  id: string;
  name: string;
  kind: 'ready_house' | 'land';
  tier: 1 | 2 | 3 | 4;
  price: number;
  buildType: LandBuildType;
  weeklyIncome: number; // passive rent / restaurant income
  trainingBonus: number; // XP boost from private pitch
  prestigeBonus: number;
  owned: boolean;
  description: string;
  multiFloor?: boolean;
  rentedOut?: boolean;
  monthlyRent?: number;
}

export type ChildGrowthStage = 'toddler' | 'child' | 'teen';

export interface ChildMember {
  id: string;
  name: string;
  age: number;
  gender: 'boy' | 'girl';
  stage?: ChildGrowthStage;
  obedience?: number; // 0 - 100
  footballPassion: number; // 0 - 100
  youthRating: number; // 45 - 94
  position?: Position;
  academyTier?: 'neighborhood' | 'club_academy' | 'pro_youth';
  academyClub?: string;
  goals?: number;
  mentalityNote?: string;
  proDebuted?: boolean;
  eligibleForProClub?: boolean;
  signedToClubId?: string | null;
}

export interface FamilyEventPrompt {
  id: string;
  title: string;
  description: string;
  kind:
    | 'meal'
    | 'school'
    | 'picnic'
    | 'shop'
    | 'school_day'
    | 'weekend_picnic'
    | 'family_lunch';
  rewardHappiness: number;
}

export interface FamilyState {
  maritalStatus: 'single' | 'married';
  spouseName: string | null;
  spouses?: Array<{ id: string; name: string; dowryPaid: number; marriedAt: string }>;
  marriageAge: number | null;
  happiness: number; // 0 - 100
  children: ChildMember[];
  pendingNewChildPrompt?: {
    gender: 'boy' | 'girl';
    suggestedName: string;
  } | null;
  activeFamilyEvent?: FamilyEventPrompt | null;
  lastDailyMealWeek?: number;
  lastSchoolDropoffWeek?: number;
  lastFamilyShopWeek?: number;
  lastSleepTuckWeek?: number;
}

export interface DailyCityMission {
  id: string;
  season: number;
  week: number;
  type: 'school_dropoff' | 'family_shop' | 'delivery_run' | 'plaza_celebration';
  kind?: 'delivery' | 'shopping' | 'school' | 'plaza';
  title: string;
  description: string;
  rewardCash: number;
  rewardFame: number;
  completed: boolean;
}

export interface AgentMessage {
  id: string;
  sender: string;
  title: string;
  body: string;
  week: number;
  season: number;
  read: boolean;
  actionType?: 'offer' | 'sponsor' | 'national_team' | 'advice' | 'family';
  relatedId?: string;
}

export interface NewsItem {
  id: string;
  outlet: string;
  headline: string;
  summary: string;
  season: number;
  week: number;
  category: 'انتقالات' | 'مباريات' | 'المنتخب' | 'أسلوب الحياة' | 'تدريب';
}

export interface SocialPost {
  id: string;
  author: string;
  handle: string;
  content: string;
  likes: number;
  season: number;
  week: number;
  isPlayerPost?: boolean;
  photoTag?: 'match' | 'car' | 'house' | 'trophy';
}

export interface TrophyRecord {
  id: string;
  title: string;
  season: number;
  clubName: string;
  type: 'league' | 'cup' | 'continental' | 'individual' | 'international';
}

export interface LeagueStandingRow {
  clubId: string;
  clubName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

export interface MatchResultSummary {
  week: number;
  season: number;
  homeClubId: string;
  awayClubId: string;
  homeScore: number;
  awayScore: number;
  competition: string;
  playerGoals: number;
  playerAssists: number;
  playerRating: number; // 4.0 - 10.0
  minutesPlayed: number;
  ovrDelta: number;
  isNationalTeam?: boolean;
  isWorldCup?: boolean;
}

export type TrainingDrillType =
  | 'shooting'
  | 'passing'
  | 'dribbling'
  | 'fitness'
  | 'freekick'
  | 'crossing'
  | 'defending';

export type WorldCupStage = 'none' | 'qualifiers' | 'group' | 'quarter' | 'semi' | 'final';

export interface ClubSquadPlayer {
  id: string;
  name: string;
  pos: Position;
  ovr: number;
  age: number;
  jerseyNumber: number;
  isSon?: boolean;
  starter: boolean;
  appearance: PlayerAppearance;
}

export interface ClubOwnershipState {
  clubId: string;
  clubName: string;
  purchasePrice: number;
  clubBudget: number;
  ticketPrice: number;
  weeklyRevenue: number;
  wins: number;
  draws: number;
  losses: number;
  trophiesWon: number;
  squad: ClubSquadPlayer[];
}

export interface ManagerState {
  clubId: string;
  formation: '4-3-3' | '4-2-3-1' | '3-5-2' | '4-4-2';
  mentality: 'defensive' | 'balanced' | 'attacking' | 'gegenpress';
  transferBudget: number;
  wins: number;
  draws: number;
  losses: number;
  trophiesWon: number;
  signedPlayers: { id: string; name: string; pos: Position; ovr: number; price: number }[];
  starterIds?: string[];
  benchIds?: string[];
}

export type CareerPhase = 'active' | 'manager' | 'retired_life';

export type WeatherCondition = 'clear' | 'rain' | 'night';

export interface BallonDorEvent {
  season: number;
  winnerName: string;
  winnerClubName: string;
  playerRank: 1 | 2 | 3 | 4;
  wonAward: boolean;
  claimed: boolean;
}

export type PressResponseTone =
  | 'humble_team'
  | 'confident_star'
  | 'sponsor_ambassador'
  | 'sharp_fiery';

export interface PressConferencePrompt {
  id: string;
  headline: string;
  journalistQuestion: string;
  context: 'post_match' | 'ballon_dor' | 'title_race' | 'national_team' | 'transfer' | 'big_match';
}

export interface CareerRival {
  id: string;
  name: string;
  clubId: string;
  position: Position;
  ovr: number;
  seasonGoals: number;
  seasonAssists: number;
  seasonAvgRating: number;
  headToHeadWins: number;
  headToHeadLosses: number;
  latestQuote: string;
  playerReplyTone?: 'respect' | 'challenge' | null;
}

export interface SeasonStats {
  season: number;
  matches: number;
  goals: number;
  assists: number;
  ratingSum: number;
  cleanSheets: number;
  yellowCards: number;
  cupStage: 'none' | 'quarter' | 'semi' | 'final' | 'won' | 'eliminated';
  continentalStage: 'none' | 'group' | 'semi' | 'final' | 'won' | 'eliminated';
}

export interface SeasonFixture {
  week: number;
  competition: 'league' | 'cup' | 'continental';
  competitionLabel: string;
  opponentId: string;
  isKnockout: boolean;
  played: boolean;
  resultText?: string;
}

export interface SeasonAwardSummary {
  season: number;
  clubName: string;
  leagueChampion: boolean;
  cupChampion: boolean;
  continentalChampion: boolean;
  topScorer: { name: string; clubName: string; goals: number; isPlayer: boolean };
  topPlaymaker: { name: string; clubName: string; assists: number; isPlayer: boolean };
  playerOfSeason: { name: string; clubName: string; rating: number; isPlayer: boolean };
  youngPlayerOfSeason: { name: string; clubName: string; age: number; isPlayer: boolean };
  wonAwards: string[];
  marketValueBefore: number;
  marketValueAfter: number;
  fameGain: number;
  sponsorBoostDelta: number;
}

export interface SocialDilemmaEvent {
  id: string;
  title: string;
  prompt: string;
  platform: 'منصة إكس' | 'إنستغرام' | 'تيك توك';
  season: number;
  week: number;
  choices: {
    id: 'humble' | 'bold' | 'viral';
    label: string;
    description: string;
  }[];
}

export interface BusinessChallengeEvent {
  id: string;
  propertyId: string;
  propertyName: string;
  title: string;
  description: string;
  options: {
    id: 'invest' | 'safe' | 'promo';
    label: string;
    cost: number;
    weeklyIncomeDelta: number;
    fameDelta: number;
    instantCash: number;
    summary: string;
  }[];
}

export interface BusinessReportEntry {
  id: string;
  season: number;
  week: number;
  propertyName: string;
  revenue: number;
  note: string;
}

export type PhoneAppId =
  | 'dialer'
  | 'whatsapp'
  | 'youtube'
  | 'instagram'
  | 'camera'
  | 'minigame'
  | 'gemini'
  | 'google'
  | 'gamemaker'
  | 'suggestions'
  | 'bank';

export interface CapturedPhonePhoto {
  id: string;
  dataUrl: string;
  locationLabel: string;
  createdAt: string;
}

export interface InGameYouTubeChannel {
  accountId: string;
  name: string;
  handle: string;
  description: string;
  subscribers: number;
  createdAt: string;
}

export interface InGameYouTubeVideo {
  id: string;
  accountId: string;
  channelName: string;
  channelHandle: string;
  title: string;
  description: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  duration: string;
  views: number;
  likes: number;
  createdAt: string;
}

export interface InGameInstagramPost {
  id: string;
  accountId: string;
  authorName: string;
  handle: string;
  caption: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  likes: number;
  createdAt: string;
}

export interface WhatsAppGroupMember {
  accountId: string;
  name: string;
  phoneNumber: string;
}

export interface WhatsAppGroupMessage {
  id: string;
  groupId: string;
  senderAccountId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface WhatsAppGroup {
  id: string;
  name: string;
  creatorAccountId: string;
  members: WhatsAppGroupMember[];
  messages: WhatsAppGroupMessage[];
  createdAt: string;
}

export interface PhoneContact {
  id: string;
  name: string;
  phoneNumber: string;
  clubName?: string;
  ovr?: number;
  accountId?: string;
  careerId?: string;
  isNpc?: boolean;
  roleLabel?: string;
}

export interface CallHistoryEntry {
  id: string;
  peerName: string;
  phoneNumber: string;
  direction: 'outgoing' | 'incoming' | 'missed';
  durationSeconds: number;
  timestamp: string;
  isNpc?: boolean;
}

export interface DirectChatMessage {
  id: string;
  fromAccountId: string;
  fromCareerId: string;
  fromPhoneNumber: string;
  fromName: string;
  toPhoneNumber: string;
  text: string;
  createdAt: string;
}

export interface GameMakerProject {
  id: string;
  title: string;
  genre: 'كرة قدم أركيد' | 'تحدي المرمى' | 'التقاط النجوم' | 'مغامرة بطل';
  speed: number;
  difficulty: number;
  color: string;
  goalPoints: number;
  createdAt: string;
  plays: number;
  highScore: number;
}

export interface PhoneState {
  installedApps: PhoneAppId[];
  wallpaper?: 'emerald' | 'midnight' | 'gold' | 'sunset';
  phoneModel?: 'standard' | 'pro' | 'ultra' | 'gold';
  instagramLikes?: Record<string, boolean>;
  instagramComments?: Record<string, string[]>;
  watchedVideoIds?: string[];
  gameMakerProjects?: GameMakerProject[];
  miniGameHighScore?: number;
  whatsappReplies?: Record<string, string[]>;
  contacts?: PhoneContact[];
  callHistory?: CallHistoryEntry[];
  capturedPhotos?: CapturedPhonePhoto[];
  alarms?: Array<{ id: string; time: string; label: string; enabled: boolean }>;
}

export interface CareerState {
  id: string;
  phoneNumber?: string;
  difficulty: Difficulty;
  profile: PlayerProfile;
  attributes: PlayerAttributes;
  ovr: number;
  ovrProgress: number; // 0 - 100 toward next OVR point
  fame: number; // 0 - 100
  followers: number;
  bankBalance: number;
  marketValue?: number;
  season: number;
  week: number; // 1 - 14
  totalMatches: number;
  totalGoals: number;
  totalAssists: number;
  avgRating: number;
  fitness: number; // 0 - 100
  readiness: number; // 0 - 100 (boosted by 3D training before match)
  injuryWeeksRemaining: number;
  managerTrust: number; // 0 - 100
  dressingRoomMorale: number; // 0 - 100
  pressMood?: number; // 0 - 100 media relationship
  nationalTeamCalledUp: boolean;
  nationalCaps: number;
  nationalGoals: number;
  worldCupStage?: WorldCupStage;
  worldCupsWon?: number;
  sponsorMultiplier?: number;
  ballonDorsWon?: number;
  pendingBallonDor?: BallonDorEvent | null;
  pendingPressEvent?: PressConferencePrompt | null;
  pendingSeasonAwards?: SeasonAwardSummary | null;
  pendingSocialDilemma?: SocialDilemmaEvent | null;
  pendingBusinessEvent?: BusinessChallengeEvent | null;
  careerClubIds?: string[];
  seasonStats?: SeasonStats;
  schedule?: SeasonFixture[];
  rivals?: CareerRival[];
  businessReports?: BusinessReportEntry[];
  phoneState?: PhoneState;
  contract: Contract;
  offers: TransferOffer[];
  sponsors: SponsorDeal[];
  cars: CarItem[];
  properties: PropertyItem[];
  activeHouseId: string | null;
  family: FamilyState;
  adoptedByAdmin?: {
    parentAccountId: string;
    parentCareerId: string;
    parentName: string;
    adoptedAt: string;
  } | null;
  agentMessages: AgentMessage[];
  news: NewsItem[];
  socialPosts: SocialPost[];
  trophies: TrophyRecord[];
  standings: LeagueStandingRow[];
  recentMatches: MatchResultSummary[];
  dailyCityMission?: DailyCityMission | null;
  houseLikesCount?: number;
  houseRatingAvg?: number;
  houseRatingCount?: number;
  trainingDoneThisWeek: boolean;
  pendingUnveilingClubId: string | null;
  phase: CareerPhase;
  managerState: ManagerState | null;
  clubOwnership?: ClubOwnershipState | null;
  ownedClubs?: ClubOwnershipState[];
  internationalRetired?: boolean;
  companyInvestments?: Array<{
    id: string;
    name: string;
    sector: string;
    investedAmount: number;
    weeklyReturnRate: number;
    totalEarned: number;
  }>;
  subscriptions?: {
    beinSports?: boolean;
    netflix?: boolean;
    youtubePremium?: boolean;
  };
  pendingBills?: Array<{
    id: string;
    title: string;
    amount: number;
    category: 'كهرباء' | 'ماء' | 'انترنت' | 'ضرائب';
    paid: boolean;
  }>;
  electronicsOwned?: string[];
  bedLevel?: 1 | 2 | 3 | 4;
  houseFurniture?: Array<{
    id: string;
    kind: string;
    name: string;
    x: number;
    z: number;
    rotY: number;
  }>;
  deletedBaseFurniture?: string[];
  equippedWatch?: boolean;
  equippedOutfitColor?: string | null;
  equippedOutfitName?: string | null;
  wardrobe?: Array<{
    id: string;
    name: string;
    target: 'player' | 'spouse' | 'kids';
    color: string;
  }>;
  favoriteClubId?: string | null;
  prayersToday?: {
    fajr?: boolean;
    dhuhr?: boolean;
    asr?: boolean;
    maghrib?: boolean;
    isha?: boolean;
  };
  fastingRamadan?: boolean;
  missedMatchLate?: boolean;
  pendingWedding?: {
    spouseName: string;
    hallLabel: string;
    totalCost: number;
  } | null;
  collectedSecrets?: string[];
  restDaysCount?: number;
  specialClubs?: Array<{ id: string; name: string }>;
  specialMatchAlerts?: SpecialMatchSchedule[];
  adminMissions?: AdminAssignedMission[];
}

export type GameScreen =
  | 'auth'
  | 'careers'
  | 'create'
  | 'hub'
  | 'training3d'
  | 'match3d'
  | 'unveiling3d'
  | 'house3d'
  | 'grounds3d'
  | 'negotiation'
  | 'retirement_choice'
  | 'admin'
  | 'online';

export interface GroundsRemotePlayer {
  accountId: string;
  careerId: string;
  displayName: string;
  playerName: string;
  clubId: string;
  ovr: number;
  fame?: number;
  ownedClubName?: string | null;
  projectsCount?: number;
  phoneNumber?: string;
  appearance: PlayerAppearance;
  x: number;
  z: number;
  rotY: number;
  inVehicle: boolean;
  carColorHex: string;
  carName?: string;
  houseTier: 1 | 2 | 3 | 4;
  housePrice: number;
  houseName: string;
  trophiesCount: number;
  houseLikes?: number;
  houseRating?: number;
  familyCompanions?: Array<{ name: string; gender: 'spouse' | 'boy' | 'girl' }>;
}

export interface UserAccount {
  id: string;
  username?: string;
  displayName: string;
  email: string;
  passwordHash?: string;
  createdAt: string;
  updatedAt?: string;
  careers: CareerState[];
  activeCareerId: string | null;
}

export interface AccountStore {
  accounts: UserAccount[];
  currentAccountId: string | null;
}

export interface AdminOverviewAccount {
  id: string;
  displayName: string;
  email: string;
  passwordPlain?: string;
  createdAt: string;
  updatedAt?: string;
  lastLoginAt?: string;
  careers: CareerState[];
  activeCareerId: string | null;
  isOnline?: boolean;
  inGrounds?: boolean;
  onlineRoomCode?: string | null;
}

export interface AdminOverviewData {
  stats: {
    totalAccounts: number;
    totalCareers: number;
    totalGoals: number;
    highestOvr: number;
    totalOnlineRooms: number;
  };
  accounts: AdminOverviewAccount[];
  onlineRooms?: Array<{
    code: string;
    mode: OnlineRoomMode;
    players: Array<{ accountId: string; displayName: string; playerName: string; team: string }>;
  }>;
}

export type ControlDeviceMode = 'keyboard' | 'mobile' | 'gamepad';

export type KeyboardActionKey =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'aimUp'
  | 'aimDown'
  | 'aimLeft'
  | 'aimRight'
  | 'pass'
  | 'through'
  | 'shoot'
  | 'tackle'
  | 'roughTackle'
  | 'handball'
  | 'sprint'
  | 'camera';

export type GamepadActionKey =
  | 'pass'
  | 'through'
  | 'shoot'
  | 'tackle'
  | 'roughTackle'
  | 'handball'
  | 'sprint'
  | 'camera';

export type MobileControlId =
  | 'moveStick'
  | 'aimStick'
  | 'sprint'
  | 'pass'
  | 'through'
  | 'shoot'
  | 'tackle'
  | 'roughTackle'
  | 'handball'
  | 'camera';

export interface MobileControlPos {
  xPct: number; // 0..100 from left
  yPct: number; // 0..100 from top
  scale: number; // 0.7..1.4
}

export interface CustomControlsConfig {
  keyboard: Record<KeyboardActionKey, string>; // KeyboardEvent.code
  gamepad: Record<GamepadActionKey, number>; // Gamepad button index
  mobileLayout: Record<MobileControlId, MobileControlPos>;
}

export type SuggestionCategory = 'new_game' | 'game_feature';
export type SuggestionStatus = 'pending' | 'in_progress' | 'implemented' | 'rejected';

export interface SuggestionChatMessage {
  id: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  text: string;
  createdAt: string;
}

export interface GameSuggestion {
  id: string;
  authorAccountId: string;
  authorName: string;
  category: SuggestionCategory;
  title: string;
  details: string;
  status: SuggestionStatus;
  adminNote?: string;
  messages?: SuggestionChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export type OnlineRoomMode = 'friendly' | 'league' | 'cup' | 'legends';

export type OnlineMatchRule =
  | 'normal'
  | 'standard'
  | 'mystery_ball'
  | 'no_rules'
  | 'headers_volleys'
  | 'long_range';

export type MysteryBoostType =
  | 'none'
  | 'speed'
  | 'shooting'
  | 'dribble'
  | 'double_goal'
  | 'mega_goal';

export interface OnlineLegendMember {
  id: string;
  name: string;
  position: Position;
  ovr: number;
  jerseyNumber: number;
  appearance: PlayerAppearance;
}

export interface OnlinePlayerSlot {
  accountId: string;
  displayName: string;
  careerId: string;
  playerName: string;
  nationality: string;
  position: Position;
  ovr: number;
  jerseyNumber: number;
  appearance: PlayerAppearance;
  team: 'home' | 'away';
  ready: boolean;
  goals: number;
  assists: number;
  matchesPlayed: number;
  online: boolean;
}

export interface OnlineChatMessage {
  id: string;
  senderName: string;
  text: string;
  timestamp: string;
}

export interface OnlineActorSnapshot {
  id: string;
  team: 'home' | 'away';
  role: 'gk' | 'def' | 'mid' | 'fwd';
  x: number;
  z: number;
  rotY: number;
  speed: number;
  kickAnim: number;
  num: number;
  accountId?: string;
  playerName?: string;
  appearance?: PlayerAppearance;
}

export type PenaltyCorner = 'top_left' | 'bottom_left' | 'center' | 'top_right' | 'bottom_right';

export interface OnlinePenaltyRoundShot {
  team: 'home' | 'away';
  scored: boolean;
  shooterName: string;
  kickCorner: PenaltyCorner;
  diveCorner: PenaltyCorner;
}

export interface OnlinePenaltyState {
  active: boolean;
  round: number;
  kickingTeam: 'home' | 'away';
  shooterAccountId: string | null;
  keeperAccountId: string | null;
  shooterName: string;
  keeperName: string;
  homeScore: number;
  awayScore: number;
  homeHistory: boolean[];
  awayHistory: boolean[];
  pendingKickCorner: PenaltyCorner | null;
  pendingDiveCorner: PenaltyCorner | null;
  lastOutcome: OnlinePenaltyRoundShot | null;
  winnerTeam: 'home' | 'away' | null;
  turnDeadlineTs: number;
}

export interface OnlineMatchSnapshot {
  active: boolean;
  minute: number;
  ended: boolean;
  homeGoals: number;
  awayGoals: number;
  penaltyHome?: number;
  penaltyAway?: number;
  competitionLabel?: string;
  rule?: OnlineMatchRule;
  weather?: WeatherCondition;
  mysteryBoost?: MysteryBoostType;
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  actors: OnlineActorSnapshot[];
  ownerActorId: string | null;
  banner: string | null;
  penaltyShootout?: OnlinePenaltyState | null;
}

export interface OnlineTournamentFixture {
  id: string;
  roundIndex: number;
  roundLabel: string;
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
  penaltyHome?: number;
  penaltyAway?: number;
  winnerClubId?: string | null;
}

export interface OnlineTournamentState {
  title: string;
  mode: 'league' | 'cup';
  clubIds: string[];
  standings: LeagueStandingRow[];
  fixtures: OnlineTournamentFixture[];
  currentFixtureId: string | null;
  championClubId: string | null;
}

export interface OnlineRoomState {
  code: string;
  hostAccountId: string;
  mode: OnlineRoomMode;
  rule: OnlineMatchRule;
  weather: WeatherCondition;
  clubId: string;
  opponentId: string;
  homeLegends?: OnlineLegendMember[];
  awayLegends?: OnlineLegendMember[];
  season: number;
  week: number;
  players: OnlinePlayerSlot[];
  chat: OnlineChatMessage[];
  tournament: OnlineTournamentState | null;
  match: OnlineMatchSnapshot | null;
  history: Array<{
    season: number;
    week: number;
    homeClubId: string;
    opponentId: string;
    homeGoals: number;
    awayGoals: number;
    modeLabel?: string;
  }>;
}
