import { NextRequest, NextResponse } from "next/server";
import { getSiteOrigin, initiatePhonePePayment } from "@/lib/phonepe";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const orderId = String(sp.get("orderId") || "").trim();
  const amount = Number(sp.get("amount") || 0);
  const customerPhone = String(sp.get("customerPhone") || "").trim();
  const returnUrl = String(sp.get("returnUrl") || "https://printbro.riseupsolutions.in").trim();

  if (!orderId || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Missing valid orderId or amount" }, { status: 400 });
  }

  try {
    const siteOrigin = getSiteOrigin(req.nextUrl.origin);
    const txnId = `${orderId}_${Date.now().toString(36)}`;
    const redirectParams = new URLSearchParams({
      orderId,
      txnId,
      returnUrl,
    });
    const redirectUrl = `${siteOrigin}/api/phonepe/return?${redirectParams.toString()}`;
    const callbackUrl = `${siteOrigin}/api/phonepe/callback?orderId=${encodeURIComponent(orderId)}&txnId=${encodeURIComponent(txnId)}`;

    const checkoutUrl = await initiatePhonePePayment({
      merchantOrderId: txnId,
      amountRupees: amount,
      redirectUrl,
      callbackUrl,
      customerPhone,
    });

    return NextResponse.redirect(checkoutUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment initiation failed";
    const back = new URL(returnUrl);
    back.searchParams.set("phonepe", "error");
    back.searchParams.set("message", message);
    return NextResponse.redirect(back.toString());
  }
}
