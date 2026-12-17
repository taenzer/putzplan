import { getDb } from "@/server/db";
import { loadAvatarImage } from "@/server/services/households";
import { getCurrentUser } from "@/server/session";

/**
 * A profile picture (SPEC §4), for signed-in people who share a household
 * with its owner. Its URL carries a version, so it can be cached for good.
 */
export async function GET(_: Request, { params }: { params: Promise<{ userId: string }> }) {
  const viewer = await getCurrentUser();
  if (!viewer) return new Response(null, { status: 401 });
  const { userId } = await params;
  const avatar = await loadAvatarImage(getDb(), { viewerId: viewer.id, userId });
  if (!avatar) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(avatar.data), {
    headers: {
      "Content-Type": avatar.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
