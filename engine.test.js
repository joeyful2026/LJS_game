import test from "node:test";
import assert from "node:assert/strict";
import { createRun, step, press, release, meters, maxMeters, speedAt, STEP } from "./public/engine.js";

function seeded(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test("아무것도 안 하면 첫 장애물에 부딪힌다", () => {
  const run = createRun(seeded(1));
  for (let i = 0; i < 120 * 10 && !run.dead; i++) step(run);
  assert.ok(run.dead);
});

test("제때 뛰면 어떤 배치든 5분간 넘을 수 있고, 서버 상한을 넘지 않는다", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const run = createRun(seeded(seed));
    for (let i = 0; i < 120 * 300 && !run.dead; i++) {
      const ahead = run.obstacles.filter((o) => o.kind !== "bird" && o.x + o.w > run.x - 20);
      const next = ahead[0];
      if (run.y === 0 && next) {
        const v = speedAt(run.t);
        // 장애물 중앙에서 최고점(약 0.377초)에 오르도록
        // 붙어 있는 둘은 한 덩어리로 보고 넘는다
        const pair = ahead[1] && ahead[1].x - next.x - next.w < 60 ? ahead[1] : next;
        if ((next.x + pair.x + pair.w) / 2 - run.x <= v * 0.377) press(run);
      }
      step(run);
      if (run.landed) release(run);
    }
    assert.ok(!run.dead, `seed ${seed}: ${meters(run)}m`);
    assert.ok(meters(run) <= maxMeters(run.t) + 1);
  }
});

test("화면을 톡 치기만 해도 낮은 장애물을 넘는 높이로 뛴다", () => {
  const run = createRun(seeded(3));
  press(run);
  release(run);
  let top = 0;
  for (let i = 0; i < 120; i++) { step(run); top = Math.max(top, run.y); }
  assert.ok(top > 100, `${top}`);
});

test("장애물 간격이 고르지 않다", () => {
  const run = createRun(seeded(7));
  const gaps = [];
  let last = 0;
  for (let i = 0; i < 120 * 60; i++) {
    run.dead = false;
    step(run);
    for (const o of run.obstacles) if (o.x > last) { gaps.push((o.x - last) / speedAt(run.t)); last = o.x; }
  }
  const sorted = gaps.slice(1).sort((a, b) => a - b);
  assert.ok(sorted[Math.floor(sorted.length * 0.9)] > sorted[Math.floor(sorted.length * 0.25)] * 1.6);
});
