async function run(input, ctx) {
  return callEventBoost(ctx, "POST", "/api/keiki/swap", { identity: ctx.phone, event_code: input.event_code, people: input.people });
}
