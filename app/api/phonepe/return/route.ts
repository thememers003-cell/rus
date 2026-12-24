import { NextRequest, NextResponse } from "next/server";
import { notifyPrintBroPaid, verifyPhonePeStatus } from "@/lib/phonepe";

async function handleReturn(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const orderId = String(sp.get("orderId") || "").trim();
  const txnId = String(sp.get("txnId") || orderId).trim();
  const rToken = String(sp.get("r") || "").trim();
  let decodedReturnUrl = "";
  if (rToken) {
    try {
      decodedReturnUrl = Buffer.from(rToken, "base64url").toString("utf8");
    } catch {
      decodedReturnUrl = "";
    }
  }
  const cookieReturnUrl = req.cookies.get("pp_return_url")?.value || "";
  const returnUrl = String(
    decodedReturnUrl || sp.get("returnUrl") || cookieReturnUrl || "https://printbro.riseupsolutions.in"
  ).trim();

  let dest: URL;
  try {
    dest = new URL(returnUrl);
  } catch {
    dest = new URL("https://printbro.riseupsolutions.in");
  }

  if (!orderId || !txnId) {
    dest.searchParams.set("phonepe", "failed");
    dest.searchParams.set("message", "Missing order reference");
    return NextResponse.redirect(dest.toString());
  }

  try {
    const status = await verifyPhonePeStatus(txnId);
    if (status.paid) {
      await notifyPrintBroPaid(orderId, status.transactionId);
      dest.searchParams.set("phonepe", "success");
      dest.searchParams.set("orderId", orderId);
      dest.searchParams.set("txnId", status.transactionId);
    } else {
      dest.searchParams.set("phonepe", "failed");
      dest.searchParams.set("message", `Payment ${status.state || "pending/failed"}`);
    }
  } catch (err) {
    dest.searchParams.set("phonepe", "failed");
    dest.searchParams.set("message", err instanceof Error ? err.message : "Verification failed");
  }

  const res = NextResponse.redirect(dest.toString());
  res.cookies.delete("pp_return_url");
  return res;
}

export async function GET(req: NextRequest) {
  return handleReturn(req);
}

export async function POST(req: NextRequest) {
  return handleReturn(req);
}
