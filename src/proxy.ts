import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify, type JWTPayload } from "jose";

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "fallback-secret-change-me-32-chars-min"
);
const COOKIE_NAME = "skyline_session";

interface SessionPayload extends JWTPayload {
  userId: number;
  email: string;
  role: "admin" | "student";
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow admin login page (and its sub-paths) without auth
  if (pathname === "/admin/login" || pathname.startsWith("/admin/login/")) {
    // If already logged in, bounce to dashboard
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (token) {
      try {
        await jwtVerify(token, SECRET);
        return NextResponse.redirect(new URL("/admin/dashboard", req.url));
      } catch { /* ignore, let them log in again */ }
    }
    return NextResponse.next();
  }

  // Protect every other /admin/* route
  if (pathname.startsWith("/admin")) {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.redirect(new URL("/admin/login", req.url));
    }
    try {
      const { payload } = await jwtVerify(token, SECRET);
      const session = payload as SessionPayload;
      if (session.role !== "admin") {
        return NextResponse.redirect(new URL("/admin/login", req.url));
      }
      return NextResponse.next();
    } catch {
      const res = NextResponse.redirect(new URL("/admin/login", req.url));
      res.cookies.delete(COOKIE_NAME);
      return res;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};