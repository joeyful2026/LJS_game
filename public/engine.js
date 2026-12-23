// 화면과 무관한 게임 규칙. 브라우저와 서버(기록 검증)가 함께 쓴다.
export const PX_PER_M = 50;
export const STEP = 1 / 120;
const V0 = 260, ACCEL = 13, VMAX = 920; // 느린 걸음으로 시작해 50초쯤 최고 속도
const GRAVITY = 2600, JUMP = 980;
const CUT = 760; // 톡 치기만 해도 낮은 장애물은 넘는 높이
const BUFFER = 0.12;

// 플레이어 판정 상자: 그림보다 조금 작게
export const BODY = { left: -20, right: 22, height: 128 };

export const KINDS = {
  papers: { w: 62, h: 46 },
  cone: { w: 46, h: 62 },
  clock: { w: 56, h: 64 },
  cactus: { w: 48, h: 80 },
  box: { w: 78, h: 56 },
  boxes: { w: 112, h: 78 },
  bird: { w: 62, h: 40, y: 160 }, // 머리 위에 떠 있어서 뛰면 부딪힌다
};
const UNLOCK = [["papers", 0], ["cone", 0], ["box", 40], ["clock", 70], ["cactus", 120], ["bird", 150], ["boxes", 250]];

// 다음 장애물까지의 간격(초). 같은 박자가 이어지지 않게 섞는다.
const GAPS = {
  tight: [0.9, 1.05],  // 착지하자마자 다시 점프
  normal: [1.15, 1.6],
  long: [1.9, 2.7],    // 방심하기 좋은 빈 구간
};
const BIRD_GAP = 1.0;

export const LEVELS = [0, 50, 150, 300, 500];
export const levelAt = (m) => LEVELS.filter((x) => m >= x).length;

export const speedAt = (t) => Math.min(VMAX, V0 + ACCEL * t);
const speedAtX = (x) => Math.min(VMAX, Math.sqrt(V0 * V0 + 2 * ACCEL * x));

export function maxMeters(seconds) {
  const ramp = Math.min(seconds, (VMAX - V0) / ACCEL);
  const px = V0 * ramp + (ACCEL * ramp * ramp) / 2 + VMAX * (seconds - ramp);
  return px / PX_PER_M;
}

export function createRun(random = Math.random) {
  return { random, t: 0, x: 0, y: 0, vy: 0, buffer: 0, held: false, dead: false, obstacles: [], nextX: 900, lastGap: "", lastKind: "", jumped: false, landed: false };
}

export const meters = (run) => Math.floor(run.x / PX_PER_M);

export function press(run) { run.buffer = BUFFER; run.held = true; }
export function release(run) { run.held = false; }

function pick(run, weights) {
  let r = run.random() * weights.reduce((sum, [, w]) => sum + w, 0);
  for (const [value, w] of weights) if ((r -= w) < 0) return value;
  return weights[0][0];
}

function spawn(run) {
  const m = run.nextX / PX_PER_M, v = speedAtX(run.nextX);
  const kind = pick(run, UNLOCK.filter(([, from]) => m >= from).map(([k]) => [k, k === run.lastKind ? 0.35 : 1]));
  const add = (k, x) => run.obstacles.push({ kind: k, x, y: 0, ...KINDS[k] });
  let end = run.nextX + KINDS[kind].w;
  if (kind === "bird" && run.lastKind) {
    // 앞에서 착지할 시간을 남긴다
    const x = run.nextX + (run.lastGap === "tight" ? v * 0.15 : 0);
    add("bird", x);
    end = x + KINDS.bird.w;
  } else {
    add(kind, run.nextX);
    // 낮은 장애물 두 개가 붙어 나와 한 번에 넘어야 한다
    if (m > 100 && (kind === "papers" || kind === "cone") && run.random() < 0.4) {
      const mate = run.random() < 0.5 ? "papers" : "cone", x = end + 4 + run.random() * v * 0.05;
      add(mate, x);
      end = x + KINDS[mate].w;
    }
  }
  const hard = Math.min(1, m / 500);
  const gap = pick(run, [["tight", 0.7 + hard * 1.5], ["normal", 1.4 - hard * 0.4], ["long", 0.7]]
    .map(([k, w]) => [k, k === run.lastGap ? w * 0.45 : w]));
  const [min, max] = GAPS[gap];
  const seconds = min + run.random() * (max - min);
  run.nextX = end + v * (kind === "bird" ? Math.max(BIRD_GAP, seconds) : seconds);
  run.lastGap = gap;
  run.lastKind = kind;
}

export function step(run, dt = STEP) {
  if (run.dead) return;
  run.jumped = run.landed = false;
  run.t += dt;
  const v = speedAt(run.t);
  run.x += v * dt;

  if (run.buffer > 0 && run.y === 0) {
    run.vy = JUMP; run.buffer = 0; run.jumped = true;
  }
  run.buffer = Math.max(0, run.buffer - dt);
  if (run.y > 0 || run.vy > 0) {
    // 키를 짧게 누르면 낮게 뛴다
    if (!run.held && run.vy > CUT) run.vy = CUT;
    run.vy -= GRAVITY * dt;
    run.y += run.vy * dt;
    if (run.y <= 0) { run.y = 0; run.vy = 0; run.landed = true; }
  }

  while (run.nextX < run.x + 2600) spawn(run);
  while (run.obstacles.length && run.obstacles[0].x < run.x - 600) run.obstacles.shift();

  for (const o of run.obstacles) {
    if (run.x + BODY.right > o.x + 7 && run.x + BODY.left < o.x + o.w - 7 && run.y < o.y + o.h - 6 && run.y + BODY.height > o.y + 4) {
      run.dead = true;
      return;
    }
  }
}
