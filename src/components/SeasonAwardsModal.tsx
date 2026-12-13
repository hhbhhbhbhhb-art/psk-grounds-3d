import { Award, Crown, Sparkles, TrendingUp, Trophy, X } from 'lucide-react';
import { SeasonAwardSummary } from '../types/career';

interface SeasonAwardsModalProps {
  awards: SeasonAwardSummary;
  onClaim: () => void;
}

export default function SeasonAwardsModal({ awards, onClaim }: SeasonAwardsModalProps) {
  const mvDiff = awards.marketValueAfter - awards.marketValueBefore;

  return (
    <div className="fixed inset-0 z-[78] bg-black/85 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0d1522] border border-amber-500/45 rounded-2xl p-4 sm:p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-400 shrink-0">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-amber-400">
                ختام الموسم {awards.season} · حفل الجوائز السنوي
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                ملخص تتويجات {awards.clubName} والجوائز الفردية
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClaim}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Team Championships */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div
            className={`p-3 rounded-xl border text-center space-y-1 ${
              awards.leagueChampion
                ? 'bg-emerald-950/45 border-emerald-500/50 text-emerald-200'
                : 'bg-[#080d14] border-slate-800 text-slate-400'
            }`}
          >
            <div className="text-[11px] font-bold">بطولة الدوري</div>
            <div className="text-sm font-extrabold">
              {awards.leagueChampion ? '🏆 بطل الدوري!' : 'خارج اللقب'}
            </div>
          </div>
          <div
            className={`p-3 rounded-xl border text-center space-y-1 ${
              awards.cupChampion
                ? 'bg-amber-950/45 border-amber-500/50 text-amber-200'
                : 'bg-[#080d14] border-slate-800 text-slate-400'
            }`}
          >
            <div className="text-[11px] font-bold">الكأس المحلي</div>
            <div className="text-sm font-extrabold">
              {awards.cupChampion ? '🏆 بطل الكأس!' : 'لم يُحسم'}
            </div>
          </div>
          <div
            className={`p-3 rounded-xl border text-center space-y-1 ${
              awards.continentalChampion
                ? 'bg-sky-950/45 border-sky-500/50 text-sky-200'
                : 'bg-[#080d14] border-slate-800 text-slate-400'
            }`}
          >
            <div className="text-[11px] font-bold">البطولة القارية</div>
            <div className="text-sm font-extrabold">
              {awards.continentalChampion ? '⭐ بطل القارة!' : 'منافسة قادمة'}
            </div>
          </div>
        </div>

        {/* Individual Awards */}
        <div className="space-y-2.5">
          <div className="text-xs font-extrabold text-slate-300 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-400" />
            الجوائز الفردية للموسم {awards.season}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                title: 'هداف الموسم (الحذاء الذهبي)',
                winner: awards.topScorer.name,
                club: awards.topScorer.clubName,
                stat: `${awards.topScorer.goals} هدف`,
                isPlayer: awards.topScorer.isPlayer,
              },
              {
                title: 'أفضل صانع ألعاب',
                winner: awards.topPlaymaker.name,
                club: awards.topPlaymaker.clubName,
                stat: `${awards.topPlaymaker.assists} تمريرة حاسمة`,
                isPlayer: awards.topPlaymaker.isPlayer,
              },
              {
                title: 'أفضل لاعب في الموسم',
                winner: awards.playerOfSeason.name,
                club: awards.playerOfSeason.clubName,
                stat: `تقييم ${awards.playerOfSeason.rating.toFixed(2)}`,
                isPlayer: awards.playerOfSeason.isPlayer,
              },
              {
                title: 'أفضل لاعب صاعد (≤21)',
                winner: awards.youngPlayerOfSeason.name,
                club: awards.youngPlayerOfSeason.clubName,
                stat: `عمر ${awards.youngPlayerOfSeason.age} سنة`,
                isPlayer: awards.youngPlayerOfSeason.isPlayer,
              },
            ].map((item) => (
              <div
                key={item.title}
                className={`p-3.5 rounded-xl border space-y-1 ${
                  item.isPlayer
                    ? 'bg-amber-950/35 border-amber-400/60'
                    : 'bg-[#080d14] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-400">{item.title}</span>
                  {item.isPlayer && (
                    <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                      فوزك!
                    </span>
                  )}
                </div>
                <div className="text-sm font-extrabold text-white">{item.winner}</div>
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>{item.club}</span>
                  <span className="font-mono-num font-bold text-emerald-400">{item.stat}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Won Awards Summary */}
        {awards.wonAwards.length > 0 && (
          <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-500/40 space-y-2">
            <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
              <Trophy className="w-4 h-4" />
              أُضيفت تلقائياً إلى قاعة الجوائز في منزلك 3D:
            </div>
            <div className="flex flex-wrap gap-2">
              {awards.wonAwards.map((w, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-lg bg-[#080d14] border border-emerald-500/40 text-xs font-bold text-white"
                >
                  {w}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Market Value & Fame Growth */}
        <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
          <div>
            <div className="text-[11px] text-slate-400">القيمة السوقية السابقة</div>
            <div className="text-base font-extrabold font-mono-num text-slate-300 mt-0.5">
              ${awards.marketValueBefore.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              القيمة السوقية الجديدة
            </div>
            <div className="text-base font-extrabold font-mono-num text-emerald-400 mt-0.5">
              ${awards.marketValueAfter.toLocaleString()}
            </div>
            <div className="text-[10px] font-mono-num text-emerald-300">
              {mvDiff >= 0 ? `+$${mvDiff.toLocaleString()}` : `-$${Math.abs(mvDiff).toLocaleString()}`}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              ترقية الشهرة والرعاة
            </div>
            <div className="text-base font-extrabold font-mono-num text-amber-400 mt-0.5">
              +{awards.fameGain} شهرة · +{Math.round(awards.sponsorBoostDelta * 100)}% رعاية
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClaim}
          className="w-full min-h-[46px] py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm"
        >
          حفظ الإنجازات ومتابعة الموسم الجديد
        </button>
      </div>
    </div>
  );
}
