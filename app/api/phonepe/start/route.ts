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
    const rToken = Buffer.from(returnUrl, "utf8").toString("base64url");
    const redirectParams = new URLSearchParams({
      orderId,
      txnId,
      r: rToken,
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

    const safeHref = checkoutUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="origin" />
  <title>Redirecting to PhonePe...</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;">
  <div style="text-align:center;padding:24px;">
    <p style="font-size:16px;font-weight:600;margin:0 0 12px;">Redirecting to PhonePe Secure Checkout...</p>
    <a href="${safeHref}" style="color:#5f259f;font-size:14px;">Click here if not redirected</a>
  </div>
  <script>window.location.replace(${JSON.stringify(checkoutUrl)});</script>
</body>
</html>`;

    const res = new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
    res.cookies.set("pp_return_url", returnUrl, {
      path: "/",
      maxAge: 1800,
      sameSite: "lax",
      secure: true,
      httpOnly: true,
    });
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment initiation failed";
    const back = new URL(returnUrl);
    back.searchParams.set("phonepe", "error");
    back.searchParams.set("message", message);
    return NextResponse.redirect(back.toString());
  }
}
