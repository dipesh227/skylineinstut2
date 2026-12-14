import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify, type JWTPayload } from "jose";

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "fallback-secret-change-me-32-chars-min"
);

const COOKIE_NAME = "skyline_session";

interface SessionPayload extends JWTPayload {
  userId: string | number;
  email: string;
  role: "admin" | "student" | "staff";
  staffRole?: "master_admin" | "hod" | "teacher";
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === "/admin/login" || pathname.startsWith("/admin/login/")) {
    const token = req.cookies.get(COOKIE_NAME)?.value;

    if (token) {
      try {
        const { payload } = await jwtVerify(token, SECRET);
        const session = payload as SessionPayload;

        if (session.role === "admin" || session.role === "staff") {
          return NextResponse.redirect(new URL("/admin/dashboard", req.url));
        }
      } catch {
        // Invalid or expired token: allow login page.
      }
    }

    return NextResponse.next();
  }

  if (pathname.startsWith("/admin")) {
    const token = req.cookies.get(COOKIE_NAME)?.value;

    if (!token) {
      return NextResponse.redirect(new URL("/admin/login", req.url));
    }

    try {
      const { payload } = await jwtVerify(token, SECRET);
      const session = payload as SessionPayload;

      if (session.role !== "admin" && session.role !== "staff") {
        return NextResponse.redirect(new URL("/admin/login", req.url));
      }

      return NextResponse.next();
    } catch {
      const response = NextResponse.redirect(
        new URL("/admin/login", req.url)
      );

      response.cookies.delete(COOKIE_NAME);
      return response;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
