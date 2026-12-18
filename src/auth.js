// GitHub OAuth 登录 + HMAC 签名的无状态会话 Cookie

const SESSION_COOKIE = "rw_session";
const STATE_COOKIE = "rw_oauth_state";
const SESSION_TTL = 30 * 86400; // 30 天

const enc = new TextEncoder();

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlDecode = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function sign(payload, secret) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

async function verify(token, secret) {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), b64urlDecode(sig), enc.encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch {
    return null;
  }
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

function cookie(url, name, value, maxAge) {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export const authConfigured = (env) => Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET);

export async function currentUser(request, env) {
  if (!env.SESSION_SECRET) return null;
  const s = await verify(getCookie(request, SESSION_COOKIE), env.SESSION_SECRET);
  if (!s) return null;
  const admins = (env.ADMIN_LOGINS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return { id: s.id, login: s.login, avatar: s.avatar, admin: admins.includes(s.login.toLowerCase()) };
}

// 只允许站内相对路径作为登录后的跳转目标
const safeReturn = (p) => (typeof p === "string" && /^\/(?!\/)/.test(p) ? p : "/");

export function login(request, env) {
  const url = new URL(request.url);
  if (!authConfigured(env)) return new Response("Sign-in is not configured / 登录未配置", { status: 503 });
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const ret = safeReturn(url.searchParams.get("return"));
  const auth = new URL("https://github.com/login/oauth/authorize");
  auth.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  auth.searchParams.set("redirect_uri", `${url.origin}/auth/callback`);
  auth.searchParams.set("state", state);
  auth.searchParams.set("allow_signup", "true");
  return new Response(null, {
    status: 302,
    headers: { Location: auth.toString(), "Set-Cookie": cookie(url, STATE_COOKIE, `${state}|${ret}`, 600) },
  });
}

export async function callback(request, env) {
  const url = new URL(request.url);
  if (!authConfigured(env)) return new Response("Sign-in is not configured / 登录未配置", { status: 503 });
  const [expected, ret] = (getCookie(request, STATE_COOKIE) || "").split("|");
  const code = url.searchParams.get("code");
  if (!code || !expected || url.searchParams.get("state") !== expected) {
    return new Response("Sign-in check failed, please go back and try again / 登录校验失败，请返回首页重试", { status: 400 });
  }

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "rattle.wiki" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/auth/callback`,
    }),
  });
  const token = await tokenRes.json();
  if (!token.access_token) return new Response(`GitHub authorization failed / GitHub 授权失败: ${token.error_description || token.error || "unknown"}`, { status: 400 });

  const userRes = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "rattle.wiki" },
  });
  if (!userRes.ok) return new Response("Failed to read GitHub profile / 读取 GitHub 用户信息失败", { status: 502 });
  const u = await userRes.json();

  // 只保存公开资料，GitHub 令牌用完即弃
  const session = await sign(
    { id: u.id, login: u.login, avatar: u.avatar_url, exp: Math.floor(Date.now() / 1000) + SESSION_TTL },
    env.SESSION_SECRET
  );
  const headers = new Headers({ Location: safeReturn(ret) });
  headers.append("Set-Cookie", cookie(url, SESSION_COOKIE, session, SESSION_TTL));
  headers.append("Set-Cookie", cookie(url, STATE_COOKIE, "", 0));
  return new Response(null, { status: 302, headers });
}

export function logout(request) {
  const url = new URL(request.url);
  return new Response(null, { status: 204, headers: { "Set-Cookie": cookie(url, SESSION_COOKIE, "", 0) } });
}
