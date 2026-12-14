import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { queryOne, execute } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  signToken,
  setSessionCookie,
  type StaffRole,
} from "@/lib/auth";

export const runtime = "nodejs";

interface StaffAuthRow {
  id: string;
  name: string;
  email: string;
  role: string;
  password_hash: string;
  is_active: number | boolean;
  branch_id: string | null;
  section_id: string | null;
}

const VALID_ROLES = new Set<StaffRole>([
  "master_admin",
  "hod",
  "teacher",
]);

function safeLegacyPasswordMatch(input: string, stored: string): boolean {
  if (!stored || !input) return false;

  const inputBuffer = Buffer.from(input, "utf8");
  const storedBuffer = Buffer.from(stored, "utf8");

  if (inputBuffer.length !== storedBuffer.length) return false;

  return timingSafeEqual(inputBuffer, storedBuffer);
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 }
      );
    }

    const { email, password } = body as {
      email?: unknown;
      password?: unknown;
    };

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      password.length > 1024
    ) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    const staff = await queryOne<StaffAuthRow>(
      `SELECT
         id, name, email, role, password_hash,
         is_active, branch_id, section_id
       FROM staff_members
       WHERE email = ?
       LIMIT 1`,
      [cleanEmail]
    );

    if (!staff || Number(staff.is_active) !== 1) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (!VALID_ROLES.has(staff.role as StaffRole)) {
      return NextResponse.json(
        { error: "Staff role is not authorized." },
        { status: 403 }
      );
    }

    const storedPassword = String(staff.password_hash || "");
    const isBcrypt = /^\$2[aby]\$\d{2}\$/.test(storedPassword);

    let passwordValid = false;

    if (isBcrypt) {
      try {
        passwordValid = await verifyPassword(password, storedPassword);
      } catch {
        passwordValid = false;
      }
    } else {
      // Temporary compatibility for legacy plain-text credentials.
      passwordValid = safeLegacyPasswordMatch(password, storedPassword);
    }

    if (!passwordValid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    // Upgrade a successfully verified legacy password to bcrypt.
    if (!isBcrypt) {
      const upgradedHash = await hashPassword(password);

      await execute(
        `UPDATE staff_members
         SET password_hash = ?
         WHERE id = ? AND password_hash = ?`,
        [upgradedHash, staff.id, storedPassword]
      );
    }

    const staffRole = staff.role as StaffRole;

    const token = await signToken({
      userId: String(staff.id),
      email: staff.email,
      role: "staff",
      staffRole,
      branchId: staff.branch_id,
      sectionId: staff.section_id,
    });

    await setSessionCookie(token);

    return NextResponse.json(
      {
        ok: true,
        user: {
          id: staff.id,
          name: staff.name,
          email: staff.email,
          role: staffRole,
          branch_id: staff.branch_id,
          section_id: staff.section_id,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Staff login error:", error);

    return NextResponse.json(
      { error: "Unable to process login." },
      { status: 500 }
    );
  }
}
