import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Globe,
  Lightbulb,
  LogIn,
  LogOut,
  Play,
  Plus,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
} from 'lucide-react';
import { POSITION_LABELS_AR } from '../data/clubs';
import { fetchMySuggestionsApi, MAX_CAREERS_PER_ACCOUNT } from '../engine/accountStorage';
import { getClubById } from '../engine/careerLogic';
import { tryUnlockOrientation } from '../engine/deviceControl';
import { CareerState, UserAccount } from '../types/career';
import { normalizeCareerState } from '../engine/careerLogic';
import { ControlSettingsButton, DeviceSwitcherCompact } from './DeviceControlSelector';
import SuggestionsModal from './SuggestionsModal';

interface AccountCareersViewProps {
  token: string | null;
  currentAccount: UserAccount | null;
  limitWarning?: boolean;
  sessionNotice?: string | null;
  legacyLocalCareers: CareerState[];
  onRegister: (name: string, email: string, password: string) => Promise<string | null>;
  onLogin: (name: string, email: string, password: string) => Promise<string | null>;
  onLogout: () => void;
  onSelectCareer: (careerId: string) => void;
  onDeleteCareer: (careerId: string) => void;
  onImportLegacyCareer: (career: CareerState) => Promise<string | null>;
  onCreateNewCareer: () => void;
  onOpenOnlineCareer: () => void;
  isAdmin?: boolean;
  onOpenAdminPanel?: () => void;
}

export default function AccountCareersView({
  token,
  currentAccount,
  limitWarning = false,
  sessionNotice = null,
  legacyLocalCareers,
  onRegister,
  onLogin,
  onLogout,
  onSelectCareer,
  onDeleteCareer,
  onImportLegacyCareer,
  onCreateNewCareer,
  onOpenOnlineCareer,
  isAdmin = false,
  onOpenAdminPanel,
}: AccountCareersViewProps) {
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showLimitNotice, setShowLimitNotice] = useState(limitWarning);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [decidedSuggestionsCount, setDecidedSuggestionsCount] = useState(0);

  useEffect(() => {
    tryUnlockOrientation();
  }, []);

  useEffect(() => {
    if (!token || !currentAccount) {
      setDecidedSuggestionsCount(0);
      return;
    }
    let mounted = true;
    fetchMySuggestionsApi(token)
      .then((list) => {
        if (!mounted) return;
        setDecidedSuggestionsCount(
          list.filter(
            (s) =>
              s.status !== 'pending' ||
              (s.messages?.some((m) => m.senderRole === 'admin') ?? false)
          ).length
        );
      })
      .catch(() => {
        // ignore transient network errors
      });
    return () => {
      mounted = false;
    };
  }, [token, currentAccount]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const err =
        authMode === 'register'
          ? await onRegister(name, email, password)
          : await onLogin(name, email, password);
      if (err) {
        setAuthError(err);
      } else {
        setName('');
        setEmail('');
        setPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // --- AUTH SCREEN ---
  if (!currentAccount) {
    return (
      <div className="min-h-screen bg-[#080d14] text-slate-100 flex flex-col">
        <header className="px-4 sm:px-6 py-3 border-b border-slate-800/80 bg-[#0a101a] flex items-center justify-between gap-2">
          <div className="text-base sm:text-xl font-extrabold font-display tracking-tight text-white truncate">
            مسيرة أسطورة 3D
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <DeviceSwitcherCompact compact />
            <ControlSettingsButton compact />
          </div>
        </header>

        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-start">
          <div className="lg:col-span-7 p-4 sm:p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-5">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                {authMode === 'register' ? 'إنشاء حساب جديد' : 'تسجيل الدخول إلى حسابك'}
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                يتم حفظ حسابك ومسيراتك (حتى {MAX_CAREERS_PER_ACCOUNT} مهن) على الخادم لتعمل على جميع أجهزتك وفي المهنة الأونلاين.
              </p>
            </div>

            <div className="flex gap-2 p-1 rounded-xl bg-[#080d14] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`flex-1 min-h-[44px] py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  authMode === 'register'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                حساب جديد
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`flex-1 min-h-[44px] py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  authMode === 'login'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <LogIn className="w-4 h-4 shrink-0" />
                تسجيل الدخول
              </button>
            </div>

            {(authError || sessionNotice) && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{authError ?? sessionNotice}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">
                  الاسم {authMode === 'login' ? '(اختياري)' : ''}
                </span>
                <input
                  type="text"
                  required={authMode !== 'login'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="أدخل الاسم"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-400">الايميل</span>
                <input
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-400">الرمز (كلمة المرور)</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] py-3 rounded-xl font-extrabold text-sm transition-colors bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
              >
                {submitting
                  ? 'جارٍ التحقق...'
                  : authMode === 'register'
                    ? 'إنشاء الحساب والدخول'
                    : 'تسجيل الدخول'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 sm:p-5 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sky-400 text-sm font-bold">
                <Globe className="w-4 h-4 shrink-0" />
                مزايا الحساب السحابي والأونلاين
              </div>
              <ul className="space-y-2 text-xs text-slate-300 leading-relaxed list-disc pr-4">
                <li>مزامنة حتى {MAX_CAREERS_PER_ACCOUNT} مهن احترافية عبر الخادم من أي جهاز.</li>
                <li>مهنة أونلاين ضد خويك أو معه في دوري، كأس، ومباريات الأساطير 3D مع ركلات الترجيح.</li>
                <li>تخصيص أزرار التحكم للجوال (تحريك أماكن الأزرار باللمس) والكيبورد ويدة التحكم.</li>
                <li>حفل الكرة الذهبية، المؤتمرات الصحفية، الطقس الممطر والليلي، وإرسال اقتراحات التطوير.</li>
              </ul>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- AUTHENTICATED ACCOUNT: 5-SLOT SAVED CAREERS ---
  const careers = currentAccount.careers;
  const isFull = careers.length >= MAX_CAREERS_PER_ACCOUNT;
  const remainingSlots = Math.max(0, MAX_CAREERS_PER_ACCOUNT - careers.length);
  const importableLegacy = legacyLocalCareers.filter(
    (lc) => !careers.some((c) => c.id === lc.id)
  );

  const handleTryCreate = () => {
    if (isFull) {
      setShowLimitNotice(true);
      return;
    }
    onCreateNewCareer();
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (isFull) {
      setShowLimitNotice(true);
      setImportStatus('وصلت للحد الأقصى للمهن، احذف مسيرة أولاً للاستيراد.');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as CareerState;
      if (!parsed?.profile?.fullName || !parsed?.contract?.clubId) {
        setImportStatus('ملف JSON غير صالح لمسيرة لاعب.');
        return;
      }
      const hydrated = normalizeCareerState({
        ...parsed,
        id: `career_${Date.now()}_${Math.floor(Math.random() * 900 + 100)}`,
      });
      const err = await onImportLegacyCareer(hydrated);
      setImportStatus(err ?? `تم استيراد مسيرة ${hydrated.profile.fullName} بنجاح!`);
    } catch {
      setImportStatus('تعذر قراءة ملف JSON المرفق.');
    }
  };

  return (
    <div className="min-h-screen bg-[#080d14] text-slate-100 flex flex-col">
      {/* Compact Single-Row Top Bar (clean on Mobile Portrait & Desktop) */}
      <header className="px-4 sm:px-6 py-3 border-b border-slate-800/80 bg-[#0a101a] flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base sm:text-xl font-extrabold font-display tracking-tight text-white truncate">
            مسيرة أسطورة 3D
          </span>
          <span className="hidden md:inline text-xs text-slate-400 truncate">
            <strong className="text-white">{currentAccount.displayName}</strong> ({currentAccount.email})
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <DeviceSwitcherCompact compact />
          <ControlSettingsButton compact />
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
        {/* Mobile-friendly Compact Action Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onOpenOnlineCareer}
            disabled={careers.length === 0}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>{careers.length === 0 ? 'أنشئ مسيرة لدخول الأونلاين' : 'مهنة أونلاين (مع خويك)'}</span>
          </button>

          <button
            type="button"
            onClick={handleTryCreate}
            className={`min-h-[46px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-colors ${
              isFull
                ? 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>إنشاء مهنة جديدة ({careers.length}/{MAX_CAREERS_PER_ACCOUNT})</span>
          </button>

          <button
            type="button"
            onClick={() => setSuggestionsOpen(true)}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0d1522] border border-amber-500/45 hover:border-amber-400 text-amber-300 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 relative"
          >
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span>اقتراح فكرة أو تطوير للعبة</span>
            {decidedSuggestionsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-slate-950 text-[10px] font-mono-num">
                {decidedSuggestionsCount}
              </span>
            )}
          </button>
        </section>

        {isAdmin && onOpenAdminPanel && (
          <section className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/60 to-[#0d1522] border border-amber-500/45 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-amber-200 font-bold">
              🛡️ أنت مسجل بحساب الإدارة الرئيسي <strong className="text-amber-400">psk</strong> — يمكنك فتح المهن واللعب أو الانتقال للوحة الأدمن في أي وقت.
            </div>
            <button
              type="button"
              onClick={onOpenAdminPanel}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
            >
              🛡️ فتح لوحة الأدمن
            </button>
          </section>
        )}

        {/* Online Career Co-op Banner */}
        <section className="p-4 sm:p-5 rounded-2xl bg-gradient-to-l from-sky-950/60 to-[#0d1522] border border-sky-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
              <Globe className="w-4 h-4 shrink-0" />
              الطور الجماعي — مهنة أونلاين وركلات الترجيح والأساطير
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              ادخل مع خويك أو ضده في دوري، كأس، أو مباراة أساطير 3D!
            </h2>
            <p className="text-xs text-slate-300">
              كوّن فريق أساطير من مسيراتك المحفوظة، والعب تحت الأضواء أو المطر مع ركلات ترجيح تفاعلية في النهائيات.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenOnlineCareer}
            disabled={careers.length === 0}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold whitespace-nowrap shrink-0"
          >
            دخول صالة الأونلاين
          </button>
        </section>

        {/* 5-Slot Capacity Meter */}
        <section className="p-4 sm:p-6 rounded-2xl bg-[#0d1522] border border-slate-800 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-extrabold text-white truncate">
                المهن المحفوظة — {currentAccount.displayName}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                متاح حفظ حتى {MAX_CAREERS_PER_ACCOUNT} مهن احترافية على حسابك السحابي.
              </p>
            </div>
            <div className="text-left shrink-0">
              <div className="text-[11px] text-slate-400">الخانات المتاحة</div>
              <div className="text-lg sm:text-xl font-extrabold font-mono-num text-emerald-400">
                {remainingSlots} / {MAX_CAREERS_PER_ACCOUNT}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: MAX_CAREERS_PER_ACCOUNT }).map((_, idx) => {
              const occupied = idx < careers.length;
              return (
                <div
                  key={idx}
                  className={`h-2.5 rounded-sm transition-colors ${
                    occupied
                      ? isFull
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                      : 'bg-slate-800'
                  }`}
                />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-400">
              يتم الحفظ السحابي والمحلي تلقائياً بعد كل خطوة.
            </span>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#080d14] border border-slate-700 hover:border-sky-400 text-xs font-bold text-sky-300">
              <Upload className="w-3.5 h-3.5" />
              <span>استيراد ملف حفظ (JSON)</span>
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportJsonFile}
              />
            </label>
          </div>
        </section>

        {/* Optional legacy local import */}
        {importableLegacy.length > 0 && !isFull && (
          <section className="p-4 rounded-xl bg-[#0d1522] border border-slate-700 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              يوجد مسيرة محفوظة محلياً على هذا المتصفح (<strong className="text-white">{importableLegacy[0].profile.fullName}</strong>). هل تريد نقلها إلى حسابك السحابي؟
            </div>
            <button
              type="button"
              onClick={async () => {
                const err = await onImportLegacyCareer(importableLegacy[0]);
                setImportStatus(err ?? 'تم استيراد المسيرة بنجاح إلى حسابك!');
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-bold flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              استيراد إلى الحساب
            </button>
          </section>
        )}

        {importStatus && (
          <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200">
            {importStatus}
          </div>
        )}

        {/* Limit Notice */}
        {(isFull || showLimitNotice) && isFull && (
          <section className="p-4 rounded-xl bg-amber-950/45 border border-amber-500/50 flex items-center gap-3 text-xs sm:text-sm text-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <span>
              <strong>وصلت للحد الأقصى ({MAX_CAREERS_PER_ACCOUNT} مهن محفوظة) في هذا الحساب.</strong>{' '}
              احذف إحدى المهن أدناه إذا أردت إنشاء مهنة جديدة.
            </span>
          </section>
        )}

        {/* Saved Careers Grid */}
        {careers.length === 0 ? (
          <section className="p-8 sm:p-12 rounded-2xl bg-[#0d1522] border border-slate-800 text-center space-y-4">
            <h2 className="text-lg sm:text-xl font-extrabold text-white">لا توجد مهن محفوظة بعد</h2>
            <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
              أنشئ لاعبك الشاب بعمر 18 سنة وابدأ مسيرتك الاحترافية الآن!
            </p>
            <button
              type="button"
              onClick={onCreateNewCareer}
              className="min-h-[46px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              إنشاء مهنتي الأولى
            </button>
          </section>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {careers.map((c: CareerState) => {
              const club = getClubById(c.contract.clubId);
              const isConfirming = confirmDeleteId === c.id;
              const phaseLabel =
                c.phase === 'active'
                  ? 'لاعب نشط'
                  : c.phase === 'manager'
                    ? 'مدير فني'
                    : 'أسطورة معتزل';

              return (
                <div
                  key={c.id}
                  className="p-4 sm:p-5 rounded-2xl bg-[#0d1522] border border-slate-800 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-emerald-400 font-semibold">{phaseLabel}</div>
                        <h3 className="text-base sm:text-lg font-extrabold text-white truncate mt-0.5">
                          {c.profile.fullName}
                        </h3>
                        <div className="text-xs text-slate-400">
                          {c.profile.nationality} · {POSITION_LABELS_AR[c.profile.primaryPosition]} ·{' '}
                          <span className="font-mono-num">{c.profile.age} سنة</span>
                        </div>
                      </div>

                      <div className="px-3 py-1.5 rounded-xl bg-[#080d14] border border-slate-700 text-center shrink-0">
                        <div className="text-[10px] text-slate-400">OVR</div>
                        <div className="text-lg font-extrabold font-mono-num text-emerald-400 leading-none">
                          {c.ovr}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800/80 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">النادي</span>
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full inline-block"
                            style={{ backgroundColor: club.primaryColor }}
                          />
                          {club.name}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">التقدم</span>
                        <span className="font-mono-num text-slate-200">
                          الموسم {c.season} · الأسبوع {c.week}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">الأهداف / البطولات</span>
                        <span className="font-mono-num text-amber-400 flex items-center gap-1">
                          {c.totalGoals} هدف · <Trophy className="w-3 h-3" /> {c.trophies.length}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">الرصيد البنكي</span>
                        <span className="font-mono-num text-emerald-400">
                          ${c.bankBalance.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isConfirming ? (
                    <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 space-y-2">
                      <div className="text-xs font-bold text-rose-200 text-center">
                        هل تريد حذف مهنة «{c.profile.fullName}» نهائياً؟
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteCareer(c.id);
                            setConfirmDeleteId(null);
                            setShowLimitNotice(false);
                          }}
                          className="min-h-[40px] py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                        >
                          نعم، احذفها
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectCareer(c.id)}
                        className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5" />
                        متابعة المسيرة
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(c.id)}
                        className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {!isFull && (
              <button
                type="button"
                onClick={onCreateNewCareer}
                className="p-6 rounded-2xl bg-[#080d14] border-2 border-dashed border-slate-700 hover:border-emerald-500/70 flex flex-col items-center justify-center gap-3 text-center min-h-[200px] sm:min-h-[260px] transition-colors group"
              >
                <div className="w-12 h-12 rounded-xl bg-emerald-600/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <Plus className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-base font-extrabold text-white">إنشاء مهنة جديدة</div>
                  <div className="text-xs text-slate-400 mt-1">
                    متاح {remainingSlots} {remainingSlots === 1 ? 'خانة' : 'خانات'} من أصل {MAX_CAREERS_PER_ACCOUNT}
                  </div>
                </div>
              </button>
            )}
          </section>
        )}
      </main>

      {suggestionsOpen && token && (
        <SuggestionsModal
          token={token}
          onClose={() => setSuggestionsOpen(false)}
          onSeenDecisions={(count) => setDecidedSuggestionsCount(count)}
        />
      )}
    </div>
  );
}
