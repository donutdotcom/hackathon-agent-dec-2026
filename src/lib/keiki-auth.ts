import { timingSafeEqual } from "node:crypto";

/** Keiki tools call us with the shared secret in `x-keiki-secret`. */
export function keikiAuthorized(req: Request) {
  const expected = process.env.KEIKI_TOOL_SECRET;
  const given = req.headers.get("x-keiki-secret");
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401 });
