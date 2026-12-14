import { useMemo, useState } from 'react';
import {
  BOOT_COLORS,
  CLUBS,
  HAIR_COLORS,
  NATIONALITIES,
  POSITION_LABELS_AR,
  SKIN_TONES,
} from '../data/clubs';
import { computeOvr, createInitialAttributes } from '../engine/careerLogic';
import {
  Difficulty,
  FacialHair,
  HairStyle,
  PlayerProfile,
  Position,
  PreferredFoot,
} from '../types/career';
import PlayerPreview3D from './three/PlayerPreview3D';

interface CreatePlayerViewProps {
  onStartCareer: (
    profile: PlayerProfile,
    difficulty: Difficulty,
    startingClubId: string
  ) => void;
  accountName: string;
  savedCount: number;
  maxCareers: number;
  onBackToCareers: () => void;
}

const ALL_POSITIONS: Position[] = ['ST', 'LW', 'RW', 'CAM', 'CM', 'CDM', 'CB', 'LB', 'RB', 'GK'];

export default function CreatePlayerView({
  onStartCareer,
  accountName,
  savedCount,
  maxCareers,
  onBackToCareers,
}: CreatePlayerViewProps) {
  const isAtLimit = savedCount >= maxCareers;
  const starterClubs = useMemo(() => CLUBS.filter((c) => c.tier === 4), []);

  const [fullName, setFullName] = useState('ياسر العبدالله');
  const [nationality, setNationality] = useState('السعودية');
  const [isMuslim, setIsMuslim] = useState(true);
  const [heightCm, setHeightCm] = useState(179);
  const [weightKg, setWeightKg] = useState(73);
  const [preferredFoot, setPreferredFoot] = useState<PreferredFoot>('right');
  const [primaryPosition, setPrimaryPosition] = useState<Position>('ST');
  const [secondaryPositions, setSecondaryPositions] = useState<Position[]>(['LW']);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [startingClubId, setStartingClubId] = useState(starterClubs[0]?.id ?? 'al_hazm');

  const [skinTone, setSkinTone] = useState(SKIN_TONES[1].hex);
  const [hairStyle, setHairStyle] = useState<HairStyle>('fade');
  const [hairColor, setHairColor] = useState(HAIR_COLORS[0].hex);
  const [facialHair, setFacialHair] = useState<FacialHair>('stubble');
  const [bootColor, setBootColor] = useState(BOOT_COLORS[0].hex);

  const selectedClub = starterClubs.find((c) => c.id === startingClubId) ?? starterClubs[0];
  const previewAttrs = useMemo(
    () => createInitialAttributes(primaryPosition, heightCm),
    [primaryPosition, heightCm]
  );
  const previewOvr = Math.min(64, Math.max(58, computeOvr(previewAttrs, primaryPosition)));

  const toggleSecondary = (pos: Position) => {
    if (pos === primaryPosition) return;
    setSecondaryPositions((prev) =>
      prev.includes(pos) ? prev.filter((p) => p !== pos) : [...prev, pos].slice(0, 2)
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim() || 'لاعب صاعد';
    onStartCareer(
      {
        fullName: cleanName,
        nationality,
        age: 18,
        heightCm,
        weightKg,
        preferredFoot,
        primaryPosition,
        secondaryPositions,
        appearance: { skinTone, hairStyle, hairColor, facialHair, bootColor },
        isMuslim,
      },
      difficulty,
      startingClubId
    );
  };

  return (
    <div className="min-h-screen bg-[#080d14] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="px-4 sm:px-6 py-3 border-b border-slate-800/80 flex items-center justify-between gap-3">
        <div className="text-base sm:text-xl font-extrabold font-display tracking-tight text-white whitespace-nowrap shrink-0">
          مسيرة أسطورة 3D
        </div>
        <div className="text-xs text-slate-400 hidden md:block">
          الحساب: <strong className="text-white">{accountName}</strong> · المهن المحفوظة{' '}
          <span className="font-mono-num text-emerald-400">
            {savedCount}/{maxCareers}
          </span>
        </div>
        <button
          type="button"
          onClick={onBackToCareers}
          className="min-h-[40px] px-3 sm:px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-bold whitespace-nowrap shrink-0"
        >
          المهن ({savedCount}/{maxCareers})
        </button>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
        {/* Form Column */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white">
              إنشاء اللاعب وبداية المسيرة (عمر 18 عاماً)
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              ابدأ كلاعب شاب بتقييم أولي منخفض واثبت جدارتك داخل الملعب وفي التدريبات لتصل إلى أندية النخبة.
            </p>
          </div>

          {/* Personal Info */}
          <section className="p-5 rounded-xl bg-[#0d1522] border border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-white">البيانات الشخصية والبدنية</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs text-slate-400">الاسم الكامل</span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">الجنسية</span>
                <select
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                >
                  {NATIONALITIES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3 rounded-lg bg-[#080d14] border border-slate-800">
                <div className="text-[11px] text-slate-400">العمر عند البداية</div>
                <div className="text-lg font-bold font-mono-num text-emerald-400 mt-0.5">18 سنة</div>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">الطول ({heightCm} سم)</span>
                <input
                  type="range"
                  min={165}
                  max={202}
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">الوزن ({weightKg} كجم)</span>
                <input
                  type="range"
                  min={60}
                  max={96}
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>
              <div className="space-y-1">
                <span className="text-xs text-slate-400">القدم المفضلة</span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'right', label: 'يمنى' },
                      { id: 'left', label: 'يسرى' },
                      { id: 'both', label: 'كلتاهما' },
                    ] as const
                  ).map((f) => (
                    <button
                      type="button"
                      key={f.id}
                      onClick={() => setPreferredFoot(f.id)}
                      className={`py-1.5 rounded text-[11px] font-semibold ${
                        preferredFoot === f.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#080d14] text-slate-400 border border-slate-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Positions & Difficulty */}
          <section className="p-5 rounded-xl bg-[#0d1522] border border-slate-800 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">المركز الأساسي</span>
                <select
                  value={primaryPosition}
                  onChange={(e) => {
                    const p = e.target.value as Position;
                    setPrimaryPosition(p);
                    setSecondaryPositions((prev) => prev.filter((x) => x !== p));
                  }}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#080d14] border border-slate-700 text-sm text-white"
                >
                  {ALL_POSITIONS.map((p) => (
                    <option key={p} value={p}>
                      {POSITION_LABELS_AR[p]}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">مستوى الصعوبة</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'easy', label: 'سهل', hint: 'تطور أسرع + اقتراح راتب' },
                      { id: 'medium', label: 'متوسط', hint: 'متوازن + اقتراح راتب' },
                      { id: 'hard', label: 'صعب', hint: 'تحدي وتفاوض بدون تلميح' },
                    ] as const
                  ).map((d) => (
                    <button
                      type="button"
                      key={d.id}
                      onClick={() => setDifficulty(d.id)}
                      className={`p-2 rounded-lg text-right border transition-colors ${
                        difficulty === d.id
                          ? 'bg-emerald-950/60 border-emerald-500 text-white'
                          : 'bg-[#080d14] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">{d.label}</div>
                      <div className="text-[10px] text-slate-400">{d.hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-400">الديانة (تؤثر على المسجد والصلاة والصيام)</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsMuslim(true)}
                  className={`p-2.5 rounded-lg border text-xs font-bold ${
                    isMuslim
                      ? 'bg-emerald-950/60 border-emerald-500 text-white'
                      : 'bg-[#080d14] border-slate-800 text-slate-400'
                  }`}
                >
                  🕌 مسلم (صلاة في المسجد وصيام رمضان)
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuslim(false)}
                  className={`p-2.5 rounded-lg border text-xs font-bold ${
                    !isMuslim
                      ? 'bg-sky-950/60 border-sky-500 text-white'
                      : 'bg-[#080d14] border-slate-800 text-slate-400'
                  }`}
                >
                  🌍 غير مسلم
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-400">المراكز الثانوية (اختر حتى مركزين)</span>
              <div className="flex flex-wrap gap-1.5">
                {ALL_POSITIONS.filter((p) => p !== primaryPosition).map((p) => (
                  <button
                    type="button"
                    key={p}
                    onClick={() => toggleSecondary(p)}
                    className={`px-2.5 py-1 rounded text-xs font-mono-num ${
                      secondaryPositions.includes(p)
                        ? 'bg-sky-600 text-white font-bold'
                        : 'bg-[#080d14] border border-slate-800 text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Appearance */}
          <section className="p-5 rounded-xl bg-[#0d1522] border border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-white">المظهر ثلاثي الأبعاد (3D)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">لون البشرة</span>
                <div className="flex items-center gap-2">
                  {SKIN_TONES.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => setSkinTone(s.hex)}
                      title={s.label}
                      className={`w-8 h-8 rounded-full border-2 ${
                        skinTone === s.hex ? 'border-emerald-400 scale-110' : 'border-slate-700'
                      }`}
                      style={{ backgroundColor: s.hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">لون الشعر</span>
                <div className="flex items-center gap-2">
                  {HAIR_COLORS.map((h) => (
                    <button
                      type="button"
                      key={h.id}
                      onClick={() => setHairColor(h.hex)}
                      title={h.label}
                      className={`w-8 h-8 rounded-full border-2 ${
                        hairColor === h.hex ? 'border-emerald-400 scale-110' : 'border-slate-700'
                      }`}
                      style={{ backgroundColor: h.hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">تسريحة الشعر</span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'fade', label: 'عصرية' },
                      { id: 'short', label: 'قصير' },
                      { id: 'curly', label: 'مجعد' },
                      { id: 'long', label: 'طويل' },
                      { id: 'bald', label: 'حليق' },
                    ] as const
                  ).map((hs) => (
                    <button
                      type="button"
                      key={hs.id}
                      onClick={() => setHairStyle(hs.id)}
                      className={`px-2.5 py-1 rounded text-xs ${
                        hairStyle === hs.id
                          ? 'bg-emerald-600 text-white font-semibold'
                          : 'bg-[#080d14] border border-slate-800 text-slate-400'
                      }`}
                    >
                      {hs.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">اللحية ولون الحذاء</span>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1">
                    {(
                      [
                        { id: 'none', label: 'بدون' },
                        { id: 'stubble', label: 'خفيفة' },
                        { id: 'beard', label: 'كاملة' },
                      ] as const
                    ).map((fh) => (
                      <button
                        type="button"
                        key={fh.id}
                        onClick={() => setFacialHair(fh.id)}
                        className={`px-2 py-1 rounded text-xs ${
                          facialHair === fh.id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#080d14] border border-slate-800 text-slate-400'
                        }`}
                      >
                        {fh.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    {BOOT_COLORS.map((bc) => (
                      <button
                        type="button"
                        key={bc.id}
                        onClick={() => setBootColor(bc.hex)}
                        title={bc.label}
                        className={`w-6 h-6 rounded border ${
                          bootColor === bc.hex ? 'border-white scale-110' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: bc.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Initial Club Offers */}
          <section className="p-5 rounded-xl bg-[#0d1522] border border-slate-800 space-y-3">
            <h2 className="text-base font-bold text-white">
              العروض المبدئية المتاحة لك (أندية الدرجة الأولى الصاعدة)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {starterClubs.map((club) => (
                <button
                  type="button"
                  key={club.id}
                  onClick={() => setStartingClubId(club.id)}
                  className={`p-3.5 rounded-xl text-right border transition-colors ${
                    startingClubId === club.id
                      ? 'bg-emerald-950/50 border-emerald-500'
                      : 'bg-[#080d14] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-white">{club.name}</span>
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/20"
                      style={{ backgroundColor: club.primaryColor }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {club.leagueName} · {club.country}
                  </div>
                  <div className="text-xs font-mono-num text-emerald-400 mt-2">
                    قوة النادي: {club.ovr}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {isAtLimit && (
            <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-500/50 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
              <span>
                وصل هذا الحساب إلى الحد الأقصى ({maxCareers} مهن محفوظة). احذف إحدى المهن أولاً لإنشاء مهنة جديدة.
              </span>
              <button
                type="button"
                onClick={onBackToCareers}
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold"
              >
                إدارة وحذف المهن
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={isAtLimit}
            className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-extrabold text-base transition-colors"
          >
            توقيع العقد الأول والانطلاق في مسيرتك الاحترافية
          </button>
        </form>

        {/* Live 3D Player Column */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className="flex-1 min-h-[420px]">
            <PlayerPreview3D
              appearance={{ skinTone, hairStyle, hairColor, facialHair, bootColor }}
              primaryColor={selectedClub?.primaryColor ?? '#10b981'}
              secondaryColor={selectedClub?.secondaryColor ?? '#0f172a'}
              jerseyNumber={19}
              heightCm={heightCm}
            />
          </div>

          <div className="p-4 rounded-xl bg-[#0d1522] border border-slate-800 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">التقييم الإجمالي الابتدائي</div>
              <div className="text-3xl font-extrabold font-mono-num text-emerald-400">
                {previewOvr} OVR
              </div>
            </div>
            <div className="grid grid-cols-3 gap-x-5 gap-y-1 text-xs">
              <div>
                <span className="text-slate-400">السرعة: </span>
                <span className="font-mono-num font-bold text-white">{previewAttrs.pace}</span>
              </div>
              <div>
                <span className="text-slate-400">التسديد: </span>
                <span className="font-mono-num font-bold text-white">{previewAttrs.shooting}</span>
              </div>
              <div>
                <span className="text-slate-400">التمرير: </span>
                <span className="font-mono-num font-bold text-white">{previewAttrs.passing}</span>
              </div>
              <div>
                <span className="text-slate-400">المراوغة: </span>
                <span className="font-mono-num font-bold text-white">{previewAttrs.dribbling}</span>
              </div>
              <div>
                <span className="text-slate-400">الدفاع: </span>
                <span className="font-mono-num font-bold text-white">{previewAttrs.defending}</span>
              </div>
              <div>
                <span className="text-slate-400">البدنية: </span>
                <span className="font-mono-num font-bold text-white">{previewAttrs.physical}</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
