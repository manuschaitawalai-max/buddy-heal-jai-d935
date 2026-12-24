import { useEffect, useRef, useState } from 'react';

interface MuscleRelaxationAnimationProps {
  setIndex: number;
  stepIdx: number;
  running: boolean;
  timerSec: number;
}

interface PoseParams {
  hx: number;
  hy: number;
  ha: number;
  hs: number;
  cu: number;
  sh: number;
  ch: number;
  hd: number;
  zm: number;
  ey: number;
  sq: number;
  br: number;
  sm: number;
  mo: number;
  wv: number;
  el: number;
  tr: number;
  up: number;
  ar: number;
  ht: number;
  sr: number;
  ta: number;
}

type PosePair = [PoseParams, Partial<PoseParams>];

const LN = '#6B4A45';
const SK = '#FFE3D3';
const SK2 = '#FFCDB8';
const HR = '#6A4237';
const HR2 = '#8A5A49';
const UN = '#3A9FDB';
const UN2 = '#2480BC';
const WH = '#fff';
const SH = '#D3D2EE';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const cl = (x: number) => Math.max(0, Math.min(1, x));
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

// hx,hy มือ • ha มุมมือ • cu กำมือ • sh ยกไหล่ • ch พองอก • zm ซูมหน้า • ey ลืมตา • sq หลับตาปี๋ • br ขมวดคิ้ว • sm ยิ้ม • mo ปากจู๋ • wv ปากเบ้ • el ข้อศอก
// ht เอียงศีรษะ • sr หมุนไหล่ • ta ลูกศรเอียงคอ (ใช้กับชุดท่าที่ 2)
const REST: PoseParams = {
  hx: 68,
  hy: 256,
  ha: 2.9,
  hs: 0.92,
  cu: 0.5,
  sh: 0,
  ch: 0,
  hd: 0,
  zm: 1,
  ey: 1,
  sq: 0,
  br: 0,
  sm: 1,
  mo: 0,
  wv: 0,
  el: 14,
  tr: 0,
  up: 0,
  ar: 0,
  ht: 0,
  sr: 0,
  ta: 0,
};

const POSE_SETS: PosePair[][] = [
  // ชุดที่ 1: กำมือ / ยกไหล่ / ขมวดคิ้ว / หายใจเข้า-ออกลึก ๆ
  [
    [
      { ...REST, hx: 93, hy: 180, ha: 0.2, hs: 1.12, cu: 0, el: 26, ey: 0 },
      { hx: 88, hy: 188, ha: 0.06, cu: 1, ey: 0.8, br: 0.3, sm: 0.35, wv: 0.15, tr: 0.5, sh: -3 },
    ],
    [
      { ...REST, sh: 5, ar: 1, ey: 0, up: 1, ch: 0.6 },
      { sh: -23, hy: 236, hx: 69, hd: 4, ey: 0.8, br: 0.3, sm: 0.35, cu: 0.75, up: 0, ch: 0 },
    ],
    [
      { ...REST, zm: 1.42, ey: 0 },
      { ey: 0.62, br: 1, sm: 0.05, wv: 0.35, hd: 2 },
    ],
    [
      { ...REST, hx: 19, hy: 231, ha: -1.15, cu: 0.25, el: 28, ey: 0, mo: 1, sm: 0, hd: 3, up: 1 },
      { ch: 1, sh: -7, hd: -6, mo: 0, sm: 0.7 },
    ],
  ],
  // ชุดที่ 2: เอียงคอขวา / เอียงคอซ้าย / หมุนหัวไหล่ / หายใจหน้าท้อง
  [
    [
      { ...REST, ey: 0, ht: 0, ta: 1 },
      { ht: 0.27, sh: 2, hd: 2, ey: 0.65, sm: 0.75, ta: 1 },
    ],
    [
      { ...REST, ey: 0, ht: 0, ta: -1 },
      { ht: -0.27, sh: 2, hd: 2, ey: 0.65, sm: 0.75, ta: -1 },
    ],
    [
      { ...REST, sh: 4, ey: 0, sr: 1, ch: 0.25 },
      { sh: -14, hy: 242, hx: 72, ey: 0.8, sm: 0.8, sr: 1, ch: 0.55 },
    ],
    [
      { ...REST, hx: 18, hy: 248, ha: -1.25, cu: 0.2, el: 24, ey: 0, mo: 1, sm: 0, hd: 2, up: 1 },
      { ch: 1, sh: -5, hd: -4, mo: 0, sm: 0.75 },
    ],
  ],
];

const CUE_SETS: [string, string][][] = [
  [
    ['✊ กำมือแน่น', '🖐️ คลายมือออก'],
    ['⬆️ ยกไหล่ค้างไว้', '⬇️ ปล่อยไหล่ลง'],
    ['😣 ขมวดคิ้ว', '😊 คลายใบหน้า'],
    ['🌬️ หายใจเข้า', '🍃 หายใจออก'],
  ],
  [
    ['↗️ เอียงศีรษะขวา', '😌 กลับมาตรงกลาง'],
    ['↖️ เอียงศีรษะซ้าย', '😌 กลับมาตรงกลาง'],
    ['🔄 หมุนหัวไหล่ไปด้านหลัง', '🌿 ปล่อยไหล่ผ่อนคลาย'],
    ['🌬️ หายใจเข้า (ท้องป่อง)', '🍃 หายใจออก (ท้องแฟบ)'],
  ],
];

const ARIA_LABELS: string[][] = [
  [
    'ตัวละครสาธิตกำมือแน่นเบา ๆ แล้วคลาย',
    'ตัวละครสาธิตยกบ่าและไหล่ขึ้นแล้วปล่อยลง',
    'ตัวละครสาธิตขมวดหน้าผากเบา ๆ แล้วคลายออก',
    'ตัวละครสาธิตหายใจเข้า–ออกช้า ๆ ทบทวนความสบายกาย',
  ],
  [
    'ตัวละครสาธิตเอียงศีรษะไปทางขวาเบา ๆ แล้วคลาย',
    'ตัวละครสาธิตเอียงศีรษะไปทางซ้ายเบา ๆ แล้วคลาย',
    'ตัวละครสาธิตหมุนหัวไหล่ไปด้านหลังช้า ๆ',
    'ตัวละครสาธิตผ่อนคลายกล้ามเนื้อหน้าท้องและหายใจลึก',
  ],
];

interface CoachState {
  k: number;
  from: number;
  to: number;
  t0: number;
  dur: number;
  setIdx: number;
  pose: number;
  prev: PoseParams | null;
  pt: number;
  cur: PoseParams | null;
  last: number;
  clock: number;
}

function interpolatePose(setIdx: number, pose: number, k: number): PoseParams {
  const safeSet = POSE_SETS[setIdx % POSE_SETS.length];
  const pair = safeSet[pose % safeSet.length];
  const a = pair[0];
  const b: PoseParams = { ...a, ...pair[1] };
  const o = { ...a };
  (Object.keys(a) as (keyof PoseParams)[]).forEach((key) => {
    o[key] = mix(a[key], b[key], k);
  });
  return o;
}

function drawCoach(
  c: CanvasRenderingContext2D,
  W: number,
  p: PoseParams,
  t: number,
  k: number,
  setIdx: number,
  pose: number,
  toVal: number,
  calm: boolean
) {
  const S = W / 300;
  const br = calm ? 0 : Math.sin(t * 1.7);
  const sw = calm ? 0 : Math.sin(t * 0.85) * 1.5;
  const sk = calm ? 0 : Math.sin(t * 40) * 0.5 * p.tr * k;
  const rollY = calm ? 0 : Math.sin(t * 2.4) * 5 * p.sr * k;
  const rollX = calm ? 0 : Math.cos(t * 2.4) * 3.5 * p.sr * k;

  c.setTransform(S, 0, 0, S, 0, 0);
  c.clearRect(0, 0, 300, 345);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  const O = (w = 3) => {
    c.strokeStyle = LN;
    c.lineWidth = w;
    c.stroke();
  };
  const F = (f: string, w = 3) => {
    c.fillStyle = f;
    c.fill();
    if (w) O(w);
  };
  const E = (x: number, y: number, a: number, b: number, f: string, w: number, r = 0) => {
    c.beginPath();
    c.ellipse(x, y, a, b, r, 0, 7);
    F(f, w);
  };

  // ฉากหลัง
  c.fillStyle = 'rgba(255,255,255,.55)';
  c.beginPath();
  c.arc(150, 172, 130 + br * 1.5, 0, 7);
  c.fill();

  c.fillStyle = '#FFC2D4';
  for (let i = 0; i < 5; i++) {
    const a = t * 0.25 + i * 1.257;
    const x = 150 + Math.cos(a) * 132;
    const y = 160 + Math.sin(a) * 140;
    const s = (calm ? 1 : 1 + 0.2 * Math.sin(t * 2 + i)) * (1 - 0.55 * k) * 4;
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.beginPath();
    c.moveTo(0, 1.6);
    c.bezierCurveTo(-3, -0.4, -1.6, -2.4, 0, -0.9);
    c.bezierCurveTo(1.6, -2.4, 3, -0.4, 0, 1.6);
    c.fill();
    c.restore();
  }

  // ลูกศรช่วยบอกทิศ (ท่ายกไหล่)
  if (p.ar > 0.02) {
    const d = mix(1, -1, k);
    const y = 214 - d * (calm ? 0 : ((t * 0.7) % 1) * 14 - 7);
    const a = p.ar * Math.abs(d);
    c.globalAlpha = a;
    c.strokeStyle = k > 0.5 ? '#F0708F' : '#3CB88F';
    c.lineWidth = 6;
    for (const x of [34, 266]) {
      c.beginPath();
      c.moveTo(x, y - d * 13);
      c.lineTo(x, y + d * 13);
      c.moveTo(x - 9, y + d * 4);
      c.lineTo(x, y + d * 13);
      c.lineTo(x + 9, y + d * 4);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  // ลูกศรวงกลม (ท่าหมุนไหล่ชุดที่ 2)
  if (p.sr > 0.02) {
    c.globalAlpha = p.sr * (0.45 + 0.45 * k);
    c.strokeStyle = k > 0.5 ? '#3A9FDB' : '#3CB88F';
    c.lineWidth = 4.5;
    for (const m of [-1, 1]) {
      const cx = 150 + m * 108;
      const cy = 208;
      c.beginPath();
      c.arc(cx, cy, 16, m < 0 ? 0.6 : -2.5, m < 0 ? 5.2 : 2.1);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  // ลูกศรโค้งช่วยบอกทิศเอียงคอ (ชุดที่ 2)
  if (Math.abs(p.ta) > 0.02) {
    const dir = p.ta > 0 ? 1 : -1;
    c.globalAlpha = Math.abs(p.ta) * (0.4 + 0.55 * k);
    c.strokeStyle = k > 0.5 ? '#F0708F' : '#3CB88F';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(150 + dir * 74, 62);
    c.quadraticCurveTo(150 + dir * 106, 82, 150 + dir * 98, 120);
    c.stroke();
    c.globalAlpha = 1;
  }

  c.save();
  c.translate(150, mix(150, 164, cl((p.zm - 1) / 0.42)));
  c.scale(p.zm, p.zm);
  c.translate(-150 + sw * 0.3, -mix(150, 122, cl((p.zm - 1) / 0.42)));

  const sy = 193 + p.sh + rollY + br * 0.8;
  const hy = 118 + p.hd - br * 1.1;
  const tilt = sw * 0.012 + p.ht;
  const head = () => {
    c.translate(150 + sw + sk * 0.5, hy + 52);
    c.rotate(tilt);
    c.translate(-150, -(118 + 52));
  };

  // ผมด้านหลังกับมวยผม
  c.save();
  head();
  E(150, 42, 22, 19, HR, 3);
  c.beginPath();
  c.moveTo(82, 112);
  c.bezierCurveTo(78, 46, 222, 46, 218, 112);
  c.bezierCurveTo(222, 146, 214, 170, 196, 172);
  c.lineTo(104, 172);
  c.bezierCurveTo(86, 170, 78, 146, 82, 112);
  F(HR);
  c.restore();

  // ขา รองเท้า กระโปรงจีบ
  const cw = 1 + 0.13 * p.ch + br * 0.006;
  const X = (x: number) => 150 + (x - 150) * cw;
  const wy = 233 + p.sh * 0.35 + br * 0.4;
  const hm = 299 + p.sh * 0.12;
  const fl = sw * 1.4;

  for (const m of [-1, 1]) {
    c.beginPath();
    c.moveTo(150 + m * 17, 286);
    c.lineTo(150 + m * 17, 322);
    c.strokeStyle = LN;
    c.lineWidth = 19;
    c.stroke();
    c.strokeStyle = SK;
    c.lineWidth = 13;
    c.stroke();
    c.beginPath();
    c.ellipse(150 + m * 20, 327, 15, 8.5, 0, 0, 7);
    F(WH);
  }

  c.beginPath();
  c.moveTo(X(123), wy);
  c.bezierCurveTo(112, wy + 14, 92, hm - 24, 84 + fl, hm);
  for (let i = 0; i < 6; i++) {
    const a = 84 + fl + i * 22;
    c.quadraticCurveTo(a + 11, hm + 9, a + 22, hm);
  }
  c.bezierCurveTo(208, hm - 24, 188, wy + 14, X(177), wy);
  c.closePath();
  F(WH);

  c.strokeStyle = SH;
  c.lineWidth = 3;
  for (let i = 1; i < 6; i++) {
    const v = (i / 6) * 2 - 1;
    c.beginPath();
    c.moveTo(150 + v * 25, wy + 9);
    c.quadraticCurveTo(150 + v * 38, wy + 30, 84 + fl + i * 22, hm - 2);
    c.stroke();
  }

  // คอ เสื้อสีฟ้า
  c.beginPath();
  c.moveTo(138, 164);
  c.lineTo(162, 164);
  c.lineTo(163, sy);
  c.lineTo(137, sy);
  c.closePath();
  F(SK2);

  c.beginPath();
  c.moveTo(X(114), sy + 5);
  c.quadraticCurveTo(X(122), sy - 8, X(136), sy - 9);
  c.lineTo(X(164), sy - 9);
  c.quadraticCurveTo(X(178), sy - 8, X(186), sy + 5);
  c.quadraticCurveTo(X(184), sy + 24, X(177), wy + 3);
  c.lineTo(X(123), wy + 3);
  c.quadraticCurveTo(X(116), sy + 24, X(114), sy + 5);
  c.closePath();
  F(UN);

  // แขน: ไหล่–ข้อศอก–มือ แขนเสื้อพองสีฟ้า ปลายแขนขาว
  const arms = [-1, 1].map((m) => {
    const ax = 150 + m * (34 * cw + rollX);
    const ay = sy + 9;
    const hx = 150 + m * (p.hx + p.ch * 4 + rollX * 0.5) + sk * m;
    const y = p.hy + rollY * 0.6 + br * 0.7 + sk;
    const mx = (ax + hx) / 2 + m * p.el;
    const my = Math.max((ay + y) / 2, mix(ay, y, 0.5)) + p.el * 0.75;
    const q = (u: number): [number, number] => [
      (1 - u) ** 2 * ax + 2 * u * (1 - u) * mx + u * u * hx,
      (1 - u) ** 2 * ay + 2 * u * (1 - u) * my + u * u * y,
    ];
    const seg = (
      a: number,
      b: number,
      w: number,
      s: string,
      cap: CanvasLineCap = 'round'
    ) => {
      c.lineCap = cap;
      c.beginPath();
      c.moveTo(...q(a));
      for (let i = 1; i <= 12; i++) c.lineTo(...q(a + ((b - a) * i) / 12));
      c.strokeStyle = s;
      c.lineWidth = w;
      c.stroke();
      c.lineCap = 'round';
    };
    return { m, ax, ay, hx, y, seg, q };
  });

  for (const { m, ax, ay, seg } of arms) {
    seg(0, 0.42, 30, LN);
    seg(0, 0.42, 24, UN);
    c.fillStyle = UN;
    c.beginPath();
    c.arc(ax - m * 7, ay + 4, 12, 0, 7);
    c.fill();
    seg(0.16, 0.4, 2.5, UN2);
  }

  // เอี๊ยมขาว ขอบเอว ปกเสื้อ กระดุม
  c.beginPath();
  c.moveTo(X(126), sy - 8);
  c.bezierCurveTo(X(133), sy + 6, X(131), sy + 20, X(125), wy + 2);
  c.lineTo(X(175), wy + 2);
  c.bezierCurveTo(X(169), sy + 20, X(167), sy + 6, X(174), sy - 8);
  c.lineTo(X(164), sy - 8);
  c.bezierCurveTo(X(163), sy + 21, X(137), sy + 21, X(136), sy - 8);
  c.closePath();
  F(WH, 2.5);

  c.beginPath();
  c.moveTo(X(122), wy - 1);
  c.quadraticCurveTo(150, wy + 4, X(178), wy - 1);
  c.lineTo(X(179), wy + 7);
  c.quadraticCurveTo(150, wy + 12, X(121), wy + 7);
  c.closePath();
  F(WH, 2.5);

  for (const m of [-1, 1]) {
    c.beginPath();
    c.moveTo(150 + m, sy - 3);
    c.lineTo(150 + m * 14, sy - 14);
    c.lineTo(X(150 + m * 28), sy - 4);
    c.lineTo(X(150 + m * 13), sy + 11);
    c.closePath();
    F(WH, 2.5);
  }
  E(150, sy + 7, 2.8, 2.8, WH, 1.5);

  for (const { m, hx, y, seg, q } of arms) {
    seg(0.5, 1, 20, LN, 'butt');
    seg(0.5, 1, 14.5, SK, 'butt');
    const e = q(0.42);
    const e0 = q(0.3);
    const len = Math.hypot(e[0] - e0[0], e[1] - e0[1]) || 1;
    const ux = (e[0] - e0[0]) / len;
    const uy = (e[1] - e0[1]) / len;
    c.save();
    c.translate(e[0], e[1]);
    c.rotate(Math.atan2(uy, ux));
    c.beginPath();
    c.rect(-1, -14, 13, 28);
    F(WH);
    c.restore();

    c.save();
    c.translate(hx, y);
    c.rotate(p.ha * m);
    c.scale(m * p.hs, p.hs);
    const cu = p.cu;
    const fs: [number, number, number, number][] = [];
    for (let i = 0; i < 4; i++) {
      const s = i - 1.5;
      const a = mix(s * 0.27, s * 0.06, cu);
      const bx = s * mix(6.2, 6.6, cu);
      const by = mix(-9, -6, cu);
      const flen = mix(i === 0 || i === 3 ? 15 : 19, 5, cu);
      fs.push([bx, by, bx + Math.sin(a) * flen, by - Math.cos(a) * flen]);
    }
    const line = (f: [number, number, number, number], w: number, s: string) => {
      c.beginPath();
      c.moveTo(f[0], f[1]);
      c.lineTo(f[2], f[3]);
      c.strokeStyle = s;
      c.lineWidth = w;
      c.stroke();
    };
    const th: [number, number, number, number] = [-9, 3, mix(-23, 2, cu), mix(-8, 1, cu)];
    fs.forEach((f) => line(f, 12.5, LN));
    if (cu < 0.5) line(th, 13, LN);
    c.beginPath();
    c.ellipse(0, 1, 14.5, 13.5, 0, 0, 7);
    F(SK, 5);
    c.fillStyle = SK;
    c.fill();
    fs.forEach((f) => line(f, 7.5, SK));
    if (cu < 0.5) line(th, 8, SK);
    c.globalAlpha = cl(cu * 1.6 - 0.6);
    c.strokeStyle = LN;
    c.lineWidth = 2;
    c.beginPath();
    for (const x of [-6.6, 0, 6.6]) {
      c.moveTo(x, -13);
      c.lineTo(x, -4);
    }
    c.stroke();
    c.globalAlpha = 1;
    if (cu >= 0.5) {
      line(th, 12, LN);
      line(th, 7.5, SK2);
    }
    c.restore();
  }

  // หัว
  c.save();
  head();
  E(88, 124, 9, 11, SK, 3);
  E(212, 124, 9, 11, SK, 3);
  c.beginPath();
  c.moveTo(90, 106);
  c.bezierCurveTo(90, 60, 210, 60, 210, 106);
  c.bezierCurveTo(212, 150, 186, 172, 150, 172);
  c.bezierCurveTo(114, 172, 88, 150, 90, 106);
  F(SK);
  c.fillStyle = `rgba(255,120,150,${0.36 + 0.22 * k})`;
  for (const x of [106, 194]) {
    c.beginPath();
    c.ellipse(x, 143, 11, 7, 0, 0, 7);
    c.fill();
  }

  // ตา
  const bl = !calm && p.ey > 0.6 ? 1 - Math.max(0, 1 - Math.abs((t % 3.7) - 0.12) / 0.12) : 1;
  const op = p.ey * bl;
  for (const m of [-1, 1]) {
    const x = 150 + m * 27;
    const y = 126;
    if (op > 0.16) {
      c.save();
      c.translate(x, y);
      c.scale(1, Math.min(1, op));
      c.beginPath();
      c.ellipse(0, 0, 9.5, 13, 0, 0, 7);
      c.fillStyle = '#4B2F2A';
      c.fill();
      c.beginPath();
      c.ellipse(0, 5, 6.5, 6, 0, 0, 7);
      c.fillStyle = '#9A6552';
      c.fill();
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(-3, -5, 3.9, 0, 7);
      c.arc(3.5, 4, 1.9, 0, 7);
      c.fill();
      c.restore();
      c.beginPath();
      c.moveTo(x - m * 8, y - 12 * op);
      c.quadraticCurveTo(x + m * 4, y - 17 * op, x + m * 13, y - 8 * op);
      O(3.5);
    } else {
      const s = cl(p.sq);
      c.beginPath();
      c.moveTo(x + m * mix(10, 8, s), y + mix(-1, -8, s));
      c.quadraticCurveTo(
        mix(x, x - m * 22, s),
        y + mix(11, 0, s),
        x + m * mix(-10, 8, s),
        y + mix(-1, 8, s)
      );
      O(3.8);
    }
    c.beginPath();
    c.moveTo(150 + m * mix(37, 36, p.br), mix(103, 102, p.br));
    c.quadraticCurveTo(150 + m * 28, mix(97, 104, p.br), 150 + m * mix(19, 15, p.br), mix(102, 112, p.br));
    c.strokeStyle = HR;
    c.lineWidth = 4;
    c.stroke();
  }

  if (p.br > 0.6) {
    c.globalAlpha = cl((p.br - 0.6) * 2.5);
    c.beginPath();
    c.moveTo(147, 96);
    c.lineTo(147, 104);
    c.moveTo(153, 96);
    c.lineTo(153, 104);
    c.strokeStyle = '#F0708F';
    c.lineWidth = 2.5;
    c.stroke();
    c.globalAlpha = 1;
  }

  // ปาก
  if (p.mo > 0.3) {
    c.beginPath();
    c.ellipse(150, 153, mix(3, 5.5, p.mo), mix(1.5, 6.5, p.mo), 0, 0, 7);
    F('#F0708F', 3);
  } else {
    const w = mix(8, 10, p.sm);
    const d = p.sm * 8;
    const v = p.wv * 4;
    c.beginPath();
    c.moveTo(150 - w, 151);
    c.bezierCurveTo(
      150 - w * 0.5,
      151 + d - v * 1.5,
      150 - w * 0.3,
      151 + d + v * 1.5,
      150,
      151 + d * 0.8
    );
    c.bezierCurveTo(
      150 + w * 0.3,
      151 + d - v * 1.5,
      150 + w * 0.5,
      151 + d + v * 1.5,
      150 + w,
      151
    );
    O(3.3);
  }

  // ผมหน้าม้า หมวก
  c.beginPath();
  c.moveTo(84, 118);
  c.bezierCurveTo(78, 46, 222, 46, 216, 118);
  c.bezierCurveTo(208, 112, 202, 100, 199, 88);
  c.bezierCurveTo(186, 99, 168, 98, 160, 84);
  c.bezierCurveTo(146, 100, 118, 102, 104, 90);
  c.bezierCurveTo(101, 102, 94, 112, 84, 118);
  F(HR);

  c.beginPath();
  c.moveTo(103, 80);
  c.quadraticCurveTo(114, 68, 130, 65);
  c.strokeStyle = HR2;
  c.lineWidth = 6;
  c.stroke();

  c.beginPath();
  c.moveTo(114, 64);
  c.quadraticCurveTo(150, 50, 186, 64);
  c.lineTo(192, 42);
  c.quadraticCurveTo(150, 24, 108, 42);
  c.closePath();
  F('#fff');

  c.beginPath();
  c.moveTo(150, 38);
  c.lineTo(150, 54);
  c.moveTo(142, 46);
  c.lineTo(158, 46);
  c.strokeStyle = UN;
  c.lineWidth = 5.5;
  c.lineCap = 'butt';
  c.stroke();
  c.lineCap = 'round';
  c.restore();

  // ลมหายใจ: เม็ดลมไหลเข้า/ออก
  if (p.up > 0.02 && !calm) {
    const inn = (setIdx === 0 && pose === 1) || toVal === 1;
    for (const m of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const u = (t * 0.42 + i / 5) % 1;
        const g = inn ? 1 - u : u;
        c.globalAlpha = p.up * Math.sin(u * Math.PI) * 0.85;
        c.fillStyle = inn ? '#5DB8F2' : '#5CC9A7';
        c.beginPath();
        c.arc(150 + m * (22 + g * 104), 156 + p.hd - Math.sin(g * 2.6) * 20 + (i % 2) * 7, mix(3, 6.5, g), 0, 7);
        c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  c.restore();
}

export function MuscleRelaxationAnimation({
  setIndex,
  stepIdx,
  running,
  timerSec,
}: MuscleRelaxationAnimationProps) {
  const safeSetIdx = setIndex % POSE_SETS.length;
  const safeStepIdx = stepIdx % POSE_SETS[safeSetIdx].length;
  const isBreathStep = safeStepIdx === 3;
  const isFinished = !running && timerSec === 0;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CoachState>({
    k: 0,
    from: 0,
    to: 0,
    t0: 0,
    dur: 1,
    setIdx: safeSetIdx,
    pose: safeStepIdx,
    prev: null,
    pt: 0,
    cur: null,
    last: 0,
    clock: 0,
  });

  const [cueState, setCueState] = useState<{ text: string; tense: boolean }>({
    text: '👀 ดูท่าก่อน แล้วกดทำตาม',
    tense: false,
  });

  const setTarget = (nextSet: number, nextPose: number, tense: boolean) => {
    const st = engineRef.current;
    if (nextSet !== st.setIdx || nextPose !== st.pose) {
      st.prev = st.cur;
      st.pt = st.clock;
      st.setIdx = nextSet;
      st.pose = nextPose;
      st.k = 0;
      st.from = 0;
      st.to = 0;
      st.t0 = st.clock;
    }
    const v = tense ? 1 : 0;
    if (v !== st.to) {
      st.from = st.k;
      st.to = v;
      st.t0 = st.clock;
      st.dur = st.pose === 3 ? 4.9 : tense ? 1.3 : 4;
    }
  };

  // 60fps animation loop for the canvas coach
  useEffect(() => {
    const calm =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    const st = engineRef.current;
    st.last = performance.now();

    const loop = (now: number) => {
      const cv = canvasRef.current;
      if (!cv) return;
      const dt = Math.min(0.05, (now - st.last) / 1000 || 0);
      st.last = now;
      st.clock += dt;

      st.k = mix(st.from, st.to, ease(cl((st.clock - st.t0) / st.dur)));
      const cur = interpolatePose(st.setIdx, st.pose, st.k);
      if (st.prev) {
        const w = ease(cl((st.clock - st.pt) / 0.8));
        if (w >= 1) {
          st.prev = null;
        } else {
          (Object.keys(cur) as (keyof PoseParams)[]).forEach((key) => {
            cur[key] = mix(st.prev![key], cur[key], w);
          });
        }
      }
      st.cur = cur;

      const W = Math.round(cv.clientWidth * Math.min(3, window.devicePixelRatio || 1));
      if (W && cv.width !== W) {
        cv.width = W;
        cv.height = Math.round(W * 1.15);
      }
      if (W) {
        const ctx = cv.getContext('2d');
        if (ctx) {
          drawCoach(ctx, W, cur, st.clock, st.k, st.setIdx, st.pose, st.to, calm);
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Active 15s countdown sync: 5s tense -> 5s relax -> 5s tense
  useEffect(() => {
    if (!running) return;
    const elapsed = Math.max(0, 15 - timerSec);
    const tense = Math.floor(elapsed / 5) !== 1;
    const phaseLeft = 5 - (elapsed % 5);
    setTarget(safeSetIdx, safeStepIdx, tense);
    const [tenseLabel, relaxLabel] = CUE_SETS[safeSetIdx][safeStepIdx];
    setCueState({
      text: `${tense ? tenseLabel : relaxLabel} ${phaseLeft}`,
      tense,
    });
  }, [running, timerSec, safeSetIdx, safeStepIdx]);

  // Idle demo loop & completed state when timer is not running
  useEffect(() => {
    if (running) return;
    if (isFinished) {
      setTarget(safeSetIdx, safeStepIdx, false);
      setCueState({ text: '🌟 เก่งมาก!', tense: false });
      return;
    }

    setTarget(safeSetIdx, safeStepIdx, false);
    setCueState({ text: '👀 ดูท่าก่อน แล้วกดทำตาม', tense: false });

    let demoTense = false;
    let timeoutId = 0;
    const stepDemo = () => {
      demoTense = !demoTense;
      setTarget(safeSetIdx, safeStepIdx, demoTense);
      const [tenseLabel, relaxLabel] = CUE_SETS[safeSetIdx][safeStepIdx];
      setCueState({
        text: demoTense ? tenseLabel : relaxLabel,
        tense: demoTense,
      });
      timeoutId = window.setTimeout(stepDemo, 5000);
    };
    timeoutId = window.setTimeout(stepDemo, 1800);

    return () => window.clearTimeout(timeoutId);
  }, [running, isFinished, safeSetIdx, safeStepIdx]);

  const cueColorClass = cueState.tense
    ? isBreathStep
      ? 'bg-[#E0F2FE] text-[#075985]'
      : 'bg-[#FFE4E6] text-[#9F1239]'
    : 'bg-[#D1FAE5] text-[#065F46]';

  return (
    <div className="flex flex-col items-center gap-2.5">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ARIA_LABELS[safeSetIdx][safeStepIdx]}
        className="block w-full max-w-[300px] aspect-[300/345] mx-auto rounded-[26px] bg-gradient-to-b from-[#D9F1FF] to-[#FFF1E0] shadow-sm"
      />
      <div
        className={`font-display text-lg sm:text-xl font-bold rounded-full px-4 py-1.5 transition-colors ${cueColorClass}`}
      >
        {cueState.text}
      </div>
    </div>
  );
}
