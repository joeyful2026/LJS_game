import { createRun, step, press, release, meters, levelAt, STEP, PX_PER_M } from "./engine.js";
import { loadSprites, palette, background, character, obstacle, recordFlag } from "./draw.js";

const $ = (id) => document.getElementById(id);
const canvas = $("game"), c = canvas.getContext("2d");
const levelText = (n) => `레벨 ${n}`;
// 단계별로 두 걸음에 나아가는 거리. 발이 미끄러져 보이지 않게 맞춘다.
const STRIDE = [135, 160, 195, 240, 290];
const HOME_SPEED = 190;
const RETRY_DELAY = 600; // 부딪힌 순간의 연타로 바로 재시작되지 않게

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } },
};

let screen = "home";
let sprites = null;
let run = createRun();
let runId = null;        // Promise<string>
let pending = null;      // 아직 저장되지 않은 기록
let playerName = store.get("name") ?? "";
let champion = null;
let cycle = 0, scroll = 0, mood = 1, deadAt = 0, toastUntil = 0, shownLevel = 1;

/* ---------- 서버 ---------- */
async function api(path, body) {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : {},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { rejected: res.status < 500 });
  return data;
}

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const fmt = (m) => `${m.toLocaleString("ko-KR")}m`;

function showBoard({ top, plays, players }) {
  champion = top[0] ?? null;
  $("hud-record").textContent = champion ? `1위 ${champion.name} ${fmt(champion.best)}` : "첫 기록에 도전 중";
  for (const box of document.querySelectorAll("[data-board]")) {
    if (!champion) {
      box.replaceChildren(el("p", "아직 기록이 없어요. 첫 1위가 되어 보세요.", "empty"));
      continue;
    }
    const champ = el("div", null, "champ"), line = el("div");
    line.append(el("span", champion.name), el("span", fmt(champion.best)));
    champ.append(el("small", "지금 제일 멀리 간 사람"), line);
    const list = el("ol");
    top.slice(1).forEach((row, i) => {
      const li = el("li", null, row.name === playerName ? "me" : "");
      li.append(el("i", i + 2), el("span", row.name), el("b", fmt(row.best)));
      list.append(li);
    });
    box.replaceChildren(champ, ...(top.length > 1 ? [list] : []));
    const note = el("p", `${players.toLocaleString("ko-KR")}명이 ${plays.toLocaleString("ko-KR")}번 달렸어요`, "note");
    if (top.length === 1) note.style.paddingTop = "12px";
    box.append(note);
  }
}

function boardMessage(text) {
  for (const box of document.querySelectorAll("[data-board]")) box.replaceChildren(el("p", text, "empty"));
}

async function save() {
  const target = pending;
  $("save-again").hidden = true;
  $("over-status").textContent = "기록을 저장하는 중";
  try {
    const id = await target.id;
    const data = await api(`/api/runs/${id}/finish`, { name: target.name, distance: target.distance });
    showBoard(data);
    if (pending !== target) return;
    pending = null;
    $("over-status").textContent =
      data.best > target.distance ? `내 최고 기록은 ${fmt(data.best)}, ${data.rank}위예요`
      : data.rank === 1 ? "제일 멀리 간 사람이 됐어요!"
      : `내 최고 기록이에요. 지금 ${data.rank}위`;
  } catch (error) {
    if (pending !== target) return;
    // 시작 번호를 못 받은 판은 다시 시도해도 저장할 수 없다
    const started = await target.id.then(() => true, () => false);
    if (pending !== target) return;
    $("over-status").textContent = error.rejected ? error.message : started
      ? "기록을 저장하지 못했어요. 인터넷 연결을 확인해 주세요."
      : "서버에 연결되지 않아 이번 판은 순위에 올리지 못했어요.";
    $("save-again").hidden = !started || Boolean(error.rejected);
    console.error(error);
  }
}

/* ---------- 소리 ---------- */
let audio = null, soundOn = store.get("sound") !== "off";
function tone(from, to, length, type = "triangle", delay = 0) {
  if (!soundOn) return;
  audio ??= new AudioContext();
  audio.resume();
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(audio.destination);
  o.start(t); o.stop(t + length);
}
function paintSound() {
  $("sound").textContent = soundOn ? "소리 켜짐" : "소리 꺼짐";
  $("sound").setAttribute("aria-pressed", soundOn);
}
$("sound").addEventListener("click", () => {
  soundOn = !soundOn;
  store.set("sound", soundOn ? "on" : "off");
  paintSound();
  $("sound").blur();
});
paintSound();

/* ---------- 화면 전환 ---------- */
function show(next) {
  screen = next;
  document.body.dataset.screen = next;
  $("home").hidden = next !== "home";
  $("over").hidden = next !== "over";
}

function begin() {
  if (!sprites) return;
  const name = $("name").value.trim();
  if (!name) {
    $("name-error").textContent = "이름을 먼저 적어 주세요.";
    $("name").focus();
    return;
  }
  $("name-error").textContent = "";
  playerName = name;
  store.set("name", name);
  document.activeElement?.blur();
  pending = null;
  run = createRun();
  runId = api("/api/runs", {}).then((r) => r.id);
  runId.catch(() => {}); // 실패는 저장할 때 알린다
  shownLevel = 1; toastUntil = 0;
  $("hud-distance").textContent = "0m";
  show("play");
}

function crash() {
  deadAt = performance.now();
  tone(220, 60, 0.35, "square");
  const distance = meters(run);
  $("over-level").textContent = levelText(levelAt(distance));
  $("over-distance").textContent = fmt(distance);
  pending = { id: runId, name: playerName, distance };
  show("over");
  save();
}

const canRetry = () => screen === "over" && performance.now() - deadAt > RETRY_DELAY;

/* ---------- 입력 ---------- */
addEventListener("keydown", (e) => {
  if (e.code !== "Space") return;
  if (e.target instanceof HTMLInputElement) return;
  // 버튼에 초점이 있으면 스페이스는 그 버튼을 누른다
  if (screen !== "play" && e.target instanceof HTMLButtonElement) return;
  e.preventDefault();
  if (e.repeat) return;
  if (screen === "play") press(run);
  else if (screen === "home" || canRetry()) begin();
});
addEventListener("keyup", (e) => { if (e.code === "Space") release(run); });
// 터치·마우스: 버튼과 입력칸을 뺀 화면 어디든
addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest("button, input, label")) return;
  if (screen === "play") press(run);
  else if (canRetry()) begin();
});
addEventListener("pointerup", () => release(run));
addEventListener("pointercancel", () => release(run));
addEventListener("contextmenu", (e) => { if (screen === "play") e.preventDefault(); });

$("start-form").addEventListener("submit", (e) => { e.preventDefault(); begin(); });
$("retry").addEventListener("click", () => { if (canRetry()) begin(); });
$("save-again").addEventListener("click", () => { if (pending) save(); });
$("to-home").addEventListener("click", () => { pending = null; show("home"); $("name").focus(); });
$("name").value = playerName;

/* ---------- 그리기 ---------- */
let W = 0, H = 0, ground = 0, unit = 1;
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = w * dpr; canvas.height = h * dpr;
  const s = Math.min(h / 540, w / 640);
  unit = s * dpr; W = w / s; H = h / s;
}
addEventListener("resize", resize);
resize();

function render(now) {
  // 세로 화면에서는 달리는 동안 땅을 가운데 쪽으로 올린다
  const goal = screen === "play" ? Math.min(H - 100, 540 + (H - 540) * 0.35) : H - 100;
  ground = ground ? ground + (goal - ground) * 0.12 : goal;
  c.setTransform(unit, 0, 0, unit, 0, ground * unit);
  background(c, W, -ground, H - ground, scroll, palette(mood));

  const px = screen === "home" ? W / 2 : Math.min(150, W * 0.2);
  if (screen !== "home") {
    if (screen === "play" && champion?.best > 0) {
      const x = champion.best * PX_PER_M - run.x + px;
      if (x > -400 && x < W + 50) recordFlag(c, x, `1위 ${champion.name} ${fmt(champion.best)}`);
    }
    for (const o of run.obstacles) {
      const x = o.x - run.x + px;
      if (x < W + 20) obstacle(c, o, x, now);
    }
  }
  const level = screen === "home" ? 1 : levelAt(meters(run));
  character(c, sprites, level, px, { y: run.y, vy: run.vy, cycle, fallen: screen === "over" });

  if (screen === "play" && now < toastUntil) {
    c.save();
    c.font = "800 24px Pretendard, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    const text = levelText(level), w = c.measureText(text).width + 44, y = -330;
    c.fillStyle = "#fff8ea"; c.strokeStyle = "#3a2a22"; c.lineWidth = 3.5;
    c.beginPath(); c.roundRect(W / 2 - w / 2, y - 26, w, 52, 14); c.fill(); c.stroke();
    c.fillStyle = "#3a2a22"; c.fillText(text, W / 2, y + 1);
    c.restore();
  }
}

let last = performance.now(), lag = 0;
function frame(now) {
  requestAnimationFrame(frame);
  // 탭이 가려졌다 돌아오면 그 시간은 건너뛴다
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (screen === "play") {
    lag += dt;
    const before = run.x;
    while (lag >= STEP && !run.dead) {
      step(run); lag -= STEP;
      if (run.jumped) tone(330, 620, 0.16);
    }
    scroll += run.x - before;
    const m = meters(run), level = levelAt(m);
    cycle += (run.x - before) / STRIDE[level - 1];
    $("hud-distance").textContent = fmt(m);
    if (level > shownLevel) {
      shownLevel = level; toastUntil = now + 2200;
      [523, 659, 784].forEach((f, i) => tone(f, f, 0.16, "triangle", i * 0.09));
    }
    mood += (level - mood) * Math.min(1, dt * 1.2);
    if (run.dead) crash();
  } else {
    lag = 0;
    if (screen === "home") {
      scroll += dt * HOME_SPEED; cycle += (dt * HOME_SPEED) / STRIDE[0];
      run.y = 0; run.vy = 0;
      mood += (1 - mood) * Math.min(1, dt * 3);
    } else {
      run.y = Math.max(0, run.y - dt * 500);
    }
  }
  render(now);
}

boardMessage("순위를 불러오는 중");
api("/api/scores").then(showBoard, () => boardMessage("순위를 불러오지 못했어요."));
loadSprites().then((s) => { sprites = s; last = performance.now(); requestAnimationFrame(frame); },
  () => { $("name-error").textContent = "캐릭터 그림을 불러오지 못했어요. 새로고침해 주세요."; });
