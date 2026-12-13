import type { BackofficeUserRecord, FirebaseBackofficeSnapshot } from './firebase';
import { formatThaiDateFromKey, formatThaiDateTime, isUniversityEmail } from '../utils/helpers';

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
  if (tier === 'high') return 'ระดับสูง (ต้องดูแลเร่งด่วน)';
  if (tier === 'moderate') return 'ระดับปานกลาง';
  if (tier === 'normal') return 'ระดับปกติ';
  return '-';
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
    ['หัวข้อสรุปภาพรวม (เฉพาะบัญชีที่ล็อกอิน)', 'จำนวน / ค่าเฉลี่ย', 'รายละเอียดเพิ่มเติม', 'หมายเหตุ'],
    ['วัน-เวลาที่ดึงข้อมูลล่าสุดจาก Firebase', fmtTs(snapshot.fetchedAt), 'ข้อมูลสดจาก Firestore (ไม่รวม Guest ที่ไม่ล็อกอิน)', 'Live Cloud Sync'],
    ['จำนวนบัญชีผู้ใช้งานที่ล็อกอินทั้งหมด', `${users.length} บัญชี`, `Gmail โดยตรง: ${gmailUsers} | @bcn.ac.th: ${bcnUsers} (ผูก Gmail ${gmailLinkedUsers}) | อีเมลอื่น: ${otherEmailUsers}`, 'นับเฉพาะผู้ที่สมัคร/ล็อกอินด้วยอีเมล'],
    ['บัญชีที่ยินยอม PDPA & จริยธรรมการวิจัย', `${pdpaAcceptedCount} / ${users.length}`, `คิดเป็น ${pdpaConsentRatePct}%`, 'ยืนยันก่อนเข้าใช้งาน'],
    ['คะแนนความเครียด Pre-test (T-PSS-10) เฉลี่ย', avgPreStress ?? '-', `จำนวนผู้ทำ Pre-test: ${preScores.length} บัญชี`, 'คะแนนเต็ม 40'],
    ['คะแนนความเครียด Post-test (T-PSS-10) เฉลี่ย', avgPostStress ?? '-', `จำนวนผู้ทำ Post-test: ${postScores.length} บัญชี`, 'คะแนนเต็ม 40'],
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
    headers: [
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
      'ระดับความเครียดล่าสุด',
      'Pre-test T-PSS-10 (/40)',
      'Post-test T-PSS-10 (/40)',
      'ผลต่างความเครียด (Pre - Post)',
      'Mind Quest (เกม/ด่าน)',
      '21-Day Challenge (วัน)',
      'ใบรับรอง 21 วัน',
      'วิธีผ่อนคลายที่ชอบ',
      'โน้ตวิธีผ่อนคลาย',
      'วันที่สมัคร/สร้างบัญชี',
      'ใช้งานล่าสุด',
      'รหัสบัญชี (UID)',
    ],
    rows: users.map((u, idx) => [
      idx + 1,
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
      formatStressTierTh(u.lastStressTier),
      u.preStressScore >= 0 ? u.preStressScore : '-',
      u.postStressScore >= 0 ? u.postStressScore : '-',
      u.preStressScore >= 0 && u.postStressScore >= 0 ? u.stressDiff : '-',
      `${u.mindQuestCompletedGames.length}/6 (ด่าน ${u.mindQuestUnlockedStage})`,
      `${u.challenge21CompletedCount}/21 (ข้าม ${u.challenge21SkippedCount})`,
      u.unlockedCert ? `ปลดล็อกแล้ว${u.certCompletedDate ? ` (${u.certCompletedDate})` : ''}` : 'ยังไม่ปลดล็อก',
      u.preferredMethod || '-',
      u.preferredMethodNote || '-',
      fmtTs(u.createdAtMs),
      fmtTs(u.lastActiveAt || u.updatedAtMs),
      u.uid,
    ]),
  };

  // 3. Complete Assessments Sheet (29 columns — includes every item-level answer array!)
  const tabAssessments: AnalyticsSheetTab = {
    key: 'assessments',
    title: 'ผลประเมินครบชุด_Assessments',
    description: 'คะแนนและคำตอบรายข้อครบทุกชุด (T-PSS-10 Pre/Post 10 ข้อ, แบบประเมิน 2 ก่อน/หลัง 12 ข้อ, แบบประเมิน 3 8 ข้อ, วิจัย 5 ข้อ)',
    headers: [
      'ลำดับ',
      'ชื่อผู้ใช้งาน (Username)',
      'อีเมล (Email / Gmail)',
      'ประเภทบัญชี',
      'วัน-เวลา Pre T-PSS-10',
      'คะแนน Pre (/40)',
      'คัดกรองความปลอดภัย Pre (0-2)',
      'ระดับความเครียด Pre',
      'คำตอบ Pre T-PSS-10 (10 ข้อ)',
      'วัน-เวลา Post T-PSS-10',
      'คะแนน Post (/40)',
      'คัดกรองความปลอดภัย Post (0-2)',
      'ระดับความเครียด Post',
      'คำตอบ Post T-PSS-10 (10 ข้อ)',
      'ผลต่างความเครียด (Pre - Post)',
      'การแปลผล T-PSS-10',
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
    ],
    rows: users.map((u, idx) => [
      idx + 1,
      u.name,
      u.email,
      formatProviderTh(u.authProvider, u.email, u.linkedGmail),
      fmtTs(u.preStressAt),
      u.preStressScore >= 0 ? u.preStressScore : '-',
      u.preStressScore >= 0 ? u.preStressSafety : '-',
      formatStressTierTh(u.preStressTier),
      formatAnswersList(u.preStressAnswers),
      fmtTs(u.postStressAt),
      u.postStressScore >= 0 ? u.postStressScore : '-',
      u.postStressScore >= 0 ? u.postStressSafety : '-',
      formatStressTierTh(u.postStressTier),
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
    ]),
  };

  // 4. Mood Check-in Logs (Logged-In Accounts Only)
  const tabMoods: AnalyticsSheetTab = {
    key: 'moods',
    title: 'เช็กอินอารมณ์_Moods',
    description: 'ประวัติการเช็กอินอารมณ์รายครั้ง อีโมจิ ระดับความสดใส (1-5) แท็กสถานการณ์ และบันทึกเพิ่มเติมของบัญชีที่ล็อกอิน',
    headers: [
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
    ],
    rows: moodLogs.map((m, idx) => [
      idx + 1,
      fmtTs(m.timestamp),
      m.userName,
      m.userEmail,
      formatProviderTh(m.authProvider, m.userEmail),
      m.emoji,
      m.label,
      m.score,
      m.tags.length > 0 ? m.tags.join(', ') : '-',
      m.note || '-',
    ]),
  };

  // 5. Chronological Stress Logs (Logged-In Accounts Only)
  const tabStressLogs: AnalyticsSheetTab = {
    key: 'stressLogs',
    title: 'ประวัติความเครียด_StressLogs',
    description: 'ประวัติการทำแบบทดสอบความเครียด T-PSS-10 รายครั้ง (Pre-test & Post-test) พร้อมคำตอบครบทั้ง 10 ข้อ',
    headers: [
      'ลำดับ',
      'วัน-เวลาทำแบบทดสอบ',
      'ชื่อผู้ใช้งาน (Username)',
      'อีเมล (Email / Gmail)',
      'ประเภทบัญชี',
      'ระยะการทดสอบ',
      'คะแนน T-PSS-10 (/40)',
      'คะแนนคัดกรองความปลอดภัย (0-2)',
      'ระดับความเครียด',
      'ความต้องการดูแลใจ (Needs)',
      'คำตอบ 10 ข้อ',
    ],
    rows: stressLogs.map((s, idx) => [
      idx + 1,
      fmtTs(s.timestamp),
      s.userName,
      s.userEmail,
      formatProviderTh(s.authProvider, s.userEmail),
      s.phase === 'pre' ? 'Pre-test (ก่อนทำกิจกรรม)' : 'Post-test (หลังทำกิจกรรม)',
      s.score,
      s.safety,
      formatStressTierTh(s.tier),
      s.needs.length > 0 ? s.needs.join(', ') : '-',
      formatAnswersList(s.answers),
    ]),
  };

  // 6. Mind Quest, Relaxation Games & 21-Day Challenge (Logged-In Accounts Only — replaces Guest Visits tab!)
  const tabQuest21Day: AnalyticsSheetTab = {
    key: 'quest21day',
    title: 'เควสและ21วัน_Quest21Day',
    description: 'รายละเอียดเกม Mind Quest 6 เกม, รอบฝึกหายใจพุท-โธ, แผนดูแลใจ, 21-Day Challenge, เควสรายสัปดาห์ และใบรับรองของบัญชีที่ล็อกอิน',
    headers: [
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
    ],
    rows: users.map((u, idx) => [
      idx + 1,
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
      u.unlockedCert ? `ปลดล็อกแล้ว${u.certCompletedDate ? ` (${u.certCompletedDate})` : ''}` : 'ยังไม่ปลดล็อก',
      u.preferredMethod
        ? `${u.preferredMethod}${u.preferredMethodNote ? ` (${u.preferredMethodNote})` : ''}`
        : u.preferredMethodNote || '-',
    ]),
  };

  // 7. UAT & Referral Feedbacks (Logged-In Accounts Only)
  const tabFeedback: AnalyticsSheetTab = {
    key: 'feedback',
    title: 'ประเมินUATและส่งต่อ_Feedback',
    description: 'ผลประเมินการใช้งานจริง (UAT) และประวัติคำขอปรึกษา/ส่งต่อดูแลใจรายบุคคลของบัญชีที่ล็อกอิน',
    headers: [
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
    ],
    rows: feedbackLogs.map((f, idx) => [
      idx + 1,
      fmtTs(f.timestamp),
      f.type === 'uat_feedback' ? 'ประเมินการใช้งาน UAT' : 'คำขอปรึกษา/ส่งต่อ',
      f.userName,
      f.userEmail,
      f.roleOrChannel || '-',
      f.scoreOrUrgency || '-',
      f.issueType || '-',
      f.commentOrNote || '-',
      f.deviceInfo || '-',
    ]),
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
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9_-]{15,120}$/.test(trimmed)) return trimmed;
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

async function googleSheetsFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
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
    title.trim() || `Buddy Heal Jai - สถิติบัญชีผู้ใช้งาน (${formatThaiDateTime(Date.now())})`;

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
  workbook: MasterAnalyticsWorkbook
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
  );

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

  return {
    spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    updatedCells: batchRes.totalUpdatedCells || 0,
    title: meta.properties?.title || 'Buddy Heal Jai - Backoffice Analytics',
  };
}

function escapeCsvCell(val: SheetCellValue): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadWorkbookTabAsCsv(tab: AnalyticsSheetTab, prefix = 'buddy_heal_jai'): void {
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
