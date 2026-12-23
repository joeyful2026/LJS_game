// 캔버스 그림. 좌표는 논리 단위이고, 땅 높이가 y = 0, 위쪽이 음수다.
const INK = "#3a2a22";
const TAU = Math.PI * 2;

// 단계별 배경: 낮 → 노을 → 밤
const SKIES = [
  { sky: "#8fd0f2", low: "#d5effa", hill: "#8ccb8a", far: "#74b8da", ground: "#e9c98f", grass: "#6fb56c" },
  { sky: "#7cc6ee", low: "#e2f3ee", hill: "#7dc280", far: "#69b0d4", ground: "#e9c98f", grass: "#62ab61" },
  { sky: "#f7b27c", low: "#fde2b2", hill: "#a9ac62", far: "#e3946e", ground: "#e2b67c", grass: "#8f9c4d" },
  { sky: "#f0a09c", low: "#fbc9a4", hill: "#8d7f79", far: "#c2707f", ground: "#d3a077", grass: "#7c7466" },
  { sky: "#a9b0e6", low: "#f0b7c6", hill: "#5f6a9a", far: "#686eaf", ground: "#c39a8a", grass: "#56618c" },
];

// 단계마다 옆모습 6장(걷기 → 달리기)이 가로로 이어진 그림. pose는 점프 5장(단계별 표정) + 넘어짐 1장.
const CELL = 167;        // 한 칸의 논리 크기 (캐릭터 키 약 150)
const FOOT = 0.955;      // 칸 안에서 발바닥 높이
export const FRAMES = 6;

export async function loadSprites() {
  const load = async (name) => {
    const img = new Image();
    img.src = `/img/${name}.webp`;
    await img.decode();
    return img;
  };
  const [pose, ...moves] = await Promise.all(["pose", "move1", "move2", "move3", "move4", "move5"].map(load));
  return { pose, moves };
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => {
  const p = hex(a), q = hex(b);
  return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join()})`;
};
// mood는 1~5 사이 실수
export function palette(mood) {
  const i = Math.min(4, Math.floor(mood) - 1), n = Math.min(4, i + 1), t = mood - 1 - i;
  return Object.fromEntries(Object.keys(SKIES[0]).map((k) => [k, mix(SKIES[i][k], SKIES[n][k], t)]));
}

// 스크롤해도 같은 자리에 같은 모양이 나오게 하는 고정 난수
const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

function repeat(scroll, gap, width, draw) {
  const first = Math.floor(scroll / gap) - 1;
  for (let i = first; i * gap - scroll < width + gap; i++) draw(i * gap - scroll, i);
}

export function background(c, W, top, depth, scroll, colors) {
  const g = c.createLinearGradient(0, top, 0, 0);
  g.addColorStop(0, colors.sky); g.addColorStop(1, colors.low);
  c.fillStyle = g; c.fillRect(0, top, W, -top);

  c.fillStyle = "#fff8ea"; c.globalAlpha = 0.8;
  repeat(scroll * 0.06, 340, W, (x, i) => {
    const y = -260 - noise(i) * 170, s = 0.7 + noise(i + 9) * 0.6;
    c.beginPath();
    for (const [dx, dy, r] of [[0, 0, 26], [30, -14, 32], [64, -4, 26], [34, 6, 24]]) {
      c.moveTo(x + dx * s + r * s, y + dy * s); c.arc(x + dx * s, y + dy * s, r * s, 0, TAU);
    }
    c.fill();
  });
  c.globalAlpha = 1;

  c.fillStyle = colors.far;
  repeat(scroll * 0.16, 92, W, (x, i) => {
    const h = 90 + noise(i + 3) * 120;
    c.fillRect(x, -h, 74, h);
    c.save(); c.fillStyle = colors.low; c.globalAlpha = 0.55;
    for (let r = 0; r < Math.floor(h / 34) - 1; r++)
      for (let k = 0; k < 3; k++) if (noise(i * 31 + r * 7 + k) > 0.45) c.fillRect(x + 13 + k * 19, -h + 16 + r * 32, 10, 14);
    c.restore();
  });

  c.fillStyle = colors.hill;
  repeat(scroll * 0.32, 230, W, (x, i) => {
    c.beginPath(); c.ellipse(x + 115, 6, 190, 54 + noise(i + 5) * 46, 0, Math.PI, TAU); c.fill();
  });

  c.fillStyle = colors.ground; c.fillRect(0, 0, W, depth);
  c.fillStyle = colors.grass; c.fillRect(0, 0, W, 13);
  c.fillStyle = INK; c.fillRect(0, -2, W, 4);
  c.globalAlpha = 0.16;
  repeat(scroll, 150, W, (x, i) => {
    c.beginPath(); c.roundRect(x + noise(i) * 80, 36 + noise(i + 2) * 48, 24 + noise(i + 4) * 36, 6, 3); c.fill();
  });
  c.globalAlpha = 1;
  repeat(scroll, 410, W, (x, i) => flower(c, x + noise(i + 11) * 260));
}

function flower(c, x) {
  c.strokeStyle = "#66713a"; c.lineWidth = 3; c.lineCap = "round";
  c.beginPath(); c.moveTo(x, 0); c.quadraticCurveTo(x + 2, -12, x + 7, -22); c.stroke();
  c.fillStyle = "#f6bd3c"; c.beginPath();
  for (let k = 0; k < 5; k++) c.arc(x + 7 + Math.cos(k * TAU / 5) * 5, -24 + Math.sin(k * TAU / 5) * 5, 4.4, 0, TAU);
  c.fill();
  c.fillStyle = "#9a6417"; c.beginPath(); c.arc(x + 7, -24, 3, 0, TAU); c.fill();
}

// cycle: 두 걸음을 1로 센 걸음 수
export function character(c, sprites, level, x, { y = 0, vy = 0, cycle = 0, fallen = false }) {
  c.fillStyle = "rgba(58,42,34,.2)";
  c.beginPath(); c.ellipse(x, 5, Math.max(14, 36 - y * 0.1), 6, 0, 0, TAU); c.fill();

  const air = y > 0 && !fallen;
  const img = fallen || air ? sprites.pose : sprites.moves[level - 1];
  const frame = fallen ? 5 : air ? level - 1 : Math.floor(cycle * FRAMES) % FRAMES;
  const size = img.naturalHeight;
  c.save();
  c.translate(x, -y);
  if (air) c.rotate(-vy * 0.00012);
  c.drawImage(img, frame * size, 0, size, size, -CELL / 2, -CELL * FOOT, CELL, CELL);
  c.restore();
}

function outline(c, fill, path) {
  c.beginPath(); path(); c.fillStyle = fill; c.fill(); c.stroke();
}

const ART = {
  papers(c, w, h) {
    for (let i = 0; i < 4; i++) outline(c, i % 2 ? "#fff8ea" : "#f1e2c4", () => c.roundRect([0, 5, 1, 4][i], -h / 4 * (i + 1), w - 6, h / 4, 2));
    c.fillStyle = "#cf4640"; c.beginPath(); c.roundRect(w * 0.55, -h + 3, 18, 5, 2); c.fill();
  },
  cone(c, w, h) {
    outline(c, "#f08a3c", () => { c.moveTo(w / 2 - 6, -h); c.lineTo(w / 2 + 6, -h); c.lineTo(w - 7, -9); c.lineTo(7, -9); c.closePath(); });
    c.fillStyle = "#fff8ea"; c.beginPath(); c.moveTo(w / 2 - 11, -h * 0.62); c.lineTo(w / 2 + 11, -h * 0.62); c.lineTo(w / 2 + 14, -h * 0.4); c.lineTo(w / 2 - 14, -h * 0.4); c.fill();
    outline(c, "#d9702a", () => c.roundRect(0, -10, w, 10, 3));
  },
  clock(c, w, h) {
    const r = w / 2 - 2, y = -r - 5;
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(w / 2 + s * 14, y + 18); c.lineTo(w / 2 + s * 20, 0); c.stroke();
      outline(c, "#f6bd3c", () => c.arc(w / 2 + s * 15, -h + 11, 10, 0, TAU));
    }
    outline(c, "#cf4640", () => c.arc(w / 2, y, r, 0, TAU));
    outline(c, "#fff8ea", () => c.arc(w / 2, y, r - 8, 0, TAU));
    c.beginPath(); c.moveTo(w / 2, y - 12); c.lineTo(w / 2, y); c.lineTo(w / 2 + 8, y + 4); c.stroke();
  },
  cactus(c, w, h) {
    outline(c, "#5fa362", () => c.roundRect(3, -h * 0.72, 14, 24, 7));
    outline(c, "#5fa362", () => c.roundRect(w - 17, -h * 0.84, 14, 28, 7));
    outline(c, "#6fb56c", () => c.roundRect(w / 2 - 12, -h, 24, h - 20, 12));
    c.fillStyle = "#fff8ea";
    for (const [x, y] of [[-4, -h + 16], [5, -h + 27], [-4, -h + 39]]) c.fillRect(w / 2 + x, y, 3, 5);
    outline(c, "#cf7a4c", () => { c.moveTo(6, -27); c.lineTo(w - 6, -27); c.lineTo(w - 11, 0); c.lineTo(11, 0); c.closePath(); });
  },
  box(c, w, h) {
    outline(c, "#d6a368", () => c.roundRect(0, -h, w, h, 3));
    c.fillStyle = "#f1d9a8"; c.fillRect(w / 2 - 8, -h + 2, 16, h - 4);
    c.beginPath(); c.moveTo(0, -h + 15); c.lineTo(w, -h + 15); c.stroke();
  },
  bird(c, w, h, now) {
    const flap = Math.sin(now / 70), y = -h / 2;
    outline(c, "#5d6fa8", () => { c.moveTo(w - 16, y - 2); c.lineTo(w, y - 9); c.lineTo(w - 2, y + 7); c.closePath(); });
    outline(c, "#f6bd3c", () => { c.moveTo(12, y - 5); c.lineTo(-2, y + 1); c.lineTo(12, y + 6); c.closePath(); });
    outline(c, "#7f93cf", () => c.ellipse(w / 2 - 2, y, 23, 14, 0, 0, TAU));
    outline(c, "#5d6fa8", () => { c.moveTo(w / 2 - 6, y - 3); c.quadraticCurveTo(w / 2 + 6, y - 24 * flap, w / 2 + 20, y - 20 * flap); c.lineTo(w / 2 + 12, y + 1); c.closePath(); });
    c.fillStyle = INK; c.beginPath(); c.arc(19, y - 4, 2.6, 0, TAU); c.fill();
  },
  boxes(c, w) {
    ART.box(c, 58, 44);
    c.save(); c.translate(56, 0); ART.box(c, w - 56, 40); c.restore();
    c.save(); c.translate(26, -43); ART.box(c, 56, 35); c.restore();
  },
};

export function obstacle(c, o, x, now) {
  c.save(); c.translate(x, -o.y);
  c.strokeStyle = INK; c.lineWidth = 3.5; c.lineJoin = c.lineCap = "round";
  ART[o.kind](c, o.w, o.h, now);
  c.restore();
}

export function recordFlag(c, x, label) {
  c.save();
  c.strokeStyle = INK; c.lineWidth = 4; c.lineCap = "round";
  c.beginPath(); c.moveTo(x, 0); c.lineTo(x, -250); c.stroke();
  c.font = "800 18px Pretendard, sans-serif"; c.textBaseline = "middle";
  const w = c.measureText(label).width + 28;
  c.lineWidth = 3.5; c.lineJoin = "round";
  outline(c, "#f6bd3c", () => c.roundRect(x, -252, w, 38, 4));
  c.fillStyle = INK; c.fillText(label, x + 14, -232);
  c.restore();
}
