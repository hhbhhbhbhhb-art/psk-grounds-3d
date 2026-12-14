import type {
  AdminOverviewData,
  CareerState,
  DirectChatMessage,
  GameSuggestion,
  InGameInstagramPost,
  InGameYouTubeChannel,
  InGameYouTubeVideo,
  PhoneContact,
  SuggestionCategory,
  SuggestionStatus,
  UserAccount,
  WhatsAppGroup,
} from '../types/career';

export const MAX_CAREERS_PER_ACCOUNT = 5;
export const OFFLINE_TOKEN = '__OFFLINE_LOCAL__';

const OFFLINE_SOLO_ACCOUNT_KEY = 'legend_career_offline_solo_v1';
const CACHED_ONLINE_ACCOUNT_KEY = 'legend_career_cached_account_v1';
const AUTH_SESSION_STORAGE_KEY = 'legend_career_auth_session_v1';
const ACCOUNTS_BACKUP_BY_EMAIL_KEY = 'legend_career_accounts_backup_v1';

export function getBackupAccountByEmail(email: string): UserAccount | null {
  try {
    const raw = localStorage.getItem(ACCOUNTS_BACKUP_BY_EMAIL_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, UserAccount>;
    return map[email.trim().toLowerCase()] ?? null;
  } catch {
    return null;
  }
}

export function saveBackupAccountByEmail(account: UserAccount): void {
  try {
    if (!account || account.id === 'offline_solo' || !account.email) return;
    const raw = localStorage.getItem(ACCOUNTS_BACKUP_BY_EMAIL_KEY);
    const map: Record<string, UserAccount> = raw ? (JSON.parse(raw) as Record<string, UserAccount>) : {};
    map[account.email.trim().toLowerCase()] = account;
    localStorage.setItem(ACCOUNTS_BACKUP_BY_EMAIL_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export interface PersistedAuthSession {
  token: string | null;
  adminSession: { token: string; name: string; email: string } | null;
}

export function saveAuthSession(session: PersistedAuthSession): void {
  try {
    localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAuthSession(): PersistedAuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedAuthSession;
    if (!parsed || (!parsed.token && !parsed.adminSession)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface AuthSessionResult {
  token: string;
  userToken?: string;
  role: 'user' | 'admin';
  account?: UserAccount;
  admin?: { name: string; email: string };
}

export function isOfflineToken(token: string | null | undefined): boolean {
  return token === OFFLINE_TOKEN;
}

let unauthorizedHandler: ((message: string) => void) | null = null;

export function setUnauthorizedHandler(fn: ((message: string) => void) | null): void {
  unauthorizedHandler = fn;
}

async function apiJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const msg = data.error || 'حدث خطأ أثناء الاتصال بالخادم.';
    if (res.status === 401 && token) {
      unauthorizedHandler?.(msg);
    }
    throw new Error(msg);
  }
  return data;
}

export async function registerAccountApi(
  name: string,
  email: string,
  password: string
): Promise<AuthSessionResult> {
  return apiJson<AuthSessionResult>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
}

export async function loginAccountApi(
  name: string,
  email: string,
  password: string
): Promise<AuthSessionResult> {
  const backupAccount = getBackupAccountByEmail(email);
  return apiJson<AuthSessionResult>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ name, email, password, backupAccount }),
  });
}

export async function restoreAccountCareersApi(
  token: string,
  account: UserAccount
): Promise<UserAccount> {
  const res = await apiJson<{ account: UserAccount }>(
    '/api/account/restore',
    {
      method: 'POST',
      body: JSON.stringify({ account }),
    },
    token
  );
  return res.account;
}

export async function fetchMeApi(
  token: string
): Promise<{ role: 'user' | 'admin'; account?: UserAccount; admin?: { name: string; email: string } }> {
  return apiJson<{ role: 'user' | 'admin'; account?: UserAccount; admin?: { name: string; email: string } }>(
    '/api/me',
    { method: 'GET' },
    token
  );
}

export async function createCareerApi(
  token: string,
  career: CareerState
): Promise<UserAccount> {
  const res = await apiJson<{ account: UserAccount }>(
    '/api/careers',
    {
      method: 'POST',
      body: JSON.stringify({ career }),
    },
    token
  );
  return res.account;
}

export async function updateCareerApi(
  token: string,
  career: CareerState
): Promise<UserAccount> {
  const res = await apiJson<{ account: UserAccount }>(
    `/api/careers/${encodeURIComponent(career.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ career }),
    },
    token
  );
  return res.account;
}

export async function selectCareerApi(
  token: string,
  careerId: string
): Promise<UserAccount> {
  const res = await apiJson<{ account: UserAccount }>(
    `/api/careers/${encodeURIComponent(careerId)}/select`,
    {
      method: 'POST',
    },
    token
  );
  return res.account;
}

export async function deleteCareerApi(
  token: string,
  careerId: string
): Promise<UserAccount> {
  const res = await apiJson<{ account: UserAccount }>(
    `/api/careers/${encodeURIComponent(careerId)}`,
    {
      method: 'DELETE',
    },
    token
  );
  return res.account;
}

export async function fetchAdminAccountsApi(token: string): Promise<AdminOverviewData> {
  return apiJson<AdminOverviewData>('/api/admin/accounts', {}, token);
}

export async function impersonateAccountApi(
  token: string,
  accountId: string,
  careerId?: string
): Promise<{ token: string; account: UserAccount; careerId: string | null }> {
  return apiJson<{ token: string; account: UserAccount; careerId: string | null }>(
    '/api/admin/impersonate',
    {
      method: 'POST',
      body: JSON.stringify({ accountId, careerId }),
    },
    token
  );
}

export async function adminDirectMessageApi(
  token: string,
  toAccountId: string,
  toPhoneNumber: string,
  text: string
): Promise<DirectChatMessage> {
  const res = await apiJson<{ message: DirectChatMessage }>(
    '/api/admin/direct-message',
    {
      method: 'POST',
      body: JSON.stringify({ toAccountId, toPhoneNumber, text }),
    },
    token
  );
  return res.message;
}

export async function adminEditCareerApi(
  token: string,
  payload: {
    accountId: string;
    careerId: string;
    weeklySalary?: number;
    goalBonus?: number;
    bankBalance?: number;
    ovr?: number;
    fame?: number;
    fitness?: number;
    followers?: number;
    jerseyNumber?: number;
  }
) {
  return apiJson<{ career: unknown }>(
    '/api/admin/edit-career',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function fetchSpecialClubsApi(token: string) {
  return apiJson<{
    specialClubs: Array<{ id: string; name: string; primaryColor: string; secondaryColor: string; createdAt: string }>;
    specialMatches: Array<{
      id: string;
      homeClubId: string;
      homeClubName: string;
      awayClubId: string;
      awayClubName: string;
      matchDay: string;
      matchTime: string;
      createdAt: string;
    }>;
  }>('/api/admin/special-clubs', {}, token);
}

export async function createSpecialClubApi(token: string, name: string) {
  return apiJson<{ club: { id: string; name: string }; specialClubs: Array<{ id: string; name: string }> }>(
    '/api/admin/special-clubs',
    { method: 'POST', body: JSON.stringify({ name }) },
    token
  );
}

export async function adminSendOfferApi(
  token: string,
  payload: {
    accountId: string;
    careerId: string;
    clubId: string;
    clubName?: string;
    weeklySalary: number;
    goalBonus: number;
    signingBonus: number;
    years: number;
    isSpecialClubOffer?: boolean;
  }
) {
  return apiJson<{ offer: unknown }>(
    '/api/admin/send-offer',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function adminScheduleSpecialMatchApi(
  token: string,
  payload: {
    homeClubId: string;
    awayClubId: string;
    matchDay: string;
    matchTime: string;
    startImmediately?: boolean;
  }
) {
  return apiJson<{
    match: unknown;
    notifiedCount: number;
    startedNowCount?: number;
    roomCode?: string;
  }>(
    '/api/admin/schedule-special-match',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export interface ConnectedOnlinePlayer {
  accountId: string;
  displayName: string;
  playerName: string;
  clubId: string;
  ovr: number;
  inRoomCode: string | null;
}

export async function fetchConnectedPlayersApi(token: string) {
  return apiJson<{ players: ConnectedOnlinePlayer[] }>('/api/online/connected-players', {}, token);
}

export async function sendOnlineRoomInviteApi(
  token: string,
  payload: { toAccountId: string; roomCode: string; modeLabel?: string }
) {
  return apiJson<{ ok: boolean; sent: number }>(
    '/api/online/invite',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function adminEnterGroundsApi(token: string, alias?: string) {
  return apiJson<{ token: string; account: UserAccount; careerId: string | null }>(
    '/api/admin/enter-grounds',
    { method: 'POST', body: JSON.stringify({ alias }) },
    token
  );
}

export async function adminAdoptPlayerApi(
  token: string,
  payload: { targetAccountId: string; targetCareerId: string }
) {
  return apiJson<{ message: string; childrenCount: number; updatedAdminAccount?: UserAccount }>(
    '/api/admin/adopt-player',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function fetchParentHouseApi(token: string, parentAccountId: string) {
  return apiJson<{
    ownerAccountId: string;
    ownerName: string;
    clubId: string;
    jerseyNumber: number;
    houseTier: number;
    houseName: string;
    trophiesCount: number;
    children: CareerState['family']['children'];
    spouseName: string;
  }>(`/api/family/parent-house/${encodeURIComponent(parentAccountId)}`, {}, token);
}

export async function adminAssignMissionApi(
  token: string,
  payload: {
    accountId: string;
    careerId: string;
    title: string;
    description: string;
    rewardCash: number;
    rewardOvr?: number;
    rewardFame?: number;
    rewardText?: string;
  }
) {
  return apiJson<{ mission: unknown }>(
    '/api/admin/assign-mission',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function submitSuggestionApi(
  token: string,
  category: SuggestionCategory,
  title: string,
  details: string
): Promise<GameSuggestion> {
  const res = await apiJson<{ suggestion: GameSuggestion }>(
    '/api/suggestions',
    {
      method: 'POST',
      body: JSON.stringify({ category, title, details }),
    },
    token
  );
  return res.suggestion;
}

export async function fetchMySuggestionsApi(token: string): Promise<GameSuggestion[]> {
  const res = await apiJson<{ suggestions: GameSuggestion[] }>(
    '/api/suggestions/mine',
    {},
    token
  );
  return res.suggestions ?? [];
}

export async function fetchInGameSocialFeedApi(token: string): Promise<{
  channels: InGameYouTubeChannel[];
  videos: InGameYouTubeVideo[];
  instagramPosts: InGameInstagramPost[];
}> {
  return apiJson('/api/social/feed', {}, token);
}

export async function saveYouTubeChannelApi(
  token: string,
  payload: { name: string; handle?: string; description?: string }
): Promise<InGameYouTubeChannel> {
  const res = await apiJson<{ channel: InGameYouTubeChannel }>(
    '/api/social/youtube/channel',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
  return res.channel;
}

export async function uploadInGameYouTubeVideoApi(
  token: string,
  payload: {
    title: string;
    description?: string;
    thumbnailUrl?: string;
    videoUrl?: string;
    duration?: string;
  }
): Promise<{ video: InGameYouTubeVideo; channel: InGameYouTubeChannel }> {
  return apiJson(
    '/api/social/youtube/upload',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function uploadInGameInstagramPostApi(
  token: string,
  payload: { caption: string; mediaType: 'image' | 'video'; mediaUrl: string }
): Promise<InGameInstagramPost> {
  const res = await apiJson<{ post: InGameInstagramPost }>(
    '/api/social/instagram/upload',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
  return res.post;
}

export async function fetchWhatsAppGroupsApi(token: string): Promise<WhatsAppGroup[]> {
  const res = await apiJson<{ groups: WhatsAppGroup[] }>('/api/whatsapp/groups', {}, token);
  return res.groups ?? [];
}

export async function createWhatsAppGroupApi(
  token: string,
  payload: { name: string; memberPhoneNumbers: string[] }
): Promise<WhatsAppGroup> {
  const res = await apiJson<{ group: WhatsAppGroup }>(
    '/api/whatsapp/groups',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
  return res.group;
}

export async function addWhatsAppGroupMemberApi(
  token: string,
  groupId: string,
  phoneNumber: string
): Promise<WhatsAppGroup> {
  const res = await apiJson<{ group: WhatsAppGroup }>(
    `/api/whatsapp/groups/${encodeURIComponent(groupId)}/members`,
    { method: 'POST', body: JSON.stringify({ phoneNumber }) },
    token
  );
  return res.group;
}

export async function sendWhatsAppGroupMessageApi(
  token: string,
  groupId: string,
  text: string
): Promise<WhatsAppGroup> {
  const res = await apiJson<{ group: WhatsAppGroup }>(
    `/api/whatsapp/groups/${encodeURIComponent(groupId)}/messages`,
    { method: 'POST', body: JSON.stringify({ text }) },
    token
  );
  return res.group;
}

export interface DirectoryPlayerEntry {
  accountId: string;
  careerId: string;
  name: string;
  phoneNumber: string;
  clubName: string;
  ovr: number;
}

export async function fetchPhoneDirectoryApi(token: string): Promise<DirectoryPlayerEntry[]> {
  const res = await apiJson<{ players: DirectoryPlayerEntry[] }>('/api/phone/directory', {}, token);
  return res.players ?? [];
}

export async function searchRealGoogleApi(q: string): Promise<{
  results: Array<{ title: string; snippet: string; url: string; displayUrl: string }>;
  instantAnswer: string;
}> {
  return apiJson(`/api/search/google?q=${encodeURIComponent(q)}`, {});
}

export async function askRealAiApi(
  token: string,
  prompt: string,
  careerSummary: string
): Promise<{ reply: string; source: string }> {
  return apiJson(
    '/api/ai/chat',
    { method: 'POST', body: JSON.stringify({ prompt, careerSummary }) },
    token
  );
}

export type GlobalClubOwnershipMap = Record<
  string,
  { ownerAccountId: string; ownerName: string; clubName: string }
>;

export async function fetchGlobalClubOwnershipApi(token: string): Promise<GlobalClubOwnershipMap> {
  const res = await apiJson<{ registry: GlobalClubOwnershipMap }>('/api/clubs/ownership', {}, token);
  return res.registry ?? {};
}

export async function claimGlobalClubOwnershipApi(
  token: string,
  payload: { clubId: string; clubName: string; ownerName: string }
): Promise<GlobalClubOwnershipMap> {
  const res = await apiJson<{ registry: GlobalClubOwnershipMap }>(
    '/api/clubs/claim',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
  return res.registry ?? {};
}

export async function fetchAdminSuggestionsApi(token: string): Promise<GameSuggestion[]> {
  const res = await apiJson<{ suggestions: GameSuggestion[] }>(
    '/api/admin/suggestions',
    {},
    token
  );
  return res.suggestions ?? [];
}

export async function reviewAdminSuggestionApi(
  token: string,
  id: string,
  status: Extract<SuggestionStatus, 'in_progress' | 'implemented' | 'rejected'>,
  adminNote?: string
): Promise<GameSuggestion> {
  const res = await apiJson<{ suggestion: GameSuggestion }>(
    `/api/admin/suggestions/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, ...(adminNote !== undefined ? { adminNote } : {}) }),
    },
    token
  );
  return res.suggestion;
}

export async function sendSuggestionMessageApi(
  token: string,
  suggestionId: string,
  text: string
): Promise<GameSuggestion> {
  const res = await apiJson<{ suggestion: GameSuggestion }>(
    `/api/suggestions/${encodeURIComponent(suggestionId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    },
    token
  );
  return res.suggestion;
}

export async function lookupPhoneNumberApi(
  token: string,
  phoneNumber: string
): Promise<PhoneContact> {
  const res = await apiJson<{ contact: PhoneContact }>(
    `/api/phone/lookup?number=${encodeURIComponent(phoneNumber)}`,
    {},
    token
  );
  return res.contact;
}

export async function fetchDirectMessagesApi(
  token: string,
  myNumber: string
): Promise<DirectChatMessage[]> {
  const res = await apiJson<{ messages: DirectChatMessage[] }>(
    `/api/phone/messages?myNumber=${encodeURIComponent(myNumber)}`,
    {},
    token
  );
  return res.messages ?? [];
}

export async function sendDirectMessageApi(
  token: string,
  fromCareerId: string,
  toPhoneNumber: string,
  text: string
): Promise<DirectChatMessage> {
  const res = await apiJson<{ message: DirectChatMessage }>(
    '/api/phone/messages',
    {
      method: 'POST',
      body: JSON.stringify({ fromCareerId, toPhoneNumber, text }),
    },
    token
  );
  return res.message;
}

export function getActiveCareer(account: UserAccount | null): CareerState | null {
  if (!account || !account.activeCareerId) return null;
  return account.careers.find((c) => c.id === account.activeCareerId) ?? null;
}

export function cacheOnlineAccount(account: UserAccount): void {
  try {
    if (account.id === 'offline_solo') return;
    localStorage.setItem(CACHED_ONLINE_ACCOUNT_KEY, JSON.stringify(account));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedOnlineAccount(): UserAccount | null {
  try {
    const raw = localStorage.getItem(CACHED_ONLINE_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserAccount;
    if (!parsed || !parsed.id || !Array.isArray(parsed.careers)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getOrCreateOfflineSoloAccount(): UserAccount {
  try {
    const raw = localStorage.getItem(OFFLINE_SOLO_ACCOUNT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserAccount;
      if (parsed && parsed.id && Array.isArray(parsed.careers)) {
        return parsed;
      }
    }
  } catch {
    // Recreate if corrupted
  }

  const legacy = getLegacyLocalCareers().slice(0, MAX_CAREERS_PER_ACCOUNT);
  const initial: UserAccount = {
    id: 'offline_solo',
    displayName: 'حساب أوفلاين (على الجهاز)',
    email: 'local@offline',
    passwordHash: '',
    createdAt: new Date().toISOString(),
    activeCareerId: legacy[0]?.id ?? null,
    careers: legacy,
  };
  saveLocalAccountSnapshot(initial);
  return initial;
}

export function saveLocalAccountSnapshot(account: UserAccount): UserAccount {
  try {
    const key =
      account.id === 'offline_solo'
        ? OFFLINE_SOLO_ACCOUNT_KEY
        : CACHED_ONLINE_ACCOUNT_KEY;
    localStorage.setItem(key, JSON.stringify(account));
    saveBackupAccountByEmail(account);
  } catch {
    // Ignore storage quota errors
  }
  return account;
}

export function createLocalCareer(
  account: UserAccount,
  career: CareerState
): UserAccount {
  if (account.careers.length >= MAX_CAREERS_PER_ACCOUNT) {
    throw new Error(`تم الوصول للحد الأقصى (${MAX_CAREERS_PER_ACCOUNT} مهن).`);
  }
  const updated: UserAccount = {
    ...account,
    activeCareerId: career.id,
    careers: [career, ...account.careers.filter((c) => c.id !== career.id)],
  };
  return saveLocalAccountSnapshot(updated);
}

export function selectLocalCareer(
  account: UserAccount,
  careerId: string
): UserAccount {
  const updated: UserAccount = {
    ...account,
    activeCareerId: careerId,
  };
  return saveLocalAccountSnapshot(updated);
}

export function deleteLocalCareer(
  account: UserAccount,
  careerId: string
): UserAccount {
  const remaining = account.careers.filter((c) => c.id !== careerId);
  const nextActive =
    account.activeCareerId === careerId
      ? (remaining[0]?.id ?? null)
      : account.activeCareerId;
  const updated: UserAccount = {
    ...account,
    activeCareerId: nextActive,
    careers: remaining,
  };
  return saveLocalAccountSnapshot(updated);
}

export function getLegacyLocalCareers(): CareerState[] {
  try {
    const out: CareerState[] = [];
    const seen = new Set<string>();
    const v2Raw = localStorage.getItem('legend_career_accounts_v2');
    if (v2Raw) {
      const parsed = JSON.parse(v2Raw) as { accounts?: Array<{ careers?: CareerState[] }> };
      parsed.accounts?.forEach((acc) => {
        acc.careers?.forEach((c) => {
          if (c?.id && !seen.has(c.id)) {
            seen.add(c.id);
            out.push(c);
          }
        });
      });
    }
    const v1Raw = localStorage.getItem('legend_career_3d_v1');
    if (v1Raw) {
      const c = JSON.parse(v1Raw) as CareerState;
      if (c?.id && !seen.has(c.id)) {
        out.push(c);
      }
    }
    return out;
  } catch {
    return [];
  }
}
