// Keiki authored tool: save_attendee_profile
// Registered on the agent with keiki.agents.post_tools (draft) -> test -> enable.
// NOTE: the exact `ctx` shape is not yet verified. We expect the sender identity and org secrets
// to be available on it; adjust the two lookups below after the first test run.
async function run(input, ctx) {
  const base = ctx?.secrets?.EVENTBOOST_BASE_URL ?? "https://REPLACE-ME.ngrok.app";
  const secret = ctx?.secrets?.EVENTBOOST_TOOL_SECRET ?? "";
  const identity = ctx?.contact?.phone ?? ctx?.identity ?? input.identity;
  const res = await fetch(`${base}/api/keiki/attendee`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-keiki-secret": secret },
    body: JSON.stringify({ ...input, identity }),
  });
  return await res.json();
}
