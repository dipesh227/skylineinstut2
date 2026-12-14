import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { signToken, setSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const identifier =
      typeof body?.identifier === "string" ? body.identifier.trim() : "";

    if (!identifier || identifier.length > 255) {
      return NextResponse.json(
        { error: "Please enter a valid Email or Roll Number." },
        { status: 400 }
      );
    }

    const matches = await query<Record<string, any>>(
      `SELECT id, name, email, roll_number
       FROM students
       WHERE
         LOWER(TRIM(COALESCE(email, ''))) = LOWER(TRIM(?))
         OR LOWER(TRIM(COALESCE(roll_number, ''))) = LOWER(TRIM(?))
       LIMIT 2`,
      [identifier, identifier]
    );

    if (matches.length === 0) {
      return NextResponse.json(
        { error: "No student found with that Email or Roll Number." },
        { status: 404 }
      );
    }

    if (matches.length > 1) {
      return NextResponse.json(
        { error: "This Email or Roll Number matches multiple records. Please contact the institute." },
        { status: 409 }
      );
    }

    const student = matches[0];

    const token = await signToken({
      userId: student.id,
      email: String(student.email ?? ""),
      role: "student",
    });

    await setSessionCookie(token);

    return NextResponse.json({
      ok: true,
      student: {
        id: student.id,
        name: student.name,
        roll_number: student.roll_number,
      },
    });
  } catch (error) {
    console.error("Student login API error:", error);
    return NextResponse.json(
      { error: "Unable to process login right now. Please try again." },
      { status: 500 }
    );
  }
}