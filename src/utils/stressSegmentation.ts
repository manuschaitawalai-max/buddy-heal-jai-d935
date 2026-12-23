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

export const SPST20_MAX_SCORE = 100;
export const SPST20_QUESTION_COUNT = 20;

export type Spst20LevelId = 'low' | 'moderate' | 'high' | 'severe';

export interface Spst20LevelMeta {
  id: Spst20LevelId;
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

export const SPST20_LEVEL_META: Record<Spst20LevelId, Spst20LevelMeta> = {
  low: {
    id: 'low',
    mappedTier: 'normal',
    scoreRangeText: '0–23 คะแนน',
    shortLabel: 'ความเครียดระดับน้อย',
    officialLabel: 'ความเครียดระดับน้อย',
    interpretation:
      'ท่านมีความเครียดอยู่ในระดับน้อยและหายไปได้ในระยะเวลาสั้น ๆ เป็นความเครียดที่เกิดขึ้นได้ในชีวิตประจำวันและสามารถปรับตัวกับสถานการณ์ต่าง ๆ ได้อย่างเหมาะสม ความเครียดในระดับนี้ถือว่ามีประโยชน์ในการดำเนินชีวิตประจำวัน เป็นแรงจูงใจที่นำไปสู่ความสำเร็จในชีวิตได้',
    selfCareAdvice:
      'รักษาสมดุลที่ดีนี้ต่อไปด้วยการเช็กอินอารมณ์ประจำวันและสะสมภารกิจเสริมภูมิคุ้มกันทางใจ (Prevention) อย่างต่อเนื่องค่ะ',
    serviceGuidance: 'อยู่ในระดับน้อย สามารถดูแลและเสริมภูมิคุ้มกันทางใจด้วยตนเองต่อเนื่อง',
    needsHotlineOrClinic: false,
    mustConsultUrgently: false,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    cardClass: 'bg-emerald-50/70 border-emerald-200 text-emerald-950',
  },
  moderate: {
    id: 'moderate',
    mappedTier: 'moderate',
    scoreRangeText: '24–41 คะแนน',
    shortLabel: 'ความเครียดระดับปานกลาง',
    officialLabel: 'ความเครียดระดับปานกลาง (อยู่ในเกณฑ์ปกติ)',
    interpretation:
      'ท่านมีความเครียดในระดับปานกลางเกิดขึ้นได้ในชีวิตประจำวันเนื่องจากมีสิ่งคุกคามหรือเหตุการณ์ที่ทำให้เครียด อาจรู้สึกวิตกกังวลหรือกลัว ถือว่าอยู่ในเกณฑ์ปกติ ความเครียดระดับนี้ไม่ก่อให้เกิดอันตรายหรือเป็นผลเสียต่อการดำเนินชีวิต',
    selfCareAdvice:
      'ท่านสามารถผ่อนคลายความเครียดด้วยการทำกิจกรรมที่เพิ่มพลัง เช่น ออกกำลังกาย เล่นกีฬา ทำสิ่งที่สนุกสนานเพลิดเพลิน เช่น ฟังเพลง อ่านหนังสือ ทำงานอดิเรก หรือพูดคุยระบายความไม่สบายใจกับผู้ที่ไว้วางใจ',
    serviceGuidance: 'ระดับความเครียด 24–41 คะแนน (ระดับปานกลาง) สามารถผ่อนคลายความเครียดด้วยตนเองผ่านกิจกรรมที่ช่วยเพิ่มพลังและพูดคุยกับผู้ที่ไว้วางใจ',
    needsHotlineOrClinic: false,
    mustConsultUrgently: false,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    cardClass: 'bg-amber-50/70 border-amber-200 text-amber-950',
  },
  high: {
    id: 'high',
    mappedTier: 'high',
    scoreRangeText: '42–61 คะแนน',
    shortLabel: 'ความเครียดระดับสูง',
    officialLabel: 'ความเครียดระดับสูง',
    interpretation:
      'ท่านมีความเครียดในระดับสูง เป็นระดับที่ท่านได้รับความเดือดร้อนจากสิ่งต่าง ๆ หรือเหตุการณ์รอบตัว ทำให้วิตกกังวล กลัว รู้สึกขัดแย้งหรืออยู่ในสถานการณ์ที่แก้ไข จัดการปัญหานั้นไม่ได้ ปรับความรู้สึกด้วยความลำบาก จะส่งผลต่อการใช้ชีวิตประจำวัน และการเจ็บป่วย เช่น ความดันโลหิตสูง เป็นแผลในกระเพาะอาหาร ฯลฯ',
    selfCareAdvice:
      'สิ่งที่ท่านต้องรีบทำเมื่อมีความเครียดในระดับนี้คือ คลายเครียดด้วยวิธีที่ทำได้ง่ายแต่ได้ผลดีคือ การฝึกหายใจ คลายเครียด พูดคุยระบายความเครียดกับผู้ไว้วางใจ หาสาเหตุหรือปัญหาที่ทำให้เครียดและหาวิธีแก้ไข',
    serviceGuidance:
      'หากท่านไม่สามารถจัดการคลายเครียดด้วยตนเองได้ ควรปรึกษากับผู้ให้การปรึกษาในหน่วยงานต่าง ๆ หน่วยให้คำปรึกษาของสถาบัน หรือสายด่วนสุขภาพจิต 1323',
    needsHotlineOrClinic: true,
    mustConsultUrgently: false,
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-300',
    cardClass: 'bg-orange-50/80 border-orange-300 text-orange-950',
  },
  severe: {
    id: 'severe',
    mappedTier: 'high',
    scoreRangeText: '62 คะแนนขึ้นไป',
    shortLabel: 'ความเครียดระดับรุนแรง',
    officialLabel: 'ความเครียดระดับรุนแรง',
    interpretation:
      'ท่านมีความเครียดในระดับรุนแรง เป็นความเครียดระดับสูงที่เกิดต่อเนื่องหรือท่านกำลังเผชิญกับวิกฤตของชีวิต เช่น เจ็บป่วยรุนแรง เรื้อรังมีความพิการ สูญเสียคนรัก ทรัพย์สินหรือสิ่งที่รัก ความเครียดระดับนี้ส่งผลทำให้เจ็บป่วยทางกายและสุขภาพจิต ชีวิตไม่มีความสุข ความคิดฟุ้งซ่าน การตัดสินใจไม่ดี ยับยั้งอารมณ์ไม่ได้',
    selfCareAdvice:
      'ความเครียดระดับนี้ถ้าปล่อยไว้จะเกิดผลเสียทั้งต่อตนเองและคนใกล้ชิด ควรได้รับการช่วยเหลือจากผู้ให้การปรึกษาอย่างรวดเร็ว เช่น ทางโทรศัพท์ (สายด่วนสุขภาพจิต 1323) หน่วยให้คำปรึกษาของสถาบัน อาจารย์ที่ปรึกษา หรือผู้ให้การปรึกษาในหน่วยงานต่าง ๆ',
    serviceGuidance:
      'ระดับความเครียด 62 คะแนนขึ้นไป (ระดับรุนแรง) ควรได้รับการช่วยเหลือจากผู้ให้การปรึกษาอย่างรวดเร็ว เช่น ทางโทรศัพท์ (Hotline 1323) หรือผู้ให้การปรึกษาในหน่วยงานต่าง ๆ',
    needsHotlineOrClinic: true,
    mustConsultUrgently: true,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
    cardClass: 'bg-rose-50/85 border-rose-300 text-rose-950',
  },
};

export const SPST20_LEVEL_LIST: Spst20LevelMeta[] = [
  SPST20_LEVEL_META.low,
  SPST20_LEVEL_META.moderate,
  SPST20_LEVEL_META.high,
  SPST20_LEVEL_META.severe,
];

export function scoreSpst20(answers: number[]): number {
  let total = 0;
  for (let i = 0; i < SPST20_QUESTION_COUNT; i++) {
    const raw = Number(answers[i] ?? 0);
    const clamped = Number.isFinite(raw) ? Math.min(5, Math.max(0, Math.round(raw))) : 0;
    total += clamped;
  }
  return total;
}

export function classifySpst20Level(score: number, safety = 0): Spst20LevelMeta {
  const cleanScore = Number.isFinite(score) ? Math.min(SPST20_MAX_SCORE, Math.max(0, score)) : 0;
  const cleanSafety = Number.isFinite(safety) ? safety : 0;
  if (cleanSafety >= 1 || cleanScore >= 62) return SPST20_LEVEL_META.severe;
  if (cleanScore >= 42) return SPST20_LEVEL_META.high;
  if (cleanScore >= 24) return SPST20_LEVEL_META.moderate;
  return SPST20_LEVEL_META.low;
}

export const STRESS_TIER_META: Record<StressTier, StressTierMeta> = {
  normal: {
    tier: 'normal',
    thaiLabel: 'ระดับน้อย',
    badgeText: 'ระดับน้อย (Prevention Path)',
    scoreRangeText: '0–23 คะแนน (ความเครียดระดับน้อย) และไม่มีข้อคัดกรองความปลอดภัย',
    careRole: 'การป้องกันความเครียดและเสริมภูมิคุ้มกันทางใจ (Prevention)',
    summary:
      'ความเครียดของคุณอยู่ในระดับน้อยและหายไปได้ในระยะเวลาสั้น ๆ สามารถปรับตัวกับสถานการณ์ต่าง ๆ ได้อย่างเหมาะสม เหมาะสำหรับกิจกรรมเชิงป้องกันเพื่อเสริมความยืดหยุ่นทางจิตใจ (Resilience) และสะสมนิสัยดูแลใจต่อเนื่อง 21 วัน',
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
    thaiLabel: 'ระดับปานกลาง',
    badgeText: 'ระดับปานกลาง (Balance & Relief)',
    scoreRangeText: '24–41 คะแนน (ความเครียดระดับปานกลาง) และไม่มีข้อคัดกรองความปลอดภัย',
    careRole: 'การผ่อนคลายความเครียดด้วยกิจกรรมเพิ่มพลังและพูดคุยกับผู้ที่ไว้วางใจ',
    summary:
      'ความเครียดอยู่ในระดับปานกลาง (24–41 คะแนน) ถือว่าอยู่ในเกณฑ์ปกติ ไม่ก่อให้เกิดอันตราย สามารถผ่อนคลายความเครียดด้วยการทำกิจกรรมที่เพิ่มพลัง เช่น ออกกำลังกาย ฟังเพลง อ่านหนังสือ ทำงานอดิเรก หรือพูดคุยระบายกับผู้ที่ไว้วางใจ',
    pathwayTitle: 'เส้นทางแนะนำ: ผ่อนคลายความตึงเครียด + เติมพลังใจ',
    pathwaySteps: [
      '1. เริ่มด้วยกิจกรรมลดความตึงตัว: ฝึกหายใจ พุท-โธ (เกม 2) และคลายล็อกกล้ามเนื้อ (เกม 5)',
      '2. ทำกิจกรรมที่สนุกสนานเพลิดเพลิน เช่น เกมแตะฟองสบู่ ฟังเพลงผ่อนคลาย หรือเขียนระบายในมุมฮีลใจ',
      '3. ปรับมุมมองและพูดคุยระบายความไม่สบายใจกับผู้ที่ไว้วางใจอย่างสม่ำเสมอ',
    ],
    cardBorder: 'border-amber-300',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    titleColor: 'text-amber-700',
    surfaceBg: 'bg-amber-50/70',
    requiresClinicalSafetyNotice: false,
  },
  high: {
    tier: 'high',
    thaiLabel: 'ระดับสูง–รุนแรง',
    badgeText: 'ระดับสูง–รุนแรง (Gentle Relief & Professional Support)',
    scoreRangeText: '42–61 คะแนน (ระดับสูง), 62 คะแนนขึ้นไป (ระดับรุนแรง) หรือมีข้อคัดกรองความปลอดภัย ≥ 1',
    careRole: 'การฝึกหายใจคลายเครียดเร่งด่วนและส่งต่อผู้ให้การปรึกษา / สายด่วน 1323 อย่างปลอดภัย',
    summary:
      'คุณมีความเครียดอยู่ในระดับสูง (42–61 คะแนน) หรือระดับรุนแรง (62 คะแนนขึ้นไป) หรือมีสัญญาณความเสี่ยง ซึ่งส่งผลต่อชีวิตประจำวันและสุขภาพกาย–ใจ ควรรีบฝึกหายใจคลายเครียด พูดคุยกับผู้ไว้วางใจ และขอรับการช่วยเหลือจากผู้ให้การปรึกษาในหน่วยงานต่าง ๆ หน่วยให้คำปรึกษาของสถาบัน หรือสายด่วน 1323',
    pathwayTitle: 'เส้นทางแนะนำ: ฝึกหายใจคลายเครียด + ติดต่อผู้ให้การปรึกษา / สายด่วน 1323',
    pathwaySteps: [
      '1. รีบติดต่อผู้ให้การปรึกษา หน่วยให้คำปรึกษาของสถาบัน (BCNB) อาจารย์ที่ปรึกษา หรือสายด่วนสุขภาพจิต 1323 (โดยเฉพาะคะแนน 62 ขึ้นไปควรติดต่ออย่างรวดเร็ว)',
      '2. คลายเครียดเบื้องต้นด้วยวิธีที่ทำได้ง่ายและอ่อนโยน: ฝึกหายใจ พุท-โธ (เกม 2), ฟังเสียงผ่อนคลาย, พูดคุยระบายกับผู้ไว้วางใจ',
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
  if (cleanSafety >= 1 || cleanScore >= 42) return 'high';
  if (cleanScore >= 24) return 'moderate';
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
  const preLevelLabel = classifySpst20Level(pre.score, pre.safety).shortLabel;
  const postLevelLabel = classifySpst20Level(post.score, post.safety).shortLabel;

  // High (42-61), Severe (62-100), or Safety>=1 triggers institutional follow-up referral
  if (post.safety >= 1 || post.tier === 'high' || post.score >= 42) {
    const isSevere = post.safety >= 1 || post.score >= 62;
    return {
      outcome: 'high_risk',
      preScore: pre.score,
      postScore: post.score,
      scoreDiff,
      preTier: pre.tier,
      postTier: post.tier,
      headline: isSevere
        ? '⚠️ พบความเครียดระดับรุนแรง (62 คะแนนขึ้นไป) หรือสัญญาณเสี่ยง • ควรพบผู้เชี่ยวชาญอย่างรวดเร็ว'
        : '⚠️ พบความเครียดระดับสูง (42–61 คะแนน) • ควรรีบคลายเครียดและปรึกษาผู้เชี่ยวชาญ',
      summary: `คะแนน SPST-20 Pre-test ${pre.score}/100 (${preLevelLabel}) → Post-test ${post.score}/100 (${postLevelLabel}) ${scoreDiff < 0 ? `(ลดลง ${Math.abs(scoreDiff)} คะแนน แต่ยังอยู่ในเกณฑ์${postLevelLabel})` : scoreDiff > 0 ? `(เพิ่มขึ้น +${scoreDiff} คะแนน)` : `(คงที่ในระดับ${postLevelLabel})`}`,
      nextStepTitle: isSevere
        ? 'ระบบติดตามผล: ส่งต่อผู้ให้การปรึกษาอย่างรวดเร็ว / สายด่วน 1323'
        : 'ระบบติดตามผล: ฝึกหายใจคลายเครียดและพิจารณาปรึกษาผู้ให้การปรึกษา',
      nextStepDesc: isSevere
        ? 'ความเครียดอยู่ในระดับรุนแรง (62 คะแนนขึ้นไป) หรือมีข้อคัดกรองความปลอดภัย กรุณาติดต่อหน่วยให้คำปรึกษาของวิทยาลัยพยาบาลบรมราชชนนี กรุงเทพ อาจารย์ที่ปรึกษา สายด่วนสุขภาพจิต 1323 หรือผู้ให้การปรึกษาในหน่วยงานต่าง ๆ อย่างรวดเร็ว โดยไม่ใช้เกมทดแทนการดูแลจากผู้เชี่ยวชาญค่ะ'
        : 'ความเครียดอยู่ในระดับสูง (42–61 คะแนน) แนะนำให้รีบฝึกหายใจคลายเครียด พูดคุยระบายกับผู้ไว้วางใจ หาสาเหตุและวิธีแก้ไข หากไม่สามารถจัดการด้วยตนเองได้ควรปรึกษาผู้ให้การปรึกษาในหน่วยงานต่าง ๆ หรือสายด่วน 1323 ค่ะ',
      needsProfessionalSupport: true,
      recommendedView: 'assessment',
      recommendedActionLabel: '📞 เปิดช่องทางติดต่อผู้ให้การปรึกษา / สายด่วน 1323',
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
      summary: `คะแนน SPST-20 Pre-test ${pre.score}/100 (${preLevelLabel}) → Post-test ${post.score}/100 (${postLevelLabel}) พบว่าความตึงเครียดเพิ่มขึ้นหลังทำกิจกรรม`,
      nextStepTitle: 'ระบบติดตามผล: หยุดพักจากกิจกรรมที่มีแรงกดดันและขอรับคำปรึกษา',
      nextStepDesc:
        'หากทำกิจกรรมแล้วความเครียดยังเพิ่มขึ้น แสดงว่าปัญหาหรือความเหนื่อยล้าต้องการการรับฟังจากผู้เชี่ยวชาญหรืออาจารย์ที่ปรึกษา แนะนำให้ติดต่อหน่วยให้คำปรึกษาของสถาบัน สายด่วน 1323 หรือผู้ให้การปรึกษาเพื่อดูแลอย่างเหมาะสมค่ะ',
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
      summary: `คะแนน SPST-20 Pre-test ${pre.score}/100 (${preLevelLabel}) → Post-test ${post.score}/100 (${postLevelLabel}) แสดงให้เห็นว่ากิจกรรมช่วยผ่อนคลายได้จริง`,
      nextStepTitle: 'ระบบติดตามผล: แนะนำกิจกรรมรักษาสมดุลต่อเนื่อง',
      nextStepDesc:
        post.tier === 'normal'
          ? 'ระดับความเครียดลดลงมาอยู่ในระดับน้อยแล้ว แนะนำทำภารกิจ Mind Quest ชาเลนจ์ 21 วัน และเช็กอินอารมณ์สม่ำเสมอเพื่อป้องกันความเครียดในระยะยาว'
          : 'ความเครียดลดลงแล้วและอยู่ในระดับปานกลาง (24–41 คะแนน) แนะนำทำกิจกรรมที่เพิ่มพลัง เช่น ออกกำลังกาย ฟังเพลง อ่านหนังสือ ทำงานอดิเรก หรือพูดคุยระบายกับผู้ที่ไว้วางใจต่อเนื่องค่ะ',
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
    headline: `➖ ระดับความเครียดคงที่ (${post.score}/100 คะแนน • ${postLevelLabel})`,
    summary: `คะแนน SPST-20 Pre-test ${pre.score}/100 (${preLevelLabel}) → Post-test ${post.score}/100 (${postLevelLabel}) ยังคงอยู่ในระดับเดิม`,
    nextStepTitle:
      post.tier === 'normal'
        ? 'ระบบติดตามผล: รักษาสมดุลด้วยกิจกรรมป้องกันความเครียด'
        : 'ระบบติดตามผล: ผ่อนคลายด้วยกิจกรรมเพิ่มพลังและพูดคุยกับผู้ที่ไว้วางใจ',
    nextStepDesc:
      post.tier === 'normal'
        ? 'คุณมีสมดุลที่ดีอยู่แล้ว สามารถเลือกเกมฝึกสมาธิ Mind Quest หรือชาเลนจ์ 21 วันเพื่อคงความแข็งแรงทางใจต่อไปได้ค่ะ'
        : 'ความเครียดอยู่ในระดับปานกลาง (24–41 คะแนน) ถือว่าอยู่ในเกณฑ์ปกติ แนะนำผ่อนคลายด้วยกิจกรรมที่ชอบ เช่น ออกกำลังกาย ฟังเพลง ทำงานอดิเรก หรือพูดคุยระบายความไม่สบายใจกับผู้ที่ไว้วางใจค่ะ',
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
