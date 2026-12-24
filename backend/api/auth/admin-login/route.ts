import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminToken,
  getAdminCredentials,
  isValidAdminCredentials,
  verifyAdminRequest,
} from "@backend/lib/adminAuth";
import { errorMessage } from "@backend/lib/errorMessage";

export async function GET(req: NextRequest) {
  const payload = verifyAdminRequest(req);
  if (!payload) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const adminObj = {
    id: "admin-aethriz",
    name: "AETHRIZ Administrator",
    email: payload.email,
    role: "admin" as const,
  };

  return NextResponse.json({
    authenticated: true,
    admin: adminObj,
    user: adminObj,
  });
}

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const providedPassword = String(password || "");

    if (!getAdminCredentials()) {
      return NextResponse.json(
        {
          success: false,
          error: "Administrator authentication is not configured on the server.",
        },
        { status: 503 }
      );
    }

    if (!isValidAdminCredentials(cleanEmail, providedPassword)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid administrator email or password.",
        },
        { status: 401 }
      );
    }

    const token = createAdminToken(cleanEmail);
    const adminObj = {
      id: "admin-aethriz",
      name: "AETHRIZ Administrator",
      email: cleanEmail,
      role: "admin" as const,
    };
    const res = NextResponse.json({
      success: true,
      admin: adminObj,
      user: adminObj,
    });

    res.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
      secure: process.env.NODE_ENV === "production",
    });

    return res;
  } catch (err) {
    return NextResponse.json(
      { success: false, error: errorMessage(err, "Failed to process admin login.") },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}

