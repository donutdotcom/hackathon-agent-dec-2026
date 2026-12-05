async function run(input, ctx) {
  return callEventBoost(ctx, "POST", "/api/keiki/updates", { identity: ctx.phone, event_code: input.event_code, user_texted: input.user_texted === true });
}
