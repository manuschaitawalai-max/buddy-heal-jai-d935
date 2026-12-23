import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState, ChartPeriod, ViewName } from '../types/app';
import {
  DEFAULT_STUDENT_NAME,
  formatThaiDateTime,
  get21DayStats,
  getLocalDateKey,
  getWeeklyQuestStats,
  isDefaultPlaceholderName,
} from '../utils/helpers';
import {
  classifySpst20Level,
  computeEngagementSummary,
  evaluatePrePostFollowUp,
  SPST20_MAX_SCORE,
} from '../utils/stressSegmentation';

interface ProgressViewProps {
  state: AppState;
  onCopySummary: (type: 'all') => void;
  onSeedDemoData: () => void;
  onConfirmClearAllData: () => void;
  onNavigate: (view: ViewName) => void;
}

const CHART_HEADINGS: Record<ChartPeriod, string> = {
  day: '📈 กราฟแนวโน้มอารมณ์รายวัน (7 วันล่าสุด)',
  month: '📆 กราฟแนวโน้มอารมณ์รายเดือน (6 เดือนล่าสุด)',
  year: '🗓️ กราฟแนวโน้มอารมณ์รายปี (3 ปีล่าสุด)',
};

const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function ProgressView({
  state,
  onCopySummary,
  onSeedDemoData,
  onConfirmClearAllData,
  onNavigate,
}: ProgressViewProps) {
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>('day');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const drawMoodChart = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const width = container.clientWidth || 320;
    const height = container.clientHeight || 220;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pointsData: { label: string; avg: number | null; emoji: string }[] = [];
    const now = new Date();

    if (chartPeriod === 'day') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(now.getDate() - i);
        const dKey = getLocalDateKey(d);
        const dayLogs = state.moodHistory.filter(
          (m) => getLocalDateKey(new Date(m.timestamp)) === dKey
        );
        const avg =
          dayLogs.length > 0
            ? dayLogs.reduce((s, x) => s + x.score, 0) / dayLogs.length
            : null;
        pointsData.push({
          label: `${d.getDate()}/${d.getMonth() + 1}`,
          avg,
          emoji: dayLogs[0] ? dayLogs[0].emoji : '',
        });
      }
    } else if (chartPeriod === 'month') {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const mLogs = state.moodHistory.filter((m) =>
          getLocalDateKey(new Date(m.timestamp)).startsWith(ym)
        );
        const avg =
          mLogs.length > 0
            ? mLogs.reduce((s, x) => s + x.score, 0) / mLogs.length
            : null;
        pointsData.push({
          label: THAI_MONTHS[d.getMonth()],
          avg,
          emoji: mLogs.length ? '🌸' : '',
        });
      }
    } else {
      for (let i = 2; i >= 0; i--) {
        const yr = now.getFullYear() - i;
        const yLogs = state.moodHistory.filter((m) =>
          getLocalDateKey(new Date(m.timestamp)).startsWith(String(yr))
        );
        const avg =
          yLogs.length > 0
            ? yLogs.reduce((s, x) => s + x.score, 0) / yLogs.length
            : null;
        pointsData.push({
          label: `พ.ศ. ${yr + 543}`,
          avg,
          emoji: yLogs.length ? '⭐' : '',
        });
      }
    }

    const padL = 34;
    const padR = 20;
    const padT = 26;
    const padB = 34;
    const plotW = Math.max(40, width - padL - padR);
    const plotH = Math.max(40, height - padT - padB);

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.font = '11px Prompt, sans-serif';
    ctx.fillStyle = '#69657D';
    ctx.textAlign = 'right';

    for (let level = 1; level <= 5; level++) {
      const y = padT + plotH - ((level - 1) / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - padR, y);
      ctx.stroke();
      ctx.fillText(String(level), padL - 8, y + 4);
    }

    const denom = Math.max(1, pointsData.length - 1);
    const coords = pointsData.map((pt, idx) => ({
      x: pointsData.length === 1 ? padL + plotW / 2 : padL + (idx / denom) * plotW,
      y: pt.avg !== null ? padT + plotH - ((pt.avg - 1) / 4) * plotH : null,
      ...pt,
    }));

    ctx.textAlign = 'center';
    coords.forEach((c) => {
      ctx.fillStyle = '#69657D';
      ctx.fillText(c.label, c.x, height - 10);
    });

    const validCoords = coords.filter((c): c is typeof c & { y: number } => c.y !== null);
    if (validCoords.length >= 2) {
      const grad = ctx.createLinearGradient(padL, 0, width - padR, 0);
      grad.addColorStop(0, '#60B5FF');
      grad.addColorStop(0.5, '#5CC9A7');
      grad.addColorStop(1, '#FF8FB1');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      validCoords.forEach((c, idx) => {
        if (idx === 0) ctx.moveTo(c.x, c.y);
        else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
    }

    coords.forEach((c) => {
      if (c.y !== null) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#60B5FF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (c.emoji) {
          ctx.font = '15px serif';
          ctx.fillText(c.emoji, c.x, c.y - 14);
        }
      }
    });

    if (validCoords.length === 0) {
      ctx.fillStyle = '#69657D';
      ctx.font = '12px Prompt, sans-serif';
      ctx.fillText(
        'ยังไม่มีบันทึกอารมณ์ในช่วงเวลานี้ ลองเช็กอินอารมณ์เพื่อดูกราฟนะ 🌤️',
        width / 2,
        padT + plotH / 2
      );
    }
  }, [chartPeriod, state.moodHistory]);

  useEffect(() => {
    drawMoodChart();
    const container = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => drawMoodChart());
      observer.observe(container);
    }
    window.addEventListener('resize', drawMoodChart);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', drawMoodChart);
    };
  }, [drawMoodChart]);

  const { completedCount } = get21DayStats(state.challenge21);
  const { completedWeeksCount } = getWeeklyQuestStats(state.challenge21);
  const engagement = computeEngagementSummary(state);
  const followUp =
    state.stressPre && state.stressPost
      ? evaluatePrePostFollowUp(state.stressPre, state.stressPost)
      : null;
  const displayHandle = state.student.loggedIn
    ? !isDefaultPlaceholderName(state.student.name)
      ? state.student.name
      : state.student.username
        ? state.student.username.split('@')[0]
        : DEFAULT_STUDENT_NAME
    : '';

  return (
    <section className="animate-view space-y-6 w-full min-w-0">
      {/* Top Praise & Export Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#E0F4FF] via-[#E2F8F0] to-[#FFE8F0] p-5 sm:p-6 shadow-soft border border-white flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-white shadow-sm flex items-center justify-center text-4xl shrink-0">
            🏆
          </div>
          <div className="text-center sm:text-left min-w-0">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <span className="text-xs font-display font-semibold text-sky-700 bg-white/80 px-3 py-0.5 rounded-full">
                MY WELLBEING PROGRESS
              </span>
              {state.student.loggedIn && (
                <span className="text-xs font-display font-bold text-sky-900 bg-white/95 border border-sky-200 px-3 py-0.5 rounded-full">
                  👤 {displayHandle}
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-ink mt-1">
              สุขภาพใจ Before &amp; After และความก้าวหน้า
            </h2>
            <p className="text-sm text-ink mt-1">
              ติดตามการเปลี่ยนแปลงความเครียดก่อน–หลัง สะสมเหรียญรางวัล และดูบันทึกประวัติอารมณ์ของคุณ
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0 justify-center">
          <button
            type="button"
            onClick={() => onCopySummary('all')}
            className="px-3.5 py-2 min-h-[40px] rounded-2xl bg-white hover:bg-sky-50 text-sky-800 border border-sky-200 font-display font-semibold text-xs transition"
          >
            📋 คัดลอกสรุปผลส่ง LINE
          </button>
          <button
            type="button"
            onClick={() => onNavigate('assessment')}
            className="px-3.5 py-2 min-h-[40px] rounded-2xl bg-pink-50 hover:bg-pink-100 text-pink-800 border border-pink-200 font-display font-semibold text-xs transition"
          >
            ⭐ เลือกวิธีผ่อนคลายที่ชอบ
          </button>
        </div>
      </div>

      {state.preferredMethod && (
        <div className="rounded-3xl bg-pink-50/75 border border-pink-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <span className="text-xs font-display font-bold text-pink-700">
              ⭐ วิธีการผ่อนคลายที่คุณชอบมากที่สุด
            </span>
            <p className="font-display font-bold text-sm sm:text-base text-ink">
              {state.preferredMethod}
            </p>
            {state.preferredMethodNote && (
              <p className="text-xs text-ink-muted">ความเห็นเพิ่มเติม: {state.preferredMethodNote}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('assessment')}
            className="shrink-0 px-3.5 py-2 min-h-[38px] rounded-xl bg-white hover:bg-pink-100 text-pink-800 border border-pink-200 font-display text-xs font-semibold transition"
          >
            ✏️ แก้ไขคำตอบ
          </button>
        </div>
      )}

      {/* 4 Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-card border border-sky-100 min-w-0">
          <p className="text-xs text-ink-muted font-display">เช็กอินอารมณ์ทั้งหมด</p>
          <p className="text-2xl sm:text-3xl font-display font-bold text-sky-600 mt-1">
            {state.moodHistory.length}{' '}
            <span className="text-sm font-normal text-ink-muted">ครั้ง</span>
          </p>
        </div>
        <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-card border border-amber-100 min-w-0">
          <p className="text-xs text-ink-muted font-display">ชาเลนจ์ 21 วัน • Mind Quest</p>
          <p className="text-2xl sm:text-3xl font-display font-bold text-amber-500 mt-1">
            {completedCount}{' '}
            <span className="text-sm font-normal text-ink-muted">/ 21 วัน</span>
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5 font-display">
            รายสัปดาห์: <strong className="text-emerald-700">{completedWeeksCount} / 3 สัปดาห์</strong>
          </p>
        </div>
        <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-card border border-pink-100 min-w-0">
          <p className="text-xs text-ink-muted font-display">คะแนนพลังใจสะสม</p>
          <p className="text-2xl sm:text-3xl font-display font-bold text-pink-500 mt-1">
            {state.points}{' '}
            <span className="text-sm font-normal text-ink-muted">แต้ม</span>
          </p>
        </div>
        <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-card border border-emerald-100 min-w-0">
          <p className="text-xs text-ink-muted font-display">กิจกรรมฮีลใจสำเร็จ</p>
          <p className="text-2xl sm:text-3xl font-display font-bold text-emerald-600 mt-1">
            {state.healingActivities}{' '}
            <span className="text-sm font-normal text-ink-muted">ครั้ง</span>
          </p>
        </div>
      </div>

      {/* A) Before & After Stress Comparison & History */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-soft border border-sky-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-lg text-ink">
              ⚖️ เปรียบเทียบความเครียดก่อน–หลังทำกิจกรรม (Pre-test vs Post-test)
            </h3>
            <p className="text-xs text-ink-muted">
              วัดผลการเปลี่ยนแปลงระดับความเครียด SPST-20 กรมสุขภาพจิต (0–100 คะแนน) พร้อมระบบติดตามผลและส่งต่อผู้เชี่ยวชาญอัตโนมัติ
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('assessment')}
            className="px-3.5 py-2 min-h-[40px] rounded-2xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-display text-xs font-semibold transition"
          >
            📝 ทำ Pre/Post ในหน้าประเมิน
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-pastelCream/70 border border-amber-100 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-bold text-ink">
                1️⃣ ก่อนเริ่มกิจกรรม (Pre-test)
              </span>
              {state.stressPre && (
                <span
                  className={`text-[11px] font-display font-semibold px-2.5 py-0.5 rounded-full border ${classifySpst20Level(state.stressPre.score, state.stressPre.safety).badgeClass}`}
                >
                  {classifySpst20Level(state.stressPre.score, state.stressPre.safety).shortLabel}
                </span>
              )}
            </div>
            {state.stressPre ? (
              <>
                <div className="flex items-end justify-between">
                  <p className="text-2xl font-display font-bold text-ink">
                    {state.stressPre.score}{' '}
                    <span className="text-xs font-normal text-ink-muted">/ {SPST20_MAX_SCORE} คะแนน</span>
                  </p>
                  <span className="text-[11px] text-ink-muted">{state.stressPre.dateText}</span>
                </div>
                <div className="w-full h-3 rounded-full bg-white border border-amber-100 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${Math.min(100, Math.round((state.stressPre.score / SPST20_MAX_SCORE) * 100))}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="text-xs text-ink-muted py-2">
                ยังไม่มีผล Pre-test — กดเข้ากิจกรรมหรือไปที่หน้า “Pre/Post ประเมิน” เพื่อคัดกรองก่อนเริ่มค่ะ
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-pastelMint/35 border border-emerald-100 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-bold text-ink">
                2️⃣ หลังทำกิจกรรม (Post-test)
              </span>
              {state.stressPost && (
                <span
                  className={`text-[11px] font-display font-semibold px-2.5 py-0.5 rounded-full border ${classifySpst20Level(state.stressPost.score, state.stressPost.safety).badgeClass}`}
                >
                  {classifySpst20Level(state.stressPost.score, state.stressPost.safety).shortLabel}
                </span>
              )}
            </div>
            {state.stressPost ? (
              <>
                <div className="flex items-end justify-between">
                  <p className="text-2xl font-display font-bold text-ink">
                    {state.stressPost.score}{' '}
                    <span className="text-xs font-normal text-ink-muted">/ {SPST20_MAX_SCORE} คะแนน</span>
                  </p>
                  <span className="text-[11px] text-ink-muted">{state.stressPost.dateText}</span>
                </div>
                <div className="w-full h-3 rounded-full bg-white border border-emerald-100 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      state.stressPost.tier === 'high'
                        ? 'bg-rose-500'
                        : state.stressPost.tier === 'moderate'
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.round((state.stressPost.score / SPST20_MAX_SCORE) * 100))}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="text-xs text-ink-muted py-2">
                ยังไม่มีผล Post-test — เมื่อเล่น Mind Quest ครบทั้ง 6 เกม ({state.mindQuest.completedGames.length}/6 เกม) แบบประเมิน Post-test จะเด้งขึ้นมาอัตโนมัติค่ะ
              </p>
            )}
          </div>
        </div>

        {followUp && (
          <div
            className={`rounded-2xl p-4 border-2 space-y-2 ${
              followUp.needsProfessionalSupport
                ? 'bg-rose-50/90 border-rose-300 text-rose-950'
                : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
            }`}
          >
            <p className="font-display font-bold text-sm">{followUp.headline}</p>
            <p className="text-xs leading-relaxed">{followUp.summary}</p>
            <p className="text-xs font-semibold pt-1">{followUp.nextStepTitle}</p>
            <p className="text-xs leading-relaxed">{followUp.nextStepDesc}</p>
            <div className="pt-1 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate(followUp.recommendedView)}
                className={`px-4 py-2 min-h-[40px] rounded-xl font-display font-semibold text-xs shadow-xs transition ${
                  followUp.needsProfessionalSupport
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {followUp.recommendedActionLabel}
              </button>
              {followUp.needsProfessionalSupport && (
                <a
                  href="tel:1323"
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-white text-rose-700 border border-rose-300 font-display font-semibold text-xs flex items-center"
                >
                  📞 โทรสายด่วน 1323
                </a>
              )}
            </div>
          </div>
        )}

        {state.stressHistory.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-display font-semibold text-ink-muted">
              📜 ประวัติการคัดกรอง Pre/Post ล่าสุด ({state.stressHistory.length} รายการ)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {state.stressHistory.slice(0, 6).map((item, idx) => (
                <div
                  key={`${item.phase}_${item.timestamp}_${idx}`}
                  className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-display font-bold text-ink">
                      {item.phase === 'pre' ? 'Pre-test' : 'Post-test'} • {item.score}/{SPST20_MAX_SCORE} คะแนน
                    </span>
                    <p className="text-[11px] text-ink-muted truncate">{item.dateText}</p>
                  </div>
                  <span
                    className={`text-[11px] font-display font-semibold px-2 py-0.5 rounded-full border shrink-0 ${classifySpst20Level(item.score, item.safety).badgeClass}`}
                  >
                    {classifySpst20Level(item.score, item.safety).shortLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* B) User Engagement & Milestones Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-card border border-amber-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg text-ink">
              🎖️ เหรียญรางวัลความมุ่งมั่น &amp; แรงจูงใจ (Engagement &amp; Rewards)
            </h3>
            <p className="text-xs text-ink-muted">
              สะสมความต่อเนื่องของการดูแลใจ เพื่อให้การป้องกันความเครียดเป็นนิสัยระยะยาว
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-display font-bold text-amber-800">
              🔥 ดูแลใจแล้ว {engagement.activeDaysCount} วัน
            </span>
            <span className="px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-xs font-display font-bold text-sky-800">
              🏅 ปลดล็อก {engagement.unlockedCount} / {engagement.badges.length} เหรียญ
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {engagement.badges.map((badge) => (
            <div
              key={badge.id}
              className={`rounded-2xl p-3.5 border flex items-start gap-3 transition ${
                badge.unlocked
                  ? 'bg-gradient-to-br from-amber-50/90 to-white border-amber-300 shadow-xs'
                  : 'bg-slate-50/70 border-slate-200 opacity-75'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center text-2xl shrink-0 ${
                  badge.unlocked ? 'bg-white shadow-xs' : 'bg-slate-100 grayscale'
                }`}
              >
                {badge.emoji}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="font-display font-bold text-xs text-ink">{badge.title}</p>
                  {badge.unlocked ? (
                    <span className="text-[10px] font-display font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full">
                      ปลดล็อกแล้ว
                    </span>
                  ) : (
                    <span className="text-[10px] font-display text-slate-500">ยังไม่ปลดล็อก</span>
                  )}
                </div>
                <p className="text-[11px] text-ink-muted mt-0.5 leading-relaxed">{badge.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Mood Trend Chart (Daily / Monthly / Yearly Switcher) */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-soft border border-sky-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg text-ink">
              {CHART_HEADINGS[chartPeriod]}
            </h3>
            <p className="text-xs text-ink-muted">
              ระดับความสดใสของหัวใจจากบันทึกการเช็กอินจริง (1–5)
            </p>
          </div>
          <div className="inline-flex bg-sky-50 p-1 rounded-2xl border border-sky-100">
            {(
              [
                { id: 'day', label: 'รายวัน' },
                { id: 'month', label: 'รายเดือน' },
                { id: 'year', label: 'รายปี' },
              ] as { id: ChartPeriod; label: string }[]
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setChartPeriod(btn.id)}
                className={
                  chartPeriod === btn.id
                    ? 'px-3.5 py-1.5 rounded-xl text-xs font-display font-semibold bg-white text-sky-700 shadow-xs transition'
                    : 'px-3.5 py-1.5 rounded-xl text-xs font-display font-semibold text-ink-muted transition'
                }
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
        <div ref={containerRef} className="w-full h-60 relative overflow-hidden">
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
      </div>

      {/* Full Mood History List */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-card border border-slate-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-lg text-ink">
            🗂️ บันทึกประวัติอารมณ์ทั้งหมด
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSeedDemoData}
              className="px-3.5 py-2 min-h-[40px] rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-display text-xs font-semibold transition"
            >
              ✨ เติมข้อมูลตัวอย่าง
            </button>
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="px-3.5 py-2 min-h-[40px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-display text-xs font-semibold transition"
            >
              🗑️ ล้างข้อมูลในบัญชีนี้
            </button>
          </div>
        </div>

        {showClearConfirm && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-rose-900 font-display">
              ยืนยันการลบประวัติอารมณ์ คะแนน และบันทึกทั้งหมดในบัญชีนี้ใช่ไหม?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowClearConfirm(false);
                  onConfirmClearAllData();
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-600 text-white font-display text-xs font-semibold"
              >
                ยืนยันลบข้อมูล
              </button>
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-1.5 rounded-xl bg-white text-ink border border-slate-200 font-display text-xs font-semibold"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        )}

        {state.moodHistory.length === 0 ? (
          <div className="rounded-2xl bg-pastelCream/70 p-4 text-center text-sm text-ink-muted">
            ยังไม่มีประวัติการเช็กอินอารมณ์ ลองบันทึกความรู้สึกแรกของวันหรือกด “เติมข้อมูลตัวอย่าง” ด้านบนดูนะ 🌤️
          </div>
        ) : (
          <div className="space-y-2.5">
            {state.moodHistory.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl bg-pastelCream/60 border border-amber-100/80 p-3.5 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="text-3xl leading-none mt-0.5 shrink-0">{m.emoji}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-sm text-ink">{m.label}</span>
                      <span className="text-xs text-ink-muted">
                        {formatThaiDateTime(m.timestamp)}
                      </span>
                    </div>
                    {m.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {m.tags.map((t) => (
                          <span
                            key={t}
                            className="text-[11px] bg-white px-2 py-0.5 rounded-full text-sky-700 border border-sky-100"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.note && (
                      <p className="text-xs sm:text-sm text-ink mt-1.5 break-words">“{m.note}”</p>
                    )}
                  </div>
                </div>
                <span className="text-xs font-display font-bold text-sky-700 bg-white px-2.5 py-1 rounded-full border border-sky-100 shrink-0">
                  ระดับ {m.score}/5
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
