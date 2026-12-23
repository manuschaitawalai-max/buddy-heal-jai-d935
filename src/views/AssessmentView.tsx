import React, { useEffect, useRef, useState } from 'react';
import {
  APP_CARE_CONCEPT,
  STRESS_QUESTIONS,
  STRESS_SCALE_LABELS,
} from '../data/content';
import type {
  AppState,
  ReferralRequest,
  ViewName,
} from '../types/app';
import {
  copyToClipboardSafe,
  formatThaiDateTime,
} from '../utils/helpers';
import {
  classifySpst20Level,
  classifyStressTier,
  evaluatePrePostFollowUp,
  getPersonalizedPlan,
  scoreSpst20,
  SPST20_LEVEL_LIST,
  SPST20_MAX_SCORE,
  STRESS_TIER_META,
  USER_NEED_OPTIONS,
} from '../utils/stressSegmentation';

interface AssessmentViewProps {
  state: AppState;
  onSavePrePostStress: (
    phase: 'pre' | 'post',
    score: number,
    safety: number,
    answers: number[],
    needs: string[]
  ) => void;
  onSaveReferral: (req: ReferralRequest) => void;
  onSavePreferredMethod: (method: string, note: string) => void;
  onNavigate: (view: ViewName) => void;
  onCopySummary: (type: 'assessment') => void;
  onToast: (emoji: string, text: string) => void;
}

const PREFERRED_METHOD_OPTIONS = [
  { id: 'putho', label: '🧘 ฝึกหายใจ พุท-โธ (นับถอยหลัง 4 วินาที)' },
  { id: 'muscle', label: '💪 คลายกล้ามเนื้อพร้อมภาพเคลื่อนไหว (เกม 5)' },
  { id: 'mindquest', label: '🏅 เกม Mind Quest (จับสัญญาณ / เลือกทางรอด / หีบพลังใจ / เติมพลังใจ)' },
  { id: 'relax_games', label: '🫧 เกมผ่อนคลาย (แตะฟองสบู่ / จับคู่ภาพ / เก็บหัวใจ / คำพูดเชิงบวก)' },
  { id: 'sleep_music', label: '🌙 ฟังเสียงฝนและเพลงช่วยนอนหลับ' },
  { id: 'affirmations_journal', label: '💌 การ์ดให้กำลังใจและเขียนระบายความรู้สึก' },
  { id: 'mood_checkin', label: '😊 เช็กอินอารมณ์ประจำวัน' },
];

export function AssessmentView({
  state,
  onSavePrePostStress,
  onSaveReferral,
  onSavePreferredMethod,
  onNavigate,
  onCopySummary,
  onToast,
}: AssessmentViewProps) {
  // --- 1. PRE/POST STRESS SCREENING ---
  const completedMindQuestCount = state.mindQuest.completedGames?.length || 0;
  const allSixMindQuestDone = completedMindQuestCount >= 6;
  const [stressPhase, setStressPhase] = useState<'pre' | 'post'>(() =>
    state.stressPre && !state.stressPost && (state.mindQuest.completedGames?.length || 0) >= 6
      ? 'post'
      : 'pre'
  );
  const [selectedNeeds, setSelectedNeeds] = useState<string[]>(state.userNeeds || []);
  const [stressAnswers, setStressAnswers] = useState<Record<number, number>>({});
  const [safetyQ, setSafetyQ] = useState<number | null>(null);
  const stressResultRef = useRef<HTMLDivElement>(null);

  // --- 2. REFERRAL ---
  const [channel, setChannel] = useState('หน่วยให้คำปรึกษาของสถาบัน (BCNB)');
  const [urgency, setUrgency] = useState('ต้องการคำแนะนำทั่วไป');
  const [refNote, setRefNote] = useState('');

  // --- 3. FINAL SURVEY: PREFERRED RELAXATION METHOD ---
  const [preferredMethod, setPreferredMethod] = useState(state.preferredMethod || '');
  const [preferredMethodNote, setPreferredMethodNote] = useState(state.preferredMethodNote || '');

  useEffect(() => {
    setPreferredMethod(state.preferredMethod || '');
    setPreferredMethodNote(state.preferredMethodNote || '');
  }, [state.preferredMethod, state.preferredMethodNote]);

  useEffect(() => {
    setSelectedNeeds(state.userNeeds || []);
  }, [state.userNeeds]);

  useEffect(() => {
    if (!allSixMindQuestDone && stressPhase === 'post') {
      setStressPhase('pre');
    }
  }, [allSixMindQuestDone, stressPhase]);

  const toggleNeed = (id: string) => {
    setSelectedNeeds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const [attemptedStressSubmit, setAttemptedStressSubmit] = useState(false);

  const handleSubmitStress = (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedStressSubmit(true);
    const missingIndices: number[] = [];
    const answers: number[] = [];
    for (let i = 0; i < STRESS_QUESTIONS.length; i++) {
      const val = stressAnswers[i];
      if (val === undefined) {
        missingIndices.push(i);
      } else {
        answers.push(val);
      }
    }
    if (missingIndices.length > 0) {
      const firstMissing = missingIndices[0];
      document
        .getElementById(`assessment-sq-${firstMissing}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onToast(
        '📋',
        `กรุณาตอบแบบประเมินให้ครบทุกข้อก่อนนะ (ยังไม่ได้ตอบ ${missingIndices.length} ข้อ เริ่มที่ข้อ ${firstMissing + 1})`
      );
      return;
    }
    if (safetyQ === null) {
      document
        .getElementById('assessment-safety-q')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onToast('📋', 'กรุณาตอบข้อคัดกรองความปลอดภัย (ข้อ 21) ก่อนนะ');
      return;
    }
    const totalScore = scoreSpst20(answers);
    setAttemptedStressSubmit(false);
    onSavePrePostStress(stressPhase, totalScore, safetyQ, answers, selectedNeeds);
    window.setTimeout(() => {
      stressResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleSaveReferral = async () => {
    const trimmed = refNote.trim();
    const req: ReferralRequest = {
      id: `ref_${Date.now()}`,
      channel,
      urgency,
      note: trimmed,
      timestamp: Date.now(),
    };
    onSaveReferral(req);
    setRefNote('');

    const senderHandle = state.student.username
      ? state.student.username.split('@')[0]
      : 'ผู้ใช้งานแอปพลิเคชัน';
    const summary = [
      '📩 คำขอรับคำปรึกษา / ส่งต่อ (Mind Space)',
      `• บัญชีผู้ส่ง: ${senderHandle}`,
      `• ส่งถึง: ${channel}`,
      `• ระดับความเร่งด่วน: ${urgency}`,
      trimmed ? `• รายละเอียด: ${trimmed}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    await copyToClipboardSafe(summary);
    onToast('📩', 'บันทึกคำขอและคัดลอกข้อความสำหรับส่งต่อแล้ว');
  };

  const latestStress = state.stressPost || state.stressPre;
  const activeTier = latestStress
    ? latestStress.tier
    : state.lastAssessment
      ? classifyStressTier(state.lastAssessment.score, state.lastAssessment.safety)
      : null;
  const activeSpst20Level = latestStress
    ? classifySpst20Level(latestStress.score, latestStress.safety)
    : state.lastAssessment
      ? classifySpst20Level(state.lastAssessment.score, state.lastAssessment.safety)
      : null;
  const activePlan = activeTier ? getPersonalizedPlan(activeTier, state.userNeeds) : null;
  const activeTierMeta = activeTier ? STRESS_TIER_META[activeTier] : null;
  const followUpEval =
    state.stressPre && state.stressPost
      ? evaluatePrePostFollowUp(state.stressPre, state.stressPost)
      : null;
  const answeredStressCount = Object.keys(stressAnswers).length;

  return (
    <section className="animate-view space-y-6 w-full min-w-0">
      {/* 1. PRE/POST STRESS SCREENING & SEGMENTATION */}
      <div className="bg-white rounded-3xl p-4 sm:p-8 shadow-soft border border-amber-100 space-y-5 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-xs font-display font-semibold text-amber-700 bg-amber-50 px-3 py-1 rounded-full inline-block">
              PRE-TEST &amp; POST-TEST • แบบวัดความเครียด (SPST-20) กรมสุขภาพจิต
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-ink mt-2">
              แบบวัดความเครียด กรมสุขภาพจิต (SPST-20) ก่อน–หลังกิจกรรม
            </h2>
          </div>

          <div className="inline-flex bg-sky-50 p-1 rounded-2xl border border-sky-200 shrink-0 self-start lg:self-center max-w-full">
            <button
              type="button"
              onClick={() => setStressPhase('pre')}
              className={
                stressPhase === 'pre'
                  ? 'min-h-[40px] px-3 sm:px-4 py-2 rounded-xl font-display font-semibold text-xs sm:text-sm bg-sky-500 text-white shadow-xs transition'
                  : 'min-h-[40px] px-3 sm:px-4 py-2 rounded-xl font-display font-semibold text-xs sm:text-sm text-ink-muted transition'
              }
            >
              Pre-test ก่อนกิจกรรม
            </button>
            <button
              type="button"
              onClick={() => {
                if (!allSixMindQuestDone) {
                  onToast(
                    '🏅',
                    `กรุณาเล่นเกม Mind Quest ให้ครบทั้ง 6 เกมก่อนนะ (ผ่านแล้ว ${completedMindQuestCount}/6 เกม) เมื่อครบแล้ว Post-test จะเด้งขึ้นมาอัตโนมัติค่ะ`
                  );
                  return;
                }
                setStressPhase('post');
              }}
              className={
                stressPhase === 'post'
                  ? 'min-h-[40px] px-3 sm:px-4 py-2 rounded-xl font-display font-semibold text-xs sm:text-sm bg-emerald-600 text-white shadow-xs transition'
                  : allSixMindQuestDone
                    ? 'min-h-[40px] px-3 sm:px-4 py-2 rounded-xl font-display font-semibold text-xs sm:text-sm text-ink-muted transition'
                    : 'min-h-[40px] px-3 sm:px-4 py-2 rounded-xl font-display font-semibold text-xs sm:text-sm text-slate-400 cursor-not-allowed transition'
              }
            >
              {allSixMindQuestDone
                ? 'Post-test หลังกิจกรรม'
                : `🔒 Post-test (${completedMindQuestCount}/6 เกม)`}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-sky-50/80 border border-sky-200 p-4 text-xs sm:text-sm text-sky-950 leading-relaxed space-y-2">
          <p>
            <strong>ℹ️ เกณฑ์การแปลผล SPST-20 (กรมสุขภาพจิต):</strong> คำถามจำนวน 20 ข้อ ในระยะ <strong>6 เดือนที่ผ่านมา</strong>{' '}
            (กรุณาตอบให้ครบทุกข้อ หากข้อไหนไม่ได้เกิดขึ้นให้เลือก “ไม่ได้เกิดขึ้น”) รวมคะแนนเต็ม <strong>100 คะแนน</strong>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 text-[11px] sm:text-xs">
            {SPST20_LEVEL_LIST.map((lvl) => (
              <div key={lvl.id} className="rounded-xl bg-white/90 border border-sky-100 px-2.5 py-1.5">
                <span className="font-display font-bold text-ink block">{lvl.scoreRangeText}</span>
                <span className="text-ink-muted">{lvl.shortLabel}</span>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmitStress} className="space-y-5">
          {/* User needs check-in */}
          <div className="rounded-2xl bg-sky-50/50 border border-sky-100 p-4 space-y-2.5">
            <p className="font-display font-bold text-xs sm:text-sm text-ink">
              ก. สิ่งที่คุณอยากให้แอปช่วยดูแลวันนี้ (ช่วยให้ระบบแนะนำกิจกรรมได้แม่นยำขึ้น):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {USER_NEED_OPTIONS.map((opt) => {
                const active = selectedNeeds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleNeed(opt.id)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs sm:text-sm font-display flex items-center gap-2 transition ${
                      active
                        ? 'bg-sky-100/80 border-sky-400 text-sky-950 font-semibold'
                        : 'bg-white border-slate-200 text-ink hover:border-sky-300'
                    }`}
                  >
                    <span>{active ? '☑️' : '⬜'}</span>
                    <span className="min-w-0 break-words">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-display font-semibold text-sm text-ink">
              ข.{' '}
              {stressPhase === 'pre'
                ? 'กำลังประเมินก่อนทำกิจกรรม (Pre-test SPST-20): ในระยะ 6 เดือนที่ผ่านมามีเหตุการณ์ในข้อใดเกิดขึ้นกับตัวคุณบ้าง และคุณมีความรู้สึกอย่างไรต่อเหตุการณ์นั้น?'
                : 'กำลังประเมินหลังทำกิจกรรม (Post-test SPST-20): หลังทำกิจกรรมผ่อนคลายแล้ว คุณมีความรู้สึกอย่างไรต่อเหตุการณ์หรืออาการต่อไปนี้?'}
            </p>
            <span className="text-xs font-display font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
              เลือกแล้ว {answeredStressCount} / {STRESS_QUESTIONS.length} ข้อ
            </span>
          </div>

          <div className="space-y-4">
            {STRESS_QUESTIONS.map((qText, idx) => {
              const isMissing = attemptedStressSubmit && stressAnswers[idx] === undefined;
              return (
              <div
                key={qText}
                id={`assessment-sq-${idx}`}
                className={`rounded-2xl p-3.5 sm:p-4 border space-y-2.5 transition ${
                  isMissing
                    ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-200'
                    : 'bg-pastelCream/60 border-amber-100/80'
                }`}
              >
                <p className="font-display font-semibold text-sm sm:text-base text-ink">
                  {qText}
                  {isMissing && (
                    <span className="ml-2 text-rose-600 text-xs font-bold">
                      * กรุณาเลือกคำตอบ
                    </span>
                  )}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {STRESS_SCALE_LABELS.map((s) => {
                    const checked = stressAnswers[idx] === s.val;
                    return (
                      <label
                        key={s.val}
                        className={`min-h-[42px] flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs sm:text-sm transition ${
                          checked
                            ? 'bg-sky-50 border-sky-400 text-sky-950 font-semibold'
                            : 'bg-white border-slate-200/80 hover:border-sky-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`sq${idx}`}
                          value={s.val}
                          checked={checked}
                          onChange={() =>
                            setStressAnswers((prev) => ({ ...prev, [idx]: s.val }))
                          }
                          className="accent-sky-500 w-4 h-4 shrink-0"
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

          <div
            id="assessment-safety-q"
            className={`rounded-2xl bg-rose-50/70 border p-4 sm:p-5 space-y-3 ${
              attemptedStressSubmit && safetyQ === null
                ? 'border-rose-400 ring-2 ring-rose-200'
                : 'border-rose-200'
            }`}
          >
            <label className="block font-display font-semibold text-sm sm:text-base text-rose-950">
              21. [ข้อคัดกรองความปลอดภัย] ในระยะเวลา 6 เดือนที่ผ่านมา มีความรู้สึกเบื่อหน่ายชีวิตอย่างรุนแรง
              ท้อแท้จนไม่อยากอยู่ต่อ หรือมีความคิดทำร้ายตนเองบ้างหรือไม่?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { val: 0, label: 'ไม่มีเลย' },
                { val: 1, label: 'มีบ้างบางวัน' },
                { val: 2, label: 'มีบ่อย / รู้สึกมากตอนนี้' },
              ].map((opt) => (
                <label
                  key={opt.val}
                  className={`min-h-[44px] flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                    safetyQ === opt.val
                      ? 'bg-rose-100/70 border-rose-400 font-semibold'
                      : 'bg-white border-rose-100'
                  }`}
                >
                  <input
                    type="radio"
                    name="safetyQ"
                    value={opt.val}
                    checked={safetyQ === opt.val}
                    onChange={() => setSafetyQ(opt.val)}
                    className="accent-rose-500 w-4 h-4 shrink-0"
                  />
                  <span className="text-sm">{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full sm:w-auto min-h-[46px] px-8 py-3.5 rounded-2xl bg-gradient-to-r from-[#60B5FF] to-[#5CC9A7] text-white font-display font-semibold text-sm sm:text-base shadow-md hover:opacity-95 transition"
          >
            {stressPhase === 'pre'
              ? '📊 บันทึก Pre-test & ดูเส้นทางกิจกรรมเฉพาะคุณ'
              : '📈 บันทึก Post-test & เปรียบเทียบ Before/After'}
          </button>
        </form>
      </div>

      {/* Segmentation, Personalized Pathway, Before/After & Follow-up Result Box */}
      {latestStress && activeTierMeta && activePlan && activeSpst20Level && (
        <div
          ref={stressResultRef}
          className={`rounded-3xl bg-white p-5 sm:p-8 shadow-soft border-2 space-y-5 animate-view ${activeTierMeta.cardBorder}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="min-w-0">
              <span
                className={`text-xs font-display font-bold px-3 py-1 rounded-full border inline-block ${activeSpst20Level.badgeClass}`}
              >
                {latestStress.phase === 'post' ? 'ผลประเมินหลังกิจกรรม (Post-test SPST-20)' : 'ผลประเมินก่อนกิจกรรม (Pre-test SPST-20)'} • {activeSpst20Level.shortLabel} ({activeSpst20Level.scoreRangeText})
              </span>
              <h3 className={`text-xl sm:text-2xl font-bold mt-2 ${activeTierMeta.titleColor}`}>
                {activeSpst20Level.officialLabel}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                บทบาทของแอป: {activeTierMeta.careRole}
              </p>
            </div>
            <div className="bg-pastelCream px-5 py-3 rounded-2xl border border-amber-200 text-center shrink-0">
              <span className="text-xs text-ink-muted block">คะแนนความเครียด SPST-20 (เต็ม {SPST20_MAX_SCORE})</span>
              <span className="font-display font-bold text-2xl text-ink">
                {latestStress.score} / {SPST20_MAX_SCORE}
              </span>
              <span className="text-[11px] text-ink-muted block">{activeSpst20Level.shortLabel}</span>
            </div>
          </div>

          {/* Official SPST-20 Department of Mental Health Analysis Box */}
          <div className={`rounded-2xl p-4 sm:p-5 border space-y-2.5 ${activeSpst20Level.cardClass}`}>
            <h4 className="font-display font-bold text-sm sm:text-base">
              📋 ผลการวัดระดับความเครียด (เกณฑ์กรมสุขภาพจิต SPST-20 • {activeSpst20Level.scoreRangeText})
            </h4>
            <p className="text-xs sm:text-sm leading-relaxed">{activeSpst20Level.interpretation}</p>
            <div className="pt-1 border-t border-current/15 space-y-1">
              <p className="text-xs sm:text-sm leading-relaxed">
                <strong>💡 แนวทางการดูแลและคลายเครียด:</strong> {activeSpst20Level.selfCareAdvice}
              </p>
              <p className="text-xs sm:text-sm leading-relaxed">
                <strong>🏥 คำแนะนำการขอรับคำปรึกษา:</strong> {activeSpst20Level.serviceGuidance}
              </p>
            </div>
          </div>

          {/* 3-tier pathway steps */}
          <div className={`rounded-2xl p-4 border border-slate-200/80 space-y-1.5 ${activeTierMeta.surfaceBg}`}>
            <h4 className="font-display font-bold text-sm text-ink">
              🧭 เส้นทางการใช้งานที่แนะนำสำหรับ “{activeTierMeta.thaiLabel}”:
            </h4>
            <ul className="space-y-1 text-xs sm:text-sm text-ink leading-relaxed">
              {activeTierMeta.pathwaySteps.map((st) => (
                <li key={st}>{st}</li>
              ))}
            </ul>
          </div>

          {/* Personalized Activity Cards */}
          <div className="space-y-2.5">
            <h4 className="font-display font-bold text-sm text-ink">
              ✨ กิจกรรมที่ระบบเลือกให้อัตโนมัติตามระดับความเครียดและความต้องการของคุณ:
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {activePlan.actionCards.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onNavigate(c.view)}
                  className={`p-4 rounded-2xl border text-left transition flex flex-col justify-between gap-2 ${
                    c.priority === 'referral'
                      ? 'bg-rose-50 border-rose-300 hover:bg-rose-100'
                      : 'bg-sky-50/50 border-sky-200 hover:bg-sky-50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xl">{c.icon}</span>
                      <span className="text-[11px] font-display font-bold bg-white px-2 py-0.5 rounded-full border border-slate-200">
                        {c.badge}
                      </span>
                    </div>
                    <p className="font-display font-bold text-xs sm:text-sm text-ink">{c.title}</p>
                    <p className="text-xs text-ink-muted leading-relaxed">{c.reason}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Before & After Comparison + Follow-Up */}
          {state.stressPre && (
            <div className="rounded-3xl bg-gradient-to-br from-[#E0F4FF]/70 via-[#FFFDF7] to-[#E2F8F0]/70 p-5 border border-sky-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display font-bold text-base sm:text-lg text-ink">
                  📉 เปรียบเทียบผล Before &amp; After &amp; ระบบติดตามผล (Follow-up)
                </h4>
                {!state.stressPost && (
                  allSixMindQuestDone ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStressPhase('post');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-semibold text-xs transition"
                    >
                      📝 ทำ Post-test หลังครบ 6 เกมตอนนี้
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('mindquest')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-display font-semibold text-xs transition"
                    >
                      🏅 เล่น Mind Quest ให้ครบ 6 เกม ({completedMindQuestCount}/6)
                    </button>
                  )
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-white p-4 border border-sky-100">
                  <span className="text-[11px] font-display font-bold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full">
                    ก่อนกิจกรรม (Before / Pre-test)
                  </span>
                  <p className="font-display font-bold text-xl text-ink mt-1">
                    {state.stressPre.score} / {SPST20_MAX_SCORE}{' '}
                    <span className="text-xs font-normal text-ink-muted">
                      ({classifySpst20Level(state.stressPre.score, state.stressPre.safety).shortLabel})
                    </span>
                  </p>
                  <p className="text-[11px] text-ink-muted mt-0.5">{state.stressPre.dateText}</p>
                </div>

                <div className="rounded-2xl bg-white p-4 border border-emerald-100">
                  <span className="text-[11px] font-display font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                    หลังกิจกรรม (After / Post-test)
                  </span>
                  {state.stressPost ? (
                    <>
                      <p className="font-display font-bold text-xl text-ink mt-1">
                        {state.stressPost.score} / {SPST20_MAX_SCORE}{' '}
                        <span className="text-xs font-normal text-ink-muted">
                          ({classifySpst20Level(state.stressPost.score, state.stressPost.safety).shortLabel})
                        </span>
                      </p>
                      <p className="text-[11px] text-ink-muted mt-0.5">{state.stressPost.dateText}</p>
                    </>
                  ) : (
                    <p className="text-xs text-ink-muted mt-2">
                      {allSixMindQuestDone
                        ? 'พิชิต Mind Quest ครบทั้ง 6 เกมแล้ว กดทำ Post-test เพื่อดูผลเทียบกับ Pre-test ได้เลยค่ะ'
                        : `ผ่านแล้ว ${completedMindQuestCount}/6 เกม Mind Quest — เมื่อเล่นครบทั้ง 6 เกม แบบประเมิน Post-test จะเด้งขึ้นมาอัตโนมัติค่ะ`}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl bg-white p-4 border border-amber-100">
                  <span className="text-[11px] font-display font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full">
                    การเปลี่ยนแปลง (Follow-up)
                  </span>
                  {followUpEval ? (
                    <>
                      <p
                        className={`font-display font-bold text-base mt-1 ${
                          followUpEval.outcome === 'improved'
                            ? 'text-emerald-700'
                            : followUpEval.needsProfessionalSupport
                              ? 'text-rose-700'
                              : 'text-sky-700'
                        }`}
                      >
                        {followUpEval.scoreDiff < 0
                          ? `ลดลง ${Math.abs(followUpEval.scoreDiff)} คะแนน`
                          : followUpEval.scoreDiff > 0
                            ? `เพิ่มขึ้น +${followUpEval.scoreDiff} คะแนน`
                            : 'คงที่ (0 คะแนน)'}
                      </p>
                      <p className="text-xs text-ink-muted mt-0.5">{followUpEval.headline}</p>
                    </>
                  ) : (
                    <p className="text-xs text-ink-muted mt-2">รอผล Post-test เพื่อติดตามความเปลี่ยนแปลง</p>
                  )}
                </div>
              </div>

              {followUpEval && (
                <div
                  className={`rounded-2xl p-4 border space-y-2 ${
                    followUpEval.needsProfessionalSupport
                      ? 'bg-rose-50 border-rose-300 text-rose-950'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <h5 className="font-display font-bold text-sm">{followUpEval.nextStepTitle}</h5>
                  <p className="text-xs sm:text-sm leading-relaxed">{followUpEval.nextStepDesc}</p>
                  {!followUpEval.needsProfessionalSupport && (
                    <button
                      type="button"
                      onClick={() => onNavigate(followUpEval.recommendedView)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-display font-semibold text-xs transition"
                    >
                      {followUpEval.recommendedActionLabel}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={() => onCopySummary('assessment')}
              className="min-h-[42px] px-5 py-2.5 rounded-2xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-display font-semibold text-xs sm:text-sm transition inline-flex items-center gap-2"
            >
              <span>📋</span>
              <span>คัดลอกผลประเมิน Pre/Post ส่งทางแชต (LINE)</span>
            </button>
          </div>

          {(activeSpst20Level.needsHotlineOrClinic ||
            activeTierMeta.requiresClinicalSafetyNotice ||
            followUpEval?.needsProfessionalSupport) && (
            <div className="rounded-3xl bg-rose-50 border-2 border-rose-400 p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <span className="text-3xl shrink-0">🆘</span>
                <div className="min-w-0">
                  <h4 className="font-display font-bold text-base sm:text-lg text-rose-900">
                    {activeSpst20Level.mustConsultUrgently || followUpEval?.needsProfessionalSupport
                      ? 'ความเครียดระดับรุนแรง (62 คะแนนขึ้นไป) หรือมีสัญญาณเสี่ยง: ควรได้รับการช่วยเหลือจากผู้ให้การปรึกษา / สายด่วน 1323 อย่างรวดเร็ว'
                      : 'ความเครียดระดับสูง (42–61 คะแนน): ควรรีบฝึกหายใจคลายเครียด และปรึกษาผู้ให้การปรึกษาหรือสายด่วน 1323 หากจัดการด้วยตนเองไม่ได้'}
                  </h4>
                  <p className="text-xs sm:text-sm text-rose-950 mt-1 leading-relaxed">
                    <strong>ข้อกำหนดความปลอดภัย:</strong> แอปและเกมใน Mind Space ไม่ใช้ทดแทนการดูแลจากผู้เชี่ยวชาญ
                    กรุณาติดต่อหน่วยให้คำปรึกษาและแนะแนวนักศึกษา วิทยาลัยพยาบาลบรมราชชนนี กรุงเทพ อาจารย์ที่ปรึกษา
                    หรือสายด่วนสุขภาพจิตด้านล่างได้เลยค่ะ
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <a
                  href="tel:1323"
                  className="min-h-[46px] flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-display font-bold text-sm shadow-sm text-center"
                >
                  📞 สายด่วนสุขภาพจิต 1323 (24 ชม.)
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. COUNSELING & INSTITUTIONAL REFERRAL BOX */}
      <div className="bg-white rounded-3xl p-4 sm:p-8 shadow-card border border-sky-100 space-y-4 min-w-0">
        <div>
          <span className="text-xs font-display font-semibold text-sky-700 bg-sky-50 px-3 py-1 rounded-full">
            COUNSELING &amp; INSTITUTIONAL REFERRAL
          </span>
          <h3 className="text-xl font-bold text-ink mt-1.5">
            ระบบติดต่อผู้เชี่ยวชาญและหน่วยให้คำปรึกษาของสถาบัน
          </h3>
          <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
            บันทึกคำขอรับคำปรึกษา/ส่งต่อไปยังหน่วยให้คำปรึกษานักศึกษาของสถาบัน (BCNB) อาจารย์ที่ปรึกษา หรืออาจารย์นิเทศได้ทันที
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="referralChannelSelect"
              className="block text-xs font-display font-semibold text-ink mb-1"
            >
              ช่องทางที่ต้องการส่งต่อ / ขอคำปรึกษา
            </label>
            <select
              id="referralChannelSelect"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-pastelCream/50 px-3.5 py-2.5 text-sm"
            >
              <option value="หน่วยให้คำปรึกษาของสถาบัน (BCNB)">
                🏥 หน่วยให้คำปรึกษาของสถาบัน (BCNB)
              </option>
              <option value="อาจารย์ที่ปรึกษา">👩‍🏫 อาจารย์ที่ปรึกษา</option>
              <option value="อาจารย์นิเทศ">🩺 อาจารย์นิเทศ</option>
              <option value="นักจิตวิทยา / แอดมินผู้ดูแลระบบ">🛠️ นักจิตวิทยา / ผู้ดูแลระบบ</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="referralUrgencySelect"
              className="block text-xs font-display font-semibold text-ink mb-1"
            >
              ระดับความเร่งด่วน
            </label>
            <select
              id="referralUrgencySelect"
              value={urgency}
              onChange={(e) => setUrgency(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-pastelCream/50 px-3.5 py-2.5 text-sm"
            >
              <option value="ต้องการคำแนะนำทั่วไป">พูดคุยปรึกษาทั่วไป</option>
              <option value="เครียดสะสม / นอนไม่หลับหลายวัน">
                เครียดสะสม / พักผ่อนไม่เพียงพอ
              </option>
              <option value="เร่งด่วน / ต้องการความช่วยเหลือทันที">
                เร่งด่วน / ต้องการความช่วยเหลือทันที
              </option>
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="referralNoteInput"
            className="block text-xs font-display font-semibold text-ink mb-1"
          >
            ข้อความสั้น ๆ ที่อยากให้ผู้ให้คำปรึกษาทราบ
          </label>
          <textarea
            id="referralNoteInput"
            rows={2}
            value={refNote}
            onChange={(e) => setRefNote(e.target.value)}
            placeholder="ระบุเรื่องที่อยากปรึกษา หรือช่วงเวลาที่สะดวก..."
            className="w-full rounded-2xl border border-slate-200 bg-pastelCream/50 p-3 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSaveReferral}
            className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white font-display font-semibold text-xs sm:text-sm shadow-sm transition"
          >
            📩 บันทึกคำขอปรึกษา &amp; คัดลอกข้อความส่งต่อ
          </button>
          <a
            href="tel:1323"
            className="min-h-[44px] inline-flex items-center px-4 py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border-2 border-rose-400 font-display font-bold text-xs sm:text-sm shadow-xs"
          >
            📞 สายด่วนสุขภาพจิต 1323 (24 ชม.)
          </a>
        </div>

        {state.referralRequests.length > 0 && (
          <div className="space-y-2 pt-2">
            {state.referralRequests.slice(0, 3).map((r) => (
              <div
                key={r.id}
                className="rounded-2xl bg-sky-50/70 border border-sky-100 p-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 break-words">
                  <strong>ส่งคำขอถึง {r.channel}</strong> ({r.urgency})
                  {r.note ? ` • “${r.note}”` : ''}
                </div>
                <span className="text-[11px] text-ink-muted shrink-0">
                  {formatThaiDateTime(r.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. FINAL SURVEY: PREFERRED METHOD */}
      <div className="bg-white rounded-3xl p-4 sm:p-8 shadow-soft border border-sky-100 space-y-4 min-w-0">
        <div>
          <span className="text-xs font-display font-semibold text-sky-700 bg-sky-50 px-3 py-1 rounded-full">
            FINAL QUESTION • USER PREFERENCE
          </span>
          <h3 className="text-xl sm:text-2xl font-bold text-ink mt-1.5">
            ⭐ สุดท้าย: ท่านชอบวิธีการผ่อนคลายแบบไหนมากที่สุด?
          </h3>
          <p className="text-xs sm:text-sm text-ink-muted mt-1 leading-relaxed">
            เลือกวิธีการหรือกิจกรรมในแอปที่ช่วยให้ท่านผ่อนคลายได้ตรงใจที่สุด เพื่อนำไปปรับปรุงและพัฒนาการดูแลสุขภาพจิตให้เหมาะสมยิ่งขึ้นค่ะ
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!preferredMethod) {
              onToast('⭐', 'กรุณาเลือกวิธีการผ่อนคลายที่ชอบมากที่สุด 1 ข้อก่อนนะ');
              return;
            }
            onSavePreferredMethod(preferredMethod, preferredMethodNote.trim());
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PREFERRED_METHOD_OPTIONS.map((opt) => {
              const checked = preferredMethod === opt.label;
              return (
                <label
                  key={opt.id}
                  className={`min-h-[48px] flex items-center gap-2.5 p-3.5 rounded-2xl border cursor-pointer transition text-xs sm:text-sm font-display ${
                    checked
                      ? 'bg-sky-50 border-sky-400 text-sky-950 font-semibold ring-2 ring-sky-200'
                      : 'bg-pastelCream/45 border-slate-200 hover:border-sky-300 text-ink'
                  }`}
                >
                  <input
                    type="radio"
                    name="preferredMethodChoice"
                    value={opt.label}
                    checked={checked}
                    onChange={() => setPreferredMethod(opt.label)}
                    className="accent-sky-600 w-4 h-4 shrink-0"
                  />
                  <span className="leading-snug">{opt.label}</span>
                </label>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="preferredMethodNoteInput"
              className="block text-xs font-display font-semibold text-ink mb-1"
            >
              เหตุผลหรือข้อเสนอแนะเพิ่มเติม (ไม่บังคับ)
            </label>
            <input
              id="preferredMethodNoteInput"
              type="text"
              maxLength={400}
              value={preferredMethodNote}
              onChange={(e) => setPreferredMethodNote(e.target.value)}
              placeholder="เช่น ชอบกดหายใจพุท-โธตามจังหวะ หรือชอบภาพเคลื่อนไหวคลายกล้ามเนื้อ..."
              className="w-full rounded-2xl border border-slate-200 bg-pastelCream/40 px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-sky-300"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              className="min-h-[44px] px-6 py-2.5 rounded-2xl bg-gradient-to-r from-[#60B5FF] to-[#5CC9A7] text-white font-display font-semibold text-sm shadow-sm hover:opacity-95 transition"
            >
              💾 บันทึกวิธีการที่ชอบมากที่สุด
            </button>
            {state.preferredMethod && (
              <span className="text-xs font-display font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                ✅ บันทึกไว้แล้ว: {state.preferredMethod}
              </span>
            )}
          </div>
        </form>
      </div>

      {/* Compact Prevention + Healing Clarification */}
      <div className="rounded-2xl bg-sky-50/70 border border-sky-100 p-4 text-xs text-ink-muted leading-relaxed">
        <strong>📌 ขอบเขตการดูแล:</strong> {APP_CARE_CONCEPT.pillars[0].badge} ({APP_CARE_CONCEPT.pillars[0].title}) +{' '}
        {APP_CARE_CONCEPT.pillars[1].badge} + {APP_CARE_CONCEPT.pillars[2].badge}
      </div>
    </section>
  );
}
