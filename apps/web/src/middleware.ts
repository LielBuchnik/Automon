import { NextRequest, NextResponse } from "next/server";

const publicPaths = ["/login", "/api/auth"];

/**
 * Optional early redirect when no session cookie is present.
 * This is NOT authorization. Protected pages and API routes must call
 * requirePageSession / requireApiSession and validate the Better Auth session.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (publicPaths.some((path) => pathname.startsWith(path))) {
    return NextResponse.next();
  }

  // Let API routes return 401 JSON instead of HTML redirects.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const sessionCookie =
    request.cookies.get("better-auth.session_token") ??
    request.cookies.get("__Secure-better-auth.session_token");

  if (!sessionCookie?.value) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
