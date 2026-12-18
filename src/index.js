import { backfillStarHistory, refresh } from "./github.js";
import { authConfigured, callback, currentUser, login, logout } from "./auth.js";

const MAX_BODY = 1000; // 留言最长字数
const COOLDOWN_MS = 30_000; // 每人两条留言的最短间隔
const PAGE_SIZE = 30;

const json = (data, init = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json; charset=utf-8", ...(init.headers || {}) },
  });
// error 为错误码，由前端按当前语言翻译
const fail = (status, error, extra = {}) => json({ error, ...extra }, { status });

// 写操作只接受同源请求（配合 SameSite=Lax 防跨站提交）
const sameOrigin = (request) => request.headers.get("Origin") === new URL(request.url).origin;

async function getStatus(env, ctx) {
  const row = await env.DB.prepare("SELECT fetched_at, data FROM snapshot WHERE id = 1").first();
  if (!row) {
    // 首次部署或本地刚启动时还没有数据，后台立刻抓一次
    ctx.waitUntil(refresh(env).catch((e) => console.error("首次抓取失败:", e.message)));
    return json({ pending: true });
  }
  // 星标曲线：近 24 小时取原始点，1~7 天按小时，更早按天；再接上开始记录前补齐的历史
  const now = Date.now();
  const day = now - 86400_000, week = now - 7 * 86400_000;
  const [raw, hourly, daily, history] = await env.DB.batch([
    env.DB.prepare("SELECT ts, stars FROM metrics WHERE ts >= ? ORDER BY ts").bind(day),
    env.DB.prepare("SELECT MAX(ts) AS ts, stars FROM metrics WHERE ts >= ? AND ts < ? GROUP BY ts / 3600000 ORDER BY ts").bind(week, day),
    env.DB.prepare("SELECT MAX(ts) AS ts, stars FROM metrics WHERE ts < ? GROUP BY ts / 86400000 ORDER BY ts").bind(week),
    env.DB.prepare("SELECT ts, stars FROM star_history WHERE ts < (SELECT COALESCE(MIN(ts), 0) FROM metrics) ORDER BY ts"),
  ]);
  const stars_series = [...history.results, ...daily.results, ...hourly.results, ...raw.results].map((r) => [r.ts, r.stars]);
  return json(
    { fetched_at: row.fetched_at, ...JSON.parse(row.data), stars_series },
    { headers: { "Cache-Control": "public, max-age=60" } }
  );
}

// 置顶留言只在第一页单独返回，普通列表按 id 倒序分页
async function listMessages(url, env) {
  const beforeParam = Number(url.searchParams.get("before"));
  const before = beforeParam || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare(
    "SELECT id, user_id, login, avatar, body, created_at, pinned_at FROM messages WHERE pinned_at IS NULL AND id < ? ORDER BY id DESC LIMIT ?"
  )
    .bind(before, PAGE_SIZE + 1)
    .all();
  const pinned = beforeParam
    ? []
    : (await env.DB.prepare("SELECT id, user_id, login, avatar, body, created_at, pinned_at FROM messages WHERE pinned_at IS NOT NULL ORDER BY pinned_at DESC").all()).results;
  const { total } = await env.DB.prepare("SELECT COUNT(*) AS total FROM messages").first();
  return json({ pinned, messages: results.slice(0, PAGE_SIZE), has_more: results.length > PAGE_SIZE, total });
}

async function postMessage(request, env) {
  if (!sameOrigin(request)) return fail(403, "bad_origin");
  const user = await currentUser(request, env);
  if (!user) return fail(401, "login_required");

  let body;
  try {
    body = String((await request.json()).body ?? "").trim();
  } catch {
    return fail(400, "bad_request");
  }
  if (!body) return fail(400, "empty");
  if ([...body].length > MAX_BODY) return fail(400, "too_long", { max: MAX_BODY });

  const now = Date.now();
  const last = await env.DB.prepare("SELECT MAX(created_at) AS t FROM messages WHERE user_id = ?").bind(user.id).first();
  if (last?.t && now - last.t < COOLDOWN_MS) {
    return fail(429, "rate_limited", { s: Math.ceil((COOLDOWN_MS - (now - last.t)) / 1000) });
  }

  const msg = await env.DB.prepare(
    "INSERT INTO messages (user_id, login, avatar, body, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id, user_id, login, avatar, body, created_at, pinned_at"
  )
    .bind(user.id, user.login, user.avatar, body, now)
    .first();
  return json({ message: msg }, { status: 201 });
}

async function deleteMessage(request, env, id) {
  if (!sameOrigin(request)) return fail(403, "bad_origin");
  const user = await currentUser(request, env);
  if (!user) return fail(401, "login_required");
  const msg = await env.DB.prepare("SELECT user_id FROM messages WHERE id = ?").bind(id).first();
  if (!msg) return fail(404, "message_not_found");
  if (msg.user_id !== user.id && !user.admin) return fail(403, "forbidden");
  await env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(id).run();
  return new Response(null, { status: 204 });
}

// 置顶 / 取消置顶：仅管理员（ADMIN_LOGINS）
async function pinMessage(request, env, id) {
  if (!sameOrigin(request)) return fail(403, "bad_origin");
  const user = await currentUser(request, env);
  if (!user) return fail(401, "login_required");
  if (!user.admin) return fail(403, "admin_only");
  let pinned;
  try {
    pinned = (await request.json()).pinned === true;
  } catch {
    return fail(400, "bad_request");
  }
  const msg = await env.DB.prepare("UPDATE messages SET pinned_at = ? WHERE id = ? RETURNING id, user_id, login, avatar, body, created_at, pinned_at")
    .bind(pinned ? Date.now() : null, id)
    .first();
  if (!msg) return fail(404, "message_not_found");
  return json({ message: msg });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;

    try {
      if (pathname === "/auth/login" && method === "GET") return login(request, env);
      if (pathname === "/auth/callback" && method === "GET") return await callback(request, env);
      if (pathname === "/auth/logout" && method === "POST") return logout(request);

      if (pathname === "/api/status" && method === "GET") return await getStatus(env, ctx);
      if (pathname === "/api/me" && method === "GET") {
        return json({ user: await currentUser(request, env), auth_enabled: authConfigured(env) });
      }
      if (pathname === "/api/messages") {
        if (method === "GET") return await listMessages(url, env);
        if (method === "POST") return await postMessage(request, env);
      }
      const m = pathname.match(/^\/api\/messages\/(\d+)$/);
      if (m && method === "DELETE") return await deleteMessage(request, env, Number(m[1]));
      const pin = pathname.match(/^\/api\/messages\/(\d+)\/pin$/);
      if (pin && method === "POST") return await pinMessage(request, env, Number(pin[1]));
    } catch (e) {
      console.error(e);
      return fail(500, "server_error");
    }
    return fail(404, "not_found");
  },

  // 定时任务：每 5 分钟抓取一次仓库动态
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      refresh(env).then(
        (r) => console.log("抓取完成", r),
        (e) => console.error("抓取失败:", e.message)
      )
    );
    // 每小时第一轮顺带尝试补齐早期星标历史
    if (new Date(controller.scheduledTime).getUTCMinutes() < 5) {
      ctx.waitUntil(
        backfillStarHistory(env).then(
          (r) => console.log("星标历史", r),
          (e) => console.warn("星标历史补齐失败:", e.message)
        )
      );
    }
  },
};
