// Keiki authored tool: find_matches — asks EventBoost (Claude) for the best people to meet.
async function run(input, ctx) {
  const base = ctx?.secrets?.EVENTBOOST_BASE_URL ?? "https://REPLACE-ME.ngrok.app";
  const secret = ctx?.secrets?.EVENTBOOST_TOOL_SECRET ?? "";
  const identity = ctx?.contact?.phone ?? ctx?.identity ?? input.identity;
  const res = await fetch(`${base}/api/keiki/matches`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-keiki-secret": secret },
    body: JSON.stringify({ identity, event_code: input.event_code, limit: input.limit ?? 3 }),
  });
  return await res.json();
}
