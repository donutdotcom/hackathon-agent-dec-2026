async function run(input, ctx) {
  return callEventBoost(ctx, "POST", "/api/keiki/attendee", { ...input, identity: ctx.phone });
}
