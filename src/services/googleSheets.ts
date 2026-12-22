import type {
  BackofficeFeedbackRecord,
  BackofficeMoodLogRecord,
  BackofficeStressLogRecord,
  BackofficeUserRecord,
  FirebaseBackofficeSnapshot,
} from './firebase';
import type { AppState } from '../types/app';
import {
  formatThaiDateFromKey,
  formatThaiDateTime,
  get21DayStats,
  getUnlockedStage,
  isDefaultPlaceholderName,
  isUniversityEmail,
  normalizeWeeklyQuestWeeks,
} from '../utils/helpers';
import { classifySt20Level, classifyStressTier } from '../utils/stressSegmentation';

// Kept as lightweight no-ops so existing view callers stay compatible.
// Per requirement, backoffice analytics and Google Sheets strictly track
// logged-in email/Gmail accounts only (zero anonymous/guest visit stats).
export function trackPageVisit(_pagePath: string): void {
  // Intentionally disabled: guest/anonymous visits are excluded from analytics.
}

export function trackActivityEvent(_activityCategory: string, _activityName: string): void {
  // Intentionally disabled: logged-in activity is captured per account in appAccountAnalytics.
}

export function trackGameEvent(_gameKey: string, _gameName: string, _gameCategory: string): void {
  // Intentionally disabled: logged-in game progress is captured per account in appAccountAnalytics.
}

export type SheetCellValue = string | number;

export interface AnalyticsSheetTab {
  key: string;
  title: string;
  description: string;
  headers: string[];
  rows: SheetCellValue[][];
}

export interface AnalyticsSummaryMetrics {
  totalUsers: number;
  gmailUsers: number;
  gmailLinkedUsers: number;
  bcnUsers: number;
  otherEmailUsers: number;
  pdpaAcceptedCount: number;
  pdpaConsentRatePct: number;
  totalPreTests: number;
  totalPostTests: number;
  pairedPrePostCount: number;
  avgPreStress: number | null;
  avgPostStress: number | null;
  avgStressReduction: number | null;
  highRiskCount: number;
  avgA2Pre: number | null;
  avgA2Post: number | null;
  avgA3: number | null;
  avgResearch: number | null;
  totalMoodLogs: number;
  avgMoodBrightness: number | null;
  totalStressLogs: number;
  totalFeedbackLogs: number;
  totalUatFeedbacks: number;
  totalReferralRequests: number;
  totalHealingActivities: number;
  avgHeartPoints: number | null;
  mindQuestFullCompleteCount: number;
  certUnlockedCount: number;
  deviceBreakdown: { label: string; count: number }[];
  browserBreakdown: { label: string; count: number }[];
}

export interface MasterAnalyticsWorkbook {
  generatedAt: number;
  summary: AnalyticsSummaryMetrics;
  tabs: AnalyticsSheetTab[];
}

export const DEFAULT_SPREADSHEET_TITLE =
  'Mind Space - สถิติบัญชีผู้ใช้งานทั้งหมด (Live Firebase)';

export function normalizeBrandSpreadsheetTitle(rawTitle: string | undefined | null): string {
  const trimmed = String(rawTitle || '').trim();
  if (!trimmed) return '';
  return trimmed
    .replace(/Buddy\s*Heal\s*Jai(?:\s*\(\s*บัดดี้ฮีลใจ\s*\))?/gi, 'Mind Space')
    .replace(/บัดดี้ฮีลใจ/g, 'Mind Space')
    .replace(/Mind Space\s*\(\s*Mind Space\s*\)/gi, 'Mind Space')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const MIND_QUEST_GAME_NAMES: Record<number, string> = {
  1: 'เกม 1: จับสัญญาณความเครียด',
  2: 'เกม 2: พุทโธพิชิตความเครียด',
  3: 'เกม 3: เลือกทางรอด',
  4: 'เกม 4: เปิดหีบพลังใจ',
  5: 'เกม 5: คลายล็อกกล้ามเนื้อ',
  6: 'เกม 6: เติมพลังใจให้ตัวเอง',
};

function fmtTs(ts: number | undefined | null): string {
  if (!ts || ts <= 0) return '-';
  return formatThaiDateTime(ts);
}

function formatStressTierTh(tier: string): string {
  if (tier === 'high') return 'ระดับสูง / เครียดมาก (30–60)';
  if (tier === 'moderate') return 'เครียดสูงกว่าปกติเล็กน้อย–ปานกลาง (18–29)';
  if (tier === 'normal') return 'ปกติ / ต่ำกว่าเกณฑ์ปกติ (0–17)';
  return '-';
}

function formatSt20ScoreLevelTh(score: number, safety: number, fallbackTier: string): string {
  if (score < 0) return formatStressTierTh(fallbackTier);
  const lvl = classifySt20Level(score, safety);
  if (lvl.id === 'severe') return `ระดับสูง / ${lvl.shortLabel} (${lvl.scoreRangeText})`;
  return `${lvl.shortLabel} (${lvl.scoreRangeText})`;
}

function formatProviderTh(provider: string, email: string, linkedGmail?: string): string {
  const lower = email.toLowerCase();
  if (isUniversityEmail(lower)) {
    return linkedGmail ? 'บัญชี @bcn.ac.th (ผูก Gmail แล้ว)' : 'บัญชี @bcn.ac.th';
  }
  if (provider === 'google' || lower.endsWith('@gmail.com')) {
    return 'Gmail (Google)';
  }
  return provider === 'email' ? 'อีเมล' : provider || 'อีเมล';
}

function formatDiffText(pre: number, post: number): string {
  if (pre < 0 || post < 0) return 'ยังไม่ครบทั้ง Pre & Post';
  const diff = pre - post;
  if (diff > 0) return `ลดลง ${diff} คะแนน (ดีขึ้น)`;
  if (diff < 0) return `เพิ่มขึ้น ${Math.abs(diff)} คะแนน`;
  return 'คงที่ (0 คะแนน)';
}

function formatAnswersList(answers: number[] | undefined): string {
  if (!answers || answers.length === 0) return '-';
  return answers.map((val, idx) => `ข้อ${idx + 1}=${val}`).join(' | ');
}

function formatMindQuestGamesList(games: number[] | undefined): string {
  if (!games || games.length === 0) return 'ยังไม่ผ่านเกม';
  const uniqueSorted = Array.from(new Set(games))
    .filter((g) => g >= 1 && g <= 6)
    .sort((a, b) => a - b);
  if (uniqueSorted.length === 0) return 'ยังไม่ผ่านเกม';
  return uniqueSorted.map((g) => MIND_QUEST_GAME_NAMES[g] || `เกม ${g}`).join(', ');
}

function formatWeeklyQuests(weeks: number[] | undefined): string {
  if (!weeks || weeks.length === 0) return '-';
  const uniqueSorted = Array.from(new Set(weeks))
    .filter((w) => w >= 1 && w <= 3)
    .sort((a, b) => a - b);
  return uniqueSorted.length > 0 ? uniqueSorted.map((w) => `สัปดาห์ที่ ${w}`).join(', ') : '-';
}

function isValidLoggedInEmail(email: string | undefined | null): boolean {
  const e = String(email || '').trim().toLowerCase();
  return e.length >= 5 && e.includes('@') && !e.startsWith('guest');
}

function isGmailAddress(email: string | undefined | null): boolean {
  const e = String(email || '').trim().toLowerCase();
  return e.endsWith('@gmail.com') || e.endsWith('@googlemail.com');
}

function toLocalDateKey(ts: number): string {
  const dt = new Date(ts);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildMasterAnalyticsFromFirebase(
  snapshot: FirebaseBackofficeSnapshot
): MasterAnalyticsWorkbook {
  // Strictly include ONLY logged-in accounts with a valid email address (ZERO guest/anon data)
  const users: BackofficeUserRecord[] = snapshot.users.filter((u) => isValidLoggedInEmail(u.email));
  const moodLogs = snapshot.moodLogs.filter((m) => isValidLoggedInEmail(m.userEmail));
  const stressLogs = snapshot.stressLogs.filter((s) => isValidLoggedInEmail(s.userEmail));
  const feedbackLogs = snapshot.feedbacks.filter((f) => isValidLoggedInEmail(f.userEmail));

  let gmailUsers = 0;
  let gmailLinkedUsers = 0;
  let bcnUsers = 0;
  let otherEmailUsers = 0;
  let pdpaAcceptedCount = 0;
  let highRiskCount = 0;
  let totalHealingActivities = 0;
  let mindQuestFullCompleteCount = 0;
  let certUnlockedCount = 0;

  const heartPointsArr: number[] = [];
  const preScores: number[] = [];
  const postScores: number[] = [];
  const pairedReductions: number[] = [];
  const a2PreTotals: number[] = [];
  const a2PostTotals: number[] = [];
  const a3Totals: number[] = [];
  const researchTotals: number[] = [];

  const deviceMap = new Map<string, number>();
  const browserMap = new Map<string, number>();

  for (const u of users) {
    const emailLower = u.email.toLowerCase();
    const linkedLower = (u.linkedGmail || '').toLowerCase();

    if (isUniversityEmail(emailLower)) {
      bcnUsers += 1;
      if (isGmailAddress(linkedLower)) gmailLinkedUsers += 1;
    } else if (u.authProvider === 'google' || isGmailAddress(emailLower)) {
      gmailUsers += 1;
    } else {
      otherEmailUsers += 1;
      if (isGmailAddress(linkedLower)) gmailLinkedUsers += 1;
    }

    if (u.pdpaAccepted) pdpaAcceptedCount += 1;
    if (u.lastStressTier === 'high' || u.preStressTier === 'high' || u.postStressTier === 'high') {
      highRiskCount += 1;
    }

    totalHealingActivities += Math.max(0, Number(u.healingActivities || 0));
    heartPointsArr.push(Math.max(0, Number(u.points || 0)));

    const uniqueMqGames = new Set((u.mindQuestCompletedGames || []).filter((g) => g >= 1 && g <= 6));
    if (uniqueMqGames.size >= 6) mindQuestFullCompleteCount += 1;
    if (u.unlockedCert) certUnlockedCount += 1;

    if (u.preStressScore >= 0) preScores.push(u.preStressScore);
    if (u.postStressScore >= 0) postScores.push(u.postStressScore);
    if (u.preStressScore >= 0 && u.postStressScore >= 0) {
      pairedReductions.push(u.preStressScore - u.postStressScore);
    }

    if (u.a2PreTotal > 0) a2PreTotals.push(u.a2PreTotal);
    if (u.a2PostTotal > 0) a2PostTotals.push(u.a2PostTotal);
    if (u.a3Total > 0) a3Totals.push(u.a3Total);
    if (u.researchTotal > 0) researchTotals.push(u.researchTotal);

    const dev = u.deviceType || 'ไม่ระบุอุปกรณ์';
    deviceMap.set(dev, (deviceMap.get(dev) || 0) + 1);
    const br = u.browserType || 'ไม่ระบุเบราว์เซอร์';
    browserMap.set(br, (browserMap.get(br) || 0) + 1);
  }

  const avg = (arr: number[]): number | null =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)) : null;

  const moodScores = moodLogs.map((m) => m.score).filter((s) => s >= 1 && s <= 5);
  const avgMoodBrightness = avg(moodScores);
  const avgPreStress = avg(preScores);
  const avgPostStress = avg(postScores);
  const avgStressReduction = avg(pairedReductions);
  const avgA2Pre = avg(a2PreTotals);
  const avgA2Post = avg(a2PostTotals);
  const avgA3 = avg(a3Totals);
  const avgResearch = avg(researchTotals);
  const avgHeartPoints = avg(heartPointsArr);

  const totalUatFeedbacks = feedbackLogs.filter((f) => f.type === 'uat_feedback').length;
  const totalReferralRequests = feedbackLogs.filter((f) => f.type === 'referral').length;

  const pdpaConsentRatePct =
    users.length > 0 ? Number(((pdpaAcceptedCount / users.length) * 100).toFixed(1)) : 0;

  const deviceBreakdown = Array.from(deviceMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  const browserBreakdown = Array.from(browserMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  // Daily trend strictly for logged-in accounts (active users, Pre/Post tests, mood check-ins, feedbacks/referrals)
  const dailyMap = new Map<
    string,
    { activeUsers: Set<string>; preTests: number; postTests: number; moods: number; feedbacks: number }
  >();
  const ensureDay = (k: string) => {
    if (!dailyMap.has(k)) {
      dailyMap.set(k, {
        activeUsers: new Set<string>(),
        preTests: 0,
        postTests: 0,
        moods: 0,
        feedbacks: 0,
      });
    }
    return dailyMap.get(k)!;
  };

  for (const u of users) {
    const ts = u.lastActiveAt || u.updatedAtMs || u.createdAtMs;
    if (ts > 0) {
      ensureDay(toLocalDateKey(ts)).activeUsers.add(u.email.toLowerCase());
    }
  }
  for (const s of stressLogs) {
    if (!s.timestamp) continue;
    const d = ensureDay(toLocalDateKey(s.timestamp));
    d.activeUsers.add(s.userEmail.toLowerCase());
    if (s.phase === 'pre') d.preTests += 1;
    else d.postTests += 1;
  }
  for (const m of moodLogs) {
    if (!m.timestamp) continue;
    const d = ensureDay(toLocalDateKey(m.timestamp));
    d.activeUsers.add(m.userEmail.toLowerCase());
    d.moods += 1;
  }
  for (const f of feedbackLogs) {
    if (!f.timestamp) continue;
    const d = ensureDay(toLocalDateKey(f.timestamp));
    d.activeUsers.add(f.userEmail.toLowerCase());
    d.feedbacks += 1;
  }

  // 1. Overview Sheet (Logged-In Accounts ONLY)
  const overviewRows: SheetCellValue[][] = [
    ['หัวข้อสรุปภาพรวม Mind Space (เฉพาะบัญชีที่ล็อกอิน)', 'จำนวน / ค่าเฉลี่ย', 'รายละเอียดเพิ่มเติม', 'หมายเหตุ'],
    ['วัน-เวลาที่ดึงข้อมูลล่าสุดจาก Firebase', fmtTs(snapshot.fetchedAt), 'ข้อมูลสดจาก Firestore (ไม่รวม Guest ที่ไม่ล็อกอิน)', 'Live Cloud Sync'],
    ['จำนวนบัญชีผู้ใช้งานที่ล็อกอินทั้งหมด', `${users.length} บัญชี`, `Gmail โดยตรง: ${gmailUsers} | @bcn.ac.th: ${bcnUsers} (ผูก Gmail ${gmailLinkedUsers}) | อีเมลอื่น: ${otherEmailUsers}`, 'นับเฉพาะผู้ที่สมัคร/ล็อกอินด้วยอีเมล'],
    ['บัญชีที่ยินยอม PDPA & จริยธรรมการวิจัย', `${pdpaAcceptedCount} / ${users.length}`, `คิดเป็น ${pdpaConsentRatePct}%`, 'ยืนยันก่อนเข้าใช้งาน'],
    ['คะแนนความเครียด Pre-test (ST-20) เฉลี่ย', avgPreStress ?? '-', `จำนวนผู้ทำ Pre-test: ${preScores.length} บัญชี`, 'คะแนนเต็ม 60'],
    ['คะแนนความเครียด Post-test (ST-20) เฉลี่ย', avgPostStress ?? '-', `จำนวนผู้ทำ Post-test: ${postScores.length} บัญชี`, 'คะแนนเต็ม 60'],
    ['ผลต่างความเครียด (Pre - Post) เฉลี่ย', avgStressReduction !== null ? `${avgStressReduction > 0 ? 'ลดลง ' : ''}${avgStressReduction}` : '-', `คู่ที่มีทั้ง Pre & Post: ${pairedReductions.length} บัญชี`, 'ค่าบวก = ความเครียดลดลง'],
    ['จำนวนบัญชีที่มีความเครียดระดับสูง', `${highRiskCount} บัญชี`, 'รวม Pre, Post หรือสถานะล่าสุดที่อยู่ระดับสูง', 'กลุ่มเฝ้าระวัง / ส่งต่อดูแล'],
    ['แบบประเมินที่ 2 ก่อน → หลัง เฉลี่ย (/60)', `${avgA2Pre ?? '-'} → ${avgA2Post ?? '-'}`, `ทำก่อน ${a2PreTotals.length} บัญชี | ทำหลัง ${a2PostTotals.length} บัญชี`, 'ความรู้และทักษะการจัดการความเครียด'],
    ['แบบประเมินที่ 3 ประสบการณ์ใช้งาน เฉลี่ย (/40)', avgA3 ?? '-', `จำนวนผู้ทำ: ${a3Totals.length} บัญชี`, 'แบบประเมินประสบการณ์ใช้งาน'],
    ['แบบประเมินวิจัย 5 ข้อ เฉลี่ย (/25)', avgResearch ?? '-', `จำนวนผู้ทำ: ${researchTotals.length} บัญชี`, 'แบบสอบถามงานวิจัย'],
    ['บันทึกเช็กอินอารมณ์ทั้งหมด (Mood Logs)', `${moodLogs.length} ครั้ง`, `ระดับความสดใสเฉลี่ย: ${avgMoodBrightness ?? '-'} / 5.00`, 'เฉพาะบัญชีที่ล็อกอิน'],
    ['ประวัติทดสอบความเครียดรายครั้ง (Stress Logs)', `${stressLogs.length} ครั้ง`, 'Pre-test & Post-test สะสมรายครั้ง', 'เรียงตามเวลาล่าสุด'],
    ['พลังใจเฉลี่ย & กิจกรรมฮีลใจรวม', avgHeartPoints !== null ? `${avgHeartPoints} คะแนน` : '-', `รวมกิจกรรมฮีลใจ ${totalHealingActivities} ครั้ง`, 'Heart Points / Healing'],
    ['ความคืบหน้า Mind Quest & 21-Day Challenge', `ครบ 6 เกม: ${mindQuestFullCompleteCount} บัญชี`, `ปลดล็อกใบรับรอง 21 วัน: ${certUnlockedCount} บัญชี`, 'ภารกิจดูแลใจ'],
    ['รายงานประเมิน UAT & คำขอปรึกษา/ส่งต่อ', `${feedbackLogs.length} รายการ`, `UAT ${totalUatFeedbacks} รายการ | ขอปรึกษา/ส่งต่อ ${totalReferralRequests} รายการ`, 'ข้อมูลจากบัญชีที่ล็อกอิน'],
    ['', '', '', ''],
    ['สัดส่วนอุปกรณ์ของบัญชีที่ล็อกอิน', 'จำนวนบัญชี', 'สัดส่วน (%)', 'หมายเหตุ'],
    ...deviceBreakdown.map((d) => [
      d.label,
      `${d.count} บัญชี`,
      users.length ? `${((d.count / users.length) * 100).toFixed(1)}%` : '-',
      'อุปกรณ์ที่ล็อกอินล่าสุด',
    ]),
    ['', '', '', ''],
    ['สัดส่วนเบราว์เซอร์ของบัญชีที่ล็อกอิน', 'จำนวนบัญชี', 'สัดส่วน (%)', 'หมายเหตุ'],
    ...browserBreakdown.map((b) => [
      b.label,
      `${b.count} บัญชี`,
      users.length ? `${((b.count / users.length) * 100).toFixed(1)}%` : '-',
      'เบราว์เซอร์หลัก',
    ]),
    ['', '', '', ''],
    ['สถิติรายวันของบัญชีที่ล็อกอิน (14 วันล่าสุด)', 'บัญชีที่ใช้งาน (Active)', 'Pre-test / Post-test', 'เช็กอินอารมณ์ / UAT-ส่งต่อ'],
    ...Array.from(dailyMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 14)
      .map(([dateKey, d]) => [
        formatThaiDateFromKey(dateKey),
        `${d.activeUsers.size} บัญชี`,
        `Pre ${d.preTests} • Post ${d.postTests}`,
        `อารมณ์ ${d.moods} • UAT/ส่งต่อ ${d.feedbacks}`,
      ]),
  ];

  const tabOverview: AnalyticsSheetTab = {
    key: 'overview',
    title: 'ภาพรวม_Overview',
    description: 'สรุปสถิติภาพรวมทั้งหมดเฉพาะบัญชีที่ล็อกอินด้วยอีเมล/Gmail (ไม่รวม Guest) พร้อมอุปกรณ์และแนวโน้ม 14 วัน',
    headers: overviewRows[0] as string[],
    rows: overviewRows.slice(1),
  };

  // 2. Users Complete Profile Sheet (29 columns)
  const tabUsers: AnalyticsSheetTab = {
    key: 'users',
    title: 'รายชื่อบัญชี_Users',
    description: 'ข้อมูลครบทุกมิติของทุกบัญชีที่สมัครและล็อกอินด้วยอีเมล/Gmail (Username + Email, PDPA, พลังใจ, อารมณ์, ความเครียด, เควส, อุปกรณ์)',
    headers: USERS_SHEET_HEADERS,
    rows: users.map((u, idx) => buildUsersSheetRow(u, idx + 1)),
  };

  // 3. Complete Assessments Sheet (29 columns — includes every item-level answer array!)
  const tabAssessments: AnalyticsSheetTab = {
    key: 'assessments',
    title: 'ผลประเมินครบชุด_Assessments',
    description: 'คะแนนและคำตอบรายข้อครบทุกชุด (ST-20 Pre/Post 20 ข้อ, แบบประเมิน 2 ก่อน/หลัง 12 ข้อ, แบบประเมิน 3 8 ข้อ, วิจัย 5 ข้อ)',
    headers: ASSESSMENTS_SHEET_HEADERS,
    rows: users.map((u, idx) => buildAssessmentsSheetRow(u, idx + 1)),
  };

  // 4. Mood Check-in Logs (Logged-In Accounts Only)
  const tabMoods: AnalyticsSheetTab = {
    key: 'moods',
    title: 'เช็กอินอารมณ์_Moods',
    description: 'ประวัติการเช็กอินอารมณ์รายครั้ง อีโมจิ ระดับความสดใส (1-5) แท็กสถานการณ์ และบันทึกเพิ่มเติมของบัญชีที่ล็อกอิน',
    headers: MOODS_SHEET_HEADERS,
    rows: moodLogs.map((m, idx) => buildMoodsSheetRow(m, idx + 1)),
  };

  // 5. Chronological Stress Logs (Logged-In Accounts Only)
  const tabStressLogs: AnalyticsSheetTab = {
    key: 'stressLogs',
    title: 'ประวัติความเครียด_StressLogs',
    description: 'ประวัติการทำแบบประเมินความเครียด ST-20 กรมสุขภาพจิต รายครั้ง (Pre-test & Post-test) พร้อมคำตอบครบทั้ง 20 ข้อ',
    headers: STRESS_LOGS_SHEET_HEADERS,
    rows: stressLogs.map((s, idx) => buildStressLogsSheetRow(s, idx + 1)),
  };

  // 6. Mind Quest, Relaxation Games & 21-Day Challenge (Logged-In Accounts Only — replaces Guest Visits tab!)
  const tabQuest21Day: AnalyticsSheetTab = {
    key: 'quest21day',
    title: 'เควสและ21วัน_Quest21Day',
    description: 'รายละเอียดเกม Mind Quest 6 เกม, รอบฝึกหายใจพุท-โธ, แผนดูแลใจ, 21-Day Challenge, เควสรายสัปดาห์ และใบรับรองของบัญชีที่ล็อกอิน',
    headers: QUEST21_SHEET_HEADERS,
    rows: users.map((u, idx) => buildQuest21SheetRow(u, idx + 1)),
  };

  // 7. UAT & Referral Feedbacks (Logged-In Accounts Only)
  const tabFeedback: AnalyticsSheetTab = {
    key: 'feedback',
    title: 'ประเมินUATและส่งต่อ_Feedback',
    description: 'ผลประเมินการใช้งานจริง (UAT) และประวัติคำขอปรึกษา/ส่งต่อดูแลใจรายบุคคลของบัญชีที่ล็อกอิน',
    headers: FEEDBACK_SHEET_HEADERS,
    rows: feedbackLogs.map((f, idx) => buildFeedbackSheetRow(f, idx + 1)),
  };

  return {
    generatedAt: snapshot.fetchedAt,
    summary: {
      totalUsers: users.length,
      gmailUsers,
      gmailLinkedUsers,
      bcnUsers,
      otherEmailUsers,
      pdpaAcceptedCount,
      pdpaConsentRatePct,
      totalPreTests: preScores.length,
      totalPostTests: postScores.length,
      pairedPrePostCount: pairedReductions.length,
      avgPreStress,
      avgPostStress,
      avgStressReduction,
      highRiskCount,
      avgA2Pre,
      avgA2Post,
      avgA3,
      avgResearch,
      totalMoodLogs: moodLogs.length,
      avgMoodBrightness,
      totalStressLogs: stressLogs.length,
      totalFeedbackLogs: feedbackLogs.length,
      totalUatFeedbacks,
      totalReferralRequests,
      totalHealingActivities,
      avgHeartPoints,
      mindQuestFullCompleteCount,
      certUnlockedCount,
      deviceBreakdown,
      browserBreakdown,
    },
    tabs: [
      tabOverview,
      tabUsers,
      tabAssessments,
      tabMoods,
      tabStressLogs,
      tabQuest21Day,
      tabFeedback,
    ],
  };
}

// ==========================================
// GOOGLE SHEETS REST API v4 INTEGRATION
// ==========================================

export function parseSpreadsheetIdFromInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(
    /(?:\/spreadsheets(?:\/u\/\d+)?\/d\/|\/file\/d\/|[?&]id=)([a-zA-Z0-9_-]{15,120})/
  );
  if (urlMatch && urlMatch[1]) return urlMatch[1];
  const compact = trimmed.replace(/\s+/g, '');
  if (/^[a-zA-Z0-9_-]{15,120}$/.test(compact)) return compact;
  return '';
}

function sanitizeSheetCell(val: SheetCellValue): SheetCellValue {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  const s = String(val ?? '');
  if (!s || s === '-') return s;
  // Prevent accidental Google Sheets formula execution when user notes/text begin with =, +, @, or non-numeric -
  const first = s[0];
  if (first === '=' || first === '+' || first === '@') {
    return `'${s}`;
  }
  if (first === '-' && !/^-?\d+(\.\d+)?$/.test(s)) {
    return `'${s}`;
  }
  return s;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 25_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('การเชื่อมต่อ Google Sheets ใช้เวลานานเกินไป กรุณาลองกดอัปเดตอีกครั้งค่ะ');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function googleSheetsFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetchWithTimeout(
    url,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    },
    25_000
  );
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const apiErr =
      typeof parsed === 'object' &&
      parsed !== null &&
      'error' in parsed &&
      typeof (parsed as { error?: { message?: string; status?: string } }).error?.message === 'string'
        ? (parsed as { error: { message: string } }).error.message
        : `HTTP ${res.status}`;
    if (res.status === 401) {
      throw new Error(`TOKEN_EXPIRED_OR_DENIED:${apiErr}`);
    }
    if (res.status === 403) {
      if (apiErr.toLowerCase().includes('insufficient') || apiErr.toLowerCase().includes('scope')) {
        throw new Error(`TOKEN_EXPIRED_OR_DENIED:${apiErr}`);
      }
      throw new Error(
        `บัญชี Google นี้ไม่มีสิทธิ์แก้ไขไฟล์ Google Sheets ดังกล่าว (กรุณาแชร์ไฟล์ให้สิทธิ์ Editor กับอีเมลแอดมินนี้ หรือกดสร้างไฟล์ใหม่) • รายละเอียด: ${apiErr}`
      );
    }
    if (res.status === 404) {
      throw new Error(
        `ไม่พบไฟล์ Google Sheets ที่ระบุ (อาจถูกลบหรือไม่ได้แชร์ให้บัญชีนี้) กรุณาตรวจสอบลิงก์หรือกดสร้างไฟล์ใหม่ • รายละเอียด: ${apiErr}`
      );
    }
    throw new Error(`Google Sheets API Error: ${apiErr}`);
  }
  return parsed as T;
}

interface SheetFormatMeta {
  sheetId: number;
  title: string;
  tab: AnalyticsSheetTab;
  gridRowCount: number;
  gridColCount: number;
}

const SHEET_FONT = 'Sarabun';

const THIN_BORDER = {
  style: 'SOLID',
  width: 1,
  color: { red: 0.85, green: 0.89, blue: 0.93 },
};

const SECTION_BOTTOM_BORDER = {
  style: 'SOLID',
  width: 1,
  color: { red: 0.58, green: 0.72, blue: 0.84 },
};

const NO_BORDER = {
  style: 'NONE',
};

function computeColumnWidthPx(tab: AnalyticsSheetTab, colIdx: number): number {
  if (tab.key === 'overview') {
    const fixed = [345, 225, 430, 260];
    return fixed[colIdx] ?? 220;
  }

  const header = String(tab.headers[colIdx] || '');
  if (header === 'ลำดับ') return 64;
  if (header.includes('อีโมจิ')) return 78;
  if (header.includes('คำตอบ')) return 310;
  if (header.includes('ข้อเสนอแนะ') || header.includes('บันทึกเพิ่มเติม') || header.includes('รายชื่อเกม') || header.includes('รายการวันที่') || header.includes('สิ่งที่ภูมิใจ')) {
    return 275;
  }
  if (header.includes('อีเมล') || header.includes('Gmail') || header.includes('รหัสบัญชี')) return 235;
  if (header.includes('ชื่อผู้ใช้งาน') || header.includes('วัน-เวลา') || header.includes('วันที่')) return 195;
  if (header.includes('ระดับความเครียด') || header.includes('การแปลผล') || header.includes('วิธีผ่อนคลาย') || header.includes('ประเภทบัญชี') || header.includes('บทบาท')) {
    return 195;
  }
  if (header.includes('คะแนน') || header.includes('จำนวน') || header.includes('ความสดใส') || header.includes('ผลต่าง') || header.includes('รอบ') || header.includes('ด่าน') || header.includes('Pre') || header.includes('Post')) {
    return 140;
  }

  // Fallback length-based width with comfortable Thai glyph padding
  let maxLen = header.length;
  for (let i = 0; i < Math.min(tab.rows.length, 40); i++) {
    const cellLen = String(tab.rows[i]?.[colIdx] ?? '').length;
    if (cellLen > maxLen) maxLen = cellLen;
  }
  return Math.max(120, Math.min(300, Math.round(maxLen * 8.2 + 34)));
}

function isCenteredDataColumn(tab: AnalyticsSheetTab, colIdx: number): boolean {
  if (tab.key === 'overview') return colIdx === 1;
  const h = String(tab.headers[colIdx] || '');
  if (
    h === 'ลำดับ' ||
    h.includes('อีโมจิ') ||
    h.includes('สถานะ') ||
    h.includes('คะแนน') ||
    h.includes('จำนวน') ||
    h.includes('ความสดใส') ||
    h.includes('ผลต่าง') ||
    h.includes('Pre-test') ||
    h.includes('Post-test') ||
    h.includes('คัดกรอง') ||
    h.includes('กิจกรรมฮีลใจ') ||
    h.includes('ไดอารี่') ||
    h.includes('ข้อความเสริมพลังใจ') ||
    h.includes('Mind Quest') ||
    h.includes('21-Day') ||
    h.includes('ด่าน') ||
    h.includes('รอบฝึก') ||
    h.includes('ใบรับรอง') ||
    h.includes('รวม/') ||
    h.includes('เฉลี่ย') ||
    h.includes('ระยะการทดสอบ')
  ) {
    return !h.includes('รายชื่อเกม') && !h.includes('รายการวันที่');
  }
  return false;
}

function buildFormattingRequests(sheetMetaList: SheetFormatMeta[]): unknown[] {
  const requests: unknown[] = [];

  for (const meta of sheetMetaList) {
    const { sheetId, tab } = meta;
    const colCount = Math.max(1, tab.headers.length);
    const dataRowCount = Math.max(1, tab.rows.length);
    const totalRows = 1 + dataRowCount;
    const safeGridRows = Math.max(totalRows, meta.gridRowCount || Math.max(80, totalRows + 15));
    const safeGridCols = Math.max(colCount, meta.gridColCount || Math.max(36, colCount + 4));
    const clearRows = Math.min(safeGridRows, Math.max(totalRows + 20, 80), 400);
    const clearCols = Math.min(safeGridCols, Math.max(colCount + 4, 26), 40);

    // 1) Reset stale styling across sheet so updated sheets never keep stray borders or old fills
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: clearRows,
          startColumnIndex: 0,
          endColumnIndex: clearCols,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 1, green: 1, blue: 1 },
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            padding: { top: 4, bottom: 4, left: 8, right: 8 },
            textFormat: {
              fontFamily: SHEET_FONT,
              fontSize: 10,
              bold: false,
              foregroundColor: { red: 0.12, green: 0.16, blue: 0.23 },
            },
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,wrapStrategy,padding,textFormat)',
      },
    });
    requests.push({
      updateBorders: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: clearRows,
          startColumnIndex: 0,
          endColumnIndex: clearCols,
        },
        top: NO_BORDER,
        bottom: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
        innerHorizontal: NO_BORDER,
        innerVertical: NO_BORDER,
      },
    });

    // 2) Main Table Header Row (Row 1)
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.08, green: 0.35, blue: 0.55 },
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            padding: { top: 6, bottom: 6, left: 8, right: 8 },
            textFormat: {
              fontFamily: SHEET_FONT,
              foregroundColor: { red: 1, green: 1, blue: 1 },
              fontSize: 11,
              bold: true,
            },
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy,padding)',
      },
    });

    // Header row height
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: 40 },
        fields: 'pixelSize',
      },
    });

    // 3) Freeze top header row (and first 3 identifier columns on wide multi-column tabs)
    const frozenColCount =
      tab.key === 'users' || tab.key === 'assessments' || tab.key === 'quest21day' ? 3 : 0;
    requests.push({
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: {
            frozenRowCount: 1,
            frozenColumnCount: frozenColCount,
          },
        },
        fields: 'gridProperties.frozenRowCount,gridProperties.frozenColumnCount',
      },
    });

    // 4) Special Executive Section Formatting for Overview Tab vs Standard Data Table Tabs
    if (tab.key === 'overview') {
      const sectionTitles = new Set([
        'สัดส่วนอุปกรณ์ของบัญชีที่ล็อกอิน',
        'สัดส่วนเบราว์เซอร์ของบัญชีที่ล็อกอิน',
        'สถิติรายวันของบัญชีที่ล็อกอิน (14 วันล่าสุด)',
      ]);

      // Track contiguous table blocks (separated by blank spacer rows) for clean block borders
      const rowKinds: ('data' | 'spacer' | 'section')[] = tab.rows.map((r) => {
        const first = String(r[0] ?? '').trim();
        const second = String(r[1] ?? '').trim();
        if (!first && !second) return 'spacer';
        if (sectionTitles.has(first)) return 'section';
        return 'data';
      });

      // Default comfortable row height for all Overview rows
      requests.push({
        updateDimensionProperties: {
          range: {
            sheetId,
            dimension: 'ROWS',
            startIndex: 1,
            endIndex: totalRows,
          },
          properties: { pixelSize: 30 },
          fields: 'pixelSize',
        },
      });

      // Column-level alignment for Overview data rows:
      // Col A: Left bold label | Col B: Center emphasized value | Col C: Left details | Col D: Left muted note
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 1,
            endRowIndex: totalRows,
            startColumnIndex: 0,
            endColumnIndex: 1,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'LEFT',
              textFormat: {
                fontFamily: SHEET_FONT,
                fontSize: 10,
                bold: true,
                foregroundColor: { red: 0.1, green: 0.16, blue: 0.25 },
              },
            },
          },
          fields: 'userEnteredFormat(horizontalAlignment,textFormat)',
        },
      });
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 1,
            endRowIndex: totalRows,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'CENTER',
              textFormat: {
                fontFamily: SHEET_FONT,
                fontSize: 10,
                bold: true,
                foregroundColor: { red: 0.07, green: 0.32, blue: 0.52 },
              },
            },
          },
          fields: 'userEnteredFormat(horizontalAlignment,textFormat)',
        },
      });
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 1,
            endRowIndex: totalRows,
            startColumnIndex: 3,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'LEFT',
              textFormat: {
                fontFamily: SHEET_FONT,
                fontSize: 10,
                bold: false,
                foregroundColor: { red: 0.34, green: 0.41, blue: 0.5 },
              },
            },
          },
          fields: 'userEnteredFormat(horizontalAlignment,textFormat)',
        },
      });

      // Track current section to center percentage column C in Device & Browser blocks
      let currentSection = 'main';
      let zebraCounter = 0;
      let blockStart = 0; // Row 0 (header) starts first block

      for (let i = 0; i < rowKinds.length; i++) {
        const sheetRowIdx = i + 1;
        const kind = rowKinds[i];

        if (kind === 'spacer') {
          // Close previous table block border cleanly
          if (sheetRowIdx > blockStart) {
            requests.push({
              updateBorders: {
                range: {
                  sheetId,
                  startRowIndex: blockStart,
                  endRowIndex: sheetRowIdx,
                  startColumnIndex: 0,
                  endColumnIndex: colCount,
                },
                top: THIN_BORDER,
                bottom: THIN_BORDER,
                left: THIN_BORDER,
                right: THIN_BORDER,
                innerHorizontal: THIN_BORDER,
                innerVertical: THIN_BORDER,
              },
            });
          }
          // Compact blank spacer row
          requests.push({
            updateDimensionProperties: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: sheetRowIdx,
                endIndex: sheetRowIdx + 1,
              },
              properties: { pixelSize: 16 },
              fields: 'pixelSize',
            },
          });
          blockStart = sheetRowIdx + 1;
          zebraCounter = 0;
          continue;
        }

        if (kind === 'section') {
          const label = String(tab.rows[i]?.[0] ?? '').trim();
          currentSection =
            label.includes('อุปกรณ์') || label.includes('เบราว์เซอร์') ? 'breakdown' : 'daily';
          zebraCounter = 0;

          requests.push({
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: sheetRowIdx,
                endRowIndex: sheetRowIdx + 1,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.87, green: 0.93, blue: 0.98 },
                  horizontalAlignment: 'CENTER',
                  verticalAlignment: 'MIDDLE',
                  textFormat: {
                    fontFamily: SHEET_FONT,
                    fontSize: 10,
                    bold: true,
                    foregroundColor: { red: 0.06, green: 0.25, blue: 0.42 },
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
            },
          });
          // Keep first column of section header left-aligned so it reads cleanly
          requests.push({
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: sheetRowIdx,
                endRowIndex: sheetRowIdx + 1,
                startColumnIndex: 0,
                endColumnIndex: 1,
              },
              cell: {
                userEnteredFormat: { horizontalAlignment: 'LEFT' },
              },
              fields: 'userEnteredFormat.horizontalAlignment',
            },
          });
          requests.push({
            updateDimensionProperties: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: sheetRowIdx,
                endIndex: sheetRowIdx + 1,
              },
              properties: { pixelSize: 34 },
              fields: 'pixelSize',
            },
          });
          requests.push({
            updateBorders: {
              range: {
                sheetId,
                startRowIndex: sheetRowIdx,
                endRowIndex: sheetRowIdx + 1,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              bottom: SECTION_BOTTOM_BORDER,
            },
          });
          continue;
        }

        // Data row styling (gentle zebra striping + consistent alignment)
        if (zebraCounter % 2 === 1) {
          requests.push({
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: sheetRowIdx,
                endRowIndex: sheetRowIdx + 1,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.97, green: 0.98, blue: 0.99 },
                },
              },
              fields: 'userEnteredFormat.backgroundColor',
            },
          });
        }
        if (currentSection === 'breakdown') {
          // Center percentage values in Col C
          requests.push({
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: sheetRowIdx,
                endRowIndex: sheetRowIdx + 1,
                startColumnIndex: 2,
                endColumnIndex: 3,
              },
              cell: {
                userEnteredFormat: {
                  horizontalAlignment: 'CENTER',
                  textFormat: {
                    fontFamily: SHEET_FONT,
                    fontSize: 10,
                    bold: true,
                    foregroundColor: { red: 0.08, green: 0.45, blue: 0.35 },
                  },
                },
              },
              fields: 'userEnteredFormat(horizontalAlignment,textFormat)',
            },
          });
        } else if (currentSection === 'daily') {
          // Center Col C & Col D in 14-day daily trend for tidy readability
          requests.push({
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: sheetRowIdx,
                endRowIndex: sheetRowIdx + 1,
                startColumnIndex: 2,
                endColumnIndex: 4,
              },
              cell: {
                userEnteredFormat: {
                  horizontalAlignment: 'CENTER',
                  textFormat: {
                    fontFamily: SHEET_FONT,
                    fontSize: 10,
                    bold: false,
                    foregroundColor: { red: 0.15, green: 0.21, blue: 0.3 },
                  },
                },
              },
              fields: 'userEnteredFormat(horizontalAlignment,textFormat)',
            },
          });
        }
        zebraCounter += 1;
      }

      // Close final table block border
      if (totalRows > blockStart) {
        requests.push({
          updateBorders: {
            range: {
              sheetId,
              startRowIndex: blockStart,
              endRowIndex: totalRows,
              startColumnIndex: 0,
              endColumnIndex: colCount,
            },
            top: THIN_BORDER,
            bottom: THIN_BORDER,
            left: THIN_BORDER,
            right: THIN_BORDER,
            innerHorizontal: THIN_BORDER,
            innerVertical: THIN_BORDER,
          },
        });
      }
    } else {
      // Standard Multi-Column Data Table Tabs
      requests.push({
        updateDimensionProperties: {
          range: {
            sheetId,
            dimension: 'ROWS',
            startIndex: 1,
            endIndex: totalRows,
          },
          properties: { pixelSize: 30 },
          fields: 'pixelSize',
        },
      });

      // Zebra striping on alternating data rows (capped for API batch speed)
      for (let r = 1; r < Math.min(totalRows, 250); r++) {
        if (r % 2 === 0) {
          requests.push({
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: r,
                endRowIndex: r + 1,
                startColumnIndex: 0,
                endColumnIndex: colCount,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.97, green: 0.98, blue: 0.99 },
                },
              },
              fields: 'userEnteredFormat.backgroundColor',
            },
          });
        }
      }

      // Align numeric / badge / index columns centered
      for (let c = 0; c < colCount; c++) {
        if (isCenteredDataColumn(tab, c)) {
          requests.push({
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: 1,
                endRowIndex: totalRows,
                startColumnIndex: c,
                endColumnIndex: c + 1,
              },
              cell: {
                userEnteredFormat: {
                  horizontalAlignment: 'CENTER',
                },
              },
              fields: 'userEnteredFormat.horizontalAlignment',
            },
          });
        }
      }

      // Clean thin borders around entire populated table
      requests.push({
        updateBorders: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: totalRows,
            startColumnIndex: 0,
            endColumnIndex: colCount,
          },
          top: THIN_BORDER,
          bottom: THIN_BORDER,
          left: THIN_BORDER,
          right: THIN_BORDER,
          innerHorizontal: THIN_BORDER,
          innerVertical: THIN_BORDER,
        },
      });
    }

    // 5) Explicit comfortable column widths so Thai text never clips or overlaps
    for (let c = 0; c < colCount; c++) {
      requests.push({
        updateDimensionProperties: {
          range: {
            sheetId,
            dimension: 'COLUMNS',
            startIndex: c,
            endIndex: c + 1,
          },
          properties: {
            pixelSize: computeColumnWidthPx(tab, c),
          },
          fields: 'pixelSize',
        },
      });
    }
  }

  return requests;
}

function formatValuesForTab(tab: AnalyticsSheetTab): SheetCellValue[][] {
  const safeHeaders = tab.headers.map(sanitizeSheetCell);
  if (tab.rows.length === 0) {
    return [safeHeaders, ['ยังไม่มีข้อมูลบัญชีที่ล็อกอินในหมวดหมู่นี้']];
  }
  return [safeHeaders, ...tab.rows.map((row) => row.map(sanitizeSheetCell))];
}

export async function createMasterAnalyticsSpreadsheet(
  accessToken: string,
  title: string,
  workbook: MasterAnalyticsWorkbook
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const cleanTitle =
    normalizeBrandSpreadsheetTitle(title) ||
    `Mind Space - สถิติบัญชีผู้ใช้งาน (${formatThaiDateTime(Date.now())})`;

  const createPayload = {
    properties: {
      title: cleanTitle,
      locale: 'th_TH',
    },
    sheets: workbook.tabs.map((tab, index) => ({
      properties: {
        sheetId: index + 1,
        title: tab.title,
        index,
        gridProperties: {
          frozenRowCount: 1,
          rowCount: Math.max(80, tab.rows.length + 30),
          columnCount: Math.max(36, tab.headers.length + 6),
        },
      },
    })),
  };

  const created = await googleSheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify(createPayload),
  });

  const spreadsheetId = created.spreadsheetId;
  const spreadsheetUrl =
    created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  const valueData = workbook.tabs.map((tab) => ({
    range: `'${tab.title}'!A1`,
    majorDimension: 'ROWS',
    values: formatValuesForTab(tab),
  }));

  await googleSheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueData,
      }),
    }
  );

  const sheetMetaList: SheetFormatMeta[] = (created.sheets || [])
    .map((s) => {
      const sheetId = s.properties?.sheetId;
      const sheetTitle = s.properties?.title || '';
      const tab = workbook.tabs.find((t) => t.title === sheetTitle);
      if (sheetId === undefined || !tab) return null;
      return {
        sheetId,
        title: sheetTitle,
        tab,
        gridRowCount: Math.max(80, tab.rows.length + 30),
        gridColCount: Math.max(36, tab.headers.length + 6),
      };
    })
    .filter((m): m is SheetFormatMeta => m !== null);

  if (sheetMetaList.length > 0) {
    await googleSheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: buildFormattingRequests(sheetMetaList),
        }),
      }
    ).catch((err) => console.warn('Optional sheet formatting warning:', err));
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title: created.properties?.title || cleanTitle,
  };
}

export async function updateExistingAnalyticsSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  workbook: MasterAnalyticsWorkbook,
  desiredTitle?: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; updatedCells: number; title: string }> {
  const meta = await googleSheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))`,
    accessToken,
    { method: 'GET' }
  );

  const currentTitle = (meta.properties?.title || '').trim();
  const targetTitle =
    normalizeBrandSpreadsheetTitle(desiredTitle) ||
    normalizeBrandSpreadsheetTitle(currentTitle) ||
    DEFAULT_SPREADSHEET_TITLE;

  const existingByTitle = new Map<
    string,
    { sheetId: number; rowCount: number; columnCount: number }
  >();
  (meta.sheets || []).forEach((s) => {
    const title = s.properties?.title || '';
    const sheetId = s.properties?.sheetId;
    if (title && sheetId !== undefined) {
      existingByTitle.set(title, {
        sheetId,
        rowCount: Number(s.properties?.gridProperties?.rowCount || 26),
        columnCount: Number(s.properties?.gridProperties?.columnCount || 26),
      });
    }
  });

  const structuralRequests: unknown[] = [];

  for (const tab of workbook.tabs) {
    const neededRows = Math.max(80, tab.rows.length + 30);
    const neededCols = Math.max(36, tab.headers.length + 6);
    const existing = existingByTitle.get(tab.title);
    if (!existing) {
      structuralRequests.push({
        addSheet: {
          properties: {
            title: tab.title,
            gridProperties: {
              frozenRowCount: 1,
              rowCount: neededRows,
              columnCount: neededCols,
            },
          },
        },
      });
    } else if (existing.columnCount < neededCols || existing.rowCount < neededRows) {
      structuralRequests.push({
        updateSheetProperties: {
          properties: {
            sheetId: existing.sheetId,
            gridProperties: {
              rowCount: Math.max(existing.rowCount, neededRows),
              columnCount: Math.max(existing.columnCount, neededCols),
            },
          },
          fields: 'gridProperties.rowCount,gridProperties.columnCount',
        },
      });
    }
  }

  if (structuralRequests.length > 0) {
    const structRes = await googleSheetsFetch<{
      replies?: { addSheet?: { properties?: { sheetId?: number; title?: string } } }[];
    }>(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ requests: structuralRequests }),
    });
    (structRes.replies || []).forEach((r) => {
      if (r.addSheet?.properties) {
        meta.sheets = [...(meta.sheets || []), { properties: r.addSheet.properties }];
      }
    });
  }

  // Optional file rename is isolated so restricted rename permissions never block writing latest data
  let finalTitle = currentTitle || targetTitle;
  if (targetTitle && targetTitle !== currentTitle) {
    try {
      await googleSheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [
              {
                updateSpreadsheetProperties: {
                  properties: { title: targetTitle },
                  fields: 'title',
                },
              },
            ],
          }),
        }
      );
      finalTitle = targetTitle;
    } catch (renameErr) {
      console.warn('Optional sheet rename warning:', renameErr);
    }
  }

  // Clear entire sheet by tab title (official Sheets API v4 syntax, never exceeds grid column limits)
  await googleSheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: workbook.tabs.map((tab) => `'${tab.title}'`),
      }),
    }
  ).catch((err) => console.warn('Optional batchClear warning:', err));

  const batchRes = await googleSheetsFetch<{
    totalUpdatedCells?: number;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: workbook.tabs.map((tab) => ({
          range: `'${tab.title}'!A1`,
          majorDimension: 'ROWS',
          values: formatValuesForTab(tab),
        })),
      }),
    }
  );

  const sheetMetaList: SheetFormatMeta[] = (meta.sheets || [])
    .map((s) => {
      const sheetId = s.properties?.sheetId;
      const title = s.properties?.title || '';
      const tab = workbook.tabs.find((t) => t.title === title);
      if (sheetId === undefined || !tab) return null;
      return {
        sheetId,
        title,
        tab,
        gridRowCount: Math.max(
          Number(s.properties?.gridProperties?.rowCount || 80),
          tab.rows.length + 30
        ),
        gridColCount: Math.max(
          Number(s.properties?.gridProperties?.columnCount || 36),
          tab.headers.length + 6
        ),
      };
    })
    .filter((m): m is SheetFormatMeta => m !== null);

  if (sheetMetaList.length > 0) {
    await googleSheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: buildFormattingRequests(sheetMetaList),
        }),
      }
    ).catch((err) => console.warn('Optional sheet formatting warning:', err));
  }

  const canonicalUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  return {
    spreadsheetId,
    spreadsheetUrl: canonicalUrl,
    updatedCells: batchRes.totalUpdatedCells || 0,
    title: normalizeBrandSpreadsheetTitle(finalTitle) || DEFAULT_SPREADSHEET_TITLE,
  };
}

function escapeCsvCell(val: SheetCellValue): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadWorkbookTabAsCsv(tab: AnalyticsSheetTab, prefix = 'mind_space'): void {
  const lines = [
    tab.headers.map(escapeCsvCell).join(','),
    ...tab.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${prefix}_${tab.key}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function formatTabAsTsv(tab: AnalyticsSheetTab): string {
  const sanitize = (v: SheetCellValue) => String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  return [
    tab.headers.map(sanitize).join('\t'),
    ...tab.rows.map((r) => r.map(sanitize).join('\t')),
  ].join('\n');
}

const USERS_SHEET_HEADERS = [
  'ลำดับ',
  'ชื่อผู้ใช้งาน (Username)',
  'อีเมลที่ล็อกอิน (Email / Gmail)',
  'Gmail ที่ผูกซิงค์ (Linked Gmail)',
  'ประเภทบัญชี',
  'สถานะ PDPA',
  'วัน-เวลายินยอม PDPA',
  'อุปกรณ์ที่ใช้',
  'เบราว์เซอร์ / ระบบปฏิบัติการ',
  'คะแนนพลังใจ (Heart Points)',
  'กิจกรรมฮีลใจ (ครั้ง)',
  'จำนวนไดอารี่ใจ',
  'ข้อความเสริมพลังใจที่ชอบ',
  'อารมณ์ล่าสุด',
  'ความสดใสล่าสุด (1-5)',
  'ความสดใสเฉลี่ย (1-5)',
  'จำนวนเช็กอินอารมณ์',
  'ระดับความเครียดล่าสุด (ST-20)',
  'Pre-test ST-20 (/60)',
  'Post-test ST-20 (/60)',
  'ผลต่างความเครียด (Pre - Post)',
  'Mind Quest (เกม/ด่าน)',
  '21-Day Challenge (วัน)',
  'ใบรับรอง 21 วัน',
  'วิธีผ่อนคลายที่ชอบ',
  'โน้ตวิธีผ่อนคลาย',
  'วันที่สมัคร/สร้างบัญชี',
  'ใช้งานล่าสุด',
  'รหัสบัญชี (UID)',
];

const ASSESSMENTS_SHEET_HEADERS = [
  'ลำดับ',
  'ชื่อผู้ใช้งาน (Username)',
  'อีเมล (Email / Gmail)',
  'ประเภทบัญชี',
  'วัน-เวลา Pre ST-20',
  'คะแนน Pre (/60)',
  'คัดกรองความปลอดภัย Pre (0-2)',
  'ระดับความเครียด Pre (ST-20)',
  'คำตอบ Pre ST-20 (20 ข้อ)',
  'วัน-เวลา Post ST-20',
  'คะแนน Post (/60)',
  'คัดกรองความปลอดภัย Post (0-2)',
  'ระดับความเครียด Post (ST-20)',
  'คำตอบ Post ST-20 (20 ข้อ)',
  'ผลต่างความเครียด (Pre - Post)',
  'การแปลผล ST-20',
  'แบบประเมิน 2 ก่อน (รวม/60)',
  'แบบประเมิน 2 ก่อน (เฉลี่ย)',
  'คำตอบแบบประเมิน 2 ก่อน (12 ข้อ)',
  'แบบประเมิน 2 หลัง (รวม/60)',
  'แบบประเมิน 2 หลัง (เฉลี่ย)',
  'ผลต่างแบบประเมิน 2 (Post - Pre)',
  'คำตอบแบบประเมิน 2 หลัง (12 ข้อ)',
  'แบบประเมิน 3 ประสบการณ์ (รวม/40)',
  'แบบประเมิน 3 (เฉลี่ย)',
  'คำตอบแบบประเมิน 3 (8 ข้อ)',
  'แบบประเมินวิจัย 5 ข้อ (รวม/25)',
  'คำตอบวิจัย 5 ข้อ',
  'สิ่งที่ต้องการให้ดูแลใจ (Needs)',
];

const MOODS_SHEET_HEADERS = [
  'ลำดับ',
  'วัน-เวลาบันทึกอารมณ์',
  'ชื่อผู้ใช้งาน (Username)',
  'อีเมล (Email / Gmail)',
  'ประเภทบัญชี',
  'อีโมจิ',
  'สถานะอารมณ์',
  'ระดับความสดใส (1-5)',
  'แท็กสถานการณ์ (Tags)',
  'บันทึกเพิ่มเติม (Note)',
];

const STRESS_LOGS_SHEET_HEADERS = [
  'ลำดับ',
  'วัน-เวลาทำแบบทดสอบ',
  'ชื่อผู้ใช้งาน (Username)',
  'อีเมล (Email / Gmail)',
  'ประเภทบัญชี',
  'ระยะการทดสอบ',
  'คะแนน ST-20 (/60)',
  'คะแนนคัดกรองความปลอดภัย (0-2)',
  'ระดับความเครียด (ST-20)',
  'ความต้องการดูแลใจ (Needs)',
  'คำตอบ 20 ข้อ',
];

const QUEST21_SHEET_HEADERS = [
  'ลำดับ',
  'ชื่อผู้ใช้งาน (Username)',
  'อีเมล (Email / Gmail)',
  'คะแนนพลังใจ (Heart Points)',
  'กิจกรรมฮีลใจสะสม (ครั้ง)',
  'Mind Quest ที่ผ่าน (/6)',
  'รายชื่อเกม Mind Quest ที่ผ่าน',
  'ด่านที่ปลดล็อก (1-3)',
  'คะแนน Mind Quest',
  'รอบฝึกหายใจพุท-โธ (รอบ)',
  'สิ่งที่ภูมิใจในตัวเองล่าสุด',
  'แผนดูแลตัวเองล่าสุด',
  '21-Day ทำสำเร็จ (วัน/21)',
  '21-Day ข้าม (วัน)',
  'วันเริ่มรอบ 21-Day',
  'รายการวันที่ทำ 21-Day สำเร็จ',
  'เควสรายสัปดาห์ที่ผ่าน',
  'สถานะใบรับรอง 21 วัน',
  'วิธีผ่อนคลายที่ชอบ & โน้ต',
];

const FEEDBACK_SHEET_HEADERS = [
  'ลำดับ',
  'วัน-เวลา',
  'ประเภทข้อมูล',
  'ชื่อผู้ใช้งาน (Username)',
  'อีเมล (Email / Gmail)',
  'บทบาท / ช่องทางที่ขอรับบริการ',
  'คะแนนความพึงพอใจ / ความเร่งด่วน',
  'หมวดหมู่ / ปัญหา',
  'ข้อเสนอแนะ / รายละเอียด',
  'อุปกรณ์ที่ใช้',
];

function buildUsersSheetRow(u: BackofficeUserRecord, rowNum: number | string): SheetCellValue[] {
  return [
    rowNum,
    u.name,
    u.email,
    u.linkedGmail || '-',
    formatProviderTh(u.authProvider, u.email, u.linkedGmail),
    u.pdpaAccepted ? 'ยินยอมแล้ว' : 'ยังไม่ยินยอม',
    fmtTs(u.pdpaAcceptedAt),
    u.deviceType || '-',
    u.userAgentSummary || u.browserType || '-',
    u.points,
    u.healingActivities,
    u.journalCount,
    u.favoriteAffirmationsCount,
    u.latestMoodLabel || '-',
    u.latestMoodScore > 0 ? u.latestMoodScore : '-',
    u.moodAvgScore > 0 ? u.moodAvgScore : '-',
    u.moodCount,
    u.postStressScore >= 0
      ? formatSt20ScoreLevelTh(u.postStressScore, u.postStressSafety, u.lastStressTier)
      : u.preStressScore >= 0
        ? formatSt20ScoreLevelTh(u.preStressScore, u.preStressSafety, u.lastStressTier)
        : formatStressTierTh(u.lastStressTier),
    u.preStressScore >= 0 ? u.preStressScore : '-',
    u.postStressScore >= 0 ? u.postStressScore : '-',
    u.preStressScore >= 0 && u.postStressScore >= 0 ? u.stressDiff : '-',
    `${u.mindQuestCompletedGames.length}/6 (ด่าน ${u.mindQuestUnlockedStage})`,
    `${u.challenge21CompletedCount}/21 (ข้าม ${u.challenge21SkippedCount})`,
    u.unlockedCert
      ? `ปลดล็อกแล้ว${u.certCompletedDate ? ` (${u.certCompletedDate})` : ''}`
      : 'ยังไม่ปลดล็อก',
    u.preferredMethod || '-',
    u.preferredMethodNote || '-',
    fmtTs(u.createdAtMs),
    fmtTs(u.lastActiveAt || u.updatedAtMs),
    u.uid,
  ];
}

function buildAssessmentsSheetRow(
  u: BackofficeUserRecord,
  rowNum: number | string
): SheetCellValue[] {
  return [
    rowNum,
    u.name,
    u.email,
    formatProviderTh(u.authProvider, u.email, u.linkedGmail),
    fmtTs(u.preStressAt),
    u.preStressScore >= 0 ? u.preStressScore : '-',
    u.preStressScore >= 0 ? u.preStressSafety : '-',
    formatSt20ScoreLevelTh(u.preStressScore, u.preStressSafety, u.preStressTier),
    formatAnswersList(u.preStressAnswers),
    fmtTs(u.postStressAt),
    u.postStressScore >= 0 ? u.postStressScore : '-',
    u.postStressScore >= 0 ? u.postStressSafety : '-',
    formatSt20ScoreLevelTh(u.postStressScore, u.postStressSafety, u.postStressTier),
    formatAnswersList(u.postStressAnswers),
    u.preStressScore >= 0 && u.postStressScore >= 0 ? u.stressDiff : '-',
    formatDiffText(u.preStressScore, u.postStressScore),
    u.a2PreTotal > 0 ? u.a2PreTotal : '-',
    u.a2PreMean > 0 ? u.a2PreMean : '-',
    formatAnswersList(u.a2PreAnswers),
    u.a2PostTotal > 0 ? u.a2PostTotal : '-',
    u.a2PostMean > 0 ? u.a2PostMean : '-',
    u.a2PreTotal > 0 && u.a2PostTotal > 0 ? u.a2PostTotal - u.a2PreTotal : '-',
    formatAnswersList(u.a2PostAnswers),
    u.a3Total > 0 ? u.a3Total : '-',
    u.a3Mean > 0 ? u.a3Mean : '-',
    formatAnswersList(u.a3Answers),
    u.researchTotal > 0 ? u.researchTotal : '-',
    formatAnswersList(u.researchAnswers),
    u.userNeeds.length > 0 ? u.userNeeds.join(', ') : '-',
  ];
}

function buildMoodsSheetRow(m: BackofficeMoodLogRecord, rowNum: number | string): SheetCellValue[] {
  return [
    rowNum,
    fmtTs(m.timestamp),
    m.userName,
    m.userEmail,
    formatProviderTh(m.authProvider, m.userEmail),
    m.emoji,
    m.label,
    m.score,
    m.tags.length > 0 ? m.tags.join(', ') : '-',
    m.note || '-',
  ];
}

function buildStressLogsSheetRow(
  s: BackofficeStressLogRecord,
  rowNum: number | string
): SheetCellValue[] {
  return [
    rowNum,
    fmtTs(s.timestamp),
    s.userName,
    s.userEmail,
    formatProviderTh(s.authProvider, s.userEmail),
    s.phase === 'pre' ? 'Pre-test (ก่อนทำกิจกรรม)' : 'Post-test (หลังทำกิจกรรม)',
    s.score,
    s.safety,
    formatSt20ScoreLevelTh(s.score, s.safety, s.tier),
    s.needs.length > 0 ? s.needs.join(', ') : '-',
    formatAnswersList(s.answers),
  ];
}

function buildQuest21SheetRow(u: BackofficeUserRecord, rowNum: number | string): SheetCellValue[] {
  return [
    rowNum,
    u.name,
    u.email,
    u.points,
    u.healingActivities,
    `${u.mindQuestCompletedGames.length}/6`,
    formatMindQuestGamesList(u.mindQuestCompletedGames),
    `ด่าน ${u.mindQuestUnlockedStage}`,
    u.mindQuestScore,
    u.mindQuestPuthoCycles,
    u.mindQuestLastProudText || '-',
    u.mindQuestLastSelfCare || '-',
    `${u.challenge21CompletedCount}/21`,
    u.challenge21SkippedCount,
    u.challenge21CycleStart || '-',
    u.challenge21CompletedDates.length > 0 ? u.challenge21CompletedDates.join(', ') : '-',
    formatWeeklyQuests(u.weeklyQuestWeeks),
    u.unlockedCert
      ? `ปลดล็อกแล้ว${u.certCompletedDate ? ` (${u.certCompletedDate})` : ''}`
      : 'ยังไม่ปลดล็อก',
    u.preferredMethod
      ? `${u.preferredMethod}${u.preferredMethodNote ? ` (${u.preferredMethodNote})` : ''}`
      : u.preferredMethodNote || '-',
  ];
}

function buildFeedbackSheetRow(
  f: BackofficeFeedbackRecord,
  rowNum: number | string
): SheetCellValue[] {
  return [
    rowNum,
    fmtTs(f.timestamp),
    f.type === 'uat_feedback' ? 'ประเมินการใช้งาน UAT' : 'คำขอปรึกษา/ส่งต่อ',
    f.userName,
    f.userEmail,
    f.roleOrChannel || '-',
    f.scoreOrUrgency || '-',
    f.issueType || '-',
    f.commentOrNote || '-',
    f.deviceInfo || '-',
  ];
}

export function isValidAppsScriptWebhookUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 300) return false;
  return /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec(\?.*)?$/i.test(trimmed);
}

export async function pushWorkbookToAppsScript(
  appsScriptUrl: string,
  workbook: MasterAnalyticsWorkbook,
  spreadsheetTitle?: string
): Promise<{ mode: 'cors' | 'no-cors'; message: string }> {
  const cleanUrl = appsScriptUrl.trim();
  if (!isValidAppsScriptWebhookUrl(cleanUrl)) {
    throw new Error(
      'ลิงก์ Google Apps Script ไม่ถูกต้อง กรุณาวางลิงก์ที่ลงท้ายด้วย /exec (https://script.google.com/macros/s/.../exec)'
    );
  }
  const cleanTitle = normalizeBrandSpreadsheetTitle(spreadsheetTitle);
  const payload = {
    action: 'syncWorkbook',
    spreadsheetTitle: cleanTitle || undefined,
    generatedAt: workbook.generatedAt,
    generatedAtText: fmtTs(workbook.generatedAt),
    tabs: workbook.tabs.map((tab) => ({
      key: tab.key,
      title: tab.title,
      values: formatValuesForTab(tab),
    })),
  };
  const bodyText = JSON.stringify(payload);

  try {
    const res = await fetchWithTimeout(
      cleanUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyText,
        redirect: 'follow',
      },
      25_000
    );
    const text = await res.text();
    let parsed: { ok?: boolean; error?: string; message?: string } = {};
    try {
      parsed = JSON.parse(text) as { ok?: boolean; error?: string; message?: string };
    } catch {
      // Check if Google returned an HTML login/permission page instead of executing the Web App
      if (
        /accounts\.google\.com|ServiceLogin|Sign in - Google Accounts|<!doctype html/i.test(text)
      ) {
        throw new Error(
          'Apps Script Error: ลิงก์ Web App ยังไม่ได้ตั้งสิทธิ์เป็น "ทุกคน (Anyone)" กรุณาไปที่ Apps Script > ทำให้ใช้งานได้ > จัดการการทำให้ใช้งานได้ แล้วเลือกผู้ที่มีสิทธิ์เข้าถึงเป็น "ทุกคน" ค่ะ'
        );
      }
    }
    if (!res.ok || parsed.ok === false) {
      throw new Error(parsed.error || `Apps Script Error (HTTP ${res.status})`);
    }
    return {
      mode: 'cors',
      message: parsed.message || 'ส่งข้อมูลล่าสุดครบทั้ง 7 แท็บผ่าน Apps Script สำเร็จ',
    };
  } catch (err) {
    // Some mobile browsers block reading Apps Script's 302 redirect response body under strict CORS;
    // retry once with mode: 'no-cors' so Apps Script still executes the write cleanly.
    const msg = err instanceof Error ? err.message : '';
    if (msg.startsWith('Apps Script Error') || msg.includes('ใช้เวลานานเกินไป')) {
      throw err;
    }
    await fetchWithTimeout(
      cleanUrl,
      {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyText,
      },
      25_000
    );
    return {
      mode: 'no-cors',
      message: 'ส่งคำสั่งอัปเดตข้อมูลล่าสุดทั้ง 7 แท็บไปยัง Google Apps Script เรียบร้อยแล้ว',
    };
  }
}

export async function setupAppsScriptHourlyTrigger(
  appsScriptUrl: string
): Promise<{ mode: 'cors' | 'no-cors'; message: string }> {
  const cleanUrl = appsScriptUrl.trim();
  if (!isValidAppsScriptWebhookUrl(cleanUrl)) {
    throw new Error(
      'ลิงก์ Google Apps Script ไม่ถูกต้อง กรุณาวางลิงก์ที่ลงท้ายด้วย /exec'
    );
  }
  const bodyText = JSON.stringify({ action: 'setupHourlyTrigger' });
  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: bodyText,
      redirect: 'follow',
    });
    const text = await res.text();
    let parsed: { ok?: boolean; error?: string; message?: string } = {};
    try {
      parsed = JSON.parse(text) as { ok?: boolean; error?: string; message?: string };
    } catch {
      // ignore non-JSON body
    }
    if (!res.ok || parsed.ok === false) {
      throw new Error(parsed.error || `Apps Script Error (HTTP ${res.status})`);
    }
    return {
      mode: 'cors',
      message:
        parsed.message ||
        'ตั้งเวลาอัปเดตสถิติภาพรวมทุกๆ 1 ชั่วโมงบน Google Sheets สำเร็จ (ทำงานอัตโนมัติแม้ปิดหน้าหลังบ้าน)',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.startsWith('Apps Script Error')) {
      throw err;
    }
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: bodyText,
    });
    return {
      mode: 'no-cors',
      message:
        'ส่งคำสั่งเปิดการตั้งเวลาอัปเดตทุก 1 ชั่วโมงไปยัง Google Sheets แล้ว (หากเพิ่งวางโค้ดใหม่ แนะนำกดเมนู "🔄 Mind Space > เปิดอัปเดตอัตโนมัติทุก 1 ชม." ใน Google Sheets ด้วย 1 ครั้ง)',
    };
  }
}

export function buildSingleUserAppsScriptPayload(
  state: AppState,
  deviceSummary: { deviceType: string; browserType: string; userAgentSummary: string }
): Record<string, unknown> | null {
  if (!state.student.loggedIn) return null;
  const email = state.student.username.trim().toLowerCase();
  if (!isValidLoggedInEmail(email)) return null;

  const userName =
    (!isDefaultPlaceholderName(state.student.name) ? state.student.name.trim() : '') ||
    email.split('@')[0] ||
    'ผู้ใช้งาน';
  const linkedGmail = (state.student.linkedGmail || '').trim().toLowerCase();
  const authProvider = state.student.authProvider || 'email';
  const uid = `u_${email.replace(/[^a-z0-9_-]/g, '_')}`;

  const { completedCount, skippedCount } = get21DayStats(state.challenge21);
  const moodCount = state.moodHistory.length;
  const latestMood = state.moodHistory[0];
  const moodAvgScore =
    moodCount > 0
      ? Number(
          (
            state.moodHistory.reduce((acc, m) => acc + Number(m.score || 0), 0) / moodCount
          ).toFixed(2)
        )
      : 0;
  const preScore = state.stressPre ? Number(state.stressPre.score) : -1;
  const postScore = state.stressPost ? Number(state.stressPost.score) : -1;
  const stressDiff = preScore >= 0 && postScore >= 0 ? preScore - postScore : 0;
  const latestStress = state.stressPost || state.stressPre;
  const normalizedGames = Array.from(
    new Set(
      (state.mindQuest.completedGames || [])
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 6)
    )
  );
  const now = Date.now();

  const userRecord: BackofficeUserRecord = {
    uid,
    email,
    name: userName,
    linkedGmail,
    authProvider,
    pdpaAccepted: Boolean(state.pdpaConsent?.accepted),
    pdpaAcceptedAt: Number(state.pdpaConsent?.acceptedAt || 0),
    pdpaVersion: String(state.pdpaConsent?.version || '1.0'),
    deviceType: deviceSummary.deviceType,
    browserType: deviceSummary.browserType,
    userAgentSummary: deviceSummary.userAgentSummary,
    points: Number(state.points || 0),
    healingActivities: Number(state.healingActivities || 0),
    journalCount: state.journalEntries.length,
    favoriteAffirmationsCount: state.favoriteAffirmations.length,
    userNeeds: (state.userNeeds || []).slice(0, 6),
    lastStressTier: String(latestStress?.tier || ''),
    dailyPreTestDateKey: String(state.dailyPreTestDateKey || ''),
    latestMoodLabel: String(latestMood?.label || ''),
    latestMoodScore: Number(latestMood?.score || 0),
    latestMoodAt: Number(latestMood?.timestamp || 0),
    moodCount,
    moodAvgScore,
    preStressScore: preScore,
    preStressTier: String(state.stressPre?.tier || ''),
    preStressSafety: Number(state.stressPre?.safety || 0),
    preStressAt: Number(state.stressPre?.timestamp || 0),
    preStressAnswers: Array.isArray(state.stressPre?.answers) ? state.stressPre.answers : [],
    postStressScore: postScore,
    postStressTier: String(state.stressPost?.tier || ''),
    postStressSafety: Number(state.stressPost?.safety || 0),
    postStressAt: Number(state.stressPost?.timestamp || 0),
    postStressAnswers: Array.isArray(state.stressPost?.answers) ? state.stressPost.answers : [],
    stressDiff,
    a2PreTotal: Number(state.assessment2.pre?.total || 0),
    a2PreMean: Number(state.assessment2.pre?.mean || 0),
    a2PreAt: Number(state.assessment2.pre?.timestamp || 0),
    a2PreAnswers: Array.isArray(state.assessment2.pre?.answers) ? state.assessment2.pre.answers : [],
    a2PostTotal: Number(state.assessment2.post?.total || 0),
    a2PostMean: Number(state.assessment2.post?.mean || 0),
    a2PostAt: Number(state.assessment2.post?.timestamp || 0),
    a2PostAnswers: Array.isArray(state.assessment2.post?.answers) ? state.assessment2.post.answers : [],
    a3Total: Number(state.assessment3?.total || 0),
    a3Mean: Number(state.assessment3?.mean || 0),
    a3At: Number(state.assessment3?.timestamp || 0),
    a3Answers: Array.isArray(state.assessment3?.answers) ? state.assessment3.answers : [],
    researchTotal: Number(state.lastResearchAssessment?.total || 0),
    researchDate: String(state.lastResearchAssessment?.date || ''),
    researchAnswers: Array.isArray(state.lastResearchAssessment?.answers)
      ? state.lastResearchAssessment.answers
      : [],
    mindQuestCompletedGames: normalizedGames,
    mindQuestUnlockedStage: getUnlockedStage(normalizedGames),
    mindQuestPuthoCycles: Number(state.mindQuest.puthoCycles || 0),
    mindQuestScore: Number(state.mindQuest.score || 0),
    mindQuestLastProudText: String(state.mindQuest.lastProudText || ''),
    mindQuestLastSelfCare: String(state.mindQuest.lastSelfCare || ''),
    challenge21CompletedCount: completedCount,
    challenge21SkippedCount: skippedCount,
    challenge21CycleStart: String(state.challenge21.cycleStartDateKey || ''),
    challenge21CompletedDates: state.challenge21.completedDates || [],
    weeklyQuestWeeks: normalizeWeeklyQuestWeeks(state.challenge21.weeklyQuestWeeks),
    unlockedCert: Boolean(state.challenge21.unlockedCert),
    certCompletedDate: String(state.challenge21.certCompletedDate || ''),
    preferredMethod: String(state.preferredMethod || ''),
    preferredMethodNote: String(state.preferredMethodNote || ''),
    lastActiveAt: now,
    createdAtMs: Number(state.pdpaConsent?.acceptedAt || now),
    updatedAtMs: now,
  };

  const recentMoodRows = state.moodHistory.slice(0, 10).map((m, idx) =>
    buildMoodsSheetRow(
      {
        id: `live_m_${idx}`,
        uid,
        userEmail: email,
        userName,
        authProvider,
        moodKey: m.moodKey,
        emoji: m.emoji,
        label: m.label,
        score: m.score,
        tags: m.tags || [],
        note: m.note || '',
        timestamp: m.timestamp,
      },
      ''
    ).map(sanitizeSheetCell)
  );

  const recentStressRows = state.stressHistory.slice(0, 10).map((s, idx) =>
    buildStressLogsSheetRow(
      {
        id: `live_s_${idx}`,
        uid,
        userEmail: email,
        userName,
        authProvider,
        phase: s.phase,
        score: s.score,
        safety: s.safety,
        tier: s.tier || classifyStressTier(s.score, s.safety),
        answers: s.answers || [],
        needs: s.needs || [],
        timestamp: s.timestamp,
      },
      ''
    ).map(sanitizeSheetCell)
  );

  const recentFeedbackRows = [
    ...state.testFeedbacks.slice(0, 5).map((fb, idx) =>
      buildFeedbackSheetRow(
        {
          id: `live_fb_${idx}`,
          uid,
          userEmail: email,
          userName,
          type: 'uat_feedback',
          roleOrChannel: fb.testerRole || 'ผู้ใช้งาน',
          scoreOrUrgency: `${fb.usabilityScore}/5`,
          issueType: fb.issueType || 'no_issue',
          commentOrNote: fb.comment || '',
          deviceInfo: fb.deviceInfo || deviceSummary.userAgentSummary,
          timestamp: fb.timestamp,
        },
        ''
      ).map(sanitizeSheetCell)
    ),
    ...state.referralRequests.slice(0, 5).map((rf, idx) =>
      buildFeedbackSheetRow(
        {
          id: `live_ref_${idx}`,
          uid,
          userEmail: email,
          userName,
          type: 'referral',
          roleOrChannel: rf.channel || '',
          scoreOrUrgency: rf.urgency || '',
          issueType: 'ขอปรึกษา/ส่งต่อ',
          commentOrNote: rf.note || '',
          deviceInfo: '',
          timestamp: rf.timestamp,
        },
        ''
      ).map(sanitizeSheetCell)
    ),
  ];

  return {
    action: 'upsertUserAccount',
    email,
    updatedAtText: fmtTs(now),
    headers: {
      users: USERS_SHEET_HEADERS,
      assessments: ASSESSMENTS_SHEET_HEADERS,
      quest21day: QUEST21_SHEET_HEADERS,
      moods: MOODS_SHEET_HEADERS,
      stressLogs: STRESS_LOGS_SHEET_HEADERS,
      feedback: FEEDBACK_SHEET_HEADERS,
    },
    rows: {
      users: buildUsersSheetRow(userRecord, '').map(sanitizeSheetCell),
      assessments: buildAssessmentsSheetRow(userRecord, '').map(sanitizeSheetCell),
      quest21day: buildQuest21SheetRow(userRecord, '').map(sanitizeSheetCell),
      moods: recentMoodRows,
      stressLogs: recentStressRows,
      feedback: recentFeedbackRows,
    },
  };
}

export function generateAutoSyncAppsScriptCode(): string {
  return `// ============================================================
// Mind Space - Google Sheets 24/7 Auto-Sync
// วิธีติดตั้ง:
// 1. เปิด Google Sheets ที่ต้องการ -> เมนู "ส่วนขยาย" (Extensions) > "Apps Script"
// 2. ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดนี้ลงไปและกดบันทึก (Ctrl+S)
// 3. กด "ทำให้ใช้งานได้" (Deploy) > "การทำให้ใช้งานได้รายการใหม่" (New deployment)
//    - ประเภท: เว็บแอป (Web app)
//    - ดำเนินการในชื่อ: ฉัน (Me)
//    - ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน (Anyone)
// 4. คัดลอก URL ที่ลงท้ายด้วย /exec มาวางในระบบหลังบ้านเว็บ Mind Space
// ============================================================

function ensureMindSpaceTitle_(ss, desiredTitle) {
  try {
    var currentName = String(ss.getName() || '').trim();
    var baseName = desiredTitle ? String(desiredTitle).trim() : currentName;
    if (!baseName) return;
    var nextName = baseName
      .replace(/Buddy\\s*Heal\\s*Jai(?:\\s*\\(\\s*บัดดี้ฮีลใจ\\s*\\))?/gi, 'Mind Space')
      .replace(/บัดดี้ฮีลใจ/g, 'Mind Space')
      .replace(/Mind Space\\s*\\(\\s*Mind Space\\s*\\)/gi, 'Mind Space')
      .replace(/\\s{2,}/g, ' ')
      .trim();
    if (nextName && nextName !== currentName) {
      ss.rename(nextName);
    }
  } catch (e) {
    // ignore if rename is restricted
  }
}

function sanitizeCell_(val) {
  if (typeof val === 'number') return isFinite(val) ? val : 0;
  var s = val === null || val === undefined ? '' : String(val);
  if (!s || s === '-') return s;
  var first = s.charAt(0);
  if (first === '=' || first === '+' || first === '@') return "'" + s;
  if (first === '-' && !/^-?\\d+(\\.\\d+)?$/.test(s)) return "'" + s;
  return s;
}

function getOrCreateSheet_(ss, title, headers) {
  var sheet = ss.getSheetByName(title);
  if (!sheet) {
    sheet = ss.insertSheet(title);
  }
  if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#0B4A6F')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
  }
  return sheet;
}

function upsertByEmail_(sheet, headers, rowValues, emailColIndex1Based, email) {
  var lastRow = sheet.getLastRow();
  var targetRow = -1;
  var lowerEmail = String(email || '').trim().toLowerCase();

  if (lastRow >= 2) {
    var existingEmails = sheet.getRange(2, emailColIndex1Based, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingEmails.length; i++) {
      if (String(existingEmails[i][0] || '').trim().toLowerCase() === lowerEmail) {
        targetRow = i + 2;
        break;
      }
    }
  }

  var rowNumber = targetRow >= 2 ? targetRow - 1 : Math.max(1, lastRow);
  var cleanRow = rowValues.map(function (v, idx) {
    if (idx === 0) return rowNumber;
    return sanitizeCell_(v);
  });

  if (targetRow >= 2) {
    sheet.getRange(targetRow, 1, 1, cleanRow.length).setValues([cleanRow]);
  } else {
    sheet.getRange(lastRow + 1, 1, 1, cleanRow.length).setValues([cleanRow]);
  }
}

function appendUniqueLogs_(sheet, logRows, emailColIdx1Based, timeColIdx1Based, typeColIdx1Based) {
  if (!logRows || logRows.length === 0) return;
  var existingKeys = {};
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var existing = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
    for (var i = 0; i < existing.length; i++) {
      var r = existing[i];
      var key = String(r[emailColIdx1Based - 1] || '').toLowerCase() + '::' +
        String(r[timeColIdx1Based - 1] || '') + '::' +
        (typeColIdx1Based ? String(r[typeColIdx1Based - 1] || '') : '');
      existingKeys[key] = true;
    }
  }

  var toAppend = [];
  var nextNo = Math.max(1, lastRow);
  for (var j = 0; j < logRows.length; j++) {
    var row = logRows[j];
    var rowKey = String(row[emailColIdx1Based - 1] || '').toLowerCase() + '::' +
      String(row[timeColIdx1Based - 1] || '') + '::' +
      (typeColIdx1Based ? String(row[typeColIdx1Based - 1] || '') : '');
    if (!existingKeys[rowKey]) {
      existingKeys[rowKey] = true;
      var formatted = row.map(function (v, idx) {
        return idx === 0 ? nextNo : sanitizeCell_(v);
      });
      nextNo += 1;
      toAppend.push(formatted);
    }
  }

  if (toAppend.length > 0) {
    sheet.getRange(lastRow + 1, 1, toAppend.length, toAppend[0].length).setValues(toAppend);
  }
}

function toNumOrNull_(val) {
  if (typeof val === 'number') return isFinite(val) ? val : null;
  var s = String(val === null || val === undefined ? '' : val).trim();
  if (!s || s === '-') return null;
  var n = Number(s);
  return isFinite(n) ? n : null;
}

function avgArr_(arr) {
  if (!arr || arr.length === 0) return null;
  var sum = 0;
  for (var i = 0; i < arr.length; i++) sum += arr[i];
  return Number((sum / arr.length).toFixed(2));
}

function fmtThaiNow_() {
  return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm น.');
}

function recalculateFullOverview_(ss, updatedAtText, syncModeLabel) {
  var usersSheet = ss.getSheetByName('รายชื่อบัญชี_Users');
  if (!usersSheet || usersSheet.getLastRow() < 2) return;

  var assessSheet = ss.getSheetByName('ผลประเมินครบชุด_Assessments');
  var moodsSheet = ss.getSheetByName('เช็กอินอารมณ์_Moods');
  var stressSheet = ss.getSheetByName('ประวัติความเครียด_StressLogs');
  var fbSheet = ss.getSheetByName('ประเมินUATและส่งต่อ_Feedback');

  var uRows = usersSheet.getRange(2, 1, usersSheet.getLastRow() - 1, Math.max(24, usersSheet.getLastColumn())).getValues();
  var aRows = assessSheet && assessSheet.getLastRow() >= 2
    ? assessSheet.getRange(2, 1, assessSheet.getLastRow() - 1, Math.max(27, assessSheet.getLastColumn())).getValues()
    : [];
  var mRows = moodsSheet && moodsSheet.getLastRow() >= 2
    ? moodsSheet.getRange(2, 1, moodsSheet.getLastRow() - 1, Math.max(8, moodsSheet.getLastColumn())).getValues()
    : [];
  var sRows = stressSheet && stressSheet.getLastRow() >= 2
    ? stressSheet.getRange(2, 1, stressSheet.getLastRow() - 1, 1).getValues()
    : [];
  var fRows = fbSheet && fbSheet.getLastRow() >= 2
    ? fbSheet.getRange(2, 1, fbSheet.getLastRow() - 1, Math.max(3, fbSheet.getLastColumn())).getValues()
    : [];

  var totalUsers = uRows.length;
  var gmailUsers = 0;
  var gmailLinkedUsers = 0;
  var bcnUsers = 0;
  var otherEmailUsers = 0;
  var pdpaAcceptedCount = 0;
  var highRiskCount = 0;
  var totalHealingActivities = 0;
  var mindQuestFullCompleteCount = 0;
  var certUnlockedCount = 0;

  var heartPointsArr = [];
  var preScores = [];
  var postScores = [];
  var pairedReductions = [];
  var deviceCounts = {};
  var browserCounts = {};

  for (var i = 0; i < uRows.length; i++) {
    var r = uRows[i];
    var email = String(r[2] || '').trim().toLowerCase();
    var linked = String(r[3] || '').trim().toLowerCase();
    var provider = String(r[4] || '');
    if (email.indexOf('@bcn.ac.th') !== -1) {
      bcnUsers += 1;
      if (linked.indexOf('@gmail.com') !== -1 || linked.indexOf('@googlemail.com') !== -1) gmailLinkedUsers += 1;
    } else if (email.indexOf('@gmail.com') !== -1 || email.indexOf('@googlemail.com') !== -1 || provider.indexOf('Gmail') !== -1) {
      gmailUsers += 1;
    } else if (email) {
      otherEmailUsers += 1;
      if (linked.indexOf('@gmail.com') !== -1) gmailLinkedUsers += 1;
    }

    if (String(r[5] || '') === 'ยินยอมแล้ว') pdpaAcceptedCount += 1;

    var dev = String(r[7] || '').trim();
    if (!dev || dev === '-') dev = 'ไม่ระบุอุปกรณ์';
    deviceCounts[dev] = (deviceCounts[dev] || 0) + 1;

    var br = String(r[8] || '').trim();
    if (!br || br === '-') br = 'ไม่ระบุเบราว์เซอร์';
    browserCounts[br] = (browserCounts[br] || 0) + 1;

    var pts = toNumOrNull_(r[9]);
    if (pts !== null) heartPointsArr.push(Math.max(0, pts));

    var heal = toNumOrNull_(r[10]);
    if (heal !== null) totalHealingActivities += Math.max(0, heal);

    if (String(r[17] || '').indexOf('ระดับสูง') !== -1) highRiskCount += 1;

    var preVal = toNumOrNull_(r[18]);
    var postVal = toNumOrNull_(r[19]);
    if (preVal !== null && preVal >= 0) preScores.push(preVal);
    if (postVal !== null && postVal >= 0) postScores.push(postVal);
    if (preVal !== null && postVal !== null && preVal >= 0 && postVal >= 0) {
      pairedReductions.push(preVal - postVal);
    }

    if (String(r[21] || '').indexOf('6/6') === 0) mindQuestFullCompleteCount += 1;
    if (String(r[23] || '').indexOf('ปลดล็อกแล้ว') === 0) certUnlockedCount += 1;
  }

  var a2PreTotals = [];
  var a2PostTotals = [];
  var a3Totals = [];
  var researchTotals = [];
  for (var a = 0; a < aRows.length; a++) {
    var ar = aRows[a];
    var a2Pre = toNumOrNull_(ar[16]);
    var a2Post = toNumOrNull_(ar[19]);
    var a3 = toNumOrNull_(ar[23]);
    var res5 = toNumOrNull_(ar[26]);
    if (a2Pre !== null && a2Pre > 0) a2PreTotals.push(a2Pre);
    if (a2Post !== null && a2Post > 0) a2PostTotals.push(a2Post);
    if (a3 !== null && a3 > 0) a3Totals.push(a3);
    if (res5 !== null && res5 > 0) researchTotals.push(res5);
  }

  var moodScores = [];
  for (var m = 0; m < mRows.length; m++) {
    var ms = toNumOrNull_(mRows[m][7]);
    if (ms !== null && ms >= 1 && ms <= 5) moodScores.push(ms);
  }

  var totalUat = 0;
  var totalRef = 0;
  for (var f = 0; f < fRows.length; f++) {
    var fType = String(fRows[f][2] || '');
    if (fType.indexOf('ส่งต่อ') !== -1) totalRef += 1;
    else totalUat += 1;
  }

  var avgPreStress = avgArr_(preScores);
  var avgPostStress = avgArr_(postScores);
  var avgStressReduction = avgArr_(pairedReductions);
  var avgA2Pre = avgArr_(a2PreTotals);
  var avgA2Post = avgArr_(a2PostTotals);
  var avgA3 = avgArr_(a3Totals);
  var avgResearch = avgArr_(researchTotals);
  var avgMood = avgArr_(moodScores);
  var avgHeart = avgArr_(heartPointsArr);
  var pdpaPct = totalUsers > 0 ? Number(((pdpaAcceptedCount / totalUsers) * 100).toFixed(1)) : 0;

  var overview = ss.getSheetByName('ภาพรวม_Overview') || ss.insertSheet('ภาพรวม_Overview');

  // Preserve existing 14-day daily trend block at bottom if already populated by full sync
  var preservedDailyRows = [];
  if (overview.getLastRow() >= 2) {
    var oldVals = overview.getRange(1, 1, overview.getLastRow(), 4).getValues();
    var dailyStartIdx = -1;
    for (var oi = 0; oi < oldVals.length; oi++) {
      if (String(oldVals[oi][0] || '').indexOf('สถิติรายวัน') !== -1) {
        dailyStartIdx = oi;
        break;
      }
    }
    if (dailyStartIdx >= 0) {
      preservedDailyRows = oldVals.slice(dailyStartIdx);
    }
  }

  var outRows = [
    ['หัวข้อสรุปภาพรวม Mind Space (เฉพาะบัญชีที่ล็อกอิน)', 'จำนวน / ค่าเฉลี่ย', 'รายละเอียดเพิ่มเติม', 'หมายเหตุ'],
    ['วัน-เวลาที่อัปเดตอัตโนมัติล่าสุด', String(updatedAtText || fmtThaiNow_()), String(syncModeLabel || 'อัปเดตอัตโนมัติผ่าน Google Apps Script'), 'Auto-Sync 24/7'],
    ['จำนวนบัญชีผู้ใช้งานที่ล็อกอินทั้งหมด', totalUsers + ' บัญชี', 'Gmail โดยตรง: ' + gmailUsers + ' | @bcn.ac.th: ' + bcnUsers + ' (ผูก Gmail ' + gmailLinkedUsers + ') | อีเมลอื่น: ' + otherEmailUsers, 'นับเฉพาะผู้ที่สมัคร/ล็อกอินด้วยอีเมล'],
    ['บัญชีที่ยินยอม PDPA & จริยธรรมการวิจัย', pdpaAcceptedCount + ' / ' + totalUsers, 'คิดเป็น ' + pdpaPct + '%', 'ยืนยันก่อนเข้าใช้งาน'],
    ['คะแนนความเครียด Pre-test (ST-20) เฉลี่ย', avgPreStress !== null ? avgPreStress : '-', 'จำนวนผู้ทำ Pre-test: ' + preScores.length + ' บัญชี', 'คะแนนเต็ม 60'],
    ['คะแนนความเครียด Post-test (ST-20) เฉลี่ย', avgPostStress !== null ? avgPostStress : '-', 'จำนวนผู้ทำ Post-test: ' + postScores.length + ' บัญชี', 'คะแนนเต็ม 60'],
    ['ผลต่างความเครียด (Pre - Post) เฉลี่ย', avgStressReduction !== null ? (avgStressReduction > 0 ? 'ลดลง ' : '') + avgStressReduction : '-', 'คู่ที่มีทั้ง Pre & Post: ' + pairedReductions.length + ' บัญชี', 'ค่าบวก = ความเครียดลดลง'],
    ['จำนวนบัญชีที่มีความเครียดระดับสูง', highRiskCount + ' บัญชี', 'รวมผู้ที่อยู่ระดับสูงล่าสุด', 'กลุ่มเฝ้าระวัง / ส่งต่อดูแล'],
    ['แบบประเมินที่ 2 ก่อน → หลัง เฉลี่ย (/60)', (avgA2Pre !== null ? avgA2Pre : '-') + ' → ' + (avgA2Post !== null ? avgA2Post : '-'), 'ทำก่อน ' + a2PreTotals.length + ' บัญชี | ทำหลัง ' + a2PostTotals.length + ' บัญชี', 'ความรู้และทักษะการจัดการความเครียด'],
    ['แบบประเมินที่ 3 ประสบการณ์ใช้งาน เฉลี่ย (/40)', avgA3 !== null ? avgA3 : '-', 'จำนวนผู้ทำ: ' + a3Totals.length + ' บัญชี', 'แบบประเมินประสบการณ์ใช้งาน'],
    ['แบบประเมินวิจัย 5 ข้อ เฉลี่ย (/25)', avgResearch !== null ? avgResearch : '-', 'จำนวนผู้ทำ: ' + researchTotals.length + ' บัญชี', 'แบบสอบถามงานวิจัย'],
    ['บันทึกเช็กอินอารมณ์ทั้งหมด (Mood Logs)', mRows.length + ' ครั้ง', 'ระดับความสดใสเฉลี่ย: ' + (avgMood !== null ? avgMood : '-') + ' / 5.00', 'เฉพาะบัญชีที่ล็อกอิน'],
    ['ประวัติทดสอบความเครียดรายครั้ง (Stress Logs)', sRows.length + ' ครั้ง', 'Pre-test & Post-test สะสมรายครั้ง', 'เรียงตามเวลาล่าสุด'],
    ['พลังใจเฉลี่ย & กิจกรรมฮีลใจรวม', avgHeart !== null ? avgHeart + ' คะแนน' : '-', 'รวมกิจกรรมฮีลใจ ' + totalHealingActivities + ' ครั้ง', 'Heart Points / Healing'],
    ['ความคืบหน้า Mind Quest & 21-Day Challenge', 'ครบ 6 เกม: ' + mindQuestFullCompleteCount + ' บัญชี', 'ปลดล็อกใบรับรอง 21 วัน: ' + certUnlockedCount + ' บัญชี', 'ภารกิจดูแลใจ'],
    ['รายงานประเมิน UAT & คำขอปรึกษา/ส่งต่อ', fRows.length + ' รายการ', 'UAT ' + totalUat + ' รายการ | ขอปรึกษา/ส่งต่อ ' + totalRef + ' รายการ', 'ข้อมูลจากบัญชีที่ล็อกอิน'],
    ['', '', '', ''],
    ['สัดส่วนอุปกรณ์ของบัญชีที่ล็อกอิน', 'จำนวนบัญชี', 'สัดส่วน (%)', 'หมายเหตุ'],
  ];

  var devKeys = Object.keys(deviceCounts).sort(function (x, y) { return deviceCounts[y] - deviceCounts[x]; });
  for (var dk = 0; dk < devKeys.length; dk++) {
    var dName = devKeys[dk];
    var dCount = deviceCounts[dName];
    outRows.push([dName, dCount + ' บัญชี', totalUsers ? ((dCount / totalUsers) * 100).toFixed(1) + '%' : '-', 'อุปกรณ์ที่ล็อกอินล่าสุด']);
  }

  outRows.push(['', '', '', '']);
  outRows.push(['สัดส่วนเบราว์เซอร์ของบัญชีที่ล็อกอิน', 'จำนวนบัญชี', 'สัดส่วน (%)', 'หมายเหตุ']);
  var brKeys = Object.keys(browserCounts).sort(function (x, y) { return browserCounts[y] - browserCounts[x]; });
  for (var bk = 0; bk < brKeys.length; bk++) {
    var bName = brKeys[bk];
    var bCount = browserCounts[bName];
    outRows.push([bName, bCount + ' บัญชี', totalUsers ? ((bCount / totalUsers) * 100).toFixed(1) + '%' : '-', 'เบราว์เซอร์หลัก']);
  }

  if (preservedDailyRows.length > 0) {
    outRows.push(['', '', '', '']);
    for (var pd = 0; pd < preservedDailyRows.length; pd++) {
      outRows.push(preservedDailyRows[pd]);
    }
  }

  overview.clearContents();
  overview.getRange(1, 1, outRows.length, 4).setValues(outRows);
  overview.setFrozenRows(1);
  overview.getRange(1, 1, 1, 4)
    .setBackground('#0B4A6F')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');
}

function hourlyOverviewSync() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureMindSpaceTitle_(ss);
  recalculateFullOverview_(ss, fmtThaiNow_(), 'ตั้งเวลาอัปเดตอัตโนมัติทุกๆ 1 ชั่วโมง (Hourly Trigger)');
}

function installHourlyAutoSyncTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'hourlyOverviewSync') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('hourlyOverviewSync')
    .timeBased()
    .everyHours(1)
    .create();
  hourlyOverviewSync();
  return 'เปิดใช้งานการอัปเดตสถิติภาพรวมทุกๆ 1 ชั่วโมงบนเซิร์ฟเวอร์ Google เรียบร้อยแล้ว';
}

function removeHourlyAutoSyncTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'hourlyOverviewSync') {
      ScriptApp.deleteTrigger(triggers[i]);
      removed += 1;
    }
  }
  return removed;
}

function menuEnableHourly_() {
  var msg = installHourlyAutoSyncTrigger();
  SpreadsheetApp.getUi().alert(msg);
}

function menuDisableHourly_() {
  removeHourlyAutoSyncTrigger();
  SpreadsheetApp.getUi().alert('ปิดการตั้งเวลาอัปเดตทุก 1 ชั่วโมงเรียบร้อยแล้ว');
}

function menuRefreshNow_() {
  hourlyOverviewSync();
  SpreadsheetApp.getUi().alert('คำนวณและอัปเดตสถิติภาพรวมล่าสุดเรียบร้อยแล้ว');
}

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('🔄 Mind Space')
      .addItem('⏰ เปิดอัปเดตอัตโนมัติทุก 1 ชม.', 'menuEnableHourly_')
      .addItem('🔄 คำนวณภาพรวมสถิติใหม่ทันที', 'menuRefreshNow_')
      .addSeparator()
      .addItem('⏸️ ปิดอัปเดตทุก 1 ชม.', 'menuDisableHourly_')
      .addToUi();
  } catch (e) {
    // ignore when not opened in interactive UI
  }
}

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'Mind Space Auto-Sync Webhook' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureMindSpaceTitle_(ss, payload.spreadsheetTitle);

    if (payload.action === 'setupHourlyTrigger') {
      var msg = installHourlyAutoSyncTrigger();
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true, message: msg }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'syncWorkbook' && payload.tabs && payload.tabs.length) {
      for (var i = 0; i < payload.tabs.length; i++) {
        var tab = payload.tabs[i];
        var sheet = ss.getSheetByName(tab.title) || ss.insertSheet(tab.title);
        sheet.clearContents();
        if (tab.values && tab.values.length > 0) {
          var numCols = tab.values[0].length;
          var safeValues = tab.values.map(function (row) {
            return row.map(sanitizeCell_);
          });
          sheet.getRange(1, 1, safeValues.length, numCols).setValues(safeValues);
          sheet.setFrozenRows(1);
          sheet.getRange(1, 1, 1, numCols)
            .setBackground('#0B4A6F')
            .setFontColor('#FFFFFF')
            .setFontWeight('bold');
        }
      }
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true, message: 'อัปเดตทั้ง 7 แท็บเรียบร้อยแล้ว' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'upsertUserAccount' && payload.email && payload.rows) {
      var headers = payload.headers || {};
      var rows = payload.rows || {};

      if (rows.users) {
        var sUsers = getOrCreateSheet_(ss, 'รายชื่อบัญชี_Users', headers.users);
        upsertByEmail_(sUsers, headers.users, rows.users, 3, payload.email);
      }
      if (rows.assessments) {
        var sAssess = getOrCreateSheet_(ss, 'ผลประเมินครบชุด_Assessments', headers.assessments);
        upsertByEmail_(sAssess, headers.assessments, rows.assessments, 3, payload.email);
      }
      if (rows.quest21day) {
        var sQuest = getOrCreateSheet_(ss, 'เควสและ21วัน_Quest21Day', headers.quest21day);
        upsertByEmail_(sQuest, headers.quest21day, rows.quest21day, 3, payload.email);
      }
      if (rows.moods && rows.moods.length) {
        var sMoods = getOrCreateSheet_(ss, 'เช็กอินอารมณ์_Moods', headers.moods);
        appendUniqueLogs_(sMoods, rows.moods, 4, 2, 7);
      }
      if (rows.stressLogs && rows.stressLogs.length) {
        var sStress = getOrCreateSheet_(ss, 'ประวัติความเครียด_StressLogs', headers.stressLogs);
        appendUniqueLogs_(sStress, rows.stressLogs, 4, 2, 6);
      }
      if (rows.feedback && rows.feedback.length) {
        var sFb = getOrCreateSheet_(ss, 'ประเมินUATและส่งต่อ_Feedback', headers.feedback);
        appendUniqueLogs_(sFb, rows.feedback, 5, 2, 3);
      }
      recalculateFullOverview_(ss, payload.updatedAtText, 'อัปเดตอัตโนมัติแบบเรียลไทม์เมื่อผู้ใช้บันทึกข้อมูล');
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true, message: 'อัปเดตรายบัญชีเรียบร้อยแล้ว' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Unsupported action' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
`;
}
