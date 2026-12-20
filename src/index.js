// rattle.wiki 只有静态页面。唯一的动态部分：把 GitHub Actions 生成在 data 分支上的
// status.json 以同域地址 /data/status.json 转发出去（国内直连 GitHub 原始文件不稳定），并在边缘缓存 1 分钟。

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/data/status.json" && (request.method === "GET" || request.method === "HEAD")) {
      const upstream = await fetch(env.DATA_URL, { cf: { cacheTtl: 60, cacheEverything: true } });
      if (!upstream.ok) {
        return Response.json({ error: "upstream", status: upstream.status }, { status: 502, headers: { "Cache-Control": "no-store" } });
      }
      return new Response(upstream.body, {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
