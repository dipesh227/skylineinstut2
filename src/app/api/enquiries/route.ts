import { NextResponse } from "next/server";
import { createEnquiry, getEnquiries } from "@/services/enquiries";
import { getSession } from "@/lib/auth";

// POST /api/enquiries — public form
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, phone, email, course, message } = body;
    if (!name || !phone) {
      return NextResponse.json({ error: "Name and phone required" }, { status: 400 });
    }
    if (!/^[0-9+\-\s()]{7,20}$/.test(String(phone))) {
      return NextResponse.json({ error: "Invalid phone" }, { status: 400 });
    }
    const id = await createEnquiry({ name, phone, email, course, message });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (e) {
    console.error("create enquiry error:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// GET /api/enquiries — admin only
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(req.url);
  const result = await getEnquiries({
    search: url.searchParams.get("search") || undefined,
    status: url.searchParams.get("status") || undefined,
    replied: url.searchParams.has("replied") ? url.searchParams.get("replied") === "true" : undefined,
    admission_ok: url.searchParams.has("admission_ok") ? url.searchParams.get("admission_ok") === "true" : undefined,
    fee_paid: url.searchParams.has("fee_paid") ? url.searchParams.get("fee_paid") === "true" : undefined,
    page: Number(url.searchParams.get("page") || 1),
    limit: Number(url.searchParams.get("limit") || 20),
  });
  return NextResponse.json(result);
}