import { NextRequest, NextResponse } from "next/server";
import { notifyPrintBroPaid, verifyPhonePeStatus } from "@/lib/phonepe";

async function handleReturn(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const orderId = String(sp.get("orderId") || "").trim();
  const txnId = String(sp.get("txnId") || orderId).trim();
  const returnUrl = String(sp.get("returnUrl") || "https://printbro.riseupsolutions.in").trim();

  const dest = new URL(returnUrl);
  if (!orderId || !txnId) {
    dest.searchParams.set("phonepe", "failed");
    return NextResponse.redirect(dest.toString());
  }

  try {
    const status = await verifyPhonePeStatus(txnId);
    if (status.paid) {
      await notifyPrintBroPaid(orderId, status.transactionId);
      dest.searchParams.set("phonepe", "success");
    } else {
      dest.searchParams.set("phonepe", "failed");
    }
  } catch {
    dest.searchParams.set("phonepe", "failed");
  }

  return NextResponse.redirect(dest.toString());
}

export async function GET(req: NextRequest) {
  return handleReturn(req);
}

export async function POST(req: NextRequest) {
  return handleReturn(req);
}
