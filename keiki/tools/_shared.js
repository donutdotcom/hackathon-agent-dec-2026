// Shared helper, appended to each tool by scripts/keiki-bundle.mjs (Keiki tools must be self-contained).
// Keiki runtime: ctx.phone = the texter's identity (phone / email / tg:123), ctx.secrets.get(name),
// ctx.fetch, ctx.log. Our server URL and shared secret are Keiki org secrets.
async function callEventBoost(ctx, method, path, body) {
  const base = (await ctx.secrets.get("EVENTBOOST_BASE_URL") || "").replace(/\/$/, "");
  const secret = await ctx.secrets.get("EVENTBOOST_TOOL_SECRET");
  if (!base || !secret) return { error: "EventBoost is not configured (missing Keiki secrets)" };
  const res = await ctx.fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-keiki-secret": secret },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { error: `HTTP ${res.status}`, body: text.slice(0, 300) }; }
}
