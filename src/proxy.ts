import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic auth gate (edge). Checks for the presence of the session cookie —
 * real validation happens in route handlers / server components. Unauthenticated
 * page requests redirect to /sign-in; unauthenticated API requests get 401.
 *
 * (Next 16 "proxy" convention — replaces the deprecated "middleware" file.)
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Better Auth endpoints must always be reachable.
  if (pathname.startsWith("/api/auth")) return NextResponse.next();

  const isPublicPage = pathname === "/sign-in" || pathname === "/sign-up";

  // Auth pages are always allowed to render. They do a *real* session check
  // server-side and redirect signed-in users to "/". (Doing that bounce here
  // based on cookie presence causes a redirect loop when the cookie is stale.)
  if (isPublicPage) return NextResponse.next();

  const hasSession = getSessionCookie(request);
  if (!hasSession) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Run on everything except Next internals and static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[\\w]+$).*)"],
};
