import assert from 'node:assert/strict';
import {
  classifySpst20Level,
  classifyStressTier,
  computeEngagementSummary,
  evaluatePrePostFollowUp,
  getPersonalizedPlan,
  MIND_QUEST_GAMES_META,
  RELAXING_GAMES_META,
  scoreSpst20,
} from './stressSegmentation';
import {
  createDefaultState,
  getCycleElapsedDay,
  getCurrentCycleWeek,
  getLocalDateKey,
  getUnlockedStage,
  getWeeklyQuestStats,
  hasCompletedToday21Day,
  is21DayCycleComplete,
  mergeRicherState,
} from './helpers';
import type { StressTestRecord } from '../types/app';

// 1. SPST-20 Direct Scoring (20 items, 0-5 scale, max 100, 0 = skipped/ไม่ได้เกิดขึ้น)
assert.equal(scoreSpst20(Array(20).fill(0)), 0);
assert.equal(scoreSpst20(Array(20).fill(1)), 20);
assert.equal(scoreSpst20(Array(20).fill(3)), 60);
assert.equal(scoreSpst20(Array(20).fill(5)), 100);

// 2. Official SPST-20 4-Level Interpretation (0-23, 24-41, 42-61, 62-100)
assert.equal(classifySpst20Level(0, 0).id, 'low');
assert.equal(classifySpst20Level(23, 0).id, 'low');
assert.equal(classifySpst20Level(24, 0).id, 'moderate');
assert.equal(classifySpst20Level(41, 0).id, 'moderate');
assert.equal(classifySpst20Level(42, 0).id, 'high');
assert.equal(classifySpst20Level(61, 0).id, 'high');
assert.equal(classifySpst20Level(62, 0).id, 'severe');
assert.equal(classifySpst20Level(100, 0).id, 'severe');
assert.equal(classifySpst20Level(10, 1).id, 'severe');

// 3. 3-Tier Pathway Mapping for SPST-20 (0-23 normal, 24-41 moderate, 42-100 or safety>=1 high)
assert.equal(classifyStressTier(0, 0), 'normal');
assert.equal(classifyStressTier(23, 0), 'normal');
assert.equal(classifyStressTier(24, 0), 'moderate');
assert.equal(classifyStressTier(41, 0), 'moderate');
assert.equal(classifyStressTier(42, 0), 'high');
assert.equal(classifyStressTier(61, 0), 'high');
assert.equal(classifyStressTier(62, 0), 'high');
assert.equal(classifyStressTier(100, 0), 'high');
// Safety item >= 1 always forces high tier even if SPST-20 score is low
assert.equal(classifyStressTier(5, 1), 'high');
assert.equal(classifyStressTier(10, 2), 'high');

// 4. Personalized Recommendations & High-Tier Safety Warning
const normalPlan = getPersonalizedPlan('normal', []);
assert.equal(normalPlan.highStressWarning, null);
assert.ok(normalPlan.recommendedMqGames.includes(1));

const modSleepPlan = getPersonalizedPlan('moderate', ['sleep', 'quick_break']);
assert.equal(modSleepPlan.recommendedHealingTab, 'sleepmusic');
assert.equal(modSleepPlan.recommendedRelaxTab, 'bubble');
assert.equal(modSleepPlan.highStressWarning, null);

const highPlan = getPersonalizedPlan('high', ['counsel']);
assert.ok(highPlan.highStressWarning && highPlan.highStressWarning.length > 0);
assert.equal(highPlan.primaryView, 'assessment');
assert.equal(highPlan.actionCards[0].priority, 'referral');

// 5. Before & After Follow-Up Routing (SPST-20 /100)
const makeRec = (phase: 'pre' | 'post', score: number, safety = 0): StressTestRecord => ({
  phase,
  score,
  safety,
  answers: Array(20).fill(0),
  tier: classifyStressTier(score, safety),
  needs: [],
  timestamp: phase === 'pre' ? 1000 : 2000,
  dateText: 'test',
});

// Improved case (45 -> 20)
const improvedFollowUp = evaluatePrePostFollowUp(makeRec('pre', 45), makeRec('post', 20));
assert.equal(improvedFollowUp.outcome, 'improved');
assert.equal(improvedFollowUp.scoreDiff, -25);
assert.equal(improvedFollowUp.needsProfessionalSupport, false);

// Worsened case (20 -> 36)
const worsenedFollowUp = evaluatePrePostFollowUp(makeRec('pre', 20), makeRec('post', 36));
assert.equal(worsenedFollowUp.outcome, 'worsened');
assert.equal(worsenedFollowUp.scoreDiff, 16);
assert.equal(worsenedFollowUp.needsProfessionalSupport, true);

// High-risk case (68 -> 62 or 55 -> 44 or safety=1)
const severeFollowUp = evaluatePrePostFollowUp(makeRec('pre', 68), makeRec('post', 62));
assert.equal(severeFollowUp.outcome, 'high_risk');
assert.equal(severeFollowUp.needsProfessionalSupport, true);

const highFollowUp = evaluatePrePostFollowUp(makeRec('pre', 55), makeRec('post', 44));
assert.equal(highFollowUp.outcome, 'high_risk');
assert.equal(highFollowUp.needsProfessionalSupport, true);

const safetyTriggeredFollowUp = evaluatePrePostFollowUp(makeRec('pre', 12), makeRec('post', 8, 1));
assert.equal(safetyTriggeredFollowUp.outcome, 'high_risk');
assert.equal(safetyTriggeredFollowUp.needsProfessionalSupport, true);

// 5. Realistic 21-Day Cycle & Weekly Mind Quest (0/3, 0/21)
const startDay = new Date(2026, 2, 1);
assert.equal(getCycleElapsedDay('2026-03-01', new Date(2026, 2, 1)), 1);
assert.equal(getCycleElapsedDay('2026-03-01', new Date(2026, 2, 8)), 8);
assert.equal(getCycleElapsedDay('2026-03-01', new Date(2026, 2, 25)), 21);
assert.equal(getCurrentCycleWeek('2026-03-01', startDay), 1);
assert.equal(getCurrentCycleWeek('2026-03-01', new Date(2026, 2, 8)), 2);
assert.equal(getCurrentCycleWeek('2026-03-01', new Date(2026, 2, 16)), 3);

const cycleState = createDefaultState();
cycleState.challenge21.cycleStartDateKey = getLocalDateKey();
assert.equal(hasCompletedToday21Day(cycleState.challenge21), false);
cycleState.challenge21.daysStatus[1] = {
  day: 1,
  status: 'completed',
  dateKey: getLocalDateKey(),
  activity: 'เช็กอิน',
};
assert.equal(hasCompletedToday21Day(cycleState.challenge21), true);
cycleState.challenge21.weeklyQuestWeeks = [1, 2];
assert.equal(getWeeklyQuestStats(cycleState.challenge21).completedWeeksCount, 2);
assert.equal(is21DayCycleComplete(cycleState.challenge21), false);

// 6. All 6 Mind Quest & 4 Relaxing Games have explicit tier, age, and objective metadata
assert.equal(MIND_QUEST_GAMES_META.length, 6);
for (const g of MIND_QUEST_GAMES_META) {
  assert.ok(g.suitableTiers.length >= 1, `MQ ${g.gameNum} missing suitableTiers`);
  assert.ok(g.targetAge.length >= 5, `MQ ${g.gameNum} missing targetAge`);
  assert.ok(g.objective.length >= 10, `MQ ${g.gameNum} missing objective`);
}
assert.equal(RELAXING_GAMES_META.length, 4);
for (const g of RELAXING_GAMES_META) {
  assert.ok(g.suitableTiers.length >= 1);
  assert.ok(g.targetAge.length >= 5);
  assert.ok(g.objective.length >= 10);
}

// 7. Merge & Engagement Summary
const s1 = createDefaultState();
s1.stressPre = makeRec('pre', 20);
s1.stressPost = makeRec('post', 11);
s1.mindQuest.completedGames = [1, 2];
const s2 = createDefaultState();
s2.pdpaConsent = { accepted: true, acceptedAt: 12345, version: '1.0' };
const merged = mergeRicherState(s1, s2);
assert.equal(merged.pdpaConsent.accepted, true);
assert.equal(merged.stressPre?.score, 20);
assert.equal(merged.stressPost?.score, 11);

const engagement = computeEngagementSummary(merged);
assert.ok(engagement.badges.find((b) => b.id === 'pre_post_drop')?.unlocked);
assert.ok(engagement.badges.find((b) => b.id === 'first_quest')?.unlocked);

// 8. Mind Quest stage unlocking: must pass Stage 1 (games 1 & 2) before Stage 2, and Stage 2 (games 3 & 4) before Stage 3
assert.equal(getUnlockedStage([]), 1);
assert.equal(getUnlockedStage([1]), 1);
assert.equal(getUnlockedStage([2]), 1);
assert.equal(getUnlockedStage([3, 4, 5, 6]), 1);
assert.equal(getUnlockedStage([1, 2]), 2);
assert.equal(getUnlockedStage([1, 2, 3]), 2);
assert.equal(getUnlockedStage([1, 2, 3, 4]), 3);

console.log('ALL_STRESS_SEGMENTATION_TESTS_PASSED');
