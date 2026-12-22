import type {
  AppState,
  FollowUpOutcome,
  GameTab,
  HealingTab,
  StressTestRecord,
  StressTier,
  ViewName,
} from '../types/app';
import { get21DayStats } from './helpers';

export interface StressTierMeta {
  tier: StressTier;
  thaiLabel: string;
  badgeText: string;
  scoreRangeText: string;
  careRole: string;
  summary: string;
  pathwayTitle: string;
  pathwaySteps: string[];
  cardBorder: string;
  badgeClass: string;
  titleColor: string;
  surfaceBg: string;
  requiresClinicalSafetyNotice: boolean;
}

export const ST20_MAX_SCORE = 60;
export const ST20_QUESTION_COUNT = 20;

export type St20LevelId = 'below_normal' | 'normal' | 'mild' | 'moderate' | 'severe';

export interface St20LevelMeta {
  id: St20LevelId;
  mappedTier: StressTier;
  scoreRangeText: string;
  shortLabel: string;
  officialLabel: string;
  interpretation: string;
  selfCareAdvice: string;
  serviceGuidance: string;
  needsHotlineOrClinic: boolean;
  mustConsultUrgently: boolean;
  badgeClass: string;
  cardClass: string;
}

export const ST20_LEVEL_META: Record<St20LevelId, St20LevelMeta> = {
  below_normal: {
    id: 'below_normal',
    mappedTier: 'normal',
    scoreRangeText: '0–5 คะแนน',
    shortLabel: 'ต่ำกว่าเกณฑ์ปกติ',
    officialLabel: 'เครียดต่ำกว่าเกณฑ์ปกติ (ผู้ตอบอาจตอบไม่ตรงตามความเป็นจริง หรือเข้าใจคำถามคลาดเคลื่อน)',
    interpretation:
      'ท่านมีความเครียดอยู่ในระดับต่ำกว่าเกณฑ์ปกติ ความเครียดในระดับต่ำมากเช่นนี้ อาจมีความหมายว่า ท่านตอบไม่ตรงตามความเป็นจริง ท่านอาจเข้าใจคำถามคลาดเคลื่อนไป ท่านอาจเป็นคนที่ขาดแรงจูงใจ มีความเฉื่อยชา หรือชีวิตประจำวันซ้ำซากจำเจ น่าเบื่อ ปราศจากความตื่นเต้น',
    selfCareAdvice:
      'ลองทบทวนคำตอบอีกครั้งตามอาการจริงในระยะเวลา 2 เดือนที่ผ่านมา และหากรู้สึกเฉื่อยชาหรือขาดแรงจูงใจ แนะนำลองทำกิจกรรมสร้างพลังใจและชาเลนจ์ 21 วันเพื่อเติมความสดชื่นค่ะ',
    serviceGuidance: 'อยู่ในเกณฑ์ไม่เครียด สามารถทำกิจกรรมเสริมภูมิคุ้มกันทางใจและสร้างแรงจูงใจด้วยตนเอง',
    needsHotlineOrClinic: false,
    mustConsultUrgently: false,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    cardClass: 'bg-sky-50/70 border-sky-200 text-sky-950',
  },
  normal: {
    id: 'normal',
    mappedTier: 'normal',
    scoreRangeText: '6–17 คะแนน',
    shortLabel: 'ปกติ / ไม่เครียด',
    officialLabel: 'ปกติ / ไม่เครียด',
    interpretation:
      'ท่านมีความเครียดอยู่ในเกณฑ์ปกติ สามารถจัดการกับความเครียดที่เกิดขึ้นในชีวิตประจำวันและสามารถปรับตัวกับสถานการณ์ต่างๆ ได้อย่างเหมาะสม รู้สึกพึงพอใจเกี่ยวกับตนเองและสิ่งแวดล้อมเป็นอย่างมาก ความเครียดในระดับนี้ถือว่ามีประโยชน์ในการดำเนินชีวิตประจำวัน เป็นแรงจูงใจที่นำไปสู่ความสำเร็จในชีวิตได้',
    selfCareAdvice:
      'รักษาสมดุลที่ดีนี้ต่อไปด้วยการเช็กอินอารมณ์ประจำวันและสะสมภารกิจเสริมภูมิคุ้มกันทางใจ (Prevention)',
    serviceGuidance: 'อยู่ในเกณฑ์ปกติ สามารถดูแลและเสริมภูมิคุ้มกันทางใจด้วยตนเองต่อเนื่อง',
    needsHotlineOrClinic: false,
    mustConsultUrgently: false,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    cardClass: 'bg-emerald-50/70 border-emerald-200 text-emerald-950',
  },
  mild: {
    id: 'mild',
    mappedTier: 'moderate',
    scoreRangeText: '18–25 คะแนน',
    shortLabel: 'เครียดสูงกว่าปกติเล็กน้อย',
    officialLabel: 'เครียดสูงกว่าปกติเล็กน้อย',
    interpretation:
      'ท่านมีความเครียดอยู่ในระดับสูงกว่าปกติเล็กน้อย ซึ่งถือว่าเป็นความเครียดที่พบได้ในชีวิตประจำวัน อาจไม่รู้ตัวว่ามีความเครียดหรืออาจรู้สึกได้จากการเปลี่ยนแปลงของร่างกาย อารมณ์ ความรู้สึก และพฤติกรรมบ้างเล็กน้อย แต่ไม่ชัดเจนและยังพอทนได้ อาจต้องใช้เวลาในการปรับตัวแต่ในที่สุดท่านก็สามารถจัดการกับความเครียดได้ และความเครียดระดับนี้ไม่เป็นผลเสียต่อการดำเนินชีวิต',
    selfCareAdvice:
      'สามารถผ่อนคลายความเครียดด้วยการทำกิจกรรมที่เพิ่มพลัง เช่น ออกกำลังกาย เล่นกีฬา ทำสิ่งที่สนุกสนานเพลิดเพลิน เช่น ดูหนัง ฟังเพลง อ่านหนังสือ ทำงานอดิเรก ฝึกผ่อนคลายความเครียด พูดคุยกับผู้ที่ไว้วางใจ พิจารณาและลงมือแก้ไขปัญหาตามลำดับความสำคัญอย่างรอบคอบและมีสติ',
    serviceGuidance: 'ระดับความเครียด 18–25 สูงกว่าปกติเล็กน้อย ท่านสามารถผ่อนคลายความเครียดด้วยตนเองตามคำแนะนำ',
    needsHotlineOrClinic: false,
    mustConsultUrgently: false,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    cardClass: 'bg-amber-50/70 border-amber-200 text-amber-950',
  },
  moderate: {
    id: 'moderate',
    mappedTier: 'moderate',
    scoreRangeText: '26–29 คะแนน',
    shortLabel: 'เครียดปานกลาง',
    officialLabel: 'เครียดปานกลาง (สูงกว่าปกติปานกลาง)',
    interpretation:
      'ท่านมีความเครียดอยู่ในระดับสูงกว่าปกติปานกลาง ขณะนี้ท่านเริ่มมีความตึงเครียดในระดับค่อนข้างสูงและได้รับความเดือดร้อนเป็นอย่างมากจากปัญหาทางอารมณ์ที่เกิดจากปัญหาความขัดแย้ง และวิกฤตการณ์ในชีวิต เป็นสัญญาณเตือนขั้นต้นว่าท่านกำลังเผชิญกับภาวะวิกฤตและความขัดแย้ง ซึ่งท่านจัดการแก้ไขด้วยความลำบาก ลักษณะดังกล่าวจะเพิ่มความรุนแรงซึ่งมีผลกระทบต่อการทำงาน จำเป็นต้องหาวิธีแก้ไขข้อขัดแย้งต่างๆ ให้ลดน้อยลงหรือหมดไปด้วยวิธีการอย่างใดอย่างหนึ่ง',
    selfCareAdvice:
      'สิ่งแรกที่ต้องรีบจัดการคือ มีวิธีคลายเครียดที่ดีและสม่ำเสมอทุกวัน วันละ 1–2 ครั้ง ครั้งละ 10 นาที โดยนั่งในท่าที่สบาย หายใจลึกๆ ให้หน้าท้องขยาย หายใจออกช้าๆ นับ 1–10 ไปด้วย หรือใช้วิธีนั่งสมาธิ/สวดมนต์ ค้นหาสาเหตุของปัญหา หาวิธีแก้ไขหลายๆ วิธี พิจารณาผลดีผลเสีย และวางแผนแก้ไขเป็นลำดับขั้นตอน หากไม่สามารถจัดการด้วยตนเองได้ควรปรึกษาผู้ให้การปรึกษาปัญหาสุขภาพจิตตามหน่วยงานต่างๆ',
    serviceGuidance:
      'ระดับความเครียด 26–29 สูงกว่าปกติปานกลาง ท่านสามารถใช้บริการปรึกษาปัญหาสุขภาพจิตทางโทรศัพท์ Hotline (1323) และคลินิกคลายเครียดได้จากสถานบริการทั่วประเทศ',
    needsHotlineOrClinic: true,
    mustConsultUrgently: false,
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-300',
    cardClass: 'bg-orange-50/80 border-orange-300 text-orange-950',
  },
  severe: {
    id: 'severe',
    mappedTier: 'high',
    scoreRangeText: '30–60 คะแนน',
    shortLabel: 'เครียดมาก',
    officialLabel: 'เครียดมาก (สูงกว่าปกติมาก)',
    interpretation:
      'ท่านมีความเครียดอยู่ในระดับสูงกว่าปกติมาก กำลังตกอยู่ในภาวะตึงเครียดหรือกำลังเผชิญกับวิกฤตการณ์ในชีวิตอย่างรุนแรง ซึ่งส่งผลต่อสุขภาพกายและสุขภาพจิตอย่างชัดเจน ทำให้ชีวิตไม่มีความสุข ความคิดฟุ้งซ่าน ตัดสินใจผิดพลาด ขาดความยับยั้งชั่งใจ ความเครียดในระดับนี้ถือว่ามีความรุนแรงมาก หากปล่อยไว้โดยไม่ดำเนินการแก้ไขอย่างเหมาะสมและถูกวิธี อาจนำไปสู่ความเจ็บป่วยทางจิตที่รุนแรง ซึ่งส่งผลเสียต่อตนเองและบุคคลใกล้ชิดต่อไปได้',
    selfCareAdvice:
      'ในระดับนี้ท่านต้องไปปรึกษาหรือใช้บริการปรึกษาปัญหาสุขภาพจิตทางโทรศัพท์ (Hotline 1323) หน่วยให้คำปรึกษาของสถาบัน อาจารย์ที่ปรึกษา หรือคลินิกคลายเครียดจากสถานบริการทั่วประเทศ ซึ่งจะช่วยให้ท่านมองเห็นปัญหาและแนวทางแก้ไขที่ชัดเจนและเหมาะสมต่อไป',
    serviceGuidance:
      'ระดับความเครียด 30 คะแนนขึ้นไป (สูงกว่าปกติมาก) ท่านต้องใช้บริการปรึกษาปัญหาสุขภาพจิต Hotline (1323) และคลินิกคลายเครียดจากสถานบริการทั่วประเทศ',
    needsHotlineOrClinic: true,
    mustConsultUrgently: true,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
    cardClass: 'bg-rose-50/85 border-rose-300 text-rose-950',
  },
};

export const ST20_LEVEL_LIST: St20LevelMeta[] = [
  ST20_LEVEL_META.below_normal,
  ST20_LEVEL_META.normal,
  ST20_LEVEL_META.mild,
  ST20_LEVEL_META.moderate,
  ST20_LEVEL_META.severe,
];

export function scoreSt20(answers: number[]): number {
  let total = 0;
  for (let i = 0; i < ST20_QUESTION_COUNT; i++) {
    const raw = Number(answers[i] ?? 0);
    const clamped = Number.isFinite(raw) ? Math.min(3, Math.max(0, Math.round(raw))) : 0;
    total += clamped;
  }
  return total;
}

export function classifySt20Level(score: number, safety = 0): St20LevelMeta {
  const cleanScore = Number.isFinite(score) ? Math.min(ST20_MAX_SCORE, Math.max(0, score)) : 0;
  const cleanSafety = Number.isFinite(safety) ? safety : 0;
  if (cleanSafety >= 1 || cleanScore >= 30) return ST20_LEVEL_META.severe;
  if (cleanScore >= 26) return ST20_LEVEL_META.moderate;
  if (cleanScore >= 18) return ST20_LEVEL_META.mild;
  if (cleanScore >= 6) return ST20_LEVEL_META.normal;
  return ST20_LEVEL_META.below_normal;
}

export const STRESS_TIER_META: Record<StressTier, StressTierMeta> = {
  normal: {
    tier: 'normal',
    thaiLabel: 'ระดับปกติ',
    badgeText: 'ระดับปกติ (Prevention Path)',
    scoreRangeText: '0–17 คะแนน (ต่ำกว่าเกณฑ์ปกติ 0–5 / ปกติ 6–17) และไม่มีข้อคัดกรองความปลอดภัย',
    careRole: 'การป้องกันความเครียดและเสริมภูมิคุ้มกันทางใจ (Prevention)',
    summary:
      'ความเครียดของคุณอยู่ในเกณฑ์ปกติ สามารถจัดการกับความเครียดและปรับตัวในชีวิตประจำวันได้อย่างเหมาะสม เหมาะสำหรับกิจกรรมเชิงป้องกันเพื่อเสริมความยืดหยุ่นทางจิตใจ (Resilience) และสะสมนิสัยดูแลใจต่อเนื่อง 21 วัน',
    pathwayTitle: 'เส้นทางแนะนำ: เสริมเกราะป้องกันใจและพัฒนาตนเอง',
    pathwaySteps: [
      '1. ฝึกสังเกตสัญญาณใจและจัดการปัญหาเชิงรุก (Mind Quest เกมที่ 1, 3, 4)',
      '2. เติมพลังบวกและฝึกคิดเชิงสร้างสรรค์ (เกมจับคู่ภาพ, เกมเลือกคำพูดเชิงบวก)',
      '3. เช็กอินอารมณ์ประจำวันและสะสมชาเลนจ์ 21 วันเพื่อรักษาสมดุลต่อเนื่อง',
    ],
    cardBorder: 'border-emerald-300',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    titleColor: 'text-emerald-700',
    surfaceBg: 'bg-emerald-50/70',
    requiresClinicalSafetyNotice: false,
  },
  moderate: {
    tier: 'moderate',
    thaiLabel: 'ระดับสูงกว่าปกติเล็กน้อย–ปานกลาง',
    badgeText: 'ระดับสูงกว่าปกติเล็กน้อย–ปานกลาง (Balance & Relief)',
    scoreRangeText: '18–29 คะแนน (สูงกว่าปกติเล็กน้อย 18–25 / ปานกลาง 26–29) และไม่มีข้อคัดกรองความปลอดภัย',
    careRole: 'การผ่อนคลายความเครียดสม่ำเสมอทุกวัน และขอคำปรึกษาหากอยู่ในช่วง 26–29 คะแนน',
    summary:
      'เริ่มมีความเครียดสูงกว่าปกติ (18–25 คะแนน ผ่อนคลายด้วยตนเองตามคำแนะนำ / 26–29 คะแนน ควรคลายเครียดวันละ 1–2 ครั้ง ครั้งละ 10 นาที และสามารถใช้บริการ Hotline 1323 หรือคลินิกคลายเครียดได้)',
    pathwayTitle: 'เส้นทางแนะนำ: ลดความตึงเครียดเฉพาะหน้า + ปรับสมดุลความคิด',
    pathwaySteps: [
      '1. เริ่มด้วยกิจกรรมลดความตึงตัวสม่ำเสมอทุกวัน: ฝึกหายใจ พุท-โธ (เกม 2) และคลายล็อกกล้ามเนื้อ (เกม 5)',
      '2. ระบายความตึงเครียดเบา ๆ ด้วยเกมแตะฟองสบู่ หรือเขียนระบายในมุมฮีลใจ',
      '3. ปรับมุมมองและวางแผนแก้ปัญหาด้วยเกมเลือกทางรอด (เกม 3) และหากคะแนน 26–29 สามารถปรึกษา Hotline 1323 หรือคลินิกคลายเครียดได้ค่ะ',
    ],
    cardBorder: 'border-amber-300',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    titleColor: 'text-amber-700',
    surfaceBg: 'bg-amber-50/70',
    requiresClinicalSafetyNotice: false,
  },
  high: {
    tier: 'high',
    thaiLabel: 'ระดับเครียดมาก (สูงกว่าปกติมาก)',
    badgeText: 'ระดับเครียดมาก (Gentle Relief & Professional Support)',
    scoreRangeText: '30–60 คะแนน (เครียดมาก) หรือมีข้อคัดกรองความปลอดภัย ≥ 1',
    careRole: 'การปลอบประโลมเบื้องต้นและส่งต่อ Hotline 1323 / คลินิกคลายเครียด / ผู้เชี่ยวชาญอย่างปลอดภัย',
    summary:
      'คุณมีความเครียดอยู่ในระดับสูงกว่าปกติมาก (30 คะแนนขึ้นไป) หรือมีสัญญาณความเสี่ยง ซึ่งส่งผลต่อสุขภาพกายและใจชัดเจน ต้องไปปรึกษาหรือใช้บริการปรึกษาปัญหาสุขภาพจิตทางโทรศัพท์ Hotline 1323 คลินิกคลายเครียด หน่วยให้คำปรึกษาของสถาบัน หรืออาจารย์ที่ปรึกษาทันที',
    pathwayTitle: 'เส้นทางแนะนำ: พักใจอย่างปลอดภัย + ใช้บริการ Hotline 1323 / หน่วยให้คำปรึกษา',
    pathwaySteps: [
      '1. ต้องติดต่อหน่วยให้คำปรึกษาของสถาบัน (BCNB) อาจารย์ที่ปรึกษา สายด่วน Hotline 1323 หรือคลินิกคลายเครียดจากสถานบริการทั่วประเทศทันที',
      '2. หากต้องการพักใจระหว่างรอคุย: เลือกเฉพาะกิจกรรมที่อ่อนโยนและไม่เร่งเวลา (ฝึกหายใจ พุท-โธ, เสียงฝนผ่อนคลาย, เขียนระบายปลอดภัย)',
      '3. หลีกเลี่ยงการฝืนทำภารกิจที่มีแรงกดดันเวลา และติดตามผลร่วมกับผู้เชี่ยวชาญหรืออาจารย์ผู้ดูแล',
    ],
    cardBorder: 'border-rose-400',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    titleColor: 'text-rose-700',
    surfaceBg: 'bg-rose-50/80',
    requiresClinicalSafetyNotice: true,
  },
};

export interface UserNeedOption {
  id: string;
  label: string;
  shortLabel: string;
}

export const USER_NEED_OPTIONS: UserNeedOption[] = [
  { id: 'sleep', label: '😴 นอนหลับยาก / เพลียหลังลงเวร', shortLabel: 'ช่วยการนอนหลับ' },
  { id: 'ward_exam', label: '🏥 กดดันเรื่องขึ้นวอร์ด / สอบ OSCE / รายงาน', shortLabel: 'คลายกดดันวอร์ด/สอบ' },
  { id: 'vent', label: '☁️ อยากระบายความรู้สึก / อยากได้กำลังใจ', shortLabel: 'ระบาย & กำลังใจ' },
  { id: 'quick_break', label: '🫧 อยากพักสมองสั้น ๆ 1–3 นาที', shortLabel: 'พักสมองสั้นๆ' },
  { id: 'counsel', label: '🤝 ต้องการคำแนะนำหรือพูดคุยกับผู้เชี่ยวชาญ', shortLabel: 'ปรึกษาผู้เชี่ยวชาญ' },
];

export interface MindQuestGameMetadata {
  gameNum: number;
  stage: 1 | 2 | 3;
  stageName: string;
  title: string;
  suitableTiers: StressTier[];
  suitableTierText: string;
  targetAge: string;
  objective: string;
  duration: string;
  cautionForHigh?: string;
}

export const MIND_QUEST_GAMES_META: MindQuestGameMetadata[] = [
  {
    gameNum: 1,
    stage: 1,
    stageName: 'Calm Mind – สงบใจ',
    title: 'เกมที่ 1: จับสัญญาณความเครียด',
    suitableTiers: ['normal', 'moderate'],
    suitableTierText: 'ระดับปกติ – ปานกลาง',
    targetAge: 'อายุ 18–25 ปี (นักศึกษาพยาบาล/วัยอุดมศึกษา)',
    objective: 'ฝึกตระหนักรู้สัญญาณเตือนความเครียดทางกาย อารมณ์ และความคิดก่อนสะสมรุนแรง',
    duration: '~2 นาที',
  },
  {
    gameNum: 2,
    stage: 1,
    stageName: 'Calm Mind – สงบใจ',
    title: 'เกมที่ 2: พุทโธพิชิตความเครียด (4 วิ/รอบ)',
    suitableTiers: ['normal', 'moderate', 'high'],
    suitableTierText: 'ทุกระดับ (แนะนำเป็นพิเศษสำหรับระดับปานกลาง–สูง)',
    targetAge: 'อายุ 18–25 ปี ขึ้นไป (เหมาะกับทุกช่วงวัย)',
    objective: 'กระตุ้นระบบประสาทพาราซิมพาเทติกผ่านจังหวะหายใจช้า ลดชีพจรเต้นเร็วและความตื่นตระหนก',
    duration: '~3 นาที',
  },
  {
    gameNum: 3,
    stage: 2,
    stageName: 'Strong Mind – เข้มแข็งจากภายใน',
    title: 'เกมที่ 3: เลือกทางรอด',
    suitableTiers: ['normal', 'moderate'],
    suitableTierText: 'ระดับปกติ – ปานกลาง',
    targetAge: 'อายุ 18–25 ปี (นักศึกษาพยาบาล/วัยเริ่มทำงาน)',
    objective: 'พัฒนาทักษะการแก้ปัญหาเชิงรุก (Problem-Focused Coping) ในสถานการณ์ขึ้นวอร์ดและสอบ',
    duration: '~3 นาที',
    cautionForHigh: 'หากรู้สึกอ่อนล้ามาก แนะนำเริ่มจากเกมที่ 2 หรือพักฟังเสียงผ่อนคลายก่อนค่ะ',
  },
  {
    gameNum: 4,
    stage: 2,
    stageName: 'Strong Mind – เข้มแข็งจากภายใน',
    title: 'เกมที่ 4: เปิดหีบพลังใจ (I Have, I Am, I Can)',
    suitableTiers: ['normal', 'moderate', 'high'],
    suitableTierText: 'ระดับปกติ – ปานกลาง – สูง (ระยะฟื้นฟู)',
    targetAge: 'อายุ 18–25 ปี (วัยอุดมศึกษา)',
    objective: 'เสริมสร้างความยืดหยุ่นทางจิตใจ (Resilience) ตามกรอบของ Grotberg ให้เห็นคุณค่าและแรงสนับสนุนรอบตัว',
    duration: '~3 นาที',
  },
  {
    gameNum: 5,
    stage: 3,
    stageName: 'Happy Mind – เติมพลังใจ',
    title: 'เกมที่ 5: คลายล็อกกล้ามเนื้อ',
    suitableTiers: ['moderate', 'high', 'normal'],
    suitableTierText: 'ทุกระดับ (เด่นด้านคลายปวดตึงระดับปานกลาง–สูง)',
    targetAge: 'อายุ 18–25 ปี ขึ้นไป (วัยเรียนและทำงาน)',
    objective: 'ฝึกผ่อนคลายกล้ามเนื้อเป็นลำดับ (Progressive Muscle Relaxation) ลดอาการตึงคอ บ่า ไหล่หลังเลิกเวร',
    duration: '~4 นาที',
  },
  {
    gameNum: 6,
    stage: 3,
    stageName: 'Happy Mind – เติมพลังใจ',
    title: 'เกมที่ 6: เติมพลังใจให้ตัวเอง',
    suitableTiers: ['normal', 'moderate', 'high'],
    suitableTierText: 'ทุกระดับ (เน้นเมตตาต่อตนเอง)',
    targetAge: 'อายุ 18–25 ปี (นักศึกษาพยาบาล)',
    objective: 'เสริมความภาคภูมิใจในตนเอง (Self-Esteem) และวางแผนดูแลตนเองเชิงบวกที่ทำได้จริงในชีวิตประจำวัน',
    duration: '~3 นาที',
  },
];

export interface RelaxingGameMetadata {
  tab: GameTab;
  title: string;
  suitableTiers: StressTier[];
  suitableTierText: string;
  targetAge: string;
  objective: string;
  duration: string;
}

export const RELAXING_GAMES_META: RelaxingGameMetadata[] = [
  {
    tab: 'bubble',
    title: '1. แตะฟองสบู่คลายเครียด (Bubble Pop Calm)',
    suitableTiers: ['moderate', 'normal'],
    suitableTierText: 'ระดับปกติ – ปานกลาง',
    targetAge: 'อายุ 18–25 ปี (นักศึกษา/วัยรุ่น–ผู้ใหญ่ตอนต้น)',
    objective: 'ระบายความตึงเครียดเฉพาะหน้าและเบี่ยงเบนความกังวลระยะสั้นผ่านการตอบสนองทางสายตาและเสียงที่นุ่มนวล',
    duration: '30 วินาที/รอบ',
  },
  {
    tab: 'memory',
    title: '2. จับคู่ภาพฝึกสมาธิ (Mindful Memory Match)',
    suitableTiers: ['normal', 'moderate'],
    suitableTierText: 'ระดับปกติ – ปานกลาง',
    targetAge: 'อายุ 18–25 ปี ขึ้นไป',
    objective: 'ฝึกความจดจ่ออยู่กับปัจจุบัน (Mindful Focus) ลดความคิดฟุ้งซ่านหลังอ่านหนังสือหรือทำงาน',
    duration: '1–2 นาที',
  },
  {
    tab: 'catch',
    title: '3. เก็บหัวใจกำลังใจ (Catch the Hearts)',
    suitableTiers: ['normal'],
    suitableTierText: 'ระดับปกติ (เสริมความสดชื่น)',
    targetAge: 'อายุ 18–25 ปี (นักศึกษา)',
    objective: 'สร้างอารมณ์เชิงบวกและความสนุกสนานเบาสมอง เพื่อป้องกันความเบื่อหน่ายจากการเรียนหนัก',
    duration: '30 วินาที/รอบ',
  },
  {
    tab: 'quiz',
    title: '4. เลือกคำพูดเชิงบวก (Positive Self-Talk)',
    suitableTiers: ['normal', 'moderate'],
    suitableTierText: 'ระดับปกติ – ปานกลาง',
    targetAge: 'อายุ 18–25 ปี (นักศึกษาพยาบาล)',
    objective: 'ฝึกปรับกรอบความคิดเชิงบวก (Cognitive Reframing) และเมตตาต่อตนเองเมื่อเจอข้อผิดพลาดบนวอร์ด',
    duration: '2–3 นาที',
  },
];

export interface PersonalizedRecommendation {
  tier: StressTier;
  tierMeta: StressTierMeta;
  primaryView: ViewName;
  primaryLabel: string;
  recommendedMqGames: number[];
  recommendedRelaxTab: GameTab;
  recommendedHealingTab: HealingTab;
  actionCards: {
    id: string;
    icon: string;
    title: string;
    reason: string;
    view: ViewName;
    badge: string;
    priority: 'primary' | 'secondary' | 'referral';
  }[];
  highStressWarning: string | null;
}

export function classifyStressTier(score: number, safety: number): StressTier {
  const cleanScore = Number.isFinite(score) ? score : 0;
  const cleanSafety = Number.isFinite(safety) ? safety : 0;
  if (cleanSafety >= 1 || cleanScore >= 30) return 'high';
  if (cleanScore >= 18) return 'moderate';
  return 'normal';
}

export function getPersonalizedPlan(
  tier: StressTier,
  needs: string[] = []
): PersonalizedRecommendation {
  const tierMeta = STRESS_TIER_META[tier];
  const hasSleepNeed = needs.includes('sleep');
  const hasVentNeed = needs.includes('vent');
  const hasQuickBreak = needs.includes('quick_break');
  const hasCounselNeed = needs.includes('counsel');

  if (tier === 'high') {
    return {
      tier,
      tierMeta,
      primaryView: hasCounselNeed ? 'assessment' : 'mindquest',
      primaryLabel: hasCounselNeed ? 'ติดต่อผู้เชี่ยวชาญ / ขอคำปรึกษา' : 'เริ่มฝึกหายใจ พุท-โธ สงบใจ',
      recommendedMqGames: [2, 5, 4],
      recommendedRelaxTab: 'bubble',
      recommendedHealingTab: hasSleepNeed ? 'sleepmusic' : 'journal',
      actionCards: [
        {
          id: 'referral',
          icon: '🆘',
          title: 'ติดต่ออาจารย์ที่ปรึกษา / หน่วยให้คำปรึกษาสถาบัน / 1323',
          reason:
            'ผลคัดกรองอยู่ในระดับสูง เกมไม่สามารถใช้ทดแทนการดูแลจากผู้เชี่ยวชาญได้ แนะนำพูดคุยกับผู้เชี่ยวชาญทันที',
          view: 'assessment',
          badge: 'สำคัญที่สุด',
          priority: 'referral',
        },
        {
          id: 'putho',
          icon: '🪷',
          title: 'Mind Quest เกมที่ 2: ฝึกหายใจ พุท-โธ (ไม่มีแรงกดดัน)',
          reason: 'ช่วยชะลอจังหวะการเต้นของหัวใจและลดความกระสับกระส่ายใน 3 นาที',
          view: 'mindquest',
          badge: 'กิจกรรมสงบใจ',
          priority: 'primary',
        },
        {
          id: 'healing',
          icon: hasSleepNeed ? '🌙' : '☁️',
          title: hasSleepNeed
            ? 'มุมฮีลใจ: เสียงฝน & เพลงช่วยการนอนหลับ'
            : 'มุมฮีลใจ: พื้นที่ปลอดภัยเขียนระบายความรู้สึก',
          reason: hasSleepNeed
            ? 'ตรงกับความต้องการช่วยการนอนหลับ ลดสิ่งเร้าก่อนพักผ่อน'
            : 'ช่วยให้ได้ระบายความอึดอัดใจอย่างปลอดภัยเป็นส่วนตัว',
          view: 'healing',
          badge: 'อ่อนโยนต่อใจ',
          priority: 'secondary',
        },
      ],
      highStressWarning:
        '⚠️ ข้อควรคำนึงด้านความปลอดภัย: เนื่องจากความเครียดอยู่ในระดับสูง กิจกรรมในแอปใช้เพื่อช่วยให้ผ่อนคลายเบื้องต้นเท่านั้น ไม่สามารถทดแทนการประเมินหรือการดูแลจากนักจิตวิทยา แพทย์ หรืออาจารย์ที่ปรึกษาได้',
    };
  }

  if (tier === 'moderate') {
    return {
      tier,
      tierMeta,
      primaryView: hasQuickBreak ? 'games' : 'mindquest',
      primaryLabel: hasQuickBreak
        ? 'เริ่มพักสมองด้วยเกมแตะฟองสบู่'
        : 'เริ่มภารกิจ Calm & Strong Mind',
      recommendedMqGames: [2, 5, 3, 6],
      recommendedRelaxTab: hasQuickBreak ? 'bubble' : 'quiz',
      recommendedHealingTab: hasSleepNeed
        ? 'sleepmusic'
        : hasVentNeed
          ? 'journal'
          : 'affirmations',
      actionCards: [
        {
          id: 'mq_breath_pmr',
          icon: '💪',
          title: 'Mind Quest: หายใจ พุท-โธ (เกม 2) & คลายล็อกกล้ามเนื้อ (เกม 5)',
          reason: 'ลดความตึงเครียดทางร่างกายและปรับสมดุลระบบประสาทอย่างเป็นขั้นตอน',
          view: 'mindquest',
          badge: 'แนะนำอันดับ 1',
          priority: 'primary',
        },
        {
          id: 'relax_bubble',
          icon: '🫧',
          title: hasQuickBreak
            ? 'เกมผ่อนคลาย: แตะฟองสบู่คลายเครียด'
            : 'เกมผ่อนคลาย: เลือกคำพูดเชิงบวก (Positive Self-Talk)',
          reason: hasQuickBreak
            ? 'ช่วยเบี่ยงเบนความกังวลระยะสั้นใน 30 วินาทีระหว่างพักอ่านหนังสือ'
            : 'ช่วยปรับมุมมองความกดดันจากการขึ้นวอร์ดหรือการสอบให้ผ่อนคลายขึ้น',
          view: 'games',
          badge: 'ปรับอารมณ์เร็ว',
          priority: 'secondary',
        },
        {
          id: 'healing_custom',
          icon: hasSleepNeed ? '🌙' : '💌',
          title: hasSleepNeed
            ? 'มุมฮีลใจ: เพลงผ่อนคลาย & สุขอนามัยการนอน'
            : 'มุมฮีลใจ: การ์ดกำลังใจ & เขียนระบาย',
          reason: 'เสริมพลังใจและลดการคิดวนซ้ำก่อนเข้านอนหรือหลังเลิกเวร',
          view: 'healing',
          badge: 'ดูแลต่อเนื่อง',
          priority: 'secondary',
        },
      ],
      highStressWarning: null,
    };
  }

  // Normal tier -> Prevention & growth
  return {
    tier,
    tierMeta,
    primaryView: 'mindquest',
    primaryLabel: 'เริ่มเส้นทางป้องกันความเครียด (Mind Quest)',
    recommendedMqGames: [1, 3, 4, 6],
    recommendedRelaxTab: hasQuickBreak ? 'catch' : 'memory',
    recommendedHealingTab: hasSleepNeed ? 'sleepmusic' : 'affirmations',
    actionCards: [
      {
        id: 'mq_prevention',
        icon: '🏅',
        title: 'Mind Quest: จับสัญญาณความเครียด (เกม 1) & หีบพลังใจ (เกม 4)',
        reason: 'เสริมภูมิคุ้มกันทางจิตใจ (Prevention) และสะสมภารกิจครบ 21 วัน',
        view: 'mindquest',
        badge: 'ป้องกันความเครียด',
        priority: 'primary',
      },
      {
        id: 'games_focus',
        icon: '🃏',
        title: 'เกมผ่อนคลาย: จับคู่ภาพฝึกสมาธิ & เก็บหัวใจกำลังใจ',
        reason: 'ช่วยฝึกโฟกัสและความสดชื่นระหว่างเตรียมสอบหรืออ่านตำรา',
        view: 'games',
        badge: 'เสริมสมาธิ',
        priority: 'secondary',
      },
      {
        id: 'mood_track',
        icon: '😊',
        title: 'เช็กอินอารมณ์ & มุมฮีลใจประจำวัน',
        reason: 'บันทึกความรู้สึกสม่ำเสมอเพื่อให้รู้ทันความเปลี่ยนแปลงของใจทุกวัน',
        view: hasSleepNeed ? 'healing' : 'mood',
        badge: 'รักษาสมดุล',
        priority: 'secondary',
      },
    ],
    highStressWarning: null,
  };
}

export interface FollowUpEvaluation {
  outcome: FollowUpOutcome;
  preScore: number;
  postScore: number;
  scoreDiff: number;
  preTier: StressTier;
  postTier: StressTier;
  headline: string;
  summary: string;
  nextStepTitle: string;
  nextStepDesc: string;
  needsProfessionalSupport: boolean;
  recommendedView: ViewName;
  recommendedActionLabel: string;
}

export function evaluatePrePostFollowUp(
  pre: StressTestRecord,
  post: StressTestRecord
): FollowUpEvaluation {
  const scoreDiff = post.score - pre.score;
  const preLevelLabel = classifySt20Level(pre.score, pre.safety).shortLabel;
  const postLevelLabel = classifySt20Level(post.score, post.safety).shortLabel;

  // High risk or worsened triggers institutional follow-up referral
  if (post.safety >= 1 || post.tier === 'high' || post.score >= 30) {
    return {
      outcome: 'high_risk',
      preScore: pre.score,
      postScore: post.score,
      scoreDiff,
      preTier: pre.tier,
      postTier: post.tier,
      headline: '⚠️ พบระดับความเครียดมาก (30–60 คะแนน) หรือสัญญาณเสี่ยง • ต้องพบผู้เชี่ยวชาญ',
      summary: `คะแนน ST-20 Pre-test ${pre.score}/60 (${preLevelLabel}) → Post-test ${post.score}/60 (${postLevelLabel}) ${scoreDiff < 0 ? `(ลดลง ${Math.abs(scoreDiff)} คะแนน แต่ยังอยู่ในเกณฑ์เครียดมาก)` : scoreDiff > 0 ? `(เพิ่มขึ้น +${scoreDiff} คะแนน)` : '(คงที่ในระดับเครียดมาก)'}`,
      nextStepTitle: 'ระบบติดตามผล: ส่งต่อผู้เชี่ยวชาญ Hotline 1323 และคลินิกคลายเครียด',
      nextStepDesc:
        'ความเครียดอยู่ในระดับสูงกว่าปกติมาก (30 คะแนนขึ้นไป) หรือมีข้อคัดกรองความปลอดภัย กรุณาติดต่อหน่วยให้คำปรึกษาของวิทยาลัยพยาบาลบรมราชชนนี กรุงเทพ อาจารย์ที่ปรึกษา สายด่วน Hotline 1323 หรือคลินิกคลายเครียดจากสถานบริการทั่วประเทศทันที โดยไม่ใช้เกมทดแทนการดูแลจากผู้เชี่ยวชาญค่ะ',
      needsProfessionalSupport: true,
      recommendedView: 'assessment',
      recommendedActionLabel: '📞 เปิดช่องทางติดต่ออาจารย์ที่ปรึกษา / Hotline 1323',
    };
  }

  if (scoreDiff > 0) {
    return {
      outcome: 'worsened',
      preScore: pre.score,
      postScore: post.score,
      scoreDiff,
      preTier: pre.tier,
      postTier: post.tier,
      headline: '🔔 ความเครียดหลังทำกิจกรรมเพิ่มขึ้น (+' + scoreDiff + ' คะแนน)',
      summary: `คะแนน ST-20 Pre-test ${pre.score}/60 (${preLevelLabel}) → Post-test ${post.score}/60 (${postLevelLabel}) พบว่าความตึงเครียดเพิ่มขึ้นหลังทำกิจกรรม`,
      nextStepTitle: 'ระบบติดตามผล: หยุดพักจากกิจกรรมที่มีแรงกดดันและขอรับคำปรึกษา',
      nextStepDesc:
        'หากทำกิจกรรมแล้วความเครียดยังเพิ่มขึ้น แสดงว่าปัญหาหรือความเหนื่อยล้าต้องการการรับฟังจากผู้เชี่ยวชาญหรืออาจารย์ที่ปรึกษา แนะนำให้ติดต่อหน่วยให้คำปรึกษาของสถาบัน สายด่วน Hotline 1323 หรือคลินิกคลายเครียดเพื่อดูแลอย่างเหมาะสมค่ะ',
      needsProfessionalSupport: true,
      recommendedView: 'assessment',
      recommendedActionLabel: '📩 ส่งคำขอปรึกษาอาจารย์ที่ปรึกษา / สายด่วน 1323',
    };
  }

  if (scoreDiff < 0) {
    const improvedPoints = Math.abs(scoreDiff);
    return {
      outcome: 'improved',
      preScore: pre.score,
      postScore: post.score,
      scoreDiff,
      preTier: pre.tier,
      postTier: post.tier,
      headline: `📉 ความเครียดลดลงชัดเจน (-${improvedPoints} คะแนน) • ดีขึ้น!`,
      summary: `คะแนน ST-20 Pre-test ${pre.score}/60 (${preLevelLabel}) → Post-test ${post.score}/60 (${postLevelLabel}) แสดงให้เห็นว่ากิจกรรมช่วยผ่อนคลายได้จริง`,
      nextStepTitle: 'ระบบติดตามผล: แนะนำกิจกรรมรักษาสมดุลต่อเนื่อง',
      nextStepDesc:
        post.tier === 'normal'
          ? 'ระดับความเครียดลดลงมาอยู่ในเกณฑ์ปกติแล้ว แนะนำทำภารกิจ Mind Quest ชาเลนจ์ 21 วัน และเช็กอินอารมณ์สม่ำเสมอเพื่อป้องกันความเครียดในระยะยาว'
          : post.score >= 26
            ? 'ความเครียดลดลงแล้วแต่ยังอยู่ในช่วงเครียดปานกลาง (26–29 คะแนน) แนะนำฝึกคลายเครียดทุกวัน วันละ 1–2 ครั้ง ครั้งละ 10 นาที และสามารถปรึกษา Hotline 1323 หรือคลินิกคลายเครียดเพิ่มเติมได้ค่ะ'
            : 'ความเครียดลดลงแล้ว แนะนำฝึกหายใจ พุท-โธ หรือเปิดมุมฮีลใจต่อเนื่องอีก 1–2 วันแล้วประเมินซ้ำอีกครั้งค่ะ',
      needsProfessionalSupport: false,
      recommendedView: post.tier === 'normal' ? 'mindquest' : 'healing',
      recommendedActionLabel:
        post.tier === 'normal' ? '🏅 ทำภารกิจป้องกันใจ 21 วันต่อ' : '🌿 ไปมุมฮีลใจเพื่อผ่อนคลายต่อ',
    };
  }

  // Unchanged in normal or moderate tier
  return {
    outcome: 'unchanged',
    preScore: pre.score,
    postScore: post.score,
    scoreDiff: 0,
    preTier: pre.tier,
    postTier: post.tier,
    headline: `➖ ระดับความเครียดคงที่ (${post.score}/60 คะแนน • ${postLevelLabel})`,
    summary: `คะแนน ST-20 Pre-test ${pre.score}/60 (${preLevelLabel}) → Post-test ${post.score}/60 (${postLevelLabel}) ยังคงอยู่ในระดับเดิม`,
    nextStepTitle:
      post.tier === 'normal'
        ? 'ระบบติดตามผล: รักษาสมดุลด้วยกิจกรรมป้องกันความเครียด'
        : post.score >= 26
          ? 'ระบบติดตามผล: คลายเครียดสม่ำเสมอทุกวัน และพิจารณาปรึกษา Hotline 1323'
          : 'ระบบติดตามผล: ลองปรับกิจกรรมที่ตรงกับร่างกายและจิตใจมากขึ้น',
    nextStepDesc:
      post.tier === 'normal'
        ? 'คุณมีสมดุลที่ดีอยู่แล้ว สามารถเลือกเกมฝึกสมาธิ Mind Quest หรือชาเลนจ์ 21 วันเพื่อคงความแข็งแรงทางใจต่อไปได้ค่ะ'
        : post.score >= 26
          ? 'ความเครียดอยู่ในช่วงเครียดปานกลาง (26–29 คะแนน) ควรคลายเครียดทุกวัน วันละ 1–2 ครั้ง ครั้งละ 10 นาที และสามารถใช้บริการ Hotline 1323 หรือคลินิกคลายเครียดได้ค่ะ'
          : 'ความเครียดสูงกว่าปกติเล็กน้อยยังทรงตัว แนะนำเปลี่ยนมาลองคลายล็อกกล้ามเนื้อ (เกม 5) หรือฟังเพลงช่วยการนอนหลับ และหากยังเครียดต่อเนื่อง 3–5 วันควรปรึกษาอาจารย์ที่ปรึกษาค่ะ',
    needsProfessionalSupport: false,
    recommendedView: post.tier === 'normal' ? 'mindquest' : 'healing',
    recommendedActionLabel:
      post.tier === 'normal' ? '🏅 ไปต่อที่ Mind Quest 21 วัน' : '🌙 ลองกิจกรรมผ่อนคลายในมุมฮีลใจ',
  };
}

export interface AchievementBadge {
  id: string;
  emoji: string;
  title: string;
  desc: string;
  unlocked: boolean;
}

export function computeEngagementSummary(state: AppState): {
  activeDaysCount: number;
  badges: AchievementBadge[];
  unlockedCount: number;
} {
  const { completedCount } = get21DayStats(state.challenge21);
  const pre = state.stressPre;
  const post = state.stressPost;
  const stressReduced = Boolean(pre && post && post.score < pre.score);

  const uniqueDates = new Set<string>(state.challenge21.completedDates || []);
  state.moodHistory.forEach((m) => {
    const d = new Date(m.timestamp);
    uniqueDates.add(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
  });

  const badges: AchievementBadge[] = [
    {
      id: 'pre_screen',
      emoji: '🩺',
      title: 'ก้าวแรกดูแลใจ',
      desc: 'ผ่านการคัดกรองความเครียด Pre-test',
      unlocked: Boolean(pre),
    },
    {
      id: 'first_quest',
      emoji: '🪷',
      title: 'นักฝึกสติมือใหม่',
      desc: 'ผ่านกิจกรรม Mind Quest อย่างน้อย 2 เกม',
      unlocked: state.mindQuest.completedGames.length >= 2,
    },
    {
      id: 'pre_post_drop',
      emoji: '📉',
      title: 'ใจเบาลงกว่าเดิม',
      desc: 'ผล Post-test ลดลงเทียบกับ Pre-test',
      unlocked: stressReduced,
    },
    {
      id: 'streak_7',
      emoji: '🔥',
      title: 'วินัยดูแลใจ 7 วัน',
      desc: 'บันทึกภารกิจ 21 วันครบ 7 วันขึ้นไป',
      unlocked: completedCount >= 7,
    },
    {
      id: 'quest_master',
      emoji: '🏅',
      title: 'พิชิตครบ 6 เกม',
      desc: 'ผ่านภารกิจ Mind Quest ครบทั้ง 3 ด่าน',
      unlocked: state.mindQuest.completedGames.length >= 6,
    },
    {
      id: 'cert_21',
      emoji: '🏆',
      title: 'พิชิตภารกิจครบ 21 วัน',
      desc: 'บันทึกครบ 21 วันและผ่าน Mind Quest ครบ 3 สัปดาห์',
      unlocked:
        (completedCount >= 21 && (state.challenge21.weeklyQuestWeeks?.length || 0) >= 3) ||
        state.challenge21.unlockedCert,
    },
  ];

  return {
    activeDaysCount: Math.max(uniqueDates.size, completedCount),
    badges,
    unlockedCount: badges.filter((b) => b.unlocked).length,
  };
}
