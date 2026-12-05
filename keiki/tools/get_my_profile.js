async function run(input, ctx) {
  return callEventBoost(ctx, "GET", "/api/keiki/attendee?identity=" + encodeURIComponent(ctx.phone));
}
