import { maxMeters } from "../public/engine.js";

const TOP = 10;
const GRACE_SECONDS = 3; // 시작 요청이 늦게 도착한 만큼 봐준다
const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

const cleanName = (v) =>
  typeof v === "string" ? v.normalize("NFC").replace(/[\p{C}\s]+/gu, " ").trim() : "";

async function board(db) {
  const [top, total] = await db.batch([
    db.prepare(`SELECT name, MAX(distance) AS best FROM runs WHERE distance IS NOT NULL
                GROUP BY name ORDER BY best DESC, MIN(finished_at) LIMIT ?`).bind(TOP),
    db.prepare(`SELECT COUNT(*) AS plays, COUNT(DISTINCT name) AS players FROM runs WHERE distance IS NOT NULL`),
  ]);
  return { top: top.results, ...total.results[0] };
}

async function finish(request, db, id) {
  const body = await request.json().catch(() => null);
  const name = cleanName(body?.name);
  const distance = body?.distance;
  if (!name || [...name].length > 10) return json({ error: "이름은 1~10자로 적어 주세요." }, 400);
  if (!Number.isInteger(distance) || distance < 0) return json({ error: "잘못된 기록이에요." }, 400);

  const run = await db.prepare("SELECT started_at, distance, name FROM runs WHERE id = ?").bind(id).first();
  if (!run) return json({ error: "시작 기록이 없어요." }, 404);

  const now = Date.now();
  if (run.distance === null) {
    if (distance > maxMeters((now - run.started_at) / 1000 + GRACE_SECONDS)) {
      return json({ error: "달린 시간보다 기록이 길어요." }, 422);
    }
    await db.prepare("UPDATE runs SET name = ?, distance = ?, finished_at = ? WHERE id = ? AND distance IS NULL")
      .bind(name, distance, now, id).run();
  } else if (run.distance !== distance || run.name !== name) {
    return json({ error: "이미 저장된 판이에요." }, 409);
  }

  const { best } = await db.prepare("SELECT MAX(distance) AS best FROM runs WHERE name = ? AND distance IS NOT NULL").bind(name).first();
  const { ahead } = await db.prepare(
    `SELECT COUNT(*) AS ahead FROM (SELECT name FROM runs WHERE distance IS NOT NULL GROUP BY name HAVING MAX(distance) > ?)`
  ).bind(best).first();
  return json({ best, rank: ahead + 1, ...(await board(db)) });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    try {
      if (route === "GET /api/scores") return json(await board(env.DB));
      if (route === "POST /api/runs") {
        const id = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO runs (id, started_at) VALUES (?, ?)").bind(id, Date.now()).run();
        return json({ id }, 201);
      }
      const match = route.match(/^POST \/api\/runs\/([0-9a-f-]{36})\/finish$/);
      if (match) return await finish(request, env.DB, match[1]);
    } catch (error) {
      console.error(error);
      return json({ error: "서버에 문제가 생겼어요." }, 500);
    }
    if (pathname.startsWith("/api/")) return json({ error: "없는 주소예요." }, 404);
    return env.ASSETS.fetch(request);
  },
};
