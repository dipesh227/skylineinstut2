import { NextResponse } from "next/server";
import { authenticateUser, updateLastLogin } from "@/services/users";
import { signToken, setSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }
    const user = await authenticateUser(email, password);
    if (!user) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }
    const token = await signToken({ userId: user.id, email: user.email, role: user.role });
    await setSessionCookie(token);
    await updateLastLogin(user.id);
    return NextResponse.json({ ok: true, user });
  } catch (e) {
    console.error("login error:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}