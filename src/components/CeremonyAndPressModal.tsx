import { Award, Flame, Mic, Sparkles, TrendingUp, Users, X } from 'lucide-react';
import { CareerState, PressResponseTone } from '../types/career';

interface CeremonyAndPressModalProps {
  career: CareerState;
  onSelectAnswer: (tone: PressResponseTone) => void;
  onClose: () => void;
}

export default function CeremonyAndPressModal({
  career,
  onSelectAnswer,
  onClose,
}: CeremonyAndPressModalProps) {
  const bd = career.pendingBallonDor;
  const press = career.pendingPressEvent;

  if (!bd && !press) return null;

  const contextLabel =
    press?.context === 'transfer'
      ? '🎙️ مؤتمر التقديم الرسمي بعد الانتقال'
      : press?.context === 'big_match'
        ? '🎙️ المؤتمر الصحفي — قمة الأسبوع'
        : press?.context === 'national_team'
          ? '🎙️ مؤتمر المنتخب الوطني'
          : '🎙️ المؤتمر الصحفي بعد المباراة';

  return (
    <div className="fixed inset-0 z-[75] bg-black/85 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0d1522] border border-amber-500/45 rounded-2xl p-4 sm:p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-400 shrink-0">
              {bd ? <Award className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </div>
            <div>
              <div className="text-xs font-extrabold text-amber-400">
                {bd
                  ? `🏆 حفل جوائز الكرة الذهبية — ختام الموسم ${bd.season}`
                  : contextLabel}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {bd
                  ? bd.wonAward
                    ? `تتويج ${career.profile.fullName} بالكرة الذهبية!`
                    : `ترتيبك العالمي: المركز #${bd.playerRank} في سباق الكرة الذهبية`
                  : press?.headline}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Current Relationships Snapshot */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800">
            <div className="text-[10px] text-slate-400">ثقة المدرب</div>
            <div className="text-sm font-extrabold font-mono-num text-emerald-400">
              {career.managerTrust}%
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800">
            <div className="text-[10px] text-slate-400">الجمهور والروح</div>
            <div className="text-sm font-extrabold font-mono-num text-sky-400">
              {career.dressingRoomMorale}%
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800">
            <div className="text-[10px] text-slate-400">علاقة الصحافة</div>
            <div className="text-sm font-extrabold font-mono-num text-amber-400">
              {career.pressMood ?? 65}%
            </div>
          </div>
        </div>

        {bd && (
          <div className="p-4 rounded-xl bg-gradient-to-l from-amber-950/50 to-[#080d14] border border-amber-500/40 space-y-2 text-center">
            <div className="text-sm font-extrabold text-amber-300">
              {bd.wonAward
                ? '✨ ألف مبروك! تُوّجت رسمياً كأفضل لاعب في العالم وأُضيفت الكرة الذهبية لخزانتك!'
                : `الفائز بالجائزة هذا الموسم: ${bd.winnerName} (${bd.winnerClubName})`}
            </div>
            <p className="text-xs text-slate-300">
              حضر الصحفيون وممثلو الشركات الراعية للاستماع إلى كلمتك على منصة الحفل. إجابتك ستحدد قيمة عقود رعايتك وعلاقتك بالمدرب والجمهور والصحافة!
            </p>
          </div>
        )}

        {!bd && press && (
          <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-sky-400">سؤال الصحفي المباشر:</div>
            <p className="text-sm font-semibold text-white leading-relaxed">
              «{press.journalistQuestion}»
            </p>
          </div>
        )}

        <div className="space-y-2.5">
          <div className="text-xs font-bold text-slate-400">اختر أسلوب إجابتك أمام الكاميرات:</div>

          <button
            type="button"
            onClick={() => onSelectAnswer('humble_team')}
            className="w-full p-4 rounded-xl bg-[#080d14] hover:border-emerald-500 border border-slate-800 text-right space-y-1.5 transition-colors"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-emerald-400 flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                رد متواضع وإشادة بالمدرب والفريق
              </span>
              <span className="text-[11px] font-mono-num text-emerald-300">
                +ثقة مدرب · +جمهور · +5 صحافة
              </span>
            </div>
            <p className="text-xs text-slate-300">
              «هذا النجاح بفضل توجيهات مدربنا وجهد كل لاعب في غرفة الملابس، هدفنا إسعاد جماهيرنا دائماً.»
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectAnswer('confident_star')}
            className="w-full p-4 rounded-xl bg-[#080d14] hover:border-sky-500 border border-slate-800 text-right space-y-1.5 transition-colors"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-sky-400 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                رد واثق وجريء كنجم شباك
              </span>
              <span className="text-[11px] font-mono-num text-sky-300">
                +شهرة كبيرة · +متابعين · +8% رعاية
              </span>
            </div>
            <p className="text-xs text-slate-300">
              «أعرف قيمتي في الملعب، وأنا هنا لتحطيم الأرقام القياسية والمنافسة على كل البطولات الفردية والجماعية.»
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectAnswer('sharp_fiery')}
            className="w-full p-4 rounded-xl bg-[#080d14] hover:border-rose-500 border border-slate-800 text-right space-y-1.5 transition-colors"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-rose-400 flex items-center gap-1.5">
                <Flame className="w-4 h-4" />
                رد حاد ومباشر على الانتقادات
              </span>
              <span className="text-[11px] font-mono-num text-rose-300">
                +6 شهرة · +7 حماس · -6 صحافة · -4 مدرب
              </span>
            </div>
            <p className="text-xs text-slate-300">
              «لا ألتفت للانتقادات الرخيصة! من يشكك في قدراتي فليشاهد ما أفعله داخل المستطيل الأخضر!»
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectAnswer('sponsor_ambassador')}
            className="w-full p-4 rounded-xl bg-[#080d14] hover:border-amber-500 border border-slate-800 text-right space-y-1.5 transition-colors"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-amber-400 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" />
                رد دبلوماسي يركز على الرعاة والجمهور
              </span>
              <span className="text-[11px] font-mono-num text-amber-300">
                مكافأة نقدية + رفع عقود الرعاية السنوية
              </span>
            </div>
            <p className="text-xs text-slate-300">
              «أشكر شركاتنا الراعية على الثقة بنا؛ طموحنا بناء شراكات عالمية أكبر وتقديم كرة ممتعة تليق بهذا الحدث.»
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
