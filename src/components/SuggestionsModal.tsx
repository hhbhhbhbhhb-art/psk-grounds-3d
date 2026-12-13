import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Hammer,
  Lightbulb,
  MessageCircle,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchMySuggestionsApi,
  sendSuggestionMessageApi,
  submitSuggestionApi,
} from '../engine/accountStorage';
import { GameSuggestion, SuggestionCategory } from '../types/career';

interface SuggestionsModalProps {
  token: string;
  onClose: () => void;
  onSeenDecisions?: (count: number) => void;
}

export default function SuggestionsModal({
  token,
  onClose,
  onSeenDecisions,
}: SuggestionsModalProps) {
  const [category, setCategory] = useState<SuggestionCategory>('game_feature');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [items, setItems] = useState<GameSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>({});
  const [sendingMsgId, setSendingMsgId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const countUpdates = (list: GameSuggestion[]) =>
    list.filter(
      (s) => s.status !== 'pending' || (s.messages?.some((m) => m.senderRole === 'admin') ?? false)
    ).length;

  const loadMine = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await fetchMySuggestionsApi(token);
      setItems(list);
      onSeenDecisions?.(countUpdates(list));
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'تعذر جلب اقتراحاتك.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadMine(false);
    const timer = window.setInterval(() => {
      void loadMine(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !details.trim()) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await submitSuggestionApi(token, category, title.trim(), details.trim());
      setItems((prev) => [created, ...prev]);
      setTitle('');
      setDetails('');
      setFeedback('تم إرسال اقتراحك بنجاح لإدارة اللعبة ويمكنك الدردشة ومتابعة التنفيذ بالأسفل!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الاقتراح.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendChatReply = async (e: React.FormEvent, suggestionId: string) => {
    e.preventDefault();
    const text = (chatDrafts[suggestionId] ?? '').trim();
    if (!text) return;
    setSendingMsgId(suggestionId);
    setError(null);
    try {
      const updated = await sendSuggestionMessageApi(token, suggestionId, text);
      setItems((prev) => {
        const next = prev.map((item) => (item.id === suggestionId ? updated : item));
        onSeenDecisions?.(countUpdates(next));
        return next;
      });
      setChatDrafts((prev) => ({ ...prev, [suggestionId]: '' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الرسالة.');
    } finally {
      setSendingMsgId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0d1522] border border-slate-700 rounded-2xl p-4 sm:p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Lightbulb className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-white truncate">
                صندوق الأفكار والاقتراحات
              </h2>
              <p className="text-[11px] text-slate-400">
                اقترح فكرة لعبة جديدة أو إضافة لمسيرة أسطورة 3D وتحدث مباشرة مع إدارة اللعبة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Submit Suggestion Form */}
        <form onSubmit={handleSubmit} className="p-3.5 sm:p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCategory('game_feature')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors ${
                category === 'game_feature'
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                  : 'bg-[#0d1522] border-slate-800 text-slate-400'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              إضافة لنفس اللعبة
            </button>
            <button
              type="button"
              onClick={() => setCategory('new_game')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors ${
                category === 'new_game'
                  ? 'bg-sky-600/20 border-sky-500 text-sky-300'
                  : 'bg-[#0d1522] border-slate-800 text-slate-400'
              }`}
            >
              <Lightbulb className="w-4 h-4 shrink-0" />
              فكرة لعبة جديدة
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-slate-400">عنوان الفكرة</span>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                category === 'new_game'
                  ? 'مثال: لعبة سباق سيارات صحراوي أونلاين...'
                  : 'مثال: إضافة بطولة دوري أبطال آسيا أو احتفالات أهداف...'
              }
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0d1522] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-slate-400">تفاصيل الفكرة وكيف تعمل</span>
            <textarea
              required
              rows={3}
              maxLength={800}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="اكتب شرحاً واضحاً لفكرتك ليتمكن فريق التطوير من مراجعتها والبدء ببنائها..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0d1522] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </label>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}
          {feedback && (
            <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200">
              {feedback}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'جارٍ إرسال الاقتراح...' : 'إرسال الاقتراح للمراجعة'}
          </button>
        </form>

        {/* My Suggestions + Live Chat Thread */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-white">
              اقتراحاتي والدردشة المباشرة ({items.length})
            </h3>
            <button
              type="button"
              onClick={() => void loadMine(false)}
              className="text-xs text-sky-400 hover:text-sky-300 font-bold min-h-[36px] px-2"
            >
              تحديث الآن
            </button>
          </div>

          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">جارٍ تحميل اقتراحاتك...</div>
          ) : items.length === 0 ? (
            <div className="p-6 rounded-xl bg-[#080d14] border border-slate-800 text-center text-xs text-slate-400">
              لم ترسل أي اقتراحات بعد. أرسل فكرتك الأولى بالأعلى!
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const isDone = item.status === 'implemented';
                const isInProgress = item.status === 'in_progress';
                const isRejected = item.status === 'rejected';
                const messages = Array.isArray(item.messages) ? item.messages : [];
                const draft = chatDrafts[item.id] ?? '';

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-xl border space-y-3 ${
                      isDone
                        ? 'bg-emerald-950/30 border-emerald-500/45'
                        : isInProgress
                          ? 'bg-sky-950/30 border-sky-500/45'
                          : isRejected
                            ? 'bg-rose-950/30 border-rose-500/45'
                            : 'bg-[#080d14] border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">
                          {item.category === 'new_game' ? 'فكرة لعبة جديدة' : 'إضافة لنفس اللعبة'} ·{' '}
                          {new Date(item.createdAt).toLocaleDateString('ar-SA')}
                        </div>
                        <div className="text-sm font-extrabold text-white mt-0.5">{item.title}</div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold shrink-0 flex items-center gap-1 ${
                          isDone
                            ? 'bg-emerald-600/25 text-emerald-300'
                            : isInProgress
                              ? 'bg-sky-600/25 text-sky-300'
                              : isRejected
                                ? 'bg-rose-600/25 text-rose-300'
                                : 'bg-amber-600/20 text-amber-300'
                        }`}
                      >
                        {isDone ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            تم تنفيذها
                          </>
                        ) : isInProgress ? (
                          <>
                            <Hammer className="w-3.5 h-3.5" />
                            قيد الإنشاء
                          </>
                        ) : isRejected ? (
                          <>
                            <XCircle className="w-3.5 h-3.5" />
                            تم رفضها
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            قيد المراجعة
                          </>
                        )}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                      {item.details}
                    </p>

                    {item.adminNote && (
                      <div className="p-2.5 rounded-lg bg-[#0d1522] border border-amber-500/35 text-xs text-amber-200">
                        <strong>ملاحظة إدارة اللعبة:</strong> {item.adminNote}
                      </div>
                    )}

                    {/* Two-way Chat Thread */}
                    <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                        <MessageCircle className="w-3.5 h-3.5 text-sky-400" />
                        <span>الدردشة حول الاقتراح ({messages.length})</span>
                      </div>

                      {messages.length > 0 && (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 rounded-lg bg-[#0a101a] border border-slate-800/90">
                          {messages.map((msg) => {
                            const fromAdmin = msg.senderRole === 'admin';
                            return (
                              <div
                                key={msg.id}
                                className={`flex flex-col ${
                                  fromAdmin ? 'items-start' : 'items-end'
                                }`}
                              >
                                <div
                                  className={`max-w-[88%] px-3 py-2 rounded-xl border text-xs space-y-0.5 ${
                                    fromAdmin
                                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-100'
                                      : 'bg-emerald-600/20 border-emerald-500/40 text-emerald-50'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 text-[10px] font-bold opacity-85">
                                    <span>{fromAdmin ? 'إدارة اللعبة' : 'أنت'}</span>
                                    <span className="font-mono-num text-[9px] text-slate-400">
                                      {new Date(msg.createdAt).toLocaleTimeString('ar-SA', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  </div>
                                  <div className="leading-relaxed whitespace-pre-wrap break-words">
                                    {msg.text}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => void handleSendChatReply(e, item.id)}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          maxLength={500}
                          value={draft}
                          onChange={(e) =>
                            setChatDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="اكتب ردك أو استفسارك لإدارة اللعبة..."
                          className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
                        />
                        <button
                          type="submit"
                          disabled={sendingMsgId === item.id || !draft.trim()}
                          className="min-h-[42px] px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>إرسال</span>
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
