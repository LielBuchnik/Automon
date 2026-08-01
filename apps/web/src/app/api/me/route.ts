import { requireApiSession, toErrorResponse } from "@/lib/session";

/**
 * Protected API example for Phase 1.
 * Validates the Better Auth session server-side (not cookie presence alone).
 */
export async function GET(request: Request) {
  try {
    const session = await requireApiSession(request.headers);
    return Response.json({
      user: session.user,
      organization: session.organization,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
