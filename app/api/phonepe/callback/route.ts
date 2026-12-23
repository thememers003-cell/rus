import { NextRequest, NextResponse } from "next/server";
import { notifyPrintBroPaid, verifyPhonePeStatus } from "@/lib/phonepe";

export async function POST(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const orderId = String(sp.get("orderId") || "").trim();
  const txnId = String(sp.get("txnId") || orderId).trim();

  if (!orderId || !txnId) {
    return NextResponse.json({ ok: false, error: "Missing orderId or txnId" }, { status: 400 });
  }

  try {
    const status = await verifyPhonePeStatus(txnId);
    if (status.paid) {
      await notifyPrintBroPaid(orderId, status.transactionId);
    }
    return NextResponse.json({ ok: true, paid: status.paid });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Callback verification failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
