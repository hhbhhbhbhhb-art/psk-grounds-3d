import { useEffect, useState } from 'react';
import { getClubById } from '../engine/careerLogic';
import { tryUnlockOrientation } from '../engine/deviceControl';
import { CareerState, SquadRole, TransferOffer } from '../types/career';
import { soundFX } from '../utils/audio';
import Negotiation3D from './three/Negotiation3D';

interface NegotiationViewProps {
  career: CareerState;
  offer: TransferOffer;
  onAcceptContract: (result: {
    clubId: string;
    weeklySalary: number;
    goalBonus: number;
    years: number;
    jerseyNumber: number;
    role: SquadRole;
    isMajorUnveiling: boolean;
    signingBonus?: number;
  }) => void;
  onWalkAway: (offerId: string) => void;
}

export default function NegotiationView({
  career,
  offer,
  onAcceptContract,
  onWalkAway,
}: NegotiationViewProps) {
  const club = getClubById(offer.clubId);
  const [salary, setSalary] = useState(offer.weeklySalary);
  const [goalBonus, setGoalBonus] = useState(offer.goalBonus);
  const [years, setYears] = useState(offer.years);
  const [jersey, setJersey] = useState(offer.suggestedJersey);
  const [patience, setPatience] = useState(100);
  const [mood, setMood] = useState<'neutral' | 'happy' | 'annoyed' | 'deal' | 'walkout'>('neutral');
  const [cameraFocus, setCameraFocus] = useState<'meeting' | 'president' | 'contract'>('meeting');
  const [feedback, setFeedback] = useState(
    `رئيس ${club.name}: أهلاً بك في مكتبي يا ${career.profile.fullName}. نرغب بشدة في انضمامك، قدم شروطك لنوقّع العقد.`
  );
  const [collapsed, setCollapsed] = useState(false);
  const [deadlineSecs, setDeadlineSecs] = useState(119);

  useEffect(() => {
    tryUnlockOrientation();
  }, []);

  useEffect(() => {
    if (!offer.isDeadlineOffer) return;
    const timer = window.setInterval(() => {
      setDeadlineSecs((s) => (s > 12 ? s - 1 : 12));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [offer.isDeadlineOffer]);

  const isTakenByStar = club.takenNumbers.includes(jersey);
  const maxAllowedSalary = Math.round(offer.weeklySalary * 1.28);
  const maxAllowedBonus = Math.round(offer.goalBonus * 1.35);

  // Easy & Medium difficulties get an explicit high-probability salary suggestion
  const showSuggestedSalary = career.difficulty === 'easy' || career.difficulty === 'medium';
  const suggestedSafeSalary =
    career.difficulty === 'easy'
      ? Math.round((offer.weeklySalary * 1.22) / 250) * 250
      : Math.round((offer.weeklySalary * 1.15) / 250) * 250;

  const acceptanceLikelihood =
    salary <= maxAllowedSalary * 0.92
      ? 'مرتفعة جداً (92%)'
      : salary <= maxAllowedSalary
        ? 'جيدة (78%)'
        : salary <= maxAllowedSalary * 1.12
          ? 'متوسطة (42%)'
          : 'منخفضة (15%)';

  const agentAdvice = showSuggestedSalary
    ? `اقتراح الوكيل كريم (${career.difficulty === 'easy' ? 'سهل' : 'متوسط'}): الراتب الأنسب الذي سيقبله رئيس النادي بنسبة كبيرة هو $${suggestedSafeSalary.toLocaleString()} أسبوعياً.`
    : `نصيحة الوكيل كريم (صعب): رئيس ${club.name} مفاوض عنيد ولن يكشف سقفه المالي بسهولة؛ راقب تعابير وجهه ومؤشر الصبر قبل التوقيع.`;

  const handlePropose = () => {
    if (collapsed) return;

    const greedScore =
      (salary - offer.weeklySalary) / Math.max(1, offer.weeklySalary) +
      ((goalBonus - offer.goalBonus) / Math.max(1, offer.goalBonus)) * 0.5 +
      (isTakenByStar && career.fame < 65 ? 0.35 : 0);

    if (
      salary <= maxAllowedSalary &&
      goalBonus <= maxAllowedBonus &&
      (!isTakenByStar || career.fame >= 65)
    ) {
      setMood('deal');
      setCameraFocus('contract');
      soundFX.playChime();
      onAcceptContract({
        clubId: club.id,
        weeklySalary: salary,
        goalBonus,
        years,
        jerseyNumber: jersey,
        role: offer.role,
        isMajorUnveiling: offer.isMajorUnveiling,
        signingBonus: offer.signingBonus ?? 0,
      });
      return;
    }

    const drop = Math.round(28 + greedScore * 45);
    const nextPatience = Math.max(0, patience - drop);
    setPatience(nextPatience);
    setCameraFocus('president');

    if (nextPatience <= 0) {
      setCollapsed(true);
      setMood('walkout');
      setFeedback(
        `رئيس ${club.name}: هذه المطالب تفوق ميزانيتنا الحالية، نعتذر عن إتمام الصفقة!`
      );
    } else if (isTakenByStar && career.fame < 65) {
      setMood('annoyed');
      setFeedback(
        `رئيس ${club.name}: القميص رقم ${jersey} محجوز لأحد ركائز الفريق. اختر رقماً متاحاً أو خفّض مطالبك.`
      );
    } else {
      setMood('annoyed');
      setFeedback(
        `رئيس ${club.name}: $${salary.toLocaleString()} رقم مرتفع، لكن يمكننا التفاهم إذا اقتربت من $${Math.round(
          (salary + maxAllowedSalary) / 2
        ).toLocaleString()} أسبوعياً.`
      );
    }
  };

  const quickNumbers = [7, 8, 9, 10, 11, 14, 17, 19, 20, 21, 23, 27, 30, 77, 99];
  const dlMins = String(Math.floor(deadlineSecs / 60)).padStart(2, '0');
  const dlRem = String(deadlineSecs % 60).padStart(2, '0');

  return (
    <div className="min-h-screen bg-[#080d14] text-slate-100 flex items-center justify-center p-2.5 sm:p-6">
      <div className="w-full max-w-5xl bg-[#0d1522] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
        {/* Top Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-emerald-400 font-semibold">
              مقابلة رسمية في مكتب رئيس النادي (3D)
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold text-white">
              التفاوض مع رئيس {club.name}
            </h1>
            <div className="text-[11px] sm:text-xs text-slate-400">
              {club.leagueName} · قوة الفريق {club.ovr} · الملعب: {club.stadiumName}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
            <div className="flex gap-1.5 flex-wrap">
              {(
                [
                  { id: 'meeting', label: 'المكتب كامل' },
                  { id: 'president', label: 'رئيس النادي' },
                  { id: 'contract', label: 'طاولة العقد' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  onClick={() => setCameraFocus(cam.id)}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                    cameraFocus === cam.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>

            <div className="w-36 sm:w-40">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">صبر الرئيس</span>
                <span className="font-mono-num font-bold text-amber-400">{patience}%</span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    patience > 50 ? 'bg-emerald-500' : patience > 25 ? 'bg-amber-500' : 'bg-rose-500'
                  }`}
                  style={{ width: `${patience}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="p-3.5 sm:p-6 space-y-4 sm:space-y-5">
          {(offer.isDeadlineOffer || (offer.signingBonus ?? 0) > 0) && (
            <div className="p-3.5 rounded-xl bg-gradient-to-l from-amber-950/60 to-[#080d14] border border-amber-500/45 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-bold text-amber-200">
                {offer.isDeadlineOffer
                  ? '⚡ عرض اليوم الأخير للميركاتو (Deadline Day) — حسم فوري!'
                  : '💼 امتياز التوقيع الفوري مع النادي:'}
              </div>
              <div className="flex items-center gap-3 font-mono-num">
                {(offer.signingBonus ?? 0) > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 font-bold">
                    مكافأة توقيع: +${(offer.signingBonus ?? 0).toLocaleString()}
                  </span>
                )}
                {offer.isDeadlineOffer && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-600/25 border border-rose-500/45 text-rose-200 font-extrabold">
                    متبقي {dlMins}:{dlRem}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* 3D President Office Viewport */}
          <Negotiation3D
            club={club}
            playerAppearance={career.profile.appearance}
            playerName={career.profile.fullName}
            jerseyNumber={jersey}
            presidentMood={mood}
            cameraFocus={cameraFocus}
          />

          {/* President Feedback + Agent Suggestion */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-1.5">
              <div className="text-xs text-amber-400 font-bold">حديث رئيس النادي</div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{feedback}</p>
            </div>

            <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-sky-400 font-bold">توصية وكيل الأعمال</span>
                {showSuggestedSalary && (
                  <span className="text-[11px] text-emerald-400 font-mono-num">
                    نسبة القبول: {acceptanceLikelihood}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{agentAdvice}</p>

              {showSuggestedSalary && (
                <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs font-mono-num text-emerald-400 font-bold">
                    الراتب المقترح: ${suggestedSafeSalary.toLocaleString()} / أسبوع
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSalary(suggestedSafeSalary);
                      setMood('happy');
                      setCameraFocus('contract');
                      soundFX.playChime();
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap"
                  >
                    اعتماد الراتب المقترح
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Contract Terms Controls */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">الراتب الأسبوعي المطلوب</span>
                <span className="font-mono-num font-bold text-emerald-400">
                  ${salary.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={Math.round(offer.weeklySalary * 0.8)}
                max={Math.round(offer.weeklySalary * 1.5)}
                step={250}
                value={salary}
                onChange={(e) => {
                  setSalary(Number(e.target.value));
                  setCameraFocus('contract');
                }}
                className="w-full accent-emerald-500"
              />
              <div className="text-[11px] text-slate-500 font-mono-num">
                العرض الأساسي: ${offer.weeklySalary.toLocaleString()}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">مكافأة الهدف الواحد</span>
                <span className="font-mono-num font-bold text-amber-400">
                  ${goalBonus.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={Math.round(offer.goalBonus * 0.5)}
                max={Math.round(offer.goalBonus * 1.7)}
                step={100}
                value={goalBonus}
                onChange={(e) => setGoalBonus(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
              <div className="text-xs text-slate-400">مدة العقد</div>
              <div className="grid grid-cols-5 gap-1.5 pt-1">
                {[1, 2, 3, 4, 5].map((y) => (
                  <button
                    key={y}
                    onClick={() => setYears(y)}
                    className={`py-2 rounded-lg text-xs font-bold font-mono-num ${
                      years === y
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 border border-slate-800 text-slate-400'
                    }`}
                  >
                    {y}س
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Jersey Number Selection */}
          <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-bold">رقم القميص المطلوب: #{jersey}</span>
              {isTakenByStar && (
                <span className="text-amber-400">
                  محجوز لأحد نجوم الفريق {career.fame >= 65 ? '(شهرتك تسمح بطلبه)' : '(يتطلب شهرة 65+)'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickNumbers.map((num) => {
                const taken = club.takenNumbers.includes(num);
                return (
                  <button
                    key={num}
                    onClick={() => setJersey(num)}
                    className={`w-10 h-9 rounded-lg font-mono-num text-xs font-bold border transition-colors ${
                      jersey === num
                        ? 'bg-emerald-600 border-emerald-400 text-white'
                        : taken
                          ? 'bg-slate-900/60 border-amber-500/40 text-amber-300'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>

          {offer.isMajorUnveiling && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200">
              صفقة جماهيرية كبرى: بمجرد توقيع العقد مع رئيس {club.name} سيتم نقلك مباشرة لحفل التقديم الرسمي في {club.stadiumName} أمام الجماهير!
            </div>
          )}

          {/* Action Row */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
            <button
              onClick={() => onWalkAway(offer.id)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold"
            >
              مغادرة المكتب والعودة
            </button>
            {!collapsed && (
              <button
                onClick={handlePropose}
                className="min-h-[46px] px-7 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm"
              >
                عرض الشروط وتوقيع العقد
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
