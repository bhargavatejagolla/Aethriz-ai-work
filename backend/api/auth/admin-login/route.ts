import { clientIp, rateLimited } from "@backend/lib/rateLimit";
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

    // Only failures are counted, so a correct password is never locked out by its own use.
    const attemptKey = `admin-fail:${clientIp(req)}`;
    if (!isValidAdminCredentials(cleanEmail, providedPassword)) {
      if (rateLimited(attemptKey, 5, 15 * 60_000) || rateLimited("admin-fail:all", 30, 15 * 60_000)) {
        return NextResponse.json(
          { success: false, error: "Too many failed attempts. Please try again in 15 minutes." },
          { status: 429 }
        );
      }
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
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}

