import { NextResponse, type NextRequest } from "next/server";
import { ACTIVE_HOUSEHOLD_COOKIE, ACTIVE_HOUSEHOLD_COOKIE_OPTIONS } from "@/server/session";

/**
 * Old household URLs (`/h/<id>/…`, from bookmarks and earlier versions):
 * make that household the active one and continue at the same page without
 * the id. Whether the user belongs to it is checked where it is used.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ householdId: string; path?: string[] }> },
) {
  const { householdId, path = [] } = await params;
  // A relative Location keeps the public host, whatever proxy is in front.
  const target = `/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const response = new NextResponse(null, { status: 307, headers: { Location: target } });
  if (householdId.length <= 64) {
    response.cookies.set(ACTIVE_HOUSEHOLD_COOKIE, householdId, ACTIVE_HOUSEHOLD_COOKIE_OPTIONS);
  }
  return response;
}
