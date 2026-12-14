import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { CLASSIC_LEGENDS, CLUBS } from './src/data/clubs.ts';
import type {
  AdminOverviewAccount,
  CareerState,
  DirectChatMessage,
  GameSuggestion,
  GroundsRemotePlayer,
  InGameInstagramPost,
  InGameYouTubeChannel,
  InGameYouTubeVideo,
  LeagueStandingRow,
  MysteryBoostType,
  OnlineActorSnapshot,
  OnlineChatMessage,
  OnlineLegendMember,
  OnlineMatchRule,
  OnlineMatchSnapshot,
  OnlinePenaltyState,
  OnlinePlayerSlot,
  OnlineRoomMode,
  OnlineRoomState,
  OnlineTournamentFixture,
  OnlineTournamentState,
  PenaltyCorner,
  PhoneContact,
  PlayerAppearance,
  Position,
  SpecialAdminClub,
  SpecialMatchSchedule,
  SuggestionCategory,
  WhatsAppGroup,
  WhatsAppGroupMember,
  WhatsAppGroupMessage,
  SuggestionChatMessage,
  WeatherCondition,
} from './src/types/career.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const MAX_CAREERS_PER_ACCOUNT = 5;
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'store.json');
if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Unsafe database path');
}

const SESSION_SECRET_FILE = path.resolve(DATA_DIR, 'session.secret');
let cachedFallbackSecret: string | null = null;

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0) {
    return process.env.SESSION_SECRET.trim();
  }
  if (cachedFallbackSecret) return cachedFallbackSecret;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const saved = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
      if (saved.length >= 32) {
        cachedFallbackSecret = saved;
        return saved;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, 'utf8');
    cachedFallbackSecret = generated;
    return generated;
  } catch {
    cachedFallbackSecret = EPHEMERAL_SECRET;
    return EPHEMERAL_SECRET;
  }
}

interface StoredAccount {
  id: string;
  displayName: string;
  email: string;
  passwordHash: string;
  passwordPlain?: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  careers: CareerState[];
  activeCareerId: string | null;
}

interface AdminConfigRecord {
  name: string;
  email: string;
  passwordHash: string;
  claimedAt: string;
}

interface HouseSocialRecord {
  likedBy: string[];
  ratings: Record<string, number>;
}

const DEFAULT_SPECIAL_CLUBS: SpecialAdminClub[] = [
  {
    id: 'psk_legends',
    name: 'أساطير PSK',
    primaryColor: '#facc15',
    secondaryColor: '#0f172a',
    createdAt: new Date().toISOString(),
  },
];

interface PersistedDatabase {
  adminConfig: AdminConfigRecord | null;
  accounts: StoredAccount[];
  suggestions: GameSuggestion[];
  directMessages: DirectChatMessage[];
  houseSocial: Record<string, HouseSocialRecord>;
  specialClubs?: SpecialAdminClub[];
  specialMatches?: SpecialMatchSchedule[];
  youtubeChannels?: InGameYouTubeChannel[];
  youtubeVideos?: InGameYouTubeVideo[];
  instagramPosts?: InGameInstagramPost[];
  whatsappGroups?: WhatsAppGroup[];
  ownedClubsRegistry?: Record<string, { ownerAccountId: string; ownerName: string; clubName: string }>;
}

function loadDatabase(): PersistedDatabase {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      const loadedClubs =
        Array.isArray(parsed.specialClubs) && parsed.specialClubs.length > 0
          ? parsed.specialClubs
          : DEFAULT_SPECIAL_CLUBS;
      return {
        adminConfig: parsed.adminConfig ?? null,
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
        directMessages: Array.isArray(parsed.directMessages) ? parsed.directMessages : [],
        houseSocial:
          parsed.houseSocial && typeof parsed.houseSocial === 'object' ? parsed.houseSocial : {},
        specialClubs: loadedClubs,
        specialMatches: Array.isArray(parsed.specialMatches) ? parsed.specialMatches : [],
        youtubeChannels: Array.isArray(parsed.youtubeChannels) ? parsed.youtubeChannels : [],
        youtubeVideos: Array.isArray(parsed.youtubeVideos) ? parsed.youtubeVideos : [],
        instagramPosts: Array.isArray(parsed.instagramPosts) ? parsed.instagramPosts : [],
        whatsappGroups: Array.isArray(parsed.whatsappGroups) ? parsed.whatsappGroups : [],
        ownedClubsRegistry:
          parsed.ownedClubsRegistry && typeof parsed.ownedClubsRegistry === 'object'
            ? parsed.ownedClubsRegistry
            : {},
      };
    }
  } catch {
    // start clean if file unreadable
  }
  return {
    adminConfig: null,
    accounts: [],
    suggestions: [],
    directMessages: [],
    houseSocial: {},
    specialClubs: DEFAULT_SPECIAL_CLUBS,
    specialMatches: [],
    youtubeChannels: [],
    youtubeVideos: [],
    instagramPosts: [],
    whatsappGroups: [],
    ownedClubsRegistry: {},
  };
}

function saveDatabase(db: PersistedDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = path.resolve(DATA_DIR, `store.${process.pid}.tmp.json`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe temp DB path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(db), 'utf8');
  fs.renameSync(tmpPath, DB_FILE);
}

const db = loadDatabase();

function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

function generateServerCareerPhone(seedInput: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seedInput.length; i++) {
    hash ^= seedInput.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const prefixes = ['053', '054', '055', '056', '058', '059'];
  const prefix = prefixes[Math.abs(hash) % prefixes.length];
  const mid = String(100 + (Math.abs(hash >> 4) % 900));
  const end = String(1000 + (Math.abs(hash >> 11) % 9000));
  return `${prefix}-${mid}-${end}`;
}

function ensureAllCareerPhoneNumbers(): void {
  let changed = false;
  const used = new Set<string>();
  for (const acc of db.accounts) {
    for (const c of acc.careers) {
      if (c.phoneNumber) {
        used.add(normalizePhoneDigits(c.phoneNumber));
      }
    }
  }
  for (const acc of db.accounts) {
    for (const c of acc.careers) {
      if (!c.phoneNumber) {
        let candidate = generateServerCareerPhone(`${c.id}_${c.profile?.fullName ?? acc.id}`);
        let attempts = 0;
        while (used.has(normalizePhoneDigits(candidate)) && attempts < 20) {
          attempts++;
          candidate = generateServerCareerPhone(`${c.id}_${attempts}_${Date.now()}`);
        }
        c.phoneNumber = candidate;
        used.add(normalizePhoneDigits(candidate));
        changed = true;
      }
    }
  }
  if (changed) saveDatabase(db);
}

ensureAllCareerPhoneNumbers();

function findCareerByPhoneNumber(
  rawNumber: string
): { account: StoredAccount; career: CareerState } | null {
  const target = normalizePhoneDigits(rawNumber);
  if (target.length < 6) return null;
  for (const acc of db.accounts) {
    for (const c of acc.careers) {
      if (c.phoneNumber && normalizePhoneDigits(c.phoneNumber) === target) {
        return { account: acc, career: c };
      }
    }
  }
  return null;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

interface TokenPayload {
  sub: string;
  role: 'user' | 'admin';
  name: string;
  email: string;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const full: TokenPayload = {
    ...payload,
    exp: Date.now() + 365 * 24 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  if (!constantTimeStringEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getEnvAdminCredentials(): { name: string; email: string; passcode: string } | null {
  const passcode = process.env.ADMIN_PASSCODE?.trim() ?? '';
  if (!passcode) return null;
  const name = (process.env.ADMIN_NAME?.trim() || 'admin').toLowerCase();
  const email = (process.env.ADMIN_EMAIL?.trim() || 'admin').toLowerCase();
  return { name, email, passcode };
}

function getConfiguredAdminIdentity(): { name: string; email: string } | null {
  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    return { name: envCreds.name, email: envCreds.email };
  }
  if (db.adminConfig?.passwordHash) {
    return {
      name: db.adminConfig.name.toLowerCase(),
      email: db.adminConfig.email.toLowerCase(),
    };
  }
  return null;
}

function verifyAdminLogin(name: string, email: string, password: string): boolean {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim().toLowerCase();

  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    const emailOk = constantTimeStringEqual(cleanEmail, envCreds.email);
    const nameOk = !cleanName || constantTimeStringEqual(cleanName, envCreds.name);
    const passOk = constantTimeStringEqual(password, envCreds.passcode);
    return emailOk && nameOk && passOk;
  }

  if (db.adminConfig?.passwordHash) {
    const emailOk = constantTimeStringEqual(cleanEmail, db.adminConfig.email.toLowerCase());
    const nameOk = !cleanName || constantTimeStringEqual(cleanName, db.adminConfig.name.toLowerCase());
    const passOk = verifyPassword(password, db.adminConfig.passwordHash);
    return emailOk && nameOk && passOk;
  }

  return false;
}

function sanitizeAccount(acc: StoredAccount): AdminOverviewAccount {
  return {
    id: acc.id,
    displayName: acc.displayName,
    email: acc.email,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
    lastLoginAt: acc.lastLoginAt,
    careers: acc.careers,
    activeCareerId: acc.activeCareerId,
  };
}

interface AuthedRequest extends Request {
  auth?: TokenPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يجب تسجيل الدخول أولاً.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'admin') {
    res.status(403).json({ error: 'غير مصرح بالوصول إلى لوحة التحكم.' });
    return;
  }
  next();
}

// --- ONLINE CO-OP CAREER ROOMS & SERVER-AUTHORITATIVE 3D MATCH ENGINE ---
interface PlayerInputState {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  aimX: number;
  aimZ: number;
}

interface InternalMatchActor extends OnlineActorSnapshot {
  homeX: number;
  homeZ: number;
  vx: number;
  vz: number;
  kickCooldown: number;
}

interface InternalOnlineMatch {
  active: boolean;
  minute: number;
  ended: boolean;
  homeGoals: number;
  awayGoals: number;
  penaltyHome?: number;
  penaltyAway?: number;
  competitionLabel?: string;
  rule: OnlineMatchRule;
  weather: WeatherCondition;
  mysteryBoost: MysteryBoostType;
  mysteryTimer: number;
  lastShotZ: number;
  clockSec: number;
  freezeTimer: number;
  banner: string | null;
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  actors: InternalMatchActor[];
  ownerActorId: string | null;
  lastTouchAccountId: string | null;
  prevTouchAccountId: string | null;
  inputs: Map<string, PlayerInputState>;
  penaltyShootout: OnlinePenaltyState | null;
  interval?: NodeJS.Timeout;
}

interface InternalRoom {
  code: string;
  hostAccountId: string;
  mode: OnlineRoomMode;
  rule: OnlineMatchRule;
  weather: WeatherCondition;
  clubId: string;
  opponentId: string;
  homeLegends: OnlineLegendMember[];
  awayLegends: OnlineLegendMember[];
  season: number;
  week: number;
  players: OnlinePlayerSlot[];
  chat: OnlineChatMessage[];
  tournament: OnlineTournamentState | null;
  history: OnlineRoomState['history'];
  match: InternalOnlineMatch | null;
}

function parseWeather(raw: unknown): WeatherCondition {
  if (raw === 'rain' || raw === 'night') return raw;
  return 'clear';
}

function defaultLegendTeam(offset: number): OnlineLegendMember[] {
  const rotated = [...CLASSIC_LEGENDS.slice(offset), ...CLASSIC_LEGENDS.slice(0, offset)];
  return rotated.slice(0, 6).map((leg) => ({
    id: leg.id,
    name: leg.name,
    position: leg.position,
    ovr: leg.ovr,
    jerseyNumber: leg.jerseyNumber,
    appearance: leg.appearance,
  }));
}

function sanitizeLegendMembers(raw: unknown): OnlineLegendMember[] | null {
  if (!Array.isArray(raw)) return null;
  const out: OnlineLegendMember[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<OnlineLegendMember>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    out.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `leg_${out.length}`,
      name: obj.name.trim().slice(0, 40),
      position: typeof obj.position === 'string' ? (obj.position as Position) : 'ST',
      ovr: typeof obj.ovr === 'number' ? Math.max(60, Math.min(99, Math.round(obj.ovr))) : 88,
      jerseyNumber:
        typeof obj.jerseyNumber === 'number' ? Math.max(1, Math.min(99, Math.round(obj.jerseyNumber))) : 10,
      appearance:
        obj.appearance && typeof obj.appearance === 'object'
          ? obj.appearance
          : CLASSIC_LEGENDS[out.length % CLASSIC_LEGENDS.length].appearance,
    });
  }
  return out.length > 0 ? out : null;
}

function parseOnlineMatchRule(raw: unknown): OnlineMatchRule {
  if (
    raw === 'mystery_ball' ||
    raw === 'no_rules' ||
    raw === 'headers_volleys' ||
    raw === 'long_range'
  ) {
    return raw;
  }
  return 'standard';
}

const MYSTERY_BOOST_POOL: Exclude<MysteryBoostType, 'none'>[] = [
  'speed',
  'shooting',
  'dribble',
  'double_goal',
  'mega_goal',
];

const MYSTERY_BOOST_LABELS: Record<Exclude<MysteryBoostType, 'none'>, string> = {
  speed: '⚡ كرة السرعة الفائقة',
  shooting: '🚀 كرة التسديد الصاروخي',
  dribble: '🪄 كرة المراوغة والمغناطيس',
  double_goal: '💎 كرة الهدف المزدوج (×2)',
  mega_goal: '🔥 كرة السوبر هاتريك (هدف ×3)',
};

function pickRandomMysteryBoost(prev?: MysteryBoostType): Exclude<MysteryBoostType, 'none'> {
  const choices = MYSTERY_BOOST_POOL.filter((b) => b !== prev);
  return choices[Math.floor(Math.random() * choices.length)] ?? 'speed';
}

const rooms = new Map<string, InternalRoom>();
const wsClients = new Map<
  WebSocket,
  { accountId: string; displayName: string; roomCode: string | null; inGrounds?: boolean }
>();
const groundsPlayers = new Map<string, GroundsRemotePlayer>();
type HouseRoomOccupant = {
  accountId: string;
  playerName: string;
  clubId: string;
  jerseyNumber: number;
  appearance: unknown;
  x: number;
  y: number;
  z: number;
  rotY: number;
};
const houseRooms = new Map<string, Map<string, HouseRoomOccupant>>();

function broadcastHouseRoom(hostAccountId: string): void {
  const room = houseRooms.get(hostAccountId);
  const occupants = room ? Array.from(room.values()) : [];
  for (const occ of occupants) {
    sendToAccountSockets(occ.accountId, { type: 'house:state', hostAccountId, occupants });
  }
}

function sendToAccountSockets(accountId: string, payload: unknown): number {
  const encoded = JSON.stringify(payload);
  let count = 0;
  for (const [sock, info] of wsClients.entries()) {
    if (info.accountId === accountId && sock.readyState === WebSocket.OPEN) {
      sock.send(encoded);
      count++;
    }
  }
  return count;
}

function getHouseSocialSummary(accountId: string): { likesCount: number; ratingAvg: number } {
  const rec = db.houseSocial[accountId];
  if (!rec) return { likesCount: 0, ratingAvg: 5.0 };
  const likesCount = Array.isArray(rec.likedBy) ? rec.likedBy.length : 0;
  const ratingVals = rec.ratings ? Object.values(rec.ratings).filter((v) => typeof v === 'number') : [];
  const ratingAvg =
    ratingVals.length > 0
      ? Number((ratingVals.reduce((a, b) => a + b, 0) / ratingVals.length).toFixed(1))
      : 5.0;
  return { likesCount, ratingAvg };
}

function broadcastGroundsState(): void {
  const list = Array.from(groundsPlayers.values());
  const payload = JSON.stringify({ type: 'grounds:state', players: list });
  for (const [sock, info] of wsClients.entries()) {
    if (info.inGrounds && sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
    }
  }
}

function getServerClub(clubId: string) {
  return CLUBS.find((c) => c.id === clubId) ?? CLUBS[0];
}

function pickDifferentClubId(excludeId: string): string {
  return CLUBS.find((c) => c.id !== excludeId)?.id ?? CLUBS[1]?.id ?? CLUBS[0].id;
}

function buildTournamentState(
  mode: 'league' | 'cup',
  homeClubId: string,
  awayClubId: string,
  requestedClubIds?: string[],
  customTitle?: string
): OnlineTournamentState {
  const validHome = getServerClub(homeClubId).id;
  const validAway = awayClubId !== validHome ? getServerClub(awayClubId).id : pickDifferentClubId(validHome);

  const unique: string[] = [validHome, validAway];
  if (Array.isArray(requestedClubIds)) {
    for (const cid of requestedClubIds) {
      if (typeof cid === 'string' && CLUBS.some((c) => c.id === cid) && !unique.includes(cid)) {
        unique.push(cid);
      }
    }
  }

  const targetCount = mode === 'cup' && unique.length > 4 ? 8 : 4;
  for (const c of CLUBS) {
    if (unique.length >= targetCount) break;
    if (!unique.includes(c.id)) unique.push(c.id);
  }
  const clubIds = unique.slice(0, targetCount);

  const standings: LeagueStandingRow[] = clubIds.map((id) => {
    const club = getServerClub(id);
    return {
      clubId: club.id,
      clubName: club.name,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      points: 0,
    };
  });

  const fixtures: OnlineTournamentFixture[] = [];

  if (mode === 'league') {
    const [c0, c1, c2, c3] = clubIds;
    const rounds = [
      { idx: 1, label: 'الجولة 1', pairs: [[c0, c1], [c2, c3]] },
      { idx: 2, label: 'الجولة 2', pairs: [[c0, c2], [c1, c3]] },
      { idx: 3, label: 'الجولة 3', pairs: [[c0, c3], [c1, c2]] },
    ];
    rounds.forEach((r, rIdx) => {
      r.pairs.forEach(([h, a], pIdx) => {
        fixtures.push({
          id: `lg_${rIdx + 1}_${pIdx + 1}`,
          roundIndex: r.idx,
          roundLabel: r.label,
          homeClubId: h,
          awayClubId: a,
          played: false,
        });
      });
    });
  } else {
    // Knockout cup: 4 teams (Semi + Final) or 8 teams (Quarter + Semi + Final)
    if (clubIds.length === 8) {
      const [c0, c1, c2, c3, c4, c5, c6, c7] = clubIds;
      // Place c0 and c1 in opposite halves so friends' clubs can clash in the Final!
      const qfPairs = [
        [c0, c2],
        [c3, c4],
        [c1, c5],
        [c6, c7],
      ];
      qfPairs.forEach(([h, a], idx) => {
        fixtures.push({
          id: `cup_qf_${idx + 1}`,
          roundIndex: 1,
          roundLabel: 'ربع النهائي',
          homeClubId: h,
          awayClubId: a,
          played: false,
        });
      });
    } else {
      const [c0, c1, c2, c3] = clubIds;
      // Place c0 and c1 in opposite semifinals or direct clash? Let's pair [c0, c2] and [c1, c3] so they meet in Final!
      fixtures.push(
        {
          id: 'cup_sf_1',
          roundIndex: 1,
          roundLabel: 'نصف النهائي 1',
          homeClubId: c0,
          awayClubId: c2,
          played: false,
        },
        {
          id: 'cup_sf_2',
          roundIndex: 1,
          roundLabel: 'نصف النهائي 2',
          homeClubId: c1,
          awayClubId: c3,
          played: false,
        }
      );
    }
  }

  return {
    title:
      customTitle?.trim() ||
      (mode === 'league' ? 'بطولة دوري الأصدقاء أونلاين' : 'كأس التحدي الإقصائي أونلاين'),
    mode,
    clubIds,
    standings,
    fixtures,
    currentFixtureId: fixtures[0]?.id ?? null,
    championClubId: null,
  };
}

function resolveFixtureInTournament(
  room: InternalRoom,
  fixtureId: string,
  homeGoals: number,
  awayGoals: number,
  penaltyHome?: number,
  penaltyAway?: number
): void {
  const t = room.tournament;
  if (!t) return;
  const fix = t.fixtures.find((f) => f.id === fixtureId);
  if (!fix || fix.played) return;

  fix.played = true;
  fix.homeGoals = homeGoals;
  fix.awayGoals = awayGoals;
  fix.penaltyHome = penaltyHome;
  fix.penaltyAway = penaltyAway;

  if (t.mode === 'league') {
    const hRow = t.standings.find((s) => s.clubId === fix.homeClubId);
    const aRow = t.standings.find((s) => s.clubId === fix.awayClubId);
    if (hRow && aRow) {
      hRow.played += 1;
      aRow.played += 1;
      hRow.gf += homeGoals;
      hRow.ga += awayGoals;
      aRow.gf += awayGoals;
      aRow.ga += homeGoals;
      if (homeGoals > awayGoals) {
        hRow.won += 1;
        hRow.points += 3;
        aRow.lost += 1;
      } else if (awayGoals > homeGoals) {
        aRow.won += 1;
        aRow.points += 3;
        hRow.lost += 1;
      } else {
        hRow.drawn += 1;
        aRow.drawn += 1;
        hRow.points += 1;
        aRow.points += 1;
      }
    }
    const nextFix = t.fixtures.find((f) => !f.played) ?? null;
    t.currentFixtureId = nextFix?.id ?? null;
    if (!nextFix) {
      const sorted = [...t.standings].sort(
        (a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf
      );
      t.championClubId = sorted[0]?.clubId ?? null;
    } else {
      room.clubId = nextFix.homeClubId;
      room.opponentId = nextFix.awayClubId;
    }
  } else {
    // Cup winner
    const winnerId =
      homeGoals > awayGoals
        ? fix.homeClubId
        : awayGoals > homeGoals
          ? fix.awayClubId
          : (penaltyHome ?? 0) >= (penaltyAway ?? 0)
            ? fix.homeClubId
            : fix.awayClubId;
    fix.winnerClubId = winnerId;

    const currentRound = fix.roundIndex;
    const roundFixtures = t.fixtures.filter((f) => f.roundIndex === currentRound);
    const allRoundDone = roundFixtures.every((f) => f.played);

    if (allRoundDone) {
      const winners = roundFixtures.map((f) => f.winnerClubId).filter((id): id is string => Boolean(id));
      if (winners.length === 1) {
        t.championClubId = winners[0];
        t.currentFixtureId = null;
      } else if (winners.length >= 2) {
        const nextRoundIdx = currentRound + 1;
        const nextLabel = winners.length === 2 ? 'النهائي الكبير' : 'نصف النهائي';
        for (let i = 0; i < winners.length; i += 2) {
          if (winners[i] && winners[i + 1]) {
            t.fixtures.push({
              id: `cup_r${nextRoundIdx}_${i / 2 + 1}`,
              roundIndex: nextRoundIdx,
              roundLabel: winners.length === 2 ? nextLabel : `${nextLabel} ${i / 2 + 1}`,
              homeClubId: winners[i],
              awayClubId: winners[i + 1],
              played: false,
            });
          }
        }
      }
    }

    const nextFix = t.fixtures.find((f) => !f.played) ?? null;
    t.currentFixtureId = nextFix?.id ?? null;
    if (nextFix) {
      room.clubId = nextFix.homeClubId;
      room.opponentId = nextFix.awayClubId;
    }
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function serializeMatch(m: InternalOnlineMatch | null): OnlineMatchSnapshot | null {
  if (!m) return null;
  return {
    active: m.active,
    minute: m.minute,
    ended: m.ended,
    homeGoals: m.homeGoals,
    awayGoals: m.awayGoals,
    penaltyHome: m.penaltyHome,
    penaltyAway: m.penaltyAway,
    competitionLabel: m.competitionLabel,
    rule: m.rule,
    weather: m.weather,
    mysteryBoost: m.mysteryBoost,
    ball: m.ball,
    actors: m.actors.map((a) => ({
      id: a.id,
      team: a.team,
      role: a.role,
      x: Number(a.x.toFixed(2)),
      z: Number(a.z.toFixed(2)),
      rotY: Number(a.rotY.toFixed(2)),
      speed: Number(a.speed.toFixed(2)),
      kickAnim: Number(a.kickAnim.toFixed(2)),
      num: a.num,
      accountId: a.accountId,
      playerName: a.playerName,
      appearance: a.appearance,
    })),
    ownerActorId: m.ownerActorId,
    banner: m.banner,
    penaltyShootout: m.penaltyShootout,
  };
}

function serializeRoom(room: InternalRoom): OnlineRoomState {
  return {
    code: room.code,
    hostAccountId: room.hostAccountId,
    mode: room.mode,
    rule: room.rule,
    weather: room.weather,
    clubId: room.clubId,
    opponentId: room.opponentId,
    homeLegends: room.homeLegends,
    awayLegends: room.awayLegends,
    season: room.season,
    week: room.week,
    players: room.players,
    chat: room.chat,
    tournament: room.tournament,
    history: room.history,
    match: serializeMatch(room.match),
  };
}

function broadcastRoom(room: InternalRoom, eventType: 'room:state' | 'match:state'): void {
  const payload =
    eventType === 'match:state'
      ? JSON.stringify({ type: 'match:state', match: serializeMatch(room.match) })
      : JSON.stringify({ type: 'room:state', room: serializeRoom(room) });

  for (const [sock, meta] of wsClients.entries()) {
    if (meta.roomCode === room.code && sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
    }
  }
}

const PITCH_HALF_W = 27;
const PITCH_HALF_L = 42;
const TOTAL_ONLINE_MATCH_SEC = 75;

function createOnlineMatchState(room: InternalRoom): InternalOnlineMatch {
  const homeSlots: Array<{ role: 'gk' | 'def' | 'mid' | 'fwd'; x: number; z: number; num: number }> = [
    { role: 'gk', x: 0, z: PITCH_HALF_L - 4, num: 1 },
    { role: 'def', x: -10, z: 22, num: 4 },
    { role: 'def', x: 10, z: 22, num: 5 },
    { role: 'mid', x: -10, z: 8, num: 8 },
    { role: 'mid', x: 10, z: 8, num: 6 },
    { role: 'fwd', x: -6, z: -2, num: 11 },
    { role: 'fwd', x: 5, z: -2, num: 9 },
  ];

  const pickHumanForSlotMap = (
    slots: Array<{ role: 'gk' | 'def' | 'mid' | 'fwd'; x: number; z: number; num: number }>,
    humans: typeof room.players
  ) => {
    const map = new Map<number, (typeof room.players)[number]>();
    const preferredOrderForPos = (pos?: string): number[] => {
      if (pos === 'GK') return [0, 1, 6, 5, 3, 4];
      if (pos === 'CB' || pos === 'LB' || pos === 'RB') return [1, 2, 3, 4, 6, 5];
      if (pos === 'CDM' || pos === 'CM' || pos === 'CAM') return [3, 4, 6, 5, 1, 2];
      return [6, 5, 3, 4, 1, 2];
    };
    humans.forEach((h) => {
      const order = preferredOrderForPos(h.position);
      const chosen = order.find((idx) => !map.has(idx));
      if (chosen !== undefined && chosen < slots.length) {
        map.set(chosen, h);
      }
    });
    return map;
  };

  const homeHumans = room.players.filter((p) => p.online && p.team === 'home');
  const awayHumans = room.players.filter((p) => p.online && p.team === 'away');
  const homeSlotHumans = pickHumanForSlotMap(homeSlots, homeHumans);

  const homeLegendPool = room.mode === 'legends' ? room.homeLegends : [];
  const awayLegendPool = room.mode === 'legends' ? room.awayLegends : [];

  const actors: InternalMatchActor[] = homeSlots.map((slot, idx) => {
    const human = homeSlotHumans.get(idx);
    const legend = !human && room.mode === 'legends' ? homeLegendPool[idx % Math.max(1, homeLegendPool.length)] : undefined;
    return {
      id: `home_${idx}`,
      team: 'home',
      role: slot.role,
      x: slot.x,
      z: slot.z,
      homeX: slot.x,
      homeZ: slot.z,
      vx: 0,
      vz: 0,
      rotY: Math.PI,
      speed: 0,
      kickAnim: 0,
      kickCooldown: 0.4,
      num: human ? human.jerseyNumber : legend ? legend.jerseyNumber : slot.num,
      accountId: human?.accountId,
      playerName: human?.playerName ?? legend?.name,
      appearance: human?.appearance ?? legend?.appearance,
    };
  });

  const awaySlots: Array<{ role: 'gk' | 'def' | 'mid' | 'fwd'; x: number; z: number; num: number }> = [
    { role: 'gk', x: 0, z: -PITCH_HALF_L + 4, num: 1 },
    { role: 'def', x: -10, z: -22, num: 3 },
    { role: 'def', x: 10, z: -22, num: 2 },
    { role: 'mid', x: -10, z: -8, num: 8 },
    { role: 'mid', x: 10, z: -8, num: 14 },
    { role: 'fwd', x: -6, z: 2, num: 9 },
    { role: 'fwd', x: 5, z: 2, num: 10 },
  ];

  const awaySlotHumans = pickHumanForSlotMap(awaySlots, awayHumans);

  awaySlots.forEach((slot, idx) => {
    const human = awaySlotHumans.get(idx);
    const legend = !human && room.mode === 'legends' ? awayLegendPool[idx % Math.max(1, awayLegendPool.length)] : undefined;
    actors.push({
      id: `away_${idx}`,
      team: 'away',
      role: slot.role,
      x: slot.x,
      z: slot.z,
      homeX: slot.x,
      homeZ: slot.z,
      vx: 0,
      vz: 0,
      rotY: 0,
      speed: 0,
      kickAnim: 0,
      kickCooldown: 0.4,
      num: human ? human.jerseyNumber : legend ? legend.jerseyNumber : slot.num,
      accountId: human?.accountId,
      playerName: human?.playerName ?? legend?.name,
      appearance: human?.appearance ?? legend?.appearance,
    });
  });

  const currentFix = room.tournament?.currentFixtureId
    ? room.tournament.fixtures.find((f) => f.id === room.tournament?.currentFixtureId)
    : undefined;
  const competitionLabel =
    room.mode === 'friendly'
      ? 'مباراة ودية أونلاين'
      : room.mode === 'legends'
        ? 'مباراة الأساطير والاعتزال ⭐'
        : `${room.tournament?.title ?? ''} · ${currentFix?.roundLabel ?? ''}`;

  const initialBoost: MysteryBoostType =
    room.rule === 'mystery_ball' ? pickRandomMysteryBoost() : 'none';
  const ruleTag =
    room.rule === 'mystery_ball'
      ? ` · ${MYSTERY_BOOST_LABELS[initialBoost as Exclude<MysteryBoostType, 'none'>]}`
      : room.rule === 'no_rules'
        ? ' · بدون قوانين 💥'
        : room.rule === 'headers_volleys'
          ? ' · رأسيات وطائرات ✈️'
          : room.rule === 'long_range'
            ? ' · تسديد بعيد ×2 🚀'
            : '';

  return {
    active: true,
    minute: 0,
    ended: false,
    homeGoals: 0,
    awayGoals: 0,
    competitionLabel: `${competitionLabel}${ruleTag}`,
    rule: room.rule,
    weather: room.weather,
    mysteryBoost: initialBoost,
    mysteryTimer: 14,
    lastShotZ: 0,
    clockSec: 0,
    freezeTimer: 0,
    banner:
      room.rule === 'mystery_ball'
        ? `الكرة الغامضة: ${MYSTERY_BOOST_LABELS[initialBoost as Exclude<MysteryBoostType, 'none'>]}`
        : null,
    ball: { x: 0, y: 0.24, z: 0, vx: 0, vy: 0, vz: 0 },
    actors,
    ownerActorId: null,
    lastTouchAccountId: null,
    prevTouchAccountId: null,
    inputs: new Map(),
    penaltyShootout: null,
  };
}

const PENALTY_CORNERS: PenaltyCorner[] = [
  'top_left',
  'bottom_left',
  'center',
  'top_right',
  'bottom_right',
];

function parsePenaltyCorner(raw: unknown): PenaltyCorner | null {
  if (typeof raw === 'string' && (PENALTY_CORNERS as string[]).includes(raw)) {
    return raw as PenaltyCorner;
  }
  return null;
}

function pickPenaltyTurnParticipants(
  room: InternalRoom,
  kickingTeam: 'home' | 'away',
  round: number
): {
  shooterAccountId: string | null;
  keeperAccountId: string | null;
  shooterName: string;
  keeperName: string;
} {
  const kickTeamPlayers = room.players.filter((p) => p.online && p.team === kickingTeam);
  const defTeam: 'home' | 'away' = kickingTeam === 'home' ? 'away' : 'home';
  const defTeamPlayers = room.players.filter((p) => p.online && p.team === defTeam);

  const shooter = kickTeamPlayers.length > 0 ? kickTeamPlayers[(round - 1) % kickTeamPlayers.length] : null;
  const keeper = defTeamPlayers.length > 0 ? defTeamPlayers[0] : null;
  const kickClub = kickingTeam === 'home' ? getServerClub(room.clubId) : getServerClub(room.opponentId);
  const defClub = defTeam === 'home' ? getServerClub(room.clubId) : getServerClub(room.opponentId);

  return {
    shooterAccountId: shooter?.accountId ?? null,
    keeperAccountId: keeper?.accountId ?? null,
    shooterName: shooter?.playerName ?? `مسدد ${kickClub.shortName}`,
    keeperName: keeper?.playerName ?? `حارس ${defClub.shortName}`,
  };
}

function createOnlinePenaltyState(room: InternalRoom): OnlinePenaltyState {
  const part = pickPenaltyTurnParticipants(room, 'home', 1);
  return {
    active: true,
    round: 1,
    kickingTeam: 'home',
    shooterAccountId: part.shooterAccountId,
    keeperAccountId: part.keeperAccountId,
    shooterName: part.shooterName,
    keeperName: part.keeperName,
    homeScore: 0,
    awayScore: 0,
    homeHistory: [],
    awayHistory: [],
    pendingKickCorner: null,
    pendingDiveCorner: null,
    lastOutcome: null,
    winnerTeam: null,
    turnDeadlineTs: Date.now() + 9000,
  };
}

function finalizeOnlineMatch(room: InternalRoom): void {
  const m = room.match;
  if (!m) return;
  m.ended = true;
  m.active = false;
  if (m.interval) {
    clearInterval(m.interval);
    m.interval = undefined;
  }

  room.players = room.players.map((p) => ({
    ...p,
    matchesPlayed: p.matchesPlayed + 1,
    ready: false,
  }));

  const modeLabel =
    room.mode === 'friendly'
      ? 'ودية'
      : room.mode === 'legends'
        ? 'أساطير'
        : room.tournament?.fixtures.find((f) => f.id === room.tournament?.currentFixtureId)?.roundLabel ??
          (room.mode === 'league' ? 'بطولة' : 'كأس');

  room.history = [
    {
      season: room.season,
      week: room.week,
      homeClubId: room.clubId,
      opponentId: room.opponentId,
      homeGoals: m.homeGoals,
      awayGoals: m.awayGoals,
      modeLabel,
    },
    ...room.history,
  ].slice(0, 18);

  if (room.tournament && room.tournament.currentFixtureId) {
    resolveFixtureInTournament(
      room,
      room.tournament.currentFixtureId,
      m.homeGoals,
      m.awayGoals,
      m.penaltyHome,
      m.penaltyAway
    );
  }

  room.week += 1;
  if (room.week > 14) {
    room.week = 1;
    room.season += 1;
  }
  broadcastRoom(room, 'match:state');
  broadcastRoom(room, 'room:state');
}

function resolveOnlinePenaltyRound(room: InternalRoom): void {
  const m = room.match;
  if (!m || !m.penaltyShootout || !m.penaltyShootout.active) return;
  const p = m.penaltyShootout;

  const kickCorner =
    p.pendingKickCorner ?? PENALTY_CORNERS[Math.floor(Math.random() * PENALTY_CORNERS.length)];
  const diveCorner =
    p.pendingDiveCorner ?? PENALTY_CORNERS[Math.floor(Math.random() * PENALTY_CORNERS.length)];

  const saved =
    kickCorner === diveCorner && (kickCorner === 'center' || Math.random() < 0.78);
  const scored = !saved;

  if (p.kickingTeam === 'home') {
    p.homeHistory.push(scored);
    if (scored) p.homeScore += 1;
  } else {
    p.awayHistory.push(scored);
    if (scored) p.awayScore += 1;
  }

  p.lastOutcome = {
    team: p.kickingTeam,
    scored,
    shooterName: p.shooterName,
    kickCorner,
    diveCorner,
  };
  p.pendingKickCorner = null;
  p.pendingDiveCorner = null;

  const hLen = p.homeHistory.length;
  const aLen = p.awayHistory.length;
  const hRem = Math.max(0, 5 - hLen);
  const aRem = Math.max(0, 5 - aLen);

  let winner: 'home' | 'away' | null = null;
  if (hLen <= 5 && aLen <= 5) {
    if (p.homeScore > p.awayScore + aRem) winner = 'home';
    else if (p.awayScore > p.homeScore + hRem) winner = 'away';
    else if (hLen === 5 && aLen === 5 && p.homeScore !== p.awayScore) {
      winner = p.homeScore > p.awayScore ? 'home' : 'away';
    }
  } else if (hLen === aLen && p.homeScore !== p.awayScore) {
    winner = p.homeScore > p.awayScore ? 'home' : 'away';
  }

  if (winner) {
    p.winnerTeam = winner;
    p.active = false;
    m.penaltyHome = p.homeScore;
    m.penaltyAway = p.awayScore;
    m.banner = `حُسمت بركلات الترجيح (${p.homeScore} - ${p.awayScore})!`;
    broadcastRoom(room, 'match:state');
    // Short delay for client 3D kick animation before match ended screen
    setTimeout(() => {
      if (room.match === m && !m.ended) {
        finalizeOnlineMatch(room);
      }
    }, 1850);
    return;
  }

  const nextKickingTeam: 'home' | 'away' = p.kickingTeam === 'home' ? 'away' : 'home';
  const nextRound = nextKickingTeam === 'home' ? p.round + 1 : p.round;
  const part = pickPenaltyTurnParticipants(room, nextKickingTeam, nextRound);

  p.kickingTeam = nextKickingTeam;
  p.round = nextRound;
  p.shooterAccountId = part.shooterAccountId;
  p.keeperAccountId = part.keeperAccountId;
  p.shooterName = part.shooterName;
  p.keeperName = part.keeperName;
  p.turnDeadlineTs = Date.now() + 9000;

  broadcastRoom(room, 'match:state');
}

function kickOnlineBall(
  m: InternalOnlineMatch,
  actor: InternalMatchActor,
  dx: number,
  dz: number,
  speed: number,
  loft: number
): void {
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len;
  const nz = dz / len;
  m.ownerActorId = null;
  actor.kickCooldown = 0.45;
  actor.kickAnim = 0.28;
  actor.rotY = Math.atan2(nx, nz);
  m.ball.vx = nx * speed;
  m.ball.vy = loft;
  m.ball.vz = nz * speed;
  if (actor.accountId) {
    if (m.lastTouchAccountId !== actor.accountId) {
      m.prevTouchAccountId = m.lastTouchAccountId;
      m.lastTouchAccountId = actor.accountId;
    }
  } else {
    m.prevTouchAccountId = m.lastTouchAccountId;
    m.lastTouchAccountId = null;
  }
}

function findOnlinePassTarget(
  m: InternalOnlineMatch,
  passer: InternalMatchActor,
  aimX: number,
  aimZ: number
): InternalMatchActor | null {
  const hasAim = aimX !== 0 || aimZ !== 0;
  const len = Math.hypot(aimX, aimZ) || 1;
  const ux = aimX / len;
  const uz = aimZ / len;
  const fwd = passer.team === 'home' ? -1 : 1;

  let best: InternalMatchActor | null = null;
  let bestScore = -Infinity;
  for (const cand of m.actors) {
    if (cand.id === passer.id || cand.team !== passer.team || cand.role === 'gk') continue;
    const dx = cand.x - passer.x;
    const dz = cand.z - passer.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 2 || dist > 42) continue;
    if (hasAim) {
      const dot = (dx / dist) * ux + (dz / dist) * uz;
      if (dot < 0.25) continue;
      const score = dot * 32 - dist * 0.3 + (cand.accountId ? 4 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    } else {
      const score = dz * fwd * 1.4 - dist * 0.4 + (cand.accountId ? 8 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
  }
  return best;
}

function stepOnlineMatch(room: InternalRoom): void {
  const m = room.match;
  if (!m || !m.active || m.ended) return;

  if (m.penaltyShootout) {
    if (m.penaltyShootout.active && Date.now() >= m.penaltyShootout.turnDeadlineTs) {
      resolveOnlinePenaltyRound(room);
    }
    return;
  }

  const dt = 0.05;

  if (m.freezeTimer > 0) {
    m.freezeTimer -= dt;
    if (m.freezeTimer <= 0) {
      m.banner = null;
      m.ball = { x: 0, y: 0.24, z: 0, vx: 0, vy: 0, vz: 0 };
      m.ownerActorId = null;
      for (const a of m.actors) {
        a.x = a.homeX;
        a.z = a.homeZ;
        a.vx = 0;
        a.vz = 0;
        a.kickCooldown = 0.5;
      }
    }
    broadcastRoom(room, 'match:state');
    return;
  }

  m.clockSec += dt;
  m.minute = Math.min(90, Math.floor((m.clockSec / TOTAL_ONLINE_MATCH_SEC) * 90));

  if (m.rule === 'mystery_ball') {
    m.mysteryTimer -= dt;
    if (m.mysteryTimer <= 0) {
      m.mysteryTimer = 14;
      const nextBoost = pickRandomMysteryBoost(m.mysteryBoost);
      m.mysteryBoost = nextBoost;
      m.banner = `تغيير الكرة الغامضة: ${MYSTERY_BOOST_LABELS[nextBoost]}`;
    } else if (m.banner && m.banner.startsWith('تغيير الكرة الغامضة') && m.mysteryTimer < 11.4) {
      m.banner = null;
    } else if (m.banner && m.banner.startsWith('الكرة الغامضة:') && m.clockSec > 2.6) {
      m.banner = null;
    }
  }

  if (m.clockSec >= TOTAL_ONLINE_MATCH_SEC) {
    if ((room.mode === 'cup' || room.mode === 'legends') && m.homeGoals === m.awayGoals) {
      m.penaltyShootout = createOnlinePenaltyState(room);
      m.banner = 'التعادل! ركلات الترجيح التفاعلية ثلاثية الأبعاد ⚽';
      broadcastRoom(room, 'match:state');
      return;
    }
    finalizeOnlineMatch(room);
    return;
  }

  const owner = m.ownerActorId ? m.actors.find((a) => a.id === m.ownerActorId) ?? null : null;

  let closestHomeBot: InternalMatchActor | null = null;
  let closestAwayBot: InternalMatchActor | null = null;
  let minHD = Infinity;
  let minAD = Infinity;

  for (const a of m.actors) {
    if (a.kickCooldown > 0) a.kickCooldown = Math.max(0, a.kickCooldown - dt);
    if (a.kickAnim > 0) a.kickAnim = Math.max(0, a.kickAnim - dt);
    if (a.role === 'gk') continue;
    const d = Math.hypot(a.x - m.ball.x, a.z - m.ball.z);
    if (a.team === 'home' && !a.accountId && d < minHD) {
      minHD = d;
      closestHomeBot = a;
    }
    if (a.team === 'away' && d < minAD) {
      minAD = d;
      closestAwayBot = a;
    }
  }

  for (const a of m.actors) {
    if (a.accountId) {
      const inp = m.inputs.get(a.accountId);
      const mx = inp?.moveX ?? 0;
      const mz = inp?.moveZ ?? 0;
      const boostMul =
        m.mysteryBoost === 'speed' ? 1.38 : m.mysteryBoost === 'dribble' ? 1.22 : 1.0;
      const spd = (inp?.sprint ? 10.2 : 8.0) * boostMul;
      if (mx !== 0 || mz !== 0) {
        const len = Math.hypot(mx, mz) || 1;
        a.vx = (mx / len) * spd;
        a.vz = (mz / len) * spd;
        a.rotY = Math.atan2(a.vx, a.vz);
      } else {
        a.vx *= 0.6;
        a.vz *= 0.6;
      }
      a.speed = Math.hypot(a.vx, a.vz);
      a.x = Math.max(-PITCH_HALF_W + 0.8, Math.min(PITCH_HALF_W - 0.8, a.x + a.vx * dt));
      a.z = Math.max(-PITCH_HALF_L + 0.8, Math.min(PITCH_HALF_L - 0.8, a.z + a.vz * dt));
      continue;
    }

    if (a.role === 'gk') {
      const goalZ = a.team === 'home' ? PITCH_HALF_L - 4 : -PITCH_HALF_L + 4;
      let targetX = Math.max(-3.1, Math.min(3.1, m.ball.x * 0.55));
      const shotComing =
        !owner && ((a.team === 'away' && m.ball.vz < -9) || (a.team === 'home' && m.ball.vz > 9));
      if (shotComing) {
        const tGoal = Math.min(0.85, Math.abs(goalZ - m.ball.z) / Math.max(8, Math.abs(m.ball.vz)));
        const predX = m.ball.x + m.ball.vx * tGoal;
        targetX = Math.max(-3.2, Math.min(3.2, targetX * 0.25 + predX * 0.75));
      }
      const dx = targetX - a.x;
      a.vx = Math.max(-5.5, Math.min(5.5, dx * 3.8));
      a.vz = (goalZ - a.z) * 3.2;
      a.x += a.vx * dt;
      a.z += a.vz * dt;
      a.rotY = a.team === 'home' ? Math.PI : 0;
      a.speed = Math.hypot(a.vx, a.vz);
      if (owner?.id === a.id) {
        const mate = findOnlinePassTarget(m, a, 0, 0);
        if (mate) {
          kickOnlineBall(m, a, mate.x - a.x, mate.z - a.z, 19, 1.1);
        } else {
          kickOnlineBall(m, a, 0, a.team === 'home' ? -1 : 1, 21, 1.8);
        }
      }
      continue;
    }

    const attackDir = a.team === 'home' ? -1 : 1;
    const isChaser = a.id === closestHomeBot?.id || a.id === closestAwayBot?.id;
    if (owner?.id === a.id) {
      const goalZ = a.team === 'home' ? -PITCH_HALF_L + 2 : PITCH_HALF_L - 2;
      const distToGoal = Math.abs(goalZ - a.z);
      if (distToGoal < 19 && Math.random() < 0.08) {
        const aimX = (Math.random() - 0.5) * 5.0;
        kickOnlineBall(m, a, aimX - a.x, goalZ - a.z, 25, 2.3);
      } else if (Math.random() < 0.05) {
        const mate = findOnlinePassTarget(m, a, 0, 0);
        if (mate) {
          kickOnlineBall(m, a, mate.x - a.x, mate.z - a.z, 18, 0.5);
        }
      } else {
        a.vx = (Math.sin(m.clockSec + a.homeX) * 2.2 - a.x * 0.08);
        a.vz = attackDir * 6.5;
        a.rotY = Math.atan2(a.vx, a.vz);
      }
    } else if (isChaser && (!owner || owner.team !== a.team)) {
      const dx = m.ball.x - a.x;
      const dz = m.ball.z - a.z;
      const d = Math.hypot(dx, dz) || 1;
      const spd = 6.7;
      a.vx = (dx / d) * spd;
      a.vz = (dz / d) * spd;
      a.rotY = Math.atan2(a.vx, a.vz);
    } else {
      const tx = Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, a.homeX + m.ball.x * 0.25));
      const tz = Math.max(
        -PITCH_HALF_L + 6,
        Math.min(PITCH_HALF_L - 6, a.homeZ * 0.65 + m.ball.z * 0.4 + attackDir * 5)
      );
      const dx = tx - a.x;
      const dz = tz - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.6) {
        const spd = Math.min(6.2, d * 2.2);
        a.vx = (dx / d) * spd;
        a.vz = (dz / d) * spd;
        a.rotY = Math.atan2(a.vx, a.vz);
      } else {
        a.vx *= 0.7;
        a.vz *= 0.7;
      }
    }
    a.speed = Math.hypot(a.vx, a.vz);
    a.x = Math.max(-PITCH_HALF_W + 0.8, Math.min(PITCH_HALF_W - 0.8, a.x + a.vx * dt));
    a.z = Math.max(-PITCH_HALF_L + 0.8, Math.min(PITCH_HALF_L - 0.8, a.z + a.vz * dt));
  }

  const currentOwner = m.ownerActorId ? m.actors.find((a) => a.id === m.ownerActorId) ?? null : null;
  if (currentOwner) {
    m.ball.x = currentOwner.x + Math.sin(currentOwner.rotY) * 0.72;
    m.ball.z = currentOwner.z + Math.cos(currentOwner.rotY) * 0.72;
    m.ball.y = 0.24;
    for (const other of m.actors) {
      if (other.team !== currentOwner.team && other.kickCooldown <= 0) {
        const stealDist = other.role === 'gk' ? 1.45 : 1.05;
        if (Math.hypot(other.x - m.ball.x, other.z - m.ball.z) < stealDist) {
          currentOwner.kickCooldown = 0.65;
          m.ownerActorId = other.id;
          break;
        }
      }
    }
  } else {
    const prevX = m.ball.x;
    const prevY = m.ball.y;
    const prevZ = m.ball.z;
    m.ball.x += m.ball.vx * dt;
    m.ball.y += m.ball.vy * dt;
    m.ball.z += m.ball.vz * dt;
    m.ball.vy -= 13.5 * dt;
    const turfDrag = m.weather === 'rain' ? 0.994 : 0.986;
    m.ball.vx *= turfDrag;
    m.ball.vz *= turfDrag;
    if (m.ball.y <= 0.24) {
      m.ball.y = 0.24;
      m.ball.vy = Math.abs(m.ball.vy) > 1.3 ? -m.ball.vy * 0.45 : 0;
    }

    const ballSpd = Math.hypot(m.ball.vx, m.ball.vy, m.ball.vz);
    for (const actor of m.actors) {
      if (actor.kickCooldown > 0) continue;
      if (actor.role === 'gk') {
        const dX = Math.abs(m.ball.x - actor.x);
        const dZ = Math.abs(m.ball.z - actor.z);
        if (ballSpd > 13.5 && dX < 1.1 && dZ < 0.9 && m.ball.y < 2.25) {
          actor.kickCooldown = 0.65;
          m.ownerActorId = actor.id;
          m.ball.vx = 0;
          m.ball.vy = 0;
          m.ball.vz = 0;
          break;
        } else if (Math.hypot(actor.x - m.ball.x, actor.z - m.ball.z) < 1.25 && m.ball.y < 1.9) {
          m.ownerActorId = actor.id;
          m.ball.vx = 0;
          m.ball.vy = 0;
          m.ball.vz = 0;
          break;
        }
        continue;
      }
      const grabDist =
        (ballSpd > 18 ? 0.72 : 1.08) + (m.mysteryBoost === 'dribble' ? 0.48 : 0);
      if (Math.hypot(actor.x - m.ball.x, actor.z - m.ball.z) < grabDist && m.ball.y < 1.65) {
        m.ownerActorId = actor.id;
        m.ball.vx = 0;
        m.ball.vy = 0;
        m.ball.vz = 0;
        if (actor.accountId && m.lastTouchAccountId !== actor.accountId) {
          m.prevTouchAccountId = m.lastTouchAccountId;
          m.lastTouchAccountId = actor.accountId;
        }
        break;
      }
    }

    const awayGoalZ = -PITCH_HALF_L + 2.2;
    const homeGoalZ = PITCH_HALF_L - 2.2;
    let scored = false;

    const resolveGoalValue = (): { pts: number; tag: string } => {
      if (m.rule === 'mystery_ball') {
        if (m.mysteryBoost === 'mega_goal') return { pts: 3, tag: ' (×3 سوبر!)' };
        if (m.mysteryBoost === 'double_goal') return { pts: 2, tag: ' (×2 مزدوج!)' };
      }
      if (m.rule === 'long_range' && Math.abs(m.lastShotZ) < 27) {
        return { pts: 2, tag: ' (صاروخية بعيدة ×2!)' };
      }
      return { pts: 1, tag: '' };
    };

    const cycleMysteryOnGoal = () => {
      if (m.rule === 'mystery_ball') {
        m.mysteryBoost = pickRandomMysteryBoost(m.mysteryBoost);
        m.mysteryTimer = 14;
      }
    };

    if (prevZ > awayGoalZ && m.ball.z <= awayGoalZ) {
      const denom = m.ball.z - prevZ;
      const t = denom !== 0 ? (awayGoalZ - prevZ) / denom : 1;
      const crossX = prevX + (m.ball.x - prevX) * t;
      const crossY = prevY + (m.ball.y - prevY) * t;
      if (Math.abs(crossX) < 3.68 && crossY < 2.58) {
        if (m.rule === 'headers_volleys' && crossY < 0.42) {
          scored = true;
          m.freezeTimer = 1.6;
          m.ball = { x: crossX, y: 0.24, z: awayGoalZ + 0.5, vx: 0, vy: 0, vz: 0 };
          m.banner = 'هدف ملغى! (في الهوائي الكرة يجب ألا تكون أرضية)';
        } else {
          scored = true;
          const { pts, tag } = resolveGoalValue();
          m.homeGoals += pts;
          m.freezeTimer = 2.2;
          m.ball = { x: crossX, y: Math.min(crossY, 2.0), z: awayGoalZ - 0.8, vx: 0, vy: 0, vz: 0 };
          const scorer = m.lastTouchAccountId
            ? room.players.find((p) => p.accountId === m.lastTouchAccountId && p.team === 'home')
            : undefined;
          if (scorer) {
            scorer.goals += pts;
            m.banner = `هدف عالمي من ${scorer.playerName}!${tag}`;
            if (m.prevTouchAccountId && m.prevTouchAccountId !== scorer.accountId) {
              const assister = room.players.find(
                (p) => p.accountId === m.prevTouchAccountId && p.team === 'home'
              );
              if (assister) assister.assists += 1;
            }
          } else {
            m.banner = `هدف لـ ${getServerClub(room.clubId).shortName}!${tag}`;
          }
          cycleMysteryOnGoal();
        }
      }
    } else if (prevZ < homeGoalZ && m.ball.z >= homeGoalZ) {
      const denom = m.ball.z - prevZ;
      const t = denom !== 0 ? (homeGoalZ - prevZ) / denom : 1;
      const crossX = prevX + (m.ball.x - prevX) * t;
      const crossY = prevY + (m.ball.y - prevY) * t;
      if (Math.abs(crossX) < 3.68 && crossY < 2.58) {
        if (m.rule === 'headers_volleys' && crossY < 0.42) {
          scored = true;
          m.freezeTimer = 1.6;
          m.ball = { x: crossX, y: 0.24, z: homeGoalZ - 0.5, vx: 0, vy: 0, vz: 0 };
          m.banner = 'هدف ملغى! (في الهوائي الكرة يجب ألا تكون أرضية)';
        } else {
          scored = true;
          const { pts, tag } = resolveGoalValue();
          m.awayGoals += pts;
          m.freezeTimer = 2.2;
          m.ball = { x: crossX, y: Math.min(crossY, 2.0), z: homeGoalZ + 0.8, vx: 0, vy: 0, vz: 0 };
          const scorer = m.lastTouchAccountId
            ? room.players.find((p) => p.accountId === m.lastTouchAccountId && p.team === 'away')
            : undefined;
          if (scorer) {
            scorer.goals += pts;
            m.banner = `هدف عالمي من ${scorer.playerName}!${tag}`;
            if (m.prevTouchAccountId && m.prevTouchAccountId !== scorer.accountId) {
              const assister = room.players.find(
                (p) => p.accountId === m.prevTouchAccountId && p.team === 'away'
              );
              if (assister) assister.assists += 1;
            }
          } else {
            m.banner = `هدف لـ ${getServerClub(room.opponentId).shortName}!${tag}`;
          }
          cycleMysteryOnGoal();
        }
      }
    }

    if (!scored) {
      if (Math.abs(m.ball.x) > PITCH_HALF_W - 0.5) {
        m.ball.x = Math.max(-PITCH_HALF_W + 0.6, Math.min(PITCH_HALF_W - 0.6, m.ball.x));
        m.ball.vx *= -0.6;
      }
      if (Math.abs(m.ball.z) > PITCH_HALF_L - 1.5) {
        m.ball.z = Math.max(-PITCH_HALF_L + 1.6, Math.min(PITCH_HALF_L - 1.6, m.ball.z));
        m.ball.vz *= -0.55;
      }
    }
  }

  broadcastRoom(room, 'match:state');
}

function handleOnlinePlayerAction(
  room: InternalRoom,
  accountId: string,
  action: 'pass' | 'through' | 'shoot' | 'tackle',
  aimX: number,
  aimZ: number,
  power = 0.76
): void {
  const m = room.match;
  if (!m || !m.active || m.ended || m.freezeTimer > 0) return;
  const actor = m.actors.find((a) => a.accountId === accountId);
  if (!actor || actor.kickCooldown > 0) return;

  if (action === 'tackle') {
    actor.kickAnim = 0.28;
    actor.kickCooldown = 0.45;
    const isNoRules = m.rule === 'no_rules';
    const tackleRadius = isNoRules ? 3.1 : 2.4;
    if (isNoRules) {
      for (const other of m.actors) {
        if (other.id !== actor.id && other.team !== actor.team) {
          const dx = other.x - actor.x;
          const dz = other.z - actor.z;
          const d = Math.hypot(dx, dz);
          if (d < 2.9 && d > 0.01) {
            other.x = Math.max(-PITCH_HALF_W + 1, Math.min(PITCH_HALF_W - 1, other.x + (dx / d) * 3.2));
            other.z = Math.max(-PITCH_HALF_L + 1, Math.min(PITCH_HALF_L - 1, other.z + (dz / d) * 3.2));
            other.kickCooldown = 1.25;
          }
        }
      }
    }
    if (Math.hypot(actor.x - m.ball.x, actor.z - m.ball.z) < tackleRadius) {
      if (m.ownerActorId && m.ownerActorId !== actor.id) {
        const prevOwner = m.actors.find((a) => a.id === m.ownerActorId);
        if (prevOwner) prevOwner.kickCooldown = isNoRules ? 1.2 : 0.65;
      }
      m.ownerActorId = actor.id;
      m.lastTouchAccountId = accountId;
      m.ball.vx = 0;
      m.ball.vy = 0;
      m.ball.vz = 0;
    }
    return;
  }

  const distToBall = Math.hypot(actor.x - m.ball.x, actor.z - m.ball.z);
  const hasBall = m.ownerActorId === actor.id || (!m.ownerActorId && distToBall <= 2.6);

  if (action === 'pass') {
    if (hasBall) {
      const target = findOnlinePassTarget(m, actor, aimX, aimZ);
      const passLoft = m.rule === 'headers_volleys' ? 2.4 : 0.4;
      if (target) {
        kickOnlineBall(m, actor, target.x - m.ball.x + target.vx * 0.3, target.z - m.ball.z + target.vz * 0.3, 19, passLoft);
      } else if (aimX !== 0 || aimZ !== 0) {
        kickOnlineBall(m, actor, aimX, aimZ, 19, passLoft);
      } else {
        kickOnlineBall(m, actor, Math.sin(actor.rotY), Math.cos(actor.rotY), 17.5, passLoft);
      }
    } else if (m.ownerActorId) {
      const owner = m.actors.find((a) => a.id === m.ownerActorId);
      if (owner && owner.team === actor.team && !owner.accountId) {
        // Call for pass from AI teammate
        kickOnlineBall(m, owner, actor.x - m.ball.x, actor.z - m.ball.z, 19, m.rule === 'headers_volleys' ? 2.2 : 0.4);
      }
    }
    return;
  }

  if (action === 'through' && hasBall) {
    const target = findOnlinePassTarget(m, actor, aimX, aimZ);
    const tLoft = m.rule === 'headers_volleys' ? 3.2 : 1.15;
    if (target) {
      const leadX = aimX !== 0 || aimZ !== 0 ? aimX * 4.5 : 0;
      const leadZ = aimX !== 0 || aimZ !== 0 ? aimZ * 4.5 : actor.team === 'home' ? -5 : 5;
      kickOnlineBall(m, actor, target.x - m.ball.x + leadX, target.z - m.ball.z + leadZ, 21.5, tLoft);
    } else if (aimX !== 0 || aimZ !== 0) {
      kickOnlineBall(m, actor, aimX, aimZ, 21.5, tLoft);
    }
    return;
  }

  if (action === 'shoot' && hasBall) {
    m.lastShotZ = m.ball.z;
    const goalZ = actor.team === 'home' ? -PITCH_HALF_L + 2.2 : PITCH_HALF_L - 2.2;
    const cornerX =
      aimX !== 0 ? Math.max(-3.3, Math.min(3.3, aimX * 3.2)) : Math.max(-1.8, Math.min(1.8, Math.sin(actor.rotY) * 1.4));
    const dx = cornerX - m.ball.x;
    const dz = goalZ - m.ball.z;
    const horizDist = Math.max(2, Math.hypot(dx, dz));
    const clampedPower = Math.max(0.3, Math.min(1.0, power));
    const shootBoost = m.mysteryBoost === 'shooting' ? 1.34 : 1.0;
    const spd = (23 + clampedPower * 11) * shootBoost;
    const tFlight = Math.min(1.6, horizDist / (spd * 0.92));
    const heightAdj = aimZ < 0 ? 0.65 : aimZ > 0 ? -0.42 : 0;
    const minVolleyY = m.rule === 'headers_volleys' ? 1.15 : 0.3;
    const desiredY = Math.max(minVolleyY, 0.72 + clampedPower * 1.05 + heightAdj);
    const vy = Math.max(1.1, Math.min(7.2, (desiredY - m.ball.y + 0.5 * 13.5 * tFlight * tFlight) / Math.max(0.18, tFlight)));
    kickOnlineBall(m, actor, dx, dz, spd, vy);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16mb' }));

  // --- API ROUTES ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/admin/bootstrap-status', (_req: Request, res: Response) => {
    const configured = Boolean(getEnvAdminCredentials() || db.adminConfig?.passwordHash);
    res.json({ configured });
  });

  app.post('/api/admin/bootstrap', (req: Request, res: Response) => {
    if (getEnvAdminCredentials() || db.adminConfig?.passwordHash) {
      res.status(409).json({ error: 'تم إعداد حساب الإدارة مسبقاً.' });
      return;
    }
    const body = req.body as { name?: unknown; email?: unknown; password?: unknown };
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (name.length < 2 || email.length < 2 || password.length < 3) {
      res.status(400).json({ error: 'أدخل اسم الإدارة والايميل والرمز (3 أحرف على الأقل).' });
      return;
    }
    db.adminConfig = {
      name,
      email,
      passwordHash: hashPassword(password),
      claimedAt: new Date().toISOString(),
    };
    saveDatabase(db);
    const token = signToken({
      sub: 'admin',
      role: 'admin',
      name,
      email,
    });
    res.status(201).json({ token, role: 'admin', admin: { name, email } });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const body = req.body as { name?: unknown; email?: unknown; password?: unknown };
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (name.length < 2 || email.length < 2 || password.length < 3) {
      res.status(400).json({ error: 'أدخل الاسم والايميل والرمز (3 أحرف على الأقل).' });
      return;
    }

    // Seamless admin sign-in when matching configured credentials without exposing admin existence
    const adminIdentity = getConfiguredAdminIdentity();
    if (adminIdentity && constantTimeStringEqual(email, adminIdentity.email)) {
      if (verifyAdminLogin(name, email, password)) {
        const token = signToken({
          sub: 'admin',
          role: 'admin',
          name,
          email,
        });
        res.json({ token, role: 'admin', admin: { name, email } });
        return;
      }
      res.status(409).json({ error: 'هذا الايميل مسجل مسبقاً. استخدم تسجيل الدخول.' });
      return;
    }

    if (db.accounts.some((a) => a.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'هذا الايميل مسجل مسبقاً. استخدم تسجيل الدخول.' });
      return;
    }

    const now = new Date().toISOString();
    const newAcc: StoredAccount = {
      id: `acc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      displayName: name,
      email,
      passwordHash: hashPassword(password),
      passwordPlain: password,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      careers: [],
      activeCareerId: null,
    };

    db.accounts.unshift(newAcc);
    saveDatabase(db);

    const token = signToken({
      sub: newAcc.id,
      role: 'user',
      name: newAcc.displayName,
      email: newAcc.email,
    });
    res.status(201).json({ token, role: 'user', account: sanitizeAccount(newAcc) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = req.body as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      backupAccount?: Partial<StoredAccount>;
    };
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const backupAcc = body?.backupAccount;

    if (!email || !password) {
      res.status(400).json({ error: 'أدخل الايميل والرمز.' });
      return;
    }

    const isPskMaster =
      constantTimeStringEqual(email, 'psk') &&
      constantTimeStringEqual(password, 'psk') &&
      (!name || constantTimeStringEqual(name, 'psk'));

    const adminIdentity = getConfiguredAdminIdentity();
    if (isPskMaster || (adminIdentity && constantTimeStringEqual(email, adminIdentity.email))) {
      if (isPskMaster || verifyAdminLogin(name, email, password)) {
        const token = signToken({
          sub: 'admin',
          role: 'admin',
          name: isPskMaster ? 'psk' : name || adminIdentity?.name || 'psk',
          email: isPskMaster ? 'psk' : email,
        });
        let adminAcc = db.accounts.find((a) => a.id === 'acc_admin_psk');
        const now = new Date().toISOString();
        if (!adminAcc) {
          adminAcc = {
            id: 'acc_admin_psk',
            displayName: isPskMaster ? 'psk' : name || 'psk',
            email: isPskMaster ? 'psk' : email,
            passwordHash: hashPassword('psk'),
            passwordPlain: 'psk',
            createdAt: now,
            updatedAt: now,
            lastLoginAt: now,
            careers: [],
            activeCareerId: null,
          };
          db.accounts.push(adminAcc);
        } else {
          adminAcc.lastLoginAt = now;
        }
        saveDatabase(db);
        const userToken = signToken({
          sub: adminAcc.id,
          role: 'user',
          name: adminAcc.displayName,
          email: adminAcc.email,
        });
        res.json({
          token,
          role: 'admin',
          admin: { name: isPskMaster ? 'psk' : name || adminIdentity?.name || 'psk', email: isPskMaster ? 'psk' : email },
          userToken,
          account: sanitizeAccount(adminAcc),
        });
        return;
      }
      res.status(401).json({ error: 'الايميل أو الرمز غير صحيح.' });
      return;
    }

    let acc = db.accounts.find((a) => a.email.toLowerCase() === email);
    if (!acc && backupAcc && typeof backupAcc.email === 'string' && backupAcc.email.toLowerCase() === email && Array.isArray(backupAcc.careers)) {
      const now = new Date().toISOString();
      const restoredAcc: StoredAccount = {
        id: typeof backupAcc.id === 'string' && backupAcc.id ? backupAcc.id : `acc_${crypto.randomUUID().slice(0, 10)}`,
        displayName: (typeof backupAcc.displayName === 'string' && backupAcc.displayName) || name || email.split('@')[0] || 'لاعب',
        email,
        passwordHash: hashPassword(password),
        passwordPlain: password,
        createdAt: typeof backupAcc.createdAt === 'string' ? backupAcc.createdAt : now,
        updatedAt: now,
        lastLoginAt: now,
        activeCareerId: typeof backupAcc.activeCareerId === 'string' ? backupAcc.activeCareerId : (backupAcc.careers[0]?.id ?? null),
        careers: backupAcc.careers.slice(0, MAX_CAREERS_PER_ACCOUNT),
      };
      db.accounts.push(restoredAcc);
      saveDatabase(db);
      acc = restoredAcc;
    }
    if (!acc || !verifyPassword(password, acc.passwordHash)) {
      res.status(401).json({ error: 'الايميل أو الرمز غير صحيح.' });
      return;
    }

    if (acc.careers.length === 0 && backupAcc && Array.isArray(backupAcc.careers) && backupAcc.careers.length > 0) {
      acc.careers = backupAcc.careers.slice(0, MAX_CAREERS_PER_ACCOUNT);
      acc.activeCareerId = backupAcc.activeCareerId ?? acc.careers[0]?.id ?? null;
    }

    acc.lastLoginAt = new Date().toISOString();
    if (!acc.passwordPlain) acc.passwordPlain = password;
    saveDatabase(db);

    const token = signToken({
      sub: acc.id,
      role: 'user',
      name: acc.displayName,
      email: acc.email,
    });
    res.json({ token, role: 'user', account: sanitizeAccount(acc) });
  });

  app.get('/api/me', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth?.role === 'admin') {
      res.json({
        role: 'admin',
        admin: { name: req.auth.name, email: req.auth.email },
      });
      return;
    }
    const acc = db.accounts.find((a) => a.id === req.auth?.sub);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    res.json({ role: 'user', account: sanitizeAccount(acc) });
  });

  app.post('/api/account/restore', requireAuth, (req: AuthedRequest, res: Response) => {
    const raw = (req.body as { account?: Partial<StoredAccount> })?.account;
    if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.careers)) {
      res.status(400).json({ error: 'بيانات الحساب غير صالحة.' });
      return;
    }
    if (req.auth?.sub !== raw.id && !(req.auth?.role === 'admin' && raw.id === 'acc_admin_psk')) {
      res.status(403).json({ error: 'غير مصرح.' });
      return;
    }
    const existing = db.accounts.find((a) => a.id === raw.id);
    const now = new Date().toISOString();
    let acc: StoredAccount;
    if (!existing) {
      acc = {
        id: raw.id,
        displayName: typeof raw.displayName === 'string' && raw.displayName ? raw.displayName : req.auth?.name || 'لاعب',
        email: typeof raw.email === 'string' && raw.email ? raw.email.toLowerCase() : req.auth?.email || '',
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
        updatedAt: now,
        lastLoginAt: now,
        activeCareerId: raw.activeCareerId ?? raw.careers[0]?.id ?? null,
        careers: raw.careers.slice(0, MAX_CAREERS_PER_ACCOUNT),
      };
      db.accounts.push(acc);
    } else {
      acc = existing;
      const existingIds = new Set(acc.careers.map((c) => c.id));
      for (const c of raw.careers) {
        if (c?.id && !existingIds.has(c.id) && acc.careers.length < MAX_CAREERS_PER_ACCOUNT) {
          acc.careers.push(c);
          existingIds.add(c.id);
        }
      }
      if (!acc.activeCareerId && raw.activeCareerId) {
        acc.activeCareerId = raw.activeCareerId;
      }
      acc.updatedAt = now;
    }
    saveDatabase(db);
    res.json({ account: sanitizeAccount(acc) });
  });

  app.post('/api/careers', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth?.role !== 'user') {
      res.status(403).json({ error: 'غير مصرح.' });
      return;
    }
    const acc = db.accounts.find((a) => a.id === req.auth?.sub);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    if (acc.careers.length >= MAX_CAREERS_PER_ACCOUNT) {
      res.status(400).json({
        error: `وصل هذا الحساب إلى الحد الأقصى (${MAX_CAREERS_PER_ACCOUNT} مهن محفوظة). احذف إحدى المهن أولاً.`,
      });
      return;
    }

    const body = req.body as { career?: CareerState };
    const career = body?.career;
    if (!career || typeof career.id !== 'string' || !career.profile?.fullName) {
      res.status(400).json({ error: 'بيانات المهنة غير مكتملة.' });
      return;
    }

    if (!acc.careers.some((c) => c.id === career.id)) {
      acc.careers.unshift(career);
    }
    acc.activeCareerId = career.id;
    acc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.status(201).json({ account: sanitizeAccount(acc) });
  });

  app.put('/api/careers/:careerId', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth?.role !== 'user') {
      res.status(403).json({ error: 'غير مصرح.' });
      return;
    }
    const acc = db.accounts.find((a) => a.id === req.auth?.sub);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const { careerId } = req.params;
    const body = req.body as { career?: CareerState };
    const career = body?.career;
    if (!career || career.id !== careerId) {
      res.status(400).json({ error: 'تطابق معرف المهنة غير صحيح.' });
      return;
    }

    const idx = acc.careers.findIndex((c) => c.id === careerId);
    if (idx === -1) {
      res.status(404).json({ error: 'المهنة غير موجودة في هذا الحساب.' });
      return;
    }

    const existing = acc.careers[idx];
    if (!career.adoptedByAdmin && existing.adoptedByAdmin) {
      career.adoptedByAdmin = existing.adoptedByAdmin;
    }
    const existingAdoptedKids = (existing.family?.children ?? []).filter((c) =>
      c.id.startsWith('adopted_')
    );
    if (existingAdoptedKids.length > 0) {
      career.family = career.family ?? existing.family;
      career.family.maritalStatus = 'married';
      if (!career.family.spouseName) career.family.spouseName = existing.family?.spouseName || 'سارة';
      const curIds = new Set((career.family.children ?? []).map((c) => c.id));
      for (const ak of existingAdoptedKids) {
        if (!curIds.has(ak.id)) {
          career.family.children.push(ak);
        }
      }
    }
    acc.careers[idx] = career;
    acc.activeCareerId = careerId;
    acc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ account: sanitizeAccount(acc) });
  });

  app.post('/api/careers/:careerId/select', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = db.accounts.find((a) => a.id === req.auth?.sub);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const { careerId } = req.params;
    if (!acc.careers.some((c) => c.id === careerId)) {
      res.status(404).json({ error: 'المهنة غير موجودة.' });
      return;
    }
    acc.activeCareerId = careerId;
    acc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ account: sanitizeAccount(acc) });
  });

  app.delete('/api/careers/:careerId', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = db.accounts.find((a) => a.id === req.auth?.sub);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const { careerId } = req.params;
    acc.careers = acc.careers.filter((c) => c.id !== careerId);
    if (acc.activeCareerId === careerId) {
      acc.activeCareerId = acc.careers[0]?.id ?? null;
    }
    acc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ account: sanitizeAccount(acc) });
  });

  app.get('/api/admin/accounts', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    let totalCareers = 0;
    let totalGoals = 0;
    let highestOvr = 0;

    const onlineAccountIds = new Set<string>();
    const groundsAccountIds = new Set<string>(groundsPlayers.keys());
    const accountRoomMap = new Map<string, string>();
    for (const info of wsClients.values()) {
      onlineAccountIds.add(info.accountId);
      if (info.inGrounds) groundsAccountIds.add(info.accountId);
      if (info.roomCode) accountRoomMap.set(info.accountId, info.roomCode);
    }

    const accounts = db.accounts.map((acc) => {
      totalCareers += acc.careers.length;
      for (const c of acc.careers) {
        totalGoals += c.totalGoals || 0;
        if ((c.ovr || 0) > highestOvr) highestOvr = c.ovr;
      }
      return {
        ...sanitizeAccount(acc),
        passwordPlain: acc.passwordPlain,
        isOnline: onlineAccountIds.has(acc.id) || groundsAccountIds.has(acc.id),
        inGrounds: groundsAccountIds.has(acc.id),
        onlineRoomCode: accountRoomMap.get(acc.id) ?? null,
      };
    });

    const onlineRooms = Array.from(rooms.values()).map((r) => ({
      code: r.code,
      mode: r.mode,
      players: r.players.map((p) => ({
        accountId: p.accountId,
        displayName: p.displayName,
        playerName: p.playerName,
        team: p.team,
      })),
    }));

    res.json({
      stats: {
        totalAccounts: accounts.length,
        totalCareers,
        totalGoals,
        highestOvr,
        totalOnlineRooms: rooms.size,
      },
      accounts,
      onlineRooms,
    });
  });

  app.post('/api/admin/impersonate', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as { accountId?: unknown; careerId?: unknown };
    const accountId = typeof body?.accountId === 'string' ? body.accountId : '';
    const careerId = typeof body?.careerId === 'string' ? body.careerId : '';
    const acc = db.accounts.find((a) => a.id === accountId);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const targetCareer =
      (careerId ? acc.careers.find((c) => c.id === careerId) : null) ??
      acc.careers.find((c) => c.id === acc.activeCareerId) ??
      acc.careers[0] ??
      null;
    if (targetCareer) {
      acc.activeCareerId = targetCareer.id;
      saveDatabase(db);
    }
    const userToken = signToken({
      sub: acc.id,
      role: 'user',
      name: acc.displayName,
      email: acc.email,
    });
    res.json({
      token: userToken,
      account: sanitizeAccount(acc),
      careerId: targetCareer?.id ?? null,
    });
  });

  app.post('/api/admin/direct-message', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as { toAccountId?: unknown; toPhoneNumber?: unknown; text?: unknown };
    const toAccountId = typeof body?.toAccountId === 'string' ? body.toAccountId : '';
    const toPhoneRaw = typeof body?.toPhoneNumber === 'string' ? body.toPhoneNumber : '';
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 600) : '';
    if (!text) {
      res.status(400).json({ error: 'اكتب نص الرسالة.' });
      return;
    }
    const targetAcc =
      (toAccountId ? db.accounts.find((a) => a.id === toAccountId) : null) ??
      db.accounts.find((a) =>
        a.careers.some((c) => c.phoneNumber && normalizePhoneDigits(c.phoneNumber) === normalizePhoneDigits(toPhoneRaw))
      );
    if (!targetAcc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const targetPhone =
      toPhoneRaw || targetAcc.careers[0]?.phoneNumber || '050-000-0000';
    const msg: DirectChatMessage = {
      id: `adm_dm_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      fromAccountId: 'admin',
      fromCareerId: 'admin',
      fromPhoneNumber: '050-000-0001',
      fromName: 'إدارة اللعبة (PSK)',
      toPhoneNumber: targetPhone,
      text,
      createdAt: new Date().toISOString(),
    };
    db.directMessages.push(msg);
    if (db.directMessages.length > 500) {
      db.directMessages = db.directMessages.slice(-500);
    }
    saveDatabase(db);
    sendToAccountSockets(targetAcc.id, { type: 'phone:dm', message: msg });
    res.status(201).json({ message: msg });
  });

  // --- SUPER-ADMIN PSK: EDIT ANY CAREER, SEND ANY OFFER, SPECIAL CLUBS, MATCHES, MISSIONS ---
  app.post('/api/admin/edit-career', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      accountId?: string;
      careerId?: string;
      weeklySalary?: number;
      goalBonus?: number;
      bankBalance?: number;
      ovr?: number;
      fame?: number;
      fitness?: number;
      followers?: number;
      clubId?: string;
      jerseyNumber?: number;
    };
    const acc = db.accounts.find((a) => a.id === body.accountId);
    const car = acc?.careers.find((c) => c.id === body.careerId);
    if (!acc || !car) {
      res.status(404).json({ error: 'المسيرة غير موجودة.' });
      return;
    }
    if (typeof body.weeklySalary === 'number') car.contract.weeklySalary = Math.max(0, body.weeklySalary);
    if (typeof body.goalBonus === 'number') car.contract.goalBonus = Math.max(0, body.goalBonus);
    if (typeof body.jerseyNumber === 'number') car.contract.jerseyNumber = Math.max(1, Math.min(99, body.jerseyNumber));
    if (typeof body.clubId === 'string' && body.clubId) car.contract.clubId = body.clubId;
    if (typeof body.bankBalance === 'number') car.bankBalance = Math.max(0, body.bankBalance);
    if (typeof body.ovr === 'number') car.ovr = Math.max(40, Math.min(99, body.ovr));
    if (typeof body.fame === 'number') car.fame = Math.max(0, Math.min(100, body.fame));
    if (typeof body.fitness === 'number') car.fitness = Math.max(0, Math.min(100, body.fitness));
    if (typeof body.followers === 'number') car.followers = Math.max(0, body.followers);
    acc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ career: car });
  });

  app.get('/api/admin/special-clubs', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({
      specialClubs: db.specialClubs ?? DEFAULT_SPECIAL_CLUBS,
      specialMatches: db.specialMatches ?? [],
    });
  });

  app.post('/api/admin/special-clubs', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as { name?: string };
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 60) : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'أدخل اسم النادي الخاص.' });
      return;
    }
    const club: SpecialAdminClub = {
      id: `special_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      name,
      primaryColor: '#facc15',
      secondaryColor: '#0f172a',
      createdAt: new Date().toISOString(),
    };
    db.specialClubs = [...(db.specialClubs ?? DEFAULT_SPECIAL_CLUBS), club];
    saveDatabase(db);
    res.status(201).json({ club, specialClubs: db.specialClubs });
  });

  app.post('/api/admin/send-offer', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      accountId?: string;
      careerId?: string;
      clubId?: string;
      clubName?: string;
      weeklySalary?: number;
      goalBonus?: number;
      signingBonus?: number;
      years?: number;
      isSpecialClubOffer?: boolean;
    };
    const acc = db.accounts.find((a) => a.id === body.accountId);
    const car = acc?.careers.find((c) => c.id === body.careerId);
    if (!acc || !car) {
      res.status(404).json({ error: 'المسيرة غير موجودة.' });
      return;
    }
    const clubId = typeof body.clubId === 'string' && body.clubId ? body.clubId : 'psk_legends';
    const isSpecial =
      Boolean(body.isSpecialClubOffer) || clubId === 'psk_legends' || clubId.startsWith('special_');
    const specialClub = (db.specialClubs ?? DEFAULT_SPECIAL_CLUBS).find((s) => s.id === clubId);
    const regularClub = CLUBS.find((c) => c.id === clubId);
    const clubName = body.clubName || specialClub?.name || regularClub?.name || 'أساطير PSK';

    const offer = {
      id: `adm_offer_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      clubId,
      clubName,
      weeklySalary: Math.max(0, Number(body.weeklySalary ?? 50000)),
      goalBonus: Math.max(0, Number(body.goalBonus ?? 5000)),
      signingBonus: Math.max(0, Number(body.signingBonus ?? 100000)),
      years: Math.max(1, Math.min(5, Number(body.years ?? 3))),
      suggestedJersey: car.contract.jerseyNumber || 10,
      role: 'star' as const,
      expiresInWeeks: 4,
      isMajorUnveiling: !isSpecial,
      isSpecialClubOffer: isSpecial,
      isGolden: isSpecial,
      fromAdmin: true,
      reason: isSpecial
        ? `👑 دعوة ذهبية حصرية من الإدارة للانضمام إلى ${clubName} (مع بقائك في ناديك الحالي!)`
        : `⭐ عرض رسمي مرسل من الإدارة للانتقال إلى ${clubName}`,
    };

    car.offers = [offer, ...(car.offers ?? [])];
    car.agentMessages = [
      {
        id: `adm_msg_${Date.now()}`,
        sender: 'إدارة PSK',
        title: isSpecial ? `👑 عرض ذهبي من ${clubName}!` : `📩 عرض انتقال جديد من ${clubName}`,
        body: offer.reason,
        season: car.season,
        week: car.week,
        read: false,
      },
      ...(car.agentMessages ?? []),
    ].slice(0, 25);
    acc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.status(201).json({ offer, career: car });
  });

  app.post('/api/admin/schedule-special-match', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      homeClubId?: string;
      awayClubId?: string;
      matchDay?: string;
      matchTime?: string;
      startImmediately?: boolean;
    };
    const clubsList = db.specialClubs ?? DEFAULT_SPECIAL_CLUBS;
    const home =
      clubsList.find((c) => c.id === body.homeClubId) ??
      CLUBS.find((c) => c.id === body.homeClubId) ??
      clubsList[0];
    const away =
      clubsList.find((c) => c.id === body.awayClubId) ??
      CLUBS.find((c) => c.id === body.awayClubId) ?? { id: 'al_hilal', name: 'الهلال السعودي' };
    const startImmediately = Boolean(body.startImmediately);
    const matchDay = startImmediately
      ? 'الآن فوراً ⚡'
      : typeof body.matchDay === 'string' && body.matchDay.trim()
        ? body.matchDay.trim()
        : 'الجمعة';
    const matchTime = startImmediately
      ? 'بث مباشر'
      : typeof body.matchTime === 'string' && body.matchTime.trim()
        ? body.matchTime.trim()
        : '21:00';

    const match: SpecialMatchSchedule = {
      id: `spm_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      homeClubId: home.id,
      homeClubName: home.name,
      awayClubId: away.id,
      awayClubName: away.name,
      matchDay,
      matchTime,
      createdAt: new Date().toISOString(),
    };
    db.specialMatches = [match, ...(db.specialMatches ?? [])].slice(0, 30);

    let notifiedCount = 0;
    let forcedCount = 0;
    const matchedEntries: Array<{ acc: StoredAccount; car: CareerState; team: 'home' | 'away' }> = [];
    for (const acc of db.accounts) {
      let matchedCar: CareerState | null = null;
      let matchedTeam: 'home' | 'away' = 'home';
      for (const car of acc.careers) {
        const joinedIds = (car.specialClubs ?? []).map((s) => s.id);
        const belongsToHome = joinedIds.includes(home.id) || car.contract.clubId === home.id;
        const belongsToAway = joinedIds.includes(away.id) || car.contract.clubId === away.id;
        if (belongsToHome || belongsToAway) {
          matchedCar = car;
          matchedTeam = belongsToHome ? 'home' : 'away';
          notifiedCount++;
          car.specialMatchAlerts = [match, ...(car.specialMatchAlerts ?? [])].slice(0, 10);
          car.agentMessages = [
            {
              id: `spm_alert_${Date.now()}_${notifiedCount}`,
              sender: `نادي ${home.name}`,
              title: startImmediately
                ? `⚡ غرفة المباراة جاهزة الآن: ${home.name} × ${away.name}`
                : `📣 موعد مباراة: ${home.name} × ${away.name}`,
              body: `تحدّد موعد مباراتك (${home.name} ضد ${away.name}) يوم ${matchDay} · ${matchTime}.`,
              season: car.season,
              week: car.week,
              read: false,
            },
            ...(car.agentMessages ?? []),
          ].slice(0, 25);
        }
      }
      if (matchedCar) {
        matchedEntries.push({ acc, car: matchedCar, team: matchedTeam });
      }
    }

    let createdRoomCode: string | undefined;
    if (startImmediately) {
      let adminAcc = db.accounts.find((a) => a.id === 'acc_admin_psk');
      const nowIso = new Date().toISOString();
      if (!adminAcc) {
        const admCar = buildDefaultAdminCareer('psk');
        adminAcc = {
          id: 'acc_admin_psk',
          displayName: 'psk',
          email: 'psk',
          passwordHash: hashPassword('psk'),
          passwordPlain: 'psk',
          createdAt: nowIso,
          updatedAt: nowIso,
          lastLoginAt: nowIso,
          careers: [admCar],
          activeCareerId: admCar.id,
        };
        db.accounts.push(adminAcc);
      } else if (adminAcc.careers.length === 0) {
        const admCar = buildDefaultAdminCareer('psk');
        adminAcc.careers.push(admCar);
        adminAcc.activeCareerId = admCar.id;
      }

      createdRoomCode = generateRoomCode();
      const roomPlayers: InternalRoom['players'] = matchedEntries.slice(0, 6).map(({ acc, car, team }) => ({
        accountId: acc.id,
        displayName: acc.displayName,
        careerId: car.id,
        playerName: car.profile.fullName,
        nationality: car.profile.nationality,
        position: car.profile.primaryPosition as Position,
        ovr: car.ovr,
        jerseyNumber: car.contract.jerseyNumber,
        appearance: car.profile.appearance as PlayerAppearance,
        team,
        ready: true,
        goals: 0,
        assists: 0,
        matchesPlayed: 0,
        online: false,
      }));

      const room: InternalRoom = {
        code: createdRoomCode,
        hostAccountId: adminAcc.id,
        mode: 'friendly',
        rule: 'normal',
        weather: 'clear',
        clubId: home.id,
        opponentId: away.id,
        homeLegends: defaultLegendTeam(0),
        awayLegends: defaultLegendTeam(2),
        season: 1,
        week: 1,
        players: roomPlayers,
        chat: [
          {
            id: `adm_rm_${Date.now()}`,
            senderName: 'إدارة PSK',
            text: `⚡ غرفة مباراة رسمية: ${home.name} × ${away.name} — انتظروا بدء الإدارة للمباراة!`,
            timestamp: nowIso,
          },
        ],
        tournament: null,
        history: [],
        match: null,
      };
      rooms.set(createdRoomCode, room);

      for (const { acc } of matchedEntries) {
        const sent = sendToAccountSockets(acc.id, {
          type: 'admin:force_online_room',
          roomCode: createdRoomCode,
          match,
          homeClubId: home.id,
          awayClubId: away.id,
          homeClubName: home.name,
          awayClubName: away.name,
        });
        if (sent > 0) forcedCount++;
      }
    }
    saveDatabase(db);
    res.status(201).json({
      match,
      notifiedCount,
      forcedCount,
      startedNowCount: forcedCount,
      roomCode: createdRoomCode,
      specialMatches: db.specialMatches,
    });
  });

  const buildDefaultAdminCareer = (alias: string): CareerState => ({
        id: `car_admin_psk_${Date.now()}`,
        phoneNumber: '050-000-0001',
        difficulty: 'medium',
        profile: {
          fullName: alias,
          nationality: 'السعودية',
          age: 25,
          heightCm: 182,
          weightKg: 76,
          preferredFoot: 'right',
          primaryPosition: 'ST',
          secondaryPositions: ['CAM'],
          appearance: {
            skinTone: '#d8a074',
            hairStyle: 'fade',
            hairColor: '#141414',
            facialHair: 'stubble',
            bootColor: '#facc15',
          },
        },
        attributes: { pace: 99, shooting: 99, passing: 99, dribbling: 99, defending: 95, physical: 99, goalkeeping: 85 },
        ovr: 99,
        ovrProgress: 0,
        fame: 100,
        followers: 9999999,
        bankBalance: 99999999,
        season: 1,
        week: 1,
        totalMatches: 0,
        totalGoals: 0,
        totalAssists: 0,
        avgRating: 9.5,
        fitness: 100,
        readiness: 100,
        injuryWeeksRemaining: 0,
        managerTrust: 100,
        dressingRoomMorale: 100,
        nationalTeamCalledUp: true,
        nationalCaps: 50,
        nationalGoals: 45,
        contract: {
          clubId: 'al_hilal',
          weeklySalary: 500000,
          goalBonus: 50000,
          yearsRemaining: 5,
          jerseyNumber: 10,
          squadRole: 'star',
        },
        offers: [],
        sponsors: [],
        cars: [
          {
            id: 'car_hyper',
            name: 'بوغاتي تشيرون',
            brand: 'Bugatti',
            category: 'هايبركار نادرة',
            price: 1850000,
            prestigeGain: 22,
            colorHex: '#facc15',
            topSpeedKmh: 420,
            owned: true,
            seats: 2,
            fuel: 100,
            condition: 100,
          },
        ],
        properties: [
          {
            id: 'prop_mansion_psk',
            name: 'قصر الأسطورة PSK الملكي',
            kind: 'ready_house',
            tier: 4,
            price: 1200000,
            buildType: 'luxury_mansion',
            weeklyIncome: 0,
            trainingBonus: 10,
            prestigeBonus: 20,
            owned: true,
            multiFloor: true,
            description: 'القصر الملكي لحساب الإدارة الرئيسي.',
          },
        ],
        activeHouseId: 'prop_mansion_psk',
        family: {
          maritalStatus: 'married',
          spouseName: 'سارة',
          marriageAge: 23,
          happiness: 100,
          children: [],
        },
        agentMessages: [],
        news: [],
        socialPosts: [],
        trophies: [],
        standings: [],
        recentMatches: [],
        trainingDoneThisWeek: false,
        pendingUnveilingClubId: null,
        phase: 'active',
        managerState: null,
        specialClubs: [{ id: 'psk_legends', name: 'أساطير PSK' }],
  });

  app.post('/api/admin/enter-grounds', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as { alias?: string };
    const alias = typeof body?.alias === 'string' && body.alias.trim() ? body.alias.trim().slice(0, 32) : 'psk';
    let adminAcc = db.accounts.find((a) => a.id === 'acc_admin_psk');
    const now = new Date().toISOString();
    if (!adminAcc) {
      const adminCareer = buildDefaultAdminCareer(alias);
      adminAcc = {
        id: 'acc_admin_psk',
        displayName: alias,
        email: 'psk',
        passwordHash: hashPassword('psk'),
        passwordPlain: 'psk',
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
        careers: [adminCareer],
        activeCareerId: adminCareer.id,
      };
      db.accounts.push(adminAcc);
    } else if (adminAcc.careers.length === 0) {
      const adminCareer = buildDefaultAdminCareer(alias);
      adminAcc.displayName = alias;
      adminAcc.careers.push(adminCareer);
      adminAcc.activeCareerId = adminCareer.id;
      adminAcc.updatedAt = now;
    } else {
      adminAcc.displayName = alias;
      adminAcc.careers[0].profile.fullName = alias;
      adminAcc.updatedAt = now;
    }
    saveDatabase(db);
    const token = signToken({
      sub: adminAcc.id,
      role: 'user',
      name: alias,
      email: adminAcc.email,
    });
    res.json({
      token,
      account: sanitizeAccount(adminAcc),
      careerId: adminAcc.careers[0]?.id ?? null,
    });
  });

  app.post('/api/admin/adopt-player', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as { targetAccountId?: string; targetCareerId?: string };
    const targetAcc = db.accounts.find((a) => a.id === body.targetAccountId);
    const targetCar = targetAcc?.careers.find((c) => c.id === body.targetCareerId) ?? targetAcc?.careers[0];
    if (!targetAcc || !targetCar) {
      res.status(404).json({ error: 'اللاعب غير موجود.' });
      return;
    }
    const now = new Date().toISOString();
    let adminAcc = db.accounts.find((a) => a.id === 'acc_admin_psk');
    if (!adminAcc) {
      adminAcc = {
        id: 'acc_admin_psk',
        displayName: 'psk',
        email: 'psk',
        passwordHash: hashPassword('psk'),
        passwordPlain: 'psk',
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
        careers: [],
        activeCareerId: null,
      };
      db.accounts.push(adminAcc);
    }
    if (adminAcc.careers.length === 0) {
      const starterCar = buildDefaultAdminCareer('psk');
      adminAcc.careers.push(starterCar);
      adminAcc.activeCareerId = starterCar.id;
    }
    const childId = `adopted_${targetCar.id}`;
    const adoptedChildObj = {
      id: childId,
      name: targetCar.profile.fullName,
      age: Math.min(16, Math.max(8, targetCar.profile.age - 4)),
      gender: 'boy' as const,
      stage: 'teen' as const,
      obedience: 95,
      footballPassion: 95,
      youthRating: targetCar.ovr,
      position: targetCar.profile.primaryPosition,
      academyTier: 'pro_youth' as const,
      academyClub: 'أساطير PSK',
      goals: targetCar.totalGoals,
      mentalityNote: 'ابن متبنّى يسكن معك وتوصله للمدرسة!',
    };
    for (const c of adminAcc.careers) {
      c.family.maritalStatus = 'married';
      if (!c.family.spouseName) c.family.spouseName = 'سارة';
      if (!c.family.children.some((ch) => ch.id === childId)) {
        c.family.children.push({ ...adoptedChildObj });
      }
    }
    const adminCar =
      adminAcc.careers.find((c) => c.id === adminAcc.activeCareerId) ?? adminAcc.careers[0];
    targetCar.adoptedByAdmin = {
      parentAccountId: adminAcc.id,
      parentCareerId: adminCar.id,
      parentName: adminAcc.displayName || 'psk',
      adoptedAt: now,
    };
    adminAcc.updatedAt = now;
    targetAcc.updatedAt = now;
    saveDatabase(db);
    sendToAccountSockets(targetAcc.id, {
      type: 'admin:adopted',
      parentAccountId: adminAcc.id,
      parentCareerId: adminCar.id,
      parentName: adminAcc.displayName || 'psk',
      career: targetCar,
    });
    res.json({
      message: `تم ضم ${targetCar.profile.fullName} كابنك رسمياً! ظهر له الإشعار ويسكن معك الآن في بيتك.`,
      childrenCount: adminCar.family.children.length,
      updatedAdminAccount: sanitizeAccount(adminAcc),
    });
  });

  app.get('/api/family/parent-house/:parentAccountId', requireAuth, (req: AuthedRequest, res: Response) => {
    const parentAcc = db.accounts.find((a) => a.id === req.params.parentAccountId);
    const parentCar =
      parentAcc?.careers.find((c) => c.id === parentAcc.activeCareerId) ?? parentAcc?.careers[0];
    if (!parentAcc || !parentCar) {
      res.status(404).json({ error: 'بيت الأب غير موجود.' });
      return;
    }
    const ownedHouses = (parentCar.properties ?? []).filter(
      (p) => p.kind === 'ready_house' && p.owned
    );
    const activeHouse =
      ownedHouses.find((p) => p.id === parentCar.activeHouseId) ??
      ownedHouses[ownedHouses.length - 1];
    res.json({
      ownerAccountId: parentAcc.id,
      ownerName: parentAcc.displayName || parentCar.profile.fullName,
      clubId: parentCar.contract?.clubId ?? 'al_hilal',
      jerseyNumber: parentCar.contract?.jerseyNumber ?? 10,
      houseTier: activeHouse?.tier ?? 4,
      houseName: activeHouse?.name ?? 'قصر PSK الملكي',
      trophiesCount: parentCar.trophies?.length ?? 0,
      children: parentCar.family?.children ?? [],
      spouseName: parentCar.family?.spouseName ?? 'سارة',
    });
  });

  app.get('/api/online/connected-players', requireAuth, (req: AuthedRequest, res: Response) => {
    const myId = req.auth?.sub;
    const onlinePlayers: Array<{
      accountId: string;
      displayName: string;
      playerName: string;
      clubId: string;
      ovr: number;
      inRoomCode: string | null;
    }> = [];
    const onlineAccountIds = new Set<string>();
    for (const [sock, info] of wsClients.entries()) {
      if (sock.readyState === WebSocket.OPEN && info.accountId) {
        onlineAccountIds.add(info.accountId);
      }
    }
    for (const acc of db.accounts) {
      if (acc.id === myId || !onlineAccountIds.has(acc.id)) continue;
      const car = acc.careers.find((c) => c.id === acc.activeCareerId) ?? acc.careers[0];
      if (!car) continue;
      let inRoomCode: string | null = null;
      for (const [rc, r] of rooms.entries()) {
        if (r.players.some((p) => p.accountId === acc.id && p.online)) {
          inRoomCode = rc;
          break;
        }
      }
      onlinePlayers.push({
        accountId: acc.id,
        displayName: acc.displayName,
        playerName: car.profile.fullName,
        clubId: car.contract.clubId,
        ovr: car.ovr,
        inRoomCode,
      });
    }
    res.json({ players: onlinePlayers });
  });

  app.post('/api/online/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as { toAccountId?: string; roomCode?: string; modeLabel?: string };
    const toAccountId = typeof body?.toAccountId === 'string' ? body.toAccountId.trim() : '';
    const roomCode = typeof body?.roomCode === 'string' ? body.roomCode.trim().toUpperCase() : '';
    const modeLabel = typeof body?.modeLabel === 'string' ? body.modeLabel.trim() : 'مباراة أونلاين';
    if (!toAccountId || !roomCode) {
      res.status(400).json({ error: 'بيانات الدعوة غير مكتملة.' });
      return;
    }
    const senderAcc = db.accounts.find((a) => a.id === req.auth?.sub);
    const senderName = senderAcc?.displayName || req.auth?.name || 'لاعب';
    const sent = sendToAccountSockets(toAccountId, {
      type: 'online:room_invite',
      inviteId: `rinv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      roomCode,
      fromAccountId: req.auth?.sub ?? '',
      fromName: senderName,
      modeLabel,
    });
    if (sent === 0) {
      res.status(404).json({ error: 'اللاعب غير متصل حالياً.' });
      return;
    }
    res.json({ ok: true, sent });
  });

  app.get('/api/media/youtube-feed', async (req: Request, res: Response) => {
    const channelId =
      typeof req.query.channelId === 'string' && /^UC[\w-]{10,}$/.test(req.query.channelId)
        ? req.query.channelId
        : 'UCpcTrCXblq78GZrTUTLWeBw'; // FIFA official YouTube channel
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const rssRes = await fetch(
        `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!rssRes.ok) throw new Error(`HTTP ${rssRes.status}`);
      const xml = await rssRes.text();
      const entries: Array<{ id: string; videoId: string; title: string; channel: string; published: string }> = [];
      const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
      let m: RegExpExecArray | null;
      while ((m = entryRegex.exec(xml)) !== null && entries.length < 10) {
        const block = m[1];
        const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
        const titleMatch = block.match(/<title>([^<]+)<\/title>/);
        const authorMatch = block.match(/<author>\s*<name>([^<]+)<\/name>/);
        const pubMatch = block.match(/<published>([^<]+)<\/published>/);
        if (vidMatch && titleMatch) {
          entries.push({
            id: `yt_live_${vidMatch[1]}`,
            videoId: vidMatch[1].trim(),
            title: titleMatch[1].trim(),
            channel: authorMatch ? authorMatch[1].trim() : 'YouTube',
            published: pubMatch ? pubMatch[1].slice(0, 10) : '',
          });
        }
      }
      res.json({ source: 'live', videos: entries });
    } catch {
      res.json({ source: 'fallback', videos: [] });
    }
  });

  app.get('/api/media/youtube-search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.json({ videos: [] });
      return;
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const htmlRes = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
        {
          signal: ctrl.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'ar,en;q=0.9',
          },
        }
      );
      clearTimeout(timer);
      if (!htmlRes.ok) throw new Error(`HTTP ${htmlRes.status}`);
      const html = await htmlRes.text();
      const marker = 'var ytInitialData = ';
      const startIdx = html.indexOf(marker);
      const results: Array<{
        id: string;
        videoId: string;
        title: string;
        channel: string;
        published: string;
      }> = [];
      if (startIdx !== -1) {
        const jsonStart = startIdx + marker.length;
        const jsonEnd = html.indexOf(';</script>', jsonStart);
        if (jsonEnd !== -1) {
          const rawJson = html.slice(jsonStart, jsonEnd);
          const data = JSON.parse(rawJson) as Record<string, unknown>;
          const stack: unknown[] = [data];
          const seen = new Set<string>();
          while (stack.length > 0 && results.length < 12) {
            const node = stack.pop();
            if (!node || typeof node !== 'object') continue;
            if (Array.isArray(node)) {
              for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
              continue;
            }
            const obj = node as Record<string, unknown>;
            const vr = obj.videoRenderer as Record<string, unknown> | undefined;
            if (vr && typeof vr.videoId === 'string' && !seen.has(vr.videoId)) {
              seen.add(vr.videoId);
              const titleObj = vr.title as { runs?: Array<{ text?: string }> } | undefined;
              const ownerObj = vr.ownerText as { runs?: Array<{ text?: string }> } | undefined;
              const lenObj = vr.lengthText as { simpleText?: string } | undefined;
              const title = titleObj?.runs?.map((r) => r.text ?? '').join('') || 'فيديو يوتيوب';
              const channel = ownerObj?.runs?.[0]?.text || 'YouTube';
              const duration = lenObj?.simpleText || '';
              results.push({
                id: `yt_sr_${vr.videoId}`,
                videoId: vr.videoId,
                title,
                channel,
                published: duration,
              });
            } else {
              for (const val of Object.values(obj)) {
                if (val && typeof val === 'object') stack.push(val);
              }
            }
          }
        }
      }
      res.json({ videos: results });
    } catch {
      res.json({ videos: [] });
    }
  });

  app.post('/api/admin/assign-mission', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      accountId?: string;
      careerId?: string;
      title?: string;
      description?: string;
      rewardCash?: number;
      rewardOvr?: number;
      rewardFame?: number;
      rewardText?: string;
    };
    const acc = db.accounts.find((a) => a.id === body.accountId);
    const car = acc?.careers.find((c) => c.id === body.careerId);
    if (!acc || !car) {
      res.status(404).json({ error: 'المسيرة غير موجودة.' });
      return;
    }
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'مهمة خاصة من الإدارة';
    const mission = {
      id: `adm_mis_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      title,
      description: typeof body.description === 'string' ? body.description.trim() : '',
      rewardCash: Math.max(0, Number(body.rewardCash ?? 25000)),
      rewardOvr: Math.max(0, Number(body.rewardOvr ?? 0)),
      rewardFame: Math.max(0, Number(body.rewardFame ?? 0)),
      rewardText: typeof body.rewardText === 'string' ? body.rewardText.trim() : '',
      completed: false,
      createdAt: new Date().toISOString(),
    };
    car.adminMissions = [mission, ...(car.adminMissions ?? [])];
    car.agentMessages = [
      {
        id: `mis_msg_${Date.now()}`,
        sender: 'إدارة PSK',
        title: `🎯 مهمة جديدة: ${title}`,
        body: `أرسلت لك الإدارة مهمة جديدة بجائزة $${mission.rewardCash.toLocaleString()}${mission.rewardText ? ` + ${mission.rewardText}` : ''}`,
        season: car.season,
        week: car.week,
        read: false,
      },
      ...(car.agentMessages ?? []),
    ].slice(0, 25);
    acc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.status(201).json({ mission, career: car });
  });

  // --- PLAYER SUGGESTIONS & PSK ADMIN REVIEW ROUTES ---
  app.post('/api/suggestions', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth?.role !== 'user') {
      res.status(403).json({ error: 'حسابات اللاعبين فقط يمكنها إرسال الاقتراحات.' });
      return;
    }
    const acc = db.accounts.find((a) => a.id === req.auth?.sub);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const body = req.body as { category?: unknown; title?: unknown; details?: unknown };
    const category: SuggestionCategory =
      body?.category === 'new_game' ? 'new_game' : 'game_feature';
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const details = typeof body?.details === 'string' ? body.details.trim().slice(0, 1000) : '';
    if (title.length < 3 || details.length < 5) {
      res.status(400).json({ error: 'أدخل عنواناً واضحاً وتفاصيل لا تقل عن 5 أحرف.' });
      return;
    }

    const now = new Date().toISOString();
    const suggestion: GameSuggestion = {
      id: `sug_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      authorAccountId: acc.id,
      authorName: acc.displayName,
      category,
      title,
      details,
      status: 'pending',
      messages: [],
      createdAt: now,
      updatedAt: now,
    };

    db.suggestions.unshift(suggestion);
    saveDatabase(db);
    res.status(201).json({ suggestion });
  });

  app.get('/api/suggestions/mine', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth?.role !== 'user') {
      res.status(403).json({ error: 'غير مصرح.' });
      return;
    }
    const mine = db.suggestions.filter((s) => s.authorAccountId === req.auth?.sub);
    res.json({ suggestions: mine });
  });

  app.post('/api/suggestions/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const { id } = req.params;
    const sug = db.suggestions.find((s) => s.id === id);
    if (!sug) {
      res.status(404).json({ error: 'الاقتراح غير موجود.' });
      return;
    }

    const isAdmin = req.auth?.role === 'admin';
    let senderRole: 'user' | 'admin' = 'user';
    let senderName = 'لاعب';

    if (isAdmin) {
      senderRole = 'admin';
      // Never expose internal admin username/email to player-facing threads
      senderName = 'إدارة اللعبة';
    } else if (req.auth?.role === 'user' && sug.authorAccountId === req.auth.sub) {
      const acc = db.accounts.find((a) => a.id === req.auth?.sub);
      if (!acc) {
        res.status(404).json({ error: 'الحساب غير موجود.' });
        return;
      }
      senderRole = 'user';
      senderName = acc.displayName;
    } else {
      res.status(403).json({ error: 'غير مصرح بإرسال رسائل على هذا الاقتراح.' });
      return;
    }

    const body = req.body as { text?: unknown };
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 600) : '';
    if (text.length < 1) {
      res.status(400).json({ error: 'اكتب نص الرسالة أولاً.' });
      return;
    }

    const now = new Date().toISOString();
    const message: SuggestionChatMessage = {
      id: `smsg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      senderRole,
      senderName,
      text,
      createdAt: now,
    };

    const existing = Array.isArray(sug.messages) ? sug.messages : [];
    sug.messages = [...existing, message].slice(-200);
    sug.updatedAt = now;
    saveDatabase(db);
    res.status(201).json({ suggestion: sug });
  });

  app.get('/api/admin/suggestions', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ suggestions: db.suggestions });
  });

  app.patch('/api/admin/suggestions/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const { id } = req.params;
    const sug = db.suggestions.find((s) => s.id === id);
    if (!sug) {
      res.status(404).json({ error: 'الاقتراح غير موجود.' });
      return;
    }
    const body = req.body as { status?: unknown; adminNote?: unknown };
    if (
      body?.status !== 'in_progress' &&
      body?.status !== 'implemented' &&
      body?.status !== 'rejected'
    ) {
      res.status(400).json({ error: 'حالة غير صالحة.' });
      return;
    }
    sug.status = body.status;
    if (typeof body.adminNote === 'string') {
      const cleaned = body.adminNote.trim().slice(0, 300);
      sug.adminNote = cleaned || undefined;
    }
    sug.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ suggestion: sug });
  });

  // --- PLAYER PHONE DIRECTORY, CONTACTS & CROSS-CAREER WHATSAPP ---
  app.get('/api/phone/lookup', requireAuth, (req: AuthedRequest, res: Response) => {
    ensureAllCareerPhoneNumbers();
    const rawNum = typeof req.query.number === 'string' ? req.query.number : '';
    const match = findCareerByPhoneNumber(rawNum);
    if (!match) {
      res.status(404).json({ error: 'لم يتم العثور على لاعب مسجل بهذا الرقم.' });
      return;
    }
    const club = getServerClub(match.career.contract.clubId);
    const contact: PhoneContact = {
      id: `p_${match.career.id}`,
      name: match.career.profile.fullName,
      phoneNumber: match.career.phoneNumber ?? rawNum,
      clubName: club.name,
      ovr: match.career.ovr,
      accountId: match.account.id,
      careerId: match.career.id,
      isNpc: false,
      roleLabel: match.account.displayName,
    };
    res.json({ contact });
  });

  app.get('/api/phone/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const myNumber = normalizePhoneDigits(
      typeof req.query.myNumber === 'string' ? req.query.myNumber : ''
    );
    if (myNumber.length < 6) {
      res.json({ messages: [] });
      return;
    }
    const messages = db.directMessages
      .filter(
        (m) =>
          normalizePhoneDigits(m.fromPhoneNumber) === myNumber ||
          normalizePhoneDigits(m.toPhoneNumber) === myNumber
      )
      .slice(-150);
    res.json({ messages });
  });

  app.post('/api/phone/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.auth?.role !== 'user') {
      res.status(403).json({ error: 'غير مصرح.' });
      return;
    }
    const acc = db.accounts.find((a) => a.id === req.auth?.sub);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const body = req.body as { fromCareerId?: unknown; toPhoneNumber?: unknown; text?: unknown };
    const fromCareerId = typeof body?.fromCareerId === 'string' ? body.fromCareerId : acc.activeCareerId ?? '';
    const senderCareer = acc.careers.find((c) => c.id === fromCareerId) ?? acc.careers[0];
    if (!senderCareer) {
      res.status(404).json({ error: 'المسيرة غير موجودة.' });
      return;
    }
    ensureAllCareerPhoneNumbers();
    const toRaw = typeof body?.toPhoneNumber === 'string' ? body.toPhoneNumber : '';
    const recipient = findCareerByPhoneNumber(toRaw);
    if (!recipient) {
      res.status(404).json({ error: 'لم يتم العثور على مستلم بهذا الرقم.' });
      return;
    }
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 500) : '';
    if (!text) {
      res.status(400).json({ error: 'اكتب نص الرسالة أولاً.' });
      return;
    }

    const msgObj: DirectChatMessage = {
      id: `dm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      fromAccountId: acc.id,
      fromCareerId: senderCareer.id,
      fromPhoneNumber: senderCareer.phoneNumber ?? '',
      fromName: senderCareer.profile.fullName,
      toPhoneNumber: recipient.career.phoneNumber ?? toRaw,
      text,
      createdAt: new Date().toISOString(),
    };

    db.directMessages.push(msgObj);
    if (db.directMessages.length > 2000) {
      db.directMessages = db.directMessages.slice(-2000);
    }
    saveDatabase(db);

    sendToAccountSockets(recipient.account.id, {
      type: 'phone:message',
      message: msgObj,
    });
    res.status(201).json({ message: msgObj });
  });

  // --- IN-GAME YOUTUBE CHANNELS, UPLOADS & IN-GAME INSTAGRAM MEDIA (IN-GAME ONLY) ---
  app.get('/api/social/feed', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({
      channels: db.youtubeChannels ?? [],
      videos: (db.youtubeVideos ?? []).slice(0, 60),
      instagramPosts: (db.instagramPosts ?? []).slice(0, 60),
    });
  });

  app.post('/api/social/youtube/channel', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const body = req.body as { name?: unknown; handle?: unknown; description?: unknown };
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 50) : '';
    if (!name) {
      res.status(400).json({ error: 'اكتب اسم القناة أولاً.' });
      return;
    }
    const rawHandle = typeof body?.handle === 'string' ? body.handle.trim() : '';
    const cleanHandle = (rawHandle || `@${name.replace(/\s+/g, '_')}`).slice(0, 32);
    const description = typeof body?.description === 'string' ? body.description.trim().slice(0, 200) : '';
    if (!db.youtubeChannels) db.youtubeChannels = [];
    let ch = db.youtubeChannels.find((c) => c.accountId === acc.id);
    if (!ch) {
      ch = {
        accountId: acc.id,
        name,
        handle: cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`,
        description,
        subscribers: 1,
        createdAt: new Date().toISOString(),
      };
      db.youtubeChannels.unshift(ch);
    } else {
      ch.name = name;
      ch.handle = cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`;
      ch.description = description;
    }
    saveDatabase(db);
    res.json({ channel: ch });
  });

  app.post('/api/social/youtube/upload', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const body = req.body as {
      title?: unknown;
      description?: unknown;
      thumbnailUrl?: unknown;
      videoUrl?: unknown;
      duration?: unknown;
    };
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 90) : '';
    if (!title) {
      res.status(400).json({ error: 'اكتب عنوان الفيديو أولاً.' });
      return;
    }
    const activeCareer = acc.careers.find((c) => c.id === acc.activeCareerId) ?? acc.careers[0];
    if (!db.youtubeChannels) db.youtubeChannels = [];
    let ch = db.youtubeChannels.find((c) => c.accountId === acc.id);
    if (!ch) {
      const chName = activeCareer?.profile.fullName || acc.displayName;
      ch = {
        accountId: acc.id,
        name: chName,
        handle: `@${chName.replace(/\s+/g, '_')}`,
        description: 'قناة لاعب في PSK Grounds 3D',
        subscribers: 1,
        createdAt: new Date().toISOString(),
      };
      db.youtubeChannels.unshift(ch);
    }
    const videoUrl =
      typeof body?.videoUrl === 'string' &&
      (body.videoUrl.startsWith('data:video/') || body.videoUrl.startsWith('/videos/'))
        ? body.videoUrl
        : undefined;
    const thumbnailUrl =
      typeof body?.thumbnailUrl === 'string' && body.thumbnailUrl.startsWith('data:image/')
        ? body.thumbnailUrl
        : undefined;

    if (!videoUrl && !thumbnailUrl) {
      res.status(400).json({ error: 'اختر فيديو أو صورة مصغرة للنشر في يوتيوب اللعبة.' });
      return;
    }

    const vid: InGameYouTubeVideo = {
      id: `igyt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      accountId: acc.id,
      channelName: ch.name,
      channelHandle: ch.handle,
      title,
      description: typeof body?.description === 'string' ? body.description.trim().slice(0, 240) : '',
      thumbnailUrl,
      videoUrl,
      duration: typeof body?.duration === 'string' && body.duration.trim() ? body.duration.trim() : '00:30',
      views: 1,
      likes: 0,
      createdAt: new Date().toISOString(),
    };
    if (!db.youtubeVideos) db.youtubeVideos = [];
    db.youtubeVideos.unshift(vid);
    if (db.youtubeVideos.length > 80) {
      db.youtubeVideos = db.youtubeVideos.slice(0, 80);
    }
    saveDatabase(db);
    res.status(201).json({ video: vid, channel: ch });
  });

  app.post('/api/social/instagram/upload', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const body = req.body as { caption?: unknown; mediaType?: unknown; mediaUrl?: unknown };
    const mediaUrl = typeof body?.mediaUrl === 'string' ? body.mediaUrl : '';
    const mediaType = body?.mediaType === 'video' ? 'video' : 'image';
    if (!mediaUrl || (!mediaUrl.startsWith('data:image/') && !mediaUrl.startsWith('data:video/') && !mediaUrl.startsWith('/videos/'))) {
      res.status(400).json({ error: 'اختر صورة أو فيديو صالحاً للنشر.' });
      return;
    }
    const activeCareer = acc.careers.find((c) => c.id === acc.activeCareerId) ?? acc.careers[0];
    const authorName = activeCareer?.profile.fullName || acc.displayName;
    const post: InGameInstagramPost = {
      id: `igp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      accountId: acc.id,
      authorName,
      handle: `@${authorName.replace(/\s+/g, '_')}`,
      caption: typeof body?.caption === 'string' ? body.caption.trim().slice(0, 250) : '',
      mediaType,
      mediaUrl,
      likes: 0,
      createdAt: new Date().toISOString(),
    };
    if (!db.instagramPosts) db.instagramPosts = [];
    db.instagramPosts.unshift(post);
    if (db.instagramPosts.length > 80) {
      db.instagramPosts = db.instagramPosts.slice(0, 80);
    }
    saveDatabase(db);
    res.status(201).json({ post });
  });

  // --- WHATSAPP MULTI-MEMBER GROUPS ---
  app.get('/api/whatsapp/groups', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const myGroups = (db.whatsappGroups ?? []).filter(
      (g) => g.creatorAccountId === acc.id || g.members.some((m) => m.accountId === acc.id)
    );
    res.json({ groups: myGroups });
  });

  app.post('/api/whatsapp/groups', requireAuth, (req: AuthedRequest, res: Response) => {
    ensureAllCareerPhoneNumbers();
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const body = req.body as { name?: unknown; memberPhoneNumbers?: unknown };
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 50) : '';
    if (!name) {
      res.status(400).json({ error: 'اكتب اسم القروب أولاً.' });
      return;
    }
    const creatorCareer = acc.careers.find((c) => c.id === acc.activeCareerId) ?? acc.careers[0];
    const members: WhatsAppGroupMember[] = [
      {
        accountId: acc.id,
        name: creatorCareer?.profile.fullName || acc.displayName,
        phoneNumber: creatorCareer?.phoneNumber ?? '',
      },
    ];
    const rawPhones = Array.isArray(body?.memberPhoneNumbers) ? body.memberPhoneNumbers : [];
    for (const rawNum of rawPhones) {
      if (typeof rawNum !== 'string' || !rawNum.trim()) continue;
      const found = findCareerByPhoneNumber(rawNum);
      if (found && !members.some((m) => m.accountId === found.account.id)) {
        members.push({
          accountId: found.account.id,
          name: found.career.profile.fullName,
          phoneNumber: found.career.phoneNumber ?? rawNum.trim(),
        });
      }
    }
    const group: WhatsAppGroup = {
      id: `wag_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      name,
      creatorAccountId: acc.id,
      members,
      messages: [
        {
          id: `wagm_${Date.now()}`,
          groupId: '',
          senderAccountId: 'system',
          senderName: 'النظام',
          text: `أنشأ ${creatorCareer?.profile.fullName || acc.displayName} قروب "${name}" (${members.length} أعضاء).`,
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
    };
    group.messages[0].groupId = group.id;
    if (!db.whatsappGroups) db.whatsappGroups = [];
    db.whatsappGroups.unshift(group);
    saveDatabase(db);
    for (const m of members) {
      if (m.accountId !== acc.id) {
        sendToAccountSockets(m.accountId, { type: 'whatsapp:group_updated', group });
      }
    }
    res.status(201).json({ group });
  });

  app.post('/api/whatsapp/groups/:groupId/members', requireAuth, (req: AuthedRequest, res: Response) => {
    ensureAllCareerPhoneNumbers();
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const group = (db.whatsappGroups ?? []).find((g) => g.id === req.params.groupId);
    if (!group || !group.members.some((m) => m.accountId === acc.id)) {
      res.status(404).json({ error: 'القروب غير موجود.' });
      return;
    }
    if (group.creatorAccountId !== acc.id) {
      res.status(403).json({ error: 'فقط منشئ القروب يمكنه إضافة أعضاء جدد.' });
      return;
    }
    const phone = typeof (req.body as { phoneNumber?: unknown })?.phoneNumber === 'string'
      ? String((req.body as { phoneNumber: string }).phoneNumber).trim()
      : '';
    const found = findCareerByPhoneNumber(phone);
    if (!found) {
      res.status(404).json({ error: 'لم يتم العثور على لاعب بهذا الرقم.' });
      return;
    }
    if (!group.members.some((m) => m.accountId === found.account.id)) {
      group.members.push({
        accountId: found.account.id,
        name: found.career.profile.fullName,
        phoneNumber: found.career.phoneNumber ?? phone,
      });
      group.messages.push({
        id: `wagm_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        groupId: group.id,
        senderAccountId: 'system',
        senderName: 'النظام',
        text: `انضم ${found.career.profile.fullName} إلى القروب.`,
        createdAt: new Date().toISOString(),
      });
      saveDatabase(db);
      for (const m of group.members) {
        sendToAccountSockets(m.accountId, { type: 'whatsapp:group_updated', group });
      }
    }
    res.json({ group });
  });

  app.post('/api/whatsapp/groups/:groupId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const group = (db.whatsappGroups ?? []).find((g) => g.id === req.params.groupId);
    if (!group || !group.members.some((m) => m.accountId === acc.id)) {
      res.status(404).json({ error: 'القروب غير موجود.' });
      return;
    }
    if (group.creatorAccountId !== acc.id) {
      res.status(403).json({ error: 'فقط منشئ القروب يمكنه إضافة أعضاء جدد.' });
      return;
    }
    const text = typeof (req.body as { text?: unknown })?.text === 'string'
      ? String((req.body as { text: string }).text).trim().slice(0, 500)
      : '';
    if (!text) {
      res.status(400).json({ error: 'اكتب نص الرسالة.' });
      return;
    }
    const senderCareer = acc.careers.find((c) => c.id === acc.activeCareerId) ?? acc.careers[0];
    const msgObj: WhatsAppGroupMessage = {
      id: `wagm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      groupId: group.id,
      senderAccountId: acc.id,
      senderName: senderCareer?.profile.fullName || acc.displayName,
      text,
      createdAt: new Date().toISOString(),
    };
    group.messages.push(msgObj);
    if (group.messages.length > 200) {
      group.messages = group.messages.slice(-200);
    }
    saveDatabase(db);
    for (const m of group.members) {
      if (m.accountId !== acc.id) {
        sendToAccountSockets(m.accountId, { type: 'whatsapp:group_updated', group });
      }
    }
    res.status(201).json({ message: msgObj, group });
  });

  // --- PHONE DIRECTORY (ALL PLAYERS NAMES & NUMBERS) ---
  app.get('/api/phone/directory', requireAuth, (req: AuthedRequest, res: Response) => {
    ensureAllCareerPhoneNumbers();
    const meId = req.auth?.sub;
    const players: Array<{
      accountId: string;
      careerId: string;
      name: string;
      phoneNumber: string;
      clubName: string;
      ovr: number;
    }> = [];
    for (const a of db.accounts) {
      if (a.id === meId) continue;
      for (const c of a.careers) {
        if (!c.phoneNumber) continue;
        players.push({
          accountId: a.id,
          careerId: c.id,
          name: c.profile.fullName,
          phoneNumber: c.phoneNumber,
          clubName: getServerClub(c.contract.clubId).shortName,
          ovr: c.ovr,
        });
      }
    }
    res.json({ players });
  });

  // --- REAL GOOGLE WEB SEARCH & REAL AI CHAT ---
  app.get('/api/search/google', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.json({ results: [], instantAnswer: '' });
      return;
    }
    const results: Array<{ title: string; snippet: string; url: string; displayUrl: string }> = [];
    let instantAnswer = '';
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const ddgRes = await fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (ddgRes.ok) {
        const d = (await ddgRes.json()) as {
          AbstractText?: string;
          AbstractURL?: string;
          Heading?: string;
          RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
        };
        if (d.AbstractText) {
          instantAnswer = d.AbstractText;
          results.push({
            title: d.Heading || q,
            snippet: d.AbstractText,
            url: d.AbstractURL || `https://www.google.com/search?q=${encodeURIComponent(q)}`,
            displayUrl: d.AbstractURL || 'duckduckgo.com',
          });
        }
        (d.RelatedTopics ?? []).slice(0, 5).forEach((t) => {
          if (t.Text && t.FirstURL) {
            results.push({
              title: t.Text.split(' - ')[0]?.slice(0, 70) || q,
              snippet: t.Text,
              url: t.FirstURL,
              displayUrl: t.FirstURL.replace(/^https?:\/\//, '').split('/')[0] || 'web',
            });
          }
        });
      }
    } catch {
      // fallback to Wikipedia
    }

    if (results.length < 4) {
      try {
        const lang = /[\u0600-\u06FF]/.test(q) ? 'ar' : 'en';
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        const wikiRes = await fetch(
          `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&utf8=&format=json&srlimit=6`,
          { signal: ctrl.signal }
        );
        clearTimeout(timer);
        if (wikiRes.ok) {
          const w = (await wikiRes.json()) as {
            query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
          };
          (w.query?.search ?? []).forEach((item) => {
            const cleanSnippet = item.snippet.replace(/<[^>]+>/g, '');
            const url = `https://${lang}.wikipedia.org/?curid=${item.pageid}`;
            if (!instantAnswer && cleanSnippet) instantAnswer = cleanSnippet;
            results.push({
              title: item.title,
              snippet: cleanSnippet,
              url,
              displayUrl: `${lang}.wikipedia.org`,
            });
          });
        }
      } catch {
        // ignore
      }
    }

    res.json({ results: results.slice(0, 8), instantAnswer });
  });

  app.post('/api/ai/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = req.body as { prompt?: unknown; careerSummary?: unknown };
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 1200) : '';
    const careerSummary = typeof body?.careerSummary === 'string' ? body.careerSummary.slice(0, 500) : '';
    if (!prompt) {
      res.status(400).json({ error: 'اكتب سؤالك أولاً.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (apiKey) {
      try {
        const { GoogleGenAI } = await import('@google/genai');
        const ai = new GoogleGenAI({ apiKey });
        const resp = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `أنت مساعد ذكي حقيقي باللغة العربية داخل لعبة كرة القدم PSK Grounds 3D.\nمعلومات اللاعب الحالية: ${careerSummary}\nسؤال المستخدم: ${prompt}\nأجب بدقة ووضوح واختصار مفيد باللغة العربية.`,
        });
        const text = resp.text?.trim();
        if (text) {
          res.json({ reply: text, source: 'gemini' });
          return;
        }
      } catch {
        // fallback to live knowledge search
      }
    }

    // Live Knowledge Fallback (Wikipedia + DuckDuckGo) for any real-world question
    try {
      const lang = /[\u0600-\u06FF]/.test(prompt) ? 'ar' : 'en';
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const wikiRes = await fetch(
        `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(prompt)}&utf8=&format=json&srlimit=2`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (wikiRes.ok) {
        const w = (await wikiRes.json()) as {
          query?: { search?: Array<{ title: string; snippet: string }> };
        };
        const top = w.query?.search?.[0];
        if (top) {
          const clean = top.snippet.replace(/<[^>]+>/g, '');
          res.json({
            reply: `📌 **${top.title}**:\n${clean}\n\n${careerSummary ? `💡 (بالنسبة لمسيرتك: ${careerSummary})` : ''}`,
            source: 'knowledge',
          });
          return;
        }
      }
    } catch {
      // ignore
    }

    res.json({ reply: '', source: 'local' });
  });

  // --- GLOBAL CLUB OWNERSHIP REGISTRY ---
  app.get('/api/clubs/ownership', requireAuth, (_req: AuthedRequest, res: Response) => {
    const reg: Record<string, { ownerAccountId: string; ownerName: string; clubName: string }> = {
      ...(db.ownedClubsRegistry ?? {}),
    };
    for (const a of db.accounts) {
      for (const c of a.careers) {
        const list = c.ownedClubs && c.ownedClubs.length > 0 ? c.ownedClubs : c.clubOwnership ? [c.clubOwnership] : [];
        for (const oc of list) {
          if (oc?.clubId && !reg[oc.clubId]) {
            reg[oc.clubId] = {
              ownerAccountId: a.id,
              ownerName: c.profile.fullName || a.displayName,
              clubName: oc.clubName,
            };
          }
        }
      }
    }
    res.json({ registry: reg });
  });

  app.post('/api/clubs/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const body = req.body as { clubId?: unknown; clubName?: unknown; ownerName?: unknown };
    const clubId = typeof body?.clubId === 'string' ? body.clubId.trim() : '';
    const clubName = typeof body?.clubName === 'string' ? body.clubName.trim() : clubId;
    const ownerName = typeof body?.ownerName === 'string' ? body.ownerName.trim() : acc.displayName;
    if (!clubId) {
      res.status(400).json({ error: 'معرف النادي مطلوب.' });
      return;
    }
    if (!db.ownedClubsRegistry) db.ownedClubsRegistry = {};
    const existing = db.ownedClubsRegistry[clubId];
    if (existing && existing.ownerAccountId !== acc.id) {
      res.status(409).json({ error: `هذا النادي مملوك بالفعل للاعب ${existing.ownerName}.` });
      return;
    }
    db.ownedClubsRegistry[clubId] = {
      ownerAccountId: acc.id,
      ownerName,
      clubName,
    };
    saveDatabase(db);
    res.json({ registry: db.ownedClubsRegistry });
  });

  // House Social Likes & Star Ratings (persisted in store.json)
  app.post('/api/grounds/house/interact', requireAuth, (req: AuthedRequest, res: Response) => {
    const acc = req.auth?.sub ? db.accounts.find((a) => a.id === req.auth?.sub) : undefined;
    if (!acc) {
      res.status(401).json({ error: 'جلسة غير صالحة.' });
      return;
    }
    const body = req.body as { ownerAccountId?: unknown; action?: unknown; stars?: unknown };
    const ownerAccountId = typeof body?.ownerAccountId === 'string' ? body.ownerAccountId.trim() : '';
    if (!ownerAccountId) {
      res.status(400).json({ error: 'معرف صاحب المنزل مطلوب.' });
      return;
    }
    if (!db.houseSocial[ownerAccountId]) {
      db.houseSocial[ownerAccountId] = { likedBy: [], ratings: {} };
    }
    const rec = db.houseSocial[ownerAccountId];
    if (body?.action === 'like') {
      if (!rec.likedBy.includes(acc.id)) {
        rec.likedBy.push(acc.id);
      }
    } else if (body?.action === 'rate') {
      const stars = Math.max(1, Math.min(5, Math.round(Number(body?.stars ?? 5))));
      rec.ratings[acc.id] = stars;
    }
    saveDatabase(db);
    const summary = getHouseSocialSummary(ownerAccountId);
    const livePlayer = groundsPlayers.get(ownerAccountId);
    if (livePlayer) {
      livePlayer.houseLikes = summary.likesCount;
      livePlayer.houseRating = summary.ratingAvg;
      broadcastGroundsState();
    }
    res.json(summary);
  });

  const server = http.createServer(app);

  // --- VITE / STATIC FRONTEND ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  // --- WEBSOCKET REAL-TIME ONLINE CAREER SERVER ---
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const pathname = req.url?.split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    ws.on('message', (raw: Buffer) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const payload = verifyToken(token);
        if (!payload || payload.role !== 'user') {
          ws.send(JSON.stringify({ type: 'error', error: 'فشل التحقق من الجلسة.' }));
          return;
        }
        wsClients.set(ws, {
          accountId: payload.sub,
          displayName: payload.name,
          roomCode: null,
        });
        ws.send(JSON.stringify({ type: 'auth:ok' }));
        return;
      }

      const client = wsClients.get(ws);
      if (!client) {
        ws.send(JSON.stringify({ type: 'error', error: 'يرجى تسجيل الدخول أولاً.' }));
        return;
      }

      const acc = db.accounts.find((a) => a.id === client.accountId);
      if (!acc) return;

      // --- PHONE CALL SIGNALING OVER WEBSOCKET ---
      if (msg.type === 'phone:call:start') {
        ensureAllCareerPhoneNumbers();
        const fromCareerId = typeof msg.fromCareerId === 'string' ? msg.fromCareerId : acc.activeCareerId ?? '';
        const senderCareer = acc.careers.find((c) => c.id === fromCareerId) ?? acc.careers[0];
        const toRaw = typeof msg.toPhoneNumber === 'string' ? msg.toPhoneNumber : '';
        const target = findCareerByPhoneNumber(toRaw);
        const callId = typeof msg.callId === 'string' ? msg.callId : `call_${Date.now()}`;
        if (!senderCareer || !target) {
          ws.send(JSON.stringify({ type: 'phone:call:unavailable', callId, reason: 'الرقم غير مسجل.' }));
          return;
        }
        const senderClub = getServerClub(senderCareer.contract.clubId);
        const delivered = sendToAccountSockets(target.account.id, {
          type: 'phone:call:incoming',
          callId,
          fromAccountId: acc.id,
          fromCareerId: senderCareer.id,
          fromName: senderCareer.profile.fullName,
          fromPhoneNumber: senderCareer.phoneNumber ?? '',
          fromClubName: senderClub.name,
          toPhoneNumber: target.career.phoneNumber ?? toRaw,
        });
        if (delivered === 0) {
          ws.send(JSON.stringify({ type: 'phone:call:unavailable', callId, reason: 'اللاعب غير متصل حالياً.' }));
        } else {
          ws.send(JSON.stringify({ type: 'phone:call:ringing', callId, peerName: target.career.profile.fullName }));
        }
        return;
      }

      if (msg.type === 'phone:call:answer') {
        const targetAccId = typeof msg.toAccountId === 'string' ? msg.toAccountId : '';
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        if (targetAccId) {
          sendToAccountSockets(targetAccId, {
            type: 'phone:call:answered',
            callId,
            byAccountId: acc.id,
          });
        }
        return;
      }

      if (msg.type === 'phone:call:hangup' || msg.type === 'phone:call:reject') {
        const targetAccId = typeof msg.toAccountId === 'string' ? msg.toAccountId : '';
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        if (targetAccId) {
          sendToAccountSockets(targetAccId, {
            type: 'phone:call:ended',
            callId,
            reason: msg.type === 'phone:call:reject' ? 'تم رفض المكالمة' : 'انتهت المكالمة',
          });
        }
        return;
      }

      if (msg.type === 'phone:call:chat') {
        const targetAccId = typeof msg.toAccountId === 'string' ? msg.toAccountId : '';
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 200) : '';
        if (targetAccId && text) {
          sendToAccountSockets(targetAccId, {
            type: 'phone:call:chat',
            callId,
            senderName: client.displayName,
            text,
          });
        }
        return;
      }

      // --- THE GROUNDS 3D OPEN-WORLD SOCIAL MULTIPLAYER ---
      if (msg.type === 'grounds:join' || msg.type === 'grounds:update') {
        const careerId = typeof msg.careerId === 'string' ? msg.careerId : acc.activeCareerId ?? '';
        let career = acc.careers.find((c) => c.id === careerId) ?? acc.careers[0];
        if (!career && msg.careerSnapshot && typeof (msg.careerSnapshot as { id?: unknown }).id === 'string') {
          const snap = msg.careerSnapshot as StoredAccount['careers'][number];
          acc.careers.push(snap);
          acc.activeCareerId = snap.id;
          saveDatabase(db);
          career = snap;
        }
        if (!career) return;
        client.inGrounds = true;
        const activeHouse =
          career.properties.find((p) => p.id === career.activeHouseId) ?? career.properties[0];
        const ownedCars = career.cars.filter((c) => c.owned);
        const topCar = ownedCars[ownedCars.length - 1];
        const prev = groundsPlayers.get(acc.id);
        const social = getHouseSocialSummary(acc.id);
        const stateObj: GroundsRemotePlayer = {
          accountId: acc.id,
          careerId: career.id,
          displayName: acc.displayName,
          playerName: career.profile.fullName,
          clubId: career.contract.clubId,
          ovr: career.ovr,
          fame: career.fame ?? 15,
          ownedClubName: career.clubOwnership?.clubName ?? null,
          projectsCount: career.properties.filter(
            (p) => p.kind === 'land' && p.owned && p.buildType !== 'none'
          ).length,
          phoneNumber: career.phoneNumber,
          appearance: career.profile.appearance,
          x: typeof msg.x === 'number' ? Math.max(-170, Math.min(170, msg.x)) : prev?.x ?? 0,
          z: typeof msg.z === 'number' ? Math.max(-145, Math.min(145, msg.z)) : prev?.z ?? 8,
          rotY: typeof msg.rotY === 'number' ? msg.rotY : prev?.rotY ?? 0,
          inVehicle: Boolean(msg.inVehicle),
          carColorHex:
            typeof msg.carColorHex === 'string'
              ? msg.carColorHex
              : topCar?.customColorHex ?? topCar?.colorHex ?? '#0284c7',
          carName: typeof msg.carName === 'string' ? msg.carName : topCar?.name,
          houseTier: (activeHouse?.tier ?? 1) as 1 | 2 | 3 | 4,
          housePrice: activeHouse?.price ?? 0,
          houseName: activeHouse?.name ?? 'سكن اللاعب',
          trophiesCount: career.trophies.length,
          houseLikes: social.likesCount,
          houseRating: social.ratingAvg,
          familyCompanions: Array.isArray(msg.familyCompanions)
            ? (msg.familyCompanions as Array<{ name: string; gender: 'spouse' | 'boy' | 'girl' }>).slice(0, 8)
            : prev?.familyCompanions ?? [],
        };
        groundsPlayers.set(acc.id, stateObj);
        broadcastGroundsState();
        return;
      }

      if (msg.type === 'grounds:chat') {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 180) : '';
        if (!text) return;
        const sender = groundsPlayers.get(acc.id);
        const chatPayload = JSON.stringify({
          type: 'grounds:chat',
          id: `gchat_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          senderAccountId: acc.id,
          senderName: sender?.playerName ?? acc.displayName,
          text,
          timestamp: Date.now(),
        });
        for (const [sock, info] of wsClients.entries()) {
          if (info.inGrounds && sock.readyState === WebSocket.OPEN) {
            sock.send(chatPayload);
          }
        }
        return;
      }

      if (msg.type === 'grounds:challenge') {
        const toAccountId = typeof msg.toAccountId === 'string' ? msg.toAccountId : '';
        if (!toAccountId || toAccountId === acc.id) return;
        const challenger = groundsPlayers.get(acc.id);
        const challengeId = `chg_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
        const delivered = sendToAccountSockets(toAccountId, {
          type: 'grounds:challenge_incoming',
          challengeId,
          fromAccountId: acc.id,
          fromName: challenger?.playerName ?? acc.displayName,
          fromOvr: challenger?.ovr ?? 70,
          clubId: challenger?.clubId ?? CLUBS[0].id,
        });
        if (delivered === 0) {
          ws.send(JSON.stringify({ type: 'grounds:gather', message: '⚠️ اللاعب غادر الساحة للتو.' }));
        }
        return;
      }

      if (msg.type === 'grounds:challenge_accept') {
        const fromAccountId = typeof msg.fromAccountId === 'string' ? msg.fromAccountId : '';
        const challengerAcc = db.accounts.find((a) => a.id === fromAccountId);
        if (!challengerAcc) return;
        const challengerPresence = groundsPlayers.get(fromAccountId);
        const accepterPresence = groundsPlayers.get(acc.id);
        const challengerCareer =
          challengerAcc.careers.find((c) => c.id === (challengerPresence?.careerId ?? challengerAcc.activeCareerId)) ??
          challengerAcc.careers[0];
        const accepterCareer =
          acc.careers.find((c) => c.id === (accepterPresence?.careerId ?? acc.activeCareerId)) ??
          acc.careers[0];
        if (!challengerCareer || !accepterCareer) return;

        const homeClubId = challengerCareer.contract.clubId;
        const rawAway = accepterCareer.contract.clubId;
        const awayClubId = rawAway === homeClubId ? pickDifferentClubId(homeClubId) : rawAway;
        const code = generateRoomCode();
        const room: InternalRoom = {
          code,
          hostAccountId: challengerAcc.id,
          mode: 'friendly',
          rule: 'normal',
          weather: 'clear',
          clubId: homeClubId,
          opponentId: awayClubId,
          homeLegends: defaultLegendTeam(0),
          awayLegends: defaultLegendTeam(2),
          season: 1,
          week: 1,
          players: [
            {
              accountId: challengerAcc.id,
              displayName: challengerAcc.displayName,
              careerId: challengerCareer.id,
              playerName: challengerCareer.profile.fullName,
              nationality: challengerCareer.profile.nationality,
              position: challengerCareer.profile.primaryPosition as Position,
              ovr: challengerCareer.ovr,
              jerseyNumber: challengerCareer.contract.jerseyNumber,
              appearance: challengerCareer.profile.appearance as PlayerAppearance,
              team: 'home',
              ready: true,
              goals: 0,
              assists: 0,
              matchesPlayed: 0,
              online: true,
            },
            {
              accountId: acc.id,
              displayName: acc.displayName,
              careerId: accepterCareer.id,
              playerName: accepterCareer.profile.fullName,
              nationality: accepterCareer.profile.nationality,
              position: accepterCareer.profile.primaryPosition as Position,
              ovr: accepterCareer.ovr,
              jerseyNumber: accepterCareer.contract.jerseyNumber,
              appearance: accepterCareer.profile.appearance as PlayerAppearance,
              team: 'away',
              ready: true,
              goals: 0,
              assists: 0,
              matchesPlayed: 0,
              online: true,
            },
          ],
          chat: [
            {
              id: `chg_${Date.now()}`,
              senderName: 'النظام',
              text: `⚔️ تحدي مباشر من الساحة المفتوحة بين ${challengerCareer.profile.fullName} و ${accepterCareer.profile.fullName}!`,
              timestamp: new Date().toISOString(),
            },
          ],
          tournament: null,
          history: [],
          match: null,
        };
        rooms.set(code, room);
        sendToAccountSockets(challengerAcc.id, { type: 'grounds:challenge_started', roomCode: code });
        sendToAccountSockets(acc.id, { type: 'grounds:challenge_started', roomCode: code });
        return;
      }

      if (msg.type === 'grounds:house_invite') {
        const toAccountId = typeof msg.toAccountId === 'string' ? msg.toAccountId : '';
        if (!toAccountId || toAccountId === acc.id) return;
        const host = groundsPlayers.get(acc.id);
        if (!host) return;
        const inviteId = `hinv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
        sendToAccountSockets(toAccountId, {
          type: 'grounds:house_invite_incoming',
          inviteId,
          host,
        });
        return;
      }

      if (msg.type === 'grounds:house_invite_accept') {
        const hostAccountId = typeof msg.hostAccountId === 'string' ? msg.hostAccountId : '';
        const host = groundsPlayers.get(hostAccountId);
        if (!host) return;
        ws.send(JSON.stringify({ type: 'grounds:house_invite_open', host }));
        sendToAccountSockets(hostAccountId, {
          type: 'grounds:gather',
          message: `🏡 ${acc.displayName} قبل دعوتك ودخل لزيارة منزلك الآن!`,
        });
        return;
      }

      if (msg.type === 'grounds:restaurant_invite') {
        const toAccountId = typeof msg.toAccountId === 'string' ? msg.toAccountId : '';
        if (!toAccountId || toAccountId === acc.id) return;
        const host = groundsPlayers.get(acc.id);
        if (!host) return;
        const inviteId = `rinv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
        sendToAccountSockets(toAccountId, {
          type: 'grounds:restaurant_invite_incoming',
          inviteId,
          host,
        });
        return;
      }

      if (msg.type === 'grounds:restaurant_invite_accept') {
        const hostAccountId = typeof msg.hostAccountId === 'string' ? msg.hostAccountId : '';
        const host = groundsPlayers.get(hostAccountId);
        if (!host) return;
        ws.send(JSON.stringify({ type: 'grounds:restaurant_invite_open', host }));
        sendToAccountSockets(hostAccountId, {
          type: 'grounds:gather',
          message: `🍽️ ${acc.displayName} قبل دعوتك ودخل معك إلى مطعم النخبة الآن!`,
        });
        return;
      }

      if (msg.type === 'grounds:gather') {
        const gatherPayload = JSON.stringify({
          type: 'grounds:gather',
          senderName: acc.displayName,
          x: typeof msg.x === 'number' ? msg.x : 24,
          z: typeof msg.z === 'number' ? msg.z : 22,
          message:
            typeof msg.message === 'string' && msg.message.trim()
              ? msg.message.trim().slice(0, 120)
              : `⚽ ${acc.displayName} يدعوكم للتجمع عند ملعب الساحة!`,
        });
        for (const [sock, info] of wsClients.entries()) {
          if (info.inGrounds && sock.readyState === WebSocket.OPEN) {
            sock.send(gatherPayload);
          }
        }
        return;
      }

      if (msg.type === 'grounds:leave') {
        client.inGrounds = false;
        groundsPlayers.delete(acc.id);
        broadcastGroundsState();
        return;
      }

      if (msg.type === 'house:invite_real') {
        const toAccountId = typeof msg.toAccountId === 'string' ? msg.toAccountId : '';
        if (!toAccountId || toAccountId === acc.id) return;
        const careerId = acc.activeCareerId ?? '';
        const career = acc.careers.find((c) => c.id === careerId) ?? acc.careers[0];
        if (!career) return;
        const activeHouse = career.properties.find((p) => p.id === career.activeHouseId) ?? career.properties[0];
        const sent = sendToAccountSockets(toAccountId, {
          type: 'house:invite_incoming',
          host: {
            ownerAccountId: acc.id,
            ownerName: career.profile.fullName,
            clubId: career.contract.clubId,
            jerseyNumber: career.contract.jerseyNumber,
            houseTier: activeHouse?.tier ?? 1,
            houseName: activeHouse?.name ?? 'منزل اللاعب',
            trophiesCount: career.trophies.length,
            hostFamily: {
              spouseName: career.family.spouseName,
              children: career.family.children.map((c) => ({
                id: c.id,
                name: c.name,
                gender: c.gender,
                age: c.age,
              })),
            },
          },
        });
        ws.send(
          JSON.stringify({
            type: 'house:invite_result',
            ok: sent > 0,
            message: sent > 0 ? '✅ تم إرسال الدعوة للاعب المتصل!' : '🔴 هذا اللاعب غير متصل حالياً!',
          })
        );
        return;
      }

      if (msg.type === 'house:invite_accept') {
        const hostAccountId = typeof msg.hostAccountId === 'string' ? msg.hostAccountId : '';
        if (!hostAccountId) return;
        sendToAccountSockets(hostAccountId, {
          type: 'house:guest_accepted',
          guestName: acc.displayName,
        });
        return;
      }

      if (msg.type === 'house:join' || msg.type === 'house:move') {
        const hostAccountId = typeof msg.hostAccountId === 'string' ? msg.hostAccountId : acc.id;
        const careerId = acc.activeCareerId ?? '';
        const career = acc.careers.find((c) => c.id === careerId) ?? acc.careers[0];
        if (!career) return;
        let room = houseRooms.get(hostAccountId);
        if (!room) {
          room = new Map();
          houseRooms.set(hostAccountId, room);
        }
        room.set(acc.id, {
          accountId: acc.id,
          playerName: career.profile.fullName,
          clubId: career.contract.clubId,
          jerseyNumber: career.contract.jerseyNumber,
          appearance: career.profile.appearance,
          x: typeof msg.x === 'number' ? msg.x : 0,
          y: typeof msg.y === 'number' ? msg.y : 0,
          z: typeof msg.z === 'number' ? msg.z : 5,
          rotY: typeof msg.rotY === 'number' ? msg.rotY : 0,
        });
        broadcastHouseRoom(hostAccountId);
        return;
      }

      if (msg.type === 'house:leave') {
        const hostAccountId = typeof msg.hostAccountId === 'string' ? msg.hostAccountId : '';
        if (hostAccountId && houseRooms.has(hostAccountId)) {
          houseRooms.get(hostAccountId)!.delete(acc.id);
          broadcastHouseRoom(hostAccountId);
        }
        return;
      }

      if (msg.type === 'room:create') {
        const careerId = typeof msg.careerId === 'string' ? msg.careerId : acc.activeCareerId ?? '';
        let career = acc.careers.find((c) => c.id === careerId) ?? acc.careers[0];
        if (!career && msg.careerSnapshot && typeof (msg.careerSnapshot as { id?: unknown }).id === 'string') {
          const snap = msg.careerSnapshot as StoredAccount['careers'][number];
          acc.careers.push(snap);
          acc.activeCareerId = snap.id;
          saveDatabase(db);
          career = snap;
        }
        if (!career) {
          ws.send(JSON.stringify({ type: 'error', error: 'أنشئ مسيرة أولاً قبل دخول الأونلاين.' }));
          return;
        }
        const clubId =
          typeof msg.clubId === 'string' && CLUBS.some((c) => c.id === msg.clubId)
            ? msg.clubId
            : career.contract.clubId;
        const requestedOpponent =
          typeof msg.opponentId === 'string' && CLUBS.some((c) => c.id === msg.opponentId)
            ? msg.opponentId
            : pickDifferentClubId(clubId);
        const opponentId = requestedOpponent === clubId ? pickDifferentClubId(clubId) : requestedOpponent;

        const mode: OnlineRoomMode =
          msg.mode === 'league' || msg.mode === 'cup' || msg.mode === 'legends'
            ? msg.mode
            : 'friendly';
        const rule = parseOnlineMatchRule(msg.rule);
        const weather = parseWeather(msg.weather);
        const team: 'home' | 'away' = msg.team === 'away' ? 'away' : 'home';
        const tournamentClubs = Array.isArray(msg.tournamentClubs)
          ? (msg.tournamentClubs as string[])
          : undefined;
        const tournamentTitle =
          typeof msg.tournamentTitle === 'string' ? msg.tournamentTitle : undefined;

        const tournament =
          mode === 'league' || mode === 'cup'
            ? buildTournamentState(mode, clubId, opponentId, tournamentClubs, tournamentTitle)
            : null;

        const initialClubId = tournament?.fixtures[0]?.homeClubId ?? clubId;
        const initialOpponentId = tournament?.fixtures[0]?.awayClubId ?? opponentId;

        const customHomeLegends = sanitizeLegendMembers(msg.homeLegends) ?? defaultLegendTeam(0);
        const customAwayLegends = sanitizeLegendMembers(msg.awayLegends) ?? defaultLegendTeam(2);

        const code = generateRoomCode();
        const room: InternalRoom = {
          code,
          hostAccountId: acc.id,
          mode,
          rule,
          weather,
          clubId: initialClubId,
          opponentId: initialOpponentId,
          homeLegends: customHomeLegends,
          awayLegends: customAwayLegends,
          season: 1,
          week: 1,
          players: [
            {
              accountId: acc.id,
              displayName: acc.displayName,
              careerId: career.id,
              playerName: career.profile.fullName,
              nationality: career.profile.nationality,
              position: career.profile.primaryPosition as Position,
              ovr: career.ovr,
              jerseyNumber: career.contract.jerseyNumber,
              appearance: career.profile.appearance as PlayerAppearance,
              team,
              ready: true,
              goals: 0,
              assists: 0,
              matchesPlayed: 0,
              online: true,
            },
          ],
          chat: [
            {
              id: `sys_${Date.now()}`,
              senderName: 'النظام',
              text: `أنشأ ${acc.displayName} غرفة أونلاين (${code}) بنظام ${
                mode === 'friendly'
                  ? 'مباراة عادية'
                  : mode === 'league'
                    ? 'بطولة دوري'
                    : mode === 'legends'
                      ? 'مباراة الأساطير والاعتزال'
                      : 'كأس إقصائي'
              }.`,
              timestamp: new Date().toISOString(),
            },
          ],
          tournament,
          history: [],
          match: null,
        };

        rooms.set(code, room);
        client.roomCode = code;
        ws.send(JSON.stringify({ type: 'room:state', room: serializeRoom(room) }));
        return;
      }

      if (msg.type === 'room:join') {
        const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        const room = rooms.get(code);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', error: 'لم يتم العثور على غرفة بهذا الرمز.' }));
          return;
        }
        const careerId = typeof msg.careerId === 'string' ? msg.careerId : acc.activeCareerId ?? '';
        let career = acc.careers.find((c) => c.id === careerId) ?? acc.careers[0];
        if (!career && msg.careerSnapshot && typeof (msg.careerSnapshot as { id?: unknown }).id === 'string') {
          const snap = msg.careerSnapshot as StoredAccount['careers'][number];
          acc.careers.push(snap);
          acc.activeCareerId = snap.id;
          saveDatabase(db);
          career = snap;
        }
        if (!career) {
          ws.send(JSON.stringify({ type: 'error', error: 'أنشئ مسيرة أولاً قبل دخول الأونلاين.' }));
          return;
        }

        const requestedTeam: 'home' | 'away' | undefined =
          msg.team === 'home' || msg.team === 'away' ? msg.team : undefined;

        const existing = room.players.find((p) => p.accountId === acc.id);
        if (existing) {
          existing.online = true;
          existing.careerId = career.id;
          existing.playerName = career.profile.fullName;
          existing.ovr = career.ovr;
          existing.position = career.profile.primaryPosition;
          existing.appearance = career.profile.appearance;
          if (requestedTeam) existing.team = requestedTeam;
        } else {
          if (room.players.length >= 6) {
            ws.send(JSON.stringify({ type: 'error', error: 'الغرفة ممتلئة (الحد الأقصى 6 لاعبين).' }));
            return;
          }
          const homeCount = room.players.filter((p) => p.team === 'home').length;
          const awayCount = room.players.filter((p) => p.team === 'away').length;
          const defaultTeam = requestedTeam ?? (awayCount < homeCount ? 'away' : 'home');
          room.players.push({
            accountId: acc.id,
            displayName: acc.displayName,
            careerId: career.id,
            playerName: career.profile.fullName,
            nationality: career.profile.nationality,
            position: career.profile.primaryPosition,
            ovr: career.ovr,
            jerseyNumber: career.contract.jerseyNumber,
            appearance: career.profile.appearance,
            team: defaultTeam,
            ready: false,
            goals: 0,
            assists: 0,
            matchesPlayed: 0,
            online: true,
          });
          room.chat = [
            ...room.chat,
            {
              id: `join_${Date.now()}`,
              senderName: 'النظام',
              text: `انضم ${acc.displayName} (${career.profile.fullName}) إلى الغرفة!`,
              timestamp: new Date().toISOString(),
            },
          ].slice(-40);
        }

        client.roomCode = code;
        broadcastRoom(room, 'room:state');
        return;
      }

      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room) return;

      if (msg.type === 'room:setTeam') {
        if (room.match?.active) return;
        const team = msg.team === 'away' ? 'away' : msg.team === 'home' ? 'home' : null;
        if (!team) return;
        const slot = room.players.find((p) => p.accountId === acc.id);
        if (slot) {
          slot.team = team;
          broadcastRoom(room, 'room:state');
        }
        return;
      }

      if (msg.type === 'room:setLegendsTeam') {
        if (room.match?.active) return;
        const team = msg.team === 'away' ? 'away' : msg.team === 'home' ? 'home' : null;
        if (!team) return;
        const members = sanitizeLegendMembers(msg.members);
        if (!members) return;
        if (team === 'home') room.homeLegends = members;
        else room.awayLegends = members;
        broadcastRoom(room, 'room:state');
        return;
      }

      if (msg.type === 'room:configure') {
        if (room.hostAccountId !== acc.id || room.match?.active) return;
        const nextMode: OnlineRoomMode =
          msg.mode === 'friendly' || msg.mode === 'league' || msg.mode === 'cup' || msg.mode === 'legends'
            ? msg.mode
            : room.mode;
        const nextClubId =
          typeof msg.clubId === 'string' && CLUBS.some((c) => c.id === msg.clubId)
            ? msg.clubId
            : room.clubId;
        const rawOpp =
          typeof msg.opponentId === 'string' && CLUBS.some((c) => c.id === msg.opponentId)
            ? msg.opponentId
            : room.opponentId;
        const nextOpponentId = rawOpp === nextClubId ? pickDifferentClubId(nextClubId) : rawOpp;

        room.mode = nextMode;
        if (msg.rule !== undefined) {
          room.rule = parseOnlineMatchRule(msg.rule);
        }
        if (msg.weather !== undefined) {
          room.weather = parseWeather(msg.weather);
        }
        room.clubId = nextClubId;
        room.opponentId = nextOpponentId;

        if (nextMode === 'friendly' || nextMode === 'legends') {
          room.tournament = null;
        } else if (
          msg.resetTournament ||
          !room.tournament ||
          room.tournament.mode !== nextMode ||
          Array.isArray(msg.tournamentClubs)
        ) {
          const tClubs = Array.isArray(msg.tournamentClubs)
            ? (msg.tournamentClubs as string[])
            : undefined;
          const tTitle =
            typeof msg.tournamentTitle === 'string' ? msg.tournamentTitle : undefined;
          room.tournament = buildTournamentState(nextMode, nextClubId, nextOpponentId, tClubs, tTitle);
          const firstFix = room.tournament.fixtures[0];
          if (firstFix) {
            room.clubId = firstFix.homeClubId;
            room.opponentId = firstFix.awayClubId;
          }
        } else if (typeof msg.selectFixtureId === 'string' && room.tournament) {
          const fix = room.tournament.fixtures.find(
            (f) => f.id === msg.selectFixtureId && !f.played
          );
          if (fix) {
            room.tournament.currentFixtureId = fix.id;
            room.clubId = fix.homeClubId;
            room.opponentId = fix.awayClubId;
          }
        }

        broadcastRoom(room, 'room:state');
        return;
      }

      if (msg.type === 'tournament:simFixture') {
        if (room.hostAccountId !== acc.id || room.match?.active || !room.tournament) return;
        const fixtureId =
          typeof msg.fixtureId === 'string'
            ? msg.fixtureId
            : room.tournament.currentFixtureId ?? '';
        const fix = room.tournament.fixtures.find((f) => f.id === fixtureId && !f.played);
        if (!fix) return;

        const hc = getServerClub(fix.homeClubId);
        const ac = getServerClub(fix.awayClubId);
        const diff = (hc.ovr - ac.ovr) * 0.05;
        const hg = Math.max(0, Math.min(5, Math.round(Math.random() * 2.6 + Math.max(0, diff))));
        const ag = Math.max(0, Math.min(5, Math.round(Math.random() * 2.6 + Math.max(0, -diff))));
        let ph: number | undefined;
        let pa: number | undefined;
        if (room.tournament.mode === 'cup' && hg === ag) {
          const homeWins = Math.random() * 100 + hc.ovr > Math.random() * 100 + ac.ovr;
          ph = homeWins ? 5 : 4;
          pa = homeWins ? 4 : 5;
        }
        resolveFixtureInTournament(room, fix.id, hg, ag, ph, pa);
        broadcastRoom(room, 'room:state');
        return;
      }

      if (msg.type === 'room:ready') {
        const slot = room.players.find((p) => p.accountId === acc.id);
        if (slot) {
          slot.ready = !slot.ready;
          broadcastRoom(room, 'room:state');
        }
        return;
      }

      if (msg.type === 'room:chat') {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 200) : '';
        if (!text) return;
        room.chat = [
          ...room.chat,
          {
            id: `c_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            senderName: acc.displayName,
            text,
            timestamp: new Date().toISOString(),
          },
        ].slice(-40);
        broadcastRoom(room, 'room:state');
        return;
      }

      if (msg.type === 'room:leave') {
        const slot = room.players.find((p) => p.accountId === acc.id);
        if (slot) slot.online = false;
        client.roomCode = null;
        broadcastRoom(room, 'room:state');
        return;
      }

      if (msg.type === 'match:start') {
        if (room.hostAccountId !== acc.id) return;
        if (room.match?.interval) clearInterval(room.match.interval);
        room.match = createOnlineMatchState(room);
        room.match.interval = setInterval(() => stepOnlineMatch(room), 50);
        broadcastRoom(room, 'room:state');
        return;
      }

      if (msg.type === 'match:close') {
        if (room.hostAccountId !== acc.id) return;
        if (room.match?.interval) clearInterval(room.match.interval);
        room.match = null;
        broadcastRoom(room, 'room:state');
        return;
      }

      if (msg.type === 'penalty:kick' && room.match?.penaltyShootout?.active) {
        const p = room.match.penaltyShootout;
        const corner = parsePenaltyCorner(msg.corner);
        if (!corner) return;
        const allowed =
          p.shooterAccountId === acc.id ||
          (!p.shooterAccountId && room.hostAccountId === acc.id);
        if (!allowed) return;
        p.pendingKickCorner = corner;
        if (!p.keeperAccountId && !p.pendingDiveCorner) {
          p.pendingDiveCorner = PENALTY_CORNERS[Math.floor(Math.random() * PENALTY_CORNERS.length)];
        }
        if (p.pendingDiveCorner) {
          resolveOnlinePenaltyRound(room);
        } else {
          broadcastRoom(room, 'match:state');
        }
        return;
      }

      if (msg.type === 'penalty:dive' && room.match?.penaltyShootout?.active) {
        const p = room.match.penaltyShootout;
        const corner = parsePenaltyCorner(msg.corner);
        if (!corner) return;
        const allowed =
          p.keeperAccountId === acc.id ||
          (!p.keeperAccountId && room.hostAccountId === acc.id);
        if (!allowed) return;
        p.pendingDiveCorner = corner;
        if (!p.shooterAccountId && !p.pendingKickCorner) {
          p.pendingKickCorner = PENALTY_CORNERS[Math.floor(Math.random() * PENALTY_CORNERS.length)];
        }
        if (p.pendingKickCorner) {
          resolveOnlinePenaltyRound(room);
        } else {
          broadcastRoom(room, 'match:state');
        }
        return;
      }

      if (msg.type === 'match:input' && room.match) {
        const moveX = typeof msg.moveX === 'number' ? Math.max(-1, Math.min(1, msg.moveX)) : 0;
        const moveZ = typeof msg.moveZ === 'number' ? Math.max(-1, Math.min(1, msg.moveZ)) : 0;
        const aimX = typeof msg.aimX === 'number' ? Math.max(-1, Math.min(1, msg.aimX)) : 0;
        const aimZ = typeof msg.aimZ === 'number' ? Math.max(-1, Math.min(1, msg.aimZ)) : 0;
        const sprint = Boolean(msg.sprint);

        room.match.inputs.set(acc.id, { moveX, moveZ, sprint, aimX, aimZ });

        const action = msg.action;
        if (action === 'pass' || action === 'through' || action === 'shoot' || action === 'tackle') {
          const power = typeof msg.power === 'number' ? msg.power : 0.76;
          handleOnlinePlayerAction(room, acc.id, action, aimX, aimZ, power);
        }
      }
    });

    ws.on('close', () => {
      const client = wsClients.get(ws);
      if (client?.roomCode) {
        const room = rooms.get(client.roomCode);
        if (room) {
          const slot = room.players.find((p) => p.accountId === client.accountId);
          if (slot) slot.online = false;
          broadcastRoom(room, 'room:state');
        }
      }
      const wasInGrounds = Boolean(client?.inGrounds);
      const closedAccountId = client?.accountId;
      wsClients.delete(ws);
      if (wasInGrounds && closedAccountId) {
        let stillActive = false;
        for (const info of wsClients.values()) {
          if (info.accountId === closedAccountId && info.inGrounds) {
            stillActive = true;
            break;
          }
        }
        if (!stillActive) {
          groundsPlayers.delete(closedAccountId);
          broadcastGroundsState();
          for (const [hostId, room] of houseRooms.entries()) {
            if (room.has(closedAccountId)) {
              room.delete(closedAccountId);
              broadcastHouseRoom(hostId);
            }
          }
        }
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
