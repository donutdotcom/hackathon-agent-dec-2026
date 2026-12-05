import { one } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await one<{ logo: Buffer | null; logo_mime: string | null }>(
    "SELECT logo, logo_mime FROM organizers WHERE id = $1",
    [id],
  ).catch(() => null);
  if (!row?.logo) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(row.logo), {
    headers: { "content-type": row.logo_mime ?? "application/octet-stream", "cache-control": "public, max-age=300" },
  });
}
