import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/admin-auth";

export async function GET(req) {
  try {
    const userData = await getSessionUser(req);

    if (!userData) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    return NextResponse.json({ user: userData }, { status: 200 });
  } catch {
    return NextResponse.json({ user: null }, { status: 500 });
  }
}
