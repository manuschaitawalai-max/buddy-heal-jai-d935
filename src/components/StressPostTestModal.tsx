import React, { useEffect, useState } from 'react';
import { STRESS_QUESTIONS, STRESS_SCALE_LABELS } from '../data/content';
import { scoreSpst20 } from '../utils/stressSegmentation';

interface StressPostTestModalProps {
  open: boolean;
  initialNeeds: string[];
  onClose: () => void;
  onSavePostStress: (score: number, safety: number, answers: number[], needs: string[]) => void;
  onToast: (emoji: string, text: string) => void;
}

export function StressPostTestModal({
  open,
  initialNeeds,
  onClose,
  onSavePostStress,
  onToast,
}: StressPostTestModalProps) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [safetyQ, setSafetyQ] = useState<number | null>(null);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  useEffect(() => {
    if (open) {
      setAnswers({});
      setSafetyQ(null);
      setAttemptedSubmit(false);
    }
  }, [open]);

  if (!open) return null;

  const answeredCount = Object.keys(answers).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    const missingIndices: number[] = [];
    const list: number[] = [];
    for (let i = 0; i < STRESS_QUESTIONS.length; i++) {
      const val = answers[i];
      if (val === undefined) {
        missingIndices.push(i);
      } else {
        list.push(val);
      }
    }
    if (missingIndices.length > 0) {
      const firstMissing = missingIndices[0];
      document
        .getElementById(`post-modal-sq-${firstMissing}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onToast(
        '📋',
        `กรุณาตอบแบบประเมินให้ครบทุกข้อก่อนนะ (ยังไม่ได้ตอบ ${missingIndices.length} ข้อ เริ่มที่ข้อ ${firstMissing + 1})`
      );
      return;
    }
    if (safetyQ === null) {
      document
        .getElementById('post-modal-safety-q')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onToast('📋', 'กรุณาตอบข้อคัดกรองความปลอดภัย (ข้อ 21) ก่อนนะ');
      return;
    }
    const score = scoreSpst20(list);
    onSavePostStress(score, safetyQ, list, initialNeeds);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-test-modal-title"
    >
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl border border-emerald-200 overflow-hidden animate-view my-auto">
        {/* Sticky Celebratory Header */}
        <div className="bg-gradient-to-r from-[#E0F4FF] via-[#E2F8F0] to-[#FFFDF7] px-5 py-4 sm:px-6 sm:py-5 border-b border-emerald-100 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="inline-block text-xs font-display font-bold text-emerald-800 bg-white/90 border border-emerald-200 px-3 py-1 rounded-full">
              🎉 พิชิตครบทั้ง 6 เกม Mind Quest แล้ว • POST-TEST (SPST-20)
            </span>
            <h2
              id="post-test-modal-title"
              className="text-lg sm:text-xl font-bold text-ink mt-1.5"
            >
              แบบวัดความเครียดหลังทำกิจกรรม (Post-test • SPST-20)
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted mt-0.5 leading-relaxed">
              เก่งมากเลย! คุณผ่านครบทั้ง 3 ด่าน (6 เกม) เรียบร้อยแล้ว มาทำ Post-test เพื่อเปรียบเทียบระดับความเครียดก่อน–หลังทำกิจกรรมกันค่ะ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="shrink-0 w-9 h-9 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-slate-500 hover:text-slate-700 font-bold text-sm flex items-center justify-center transition"
          >
            ✕
          </button>
        </div>

        {/* Scrollable SPST-20 Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-display font-semibold text-xs sm:text-sm text-ink leading-relaxed">
              ในระยะ 6 เดือนที่ผ่านมาและหลังทำกิจกรรมผ่อนคลายแล้ว คุณมีความรู้สึกต่อเหตุการณ์ต่อไปนี้อย่างไร?
              กรุณาตอบให้ครบทุกข้อ (หากข้อไหนไม่ได้เกิดขึ้นให้เลือก “ไม่ได้เกิดขึ้น”)
            </p>
            <span className="text-xs font-display font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
              เลือกแล้ว {answeredCount} / {STRESS_QUESTIONS.length} ข้อ
            </span>
          </div>

          <div className="space-y-3">
            {STRESS_QUESTIONS.map((qText, idx) => {
              const isMissing = attemptedSubmit && answers[idx] === undefined;
              return (
              <div
                key={qText}
                id={`post-modal-sq-${idx}`}
                className={`rounded-2xl p-3.5 sm:p-4 border space-y-2.5 transition ${
                  isMissing
                    ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-200'
                    : 'bg-pastelCream/60 border-amber-100/80'
                }`}
              >
                <p className="font-display font-semibold text-xs sm:text-sm text-ink leading-relaxed">
                  {qText}
                  {isMissing && (
                    <span className="ml-2 text-rose-600 text-[11px] font-bold">
                      * กรุณาเลือกคำตอบ
                    </span>
                  )}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {STRESS_SCALE_LABELS.map((s) => {
                    const checked = answers[idx] === s.val;
                    return (
                      <label
                        key={s.val}
                        className={`min-h-[40px] flex items-center gap-2 px-2.5 py-2 rounded-xl border cursor-pointer text-xs transition ${
                          checked
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                            : 'bg-white border-slate-200 hover:border-emerald-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`post_modal_sq_${idx}`}
                          value={s.val}
                          checked={checked}
                          onChange={() =>
                            setAnswers((prev) => ({ ...prev, [idx]: s.val }))
                          }
                          className="accent-emerald-500 w-4 h-4 shrink-0"
                        />
                        <span className="min-w-0 break-words">{s.text}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              );
            })}
          </div>

          {/* Question 21 Safety */}
          <div
            id="post-modal-safety-q"
            className={`rounded-2xl bg-rose-50/70 border p-4 space-y-2.5 ${
              attemptedSubmit && safetyQ === null
                ? 'border-rose-400 ring-2 ring-rose-200'
                : 'border-rose-200'
            }`}
          >
            <label className="block font-display font-semibold text-xs sm:text-sm text-rose-950 leading-relaxed">
              21. [ข้อคัดกรองความปลอดภัย] ในระยะเวลา 6 เดือนที่ผ่านมา มีความรู้สึกท้อแท้รุนแรง
              ไม่อยากอยู่ต่อ หรือมีความคิดทำร้ายตนเองหรือไม่?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { val: 0, label: 'ไม่มีเลย' },
                { val: 1, label: 'มีบ้างบางวัน' },
                { val: 2, label: 'มีบ่อย / รู้สึกมากตอนนี้' },
              ].map((opt) => (
                <label
                  key={opt.val}
                  className={`min-h-[42px] flex items-center gap-2.5 px-3 py-2 rounded-xl border cursor-pointer text-xs sm:text-sm transition ${
                    safetyQ === opt.val
                      ? 'bg-rose-100/80 border-rose-400 font-semibold text-rose-950'
                      : 'bg-white border-rose-100 text-ink'
                  }`}
                >
                  <input
                    type="radio"
                    name="post_modal_safetyQ"
                    value={opt.val}
                    checked={safetyQ === opt.val}
                    onChange={() => setSafetyQ(opt.val)}
                    className="accent-rose-500 w-4 h-4 shrink-0"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-ink-muted font-display font-semibold text-xs sm:text-sm transition"
            >
              ไว้ทำภายหลัง
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-2xl bg-gradient-to-r from-[#5CC9A7] to-[#60B5FF] text-white font-display font-semibold text-sm shadow-md hover:opacity-95 transition"
            >
              📈 บันทึก Post-test &amp; ดูผลเปรียบเทียบ Before/After
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
