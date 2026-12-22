import assert from 'node:assert/strict';
import {
  classifySt20Level,
  classifyStressTier,
  computeEngagementSummary,
  evaluatePrePostFollowUp,
  getPersonalizedPlan,
  MIND_QUEST_GAMES_META,
  RELAXING_GAMES_META,
  scoreSt20,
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

// 1. ST-20 Direct Scoring (20 items, 0-3 scale, max 60, no reverse scoring)
assert.equal(scoreSt20(Array(20).fill(0)), 0);
assert.equal(scoreSt20(Array(20).fill(1)), 20);
assert.equal(scoreSt20(Array(20).fill(2)), 40);
assert.equal(scoreSt20(Array(20).fill(3)), 60);

// 2. Official ST-20 5-Level Interpretation (0-5, 6-17, 18-25, 26-29, 30-60)
assert.equal(classifySt20Level(0, 0).id, 'below_normal');
assert.equal(classifySt20Level(5, 0).id, 'below_normal');
assert.equal(classifySt20Level(6, 0).id, 'normal');
assert.equal(classifySt20Level(17, 0).id, 'normal');
assert.equal(classifySt20Level(18, 0).id, 'mild');
assert.equal(classifySt20Level(25, 0).id, 'mild');
assert.equal(classifySt20Level(26, 0).id, 'moderate');
assert.equal(classifySt20Level(29, 0).id, 'moderate');
assert.equal(classifySt20Level(30, 0).id, 'severe');
assert.equal(classifySt20Level(60, 0).id, 'severe');
assert.equal(classifySt20Level(5, 1).id, 'severe');

// 3. 3-Tier Pathway Mapping for ST-20 (0-17 normal, 18-29 moderate, 30-60 or safety>=1 high)
assert.equal(classifyStressTier(0, 0), 'normal');
assert.equal(classifyStressTier(17, 0), 'normal');
assert.equal(classifyStressTier(18, 0), 'moderate');
assert.equal(classifyStressTier(25, 0), 'moderate');
assert.equal(classifyStressTier(26, 0), 'moderate');
assert.equal(classifyStressTier(29, 0), 'moderate');
assert.equal(classifyStressTier(30, 0), 'high');
assert.equal(classifyStressTier(60, 0), 'high');
// Safety item >= 1 always forces high tier even if ST-20 score is low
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

// 5. Before & After Follow-Up Routing (ST-20 /60)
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

// Improved case (27 -> 14)
const improvedFollowUp = evaluatePrePostFollowUp(makeRec('pre', 27), makeRec('post', 14));
assert.equal(improvedFollowUp.outcome, 'improved');
assert.equal(improvedFollowUp.scoreDiff, -13);
assert.equal(improvedFollowUp.needsProfessionalSupport, false);

// Worsened case (14 -> 24)
const worsenedFollowUp = evaluatePrePostFollowUp(makeRec('pre', 14), makeRec('post', 24));
assert.equal(worsenedFollowUp.outcome, 'worsened');
assert.equal(worsenedFollowUp.scoreDiff, 10);
assert.equal(worsenedFollowUp.needsProfessionalSupport, true);

// High-risk case (36 -> 31 or safety=1)
const highFollowUp = evaluatePrePostFollowUp(makeRec('pre', 36), makeRec('post', 31));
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
