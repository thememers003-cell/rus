import crypto from "node:crypto";

const isSandbox = () => (process.env.PHONEPE_ENV || "").toLowerCase() === "sandbox";

export function getPrintBroApiUrl() {
  return (process.env.PRINTBRO_API_URL || "").replace(/\/$/, "");
}

export function getSiteOrigin(reqOrigin?: string) {
  const raw = (reqOrigin || process.env.NEXT_PUBLIC_SITE_URL || "https://www.riseupsolutions.in")
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\/$/, "");
  if (!/^https?:\/\//i.test(raw)) {
    return `https://${raw}`;
  }
  return raw;
}

export function hasV2Creds() {
  return Boolean(process.env.PHONEPE_CLIENT_ID && process.env.PHONEPE_CLIENT_SECRET);
}

export function hasV1Creds() {
  return Boolean(process.env.PHONEPE_MERCHANT_ID && process.env.PHONEPE_SALT_KEY);
}

async function getV2AccessToken() {
  const base = isSandbox()
    ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
    : "https://api.phonepe.com/apis/identity-manager";
  const body = new URLSearchParams({
    client_id: process.env.PHONEPE_CLIENT_ID || "",
    client_version: process.env.PHONEPE_CLIENT_VERSION || "1",
    client_secret: process.env.PHONEPE_CLIENT_SECRET || "",
    grant_type: "client_credentials",
  });
  const res = await fetch(`${base}/v1/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(`PhonePe v2 OAuth failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data.access_token as string;
}

export async function initiatePhonePePayment(params: {
  merchantOrderId: string;
  amountRupees: number;
  redirectUrl: string;
  callbackUrl: string;
  customerPhone?: string;
}) {
  const amountPaise = Math.max(100, Math.round(params.amountRupees * 100));

  if (hasV2Creds()) {
    const token = await getV2AccessToken();
    const base = isSandbox()
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
      : "https://api.phonepe.com/apis/pg";
    const res = await fetch(`${base}/checkout/v2/pay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `O-Bearer ${token}`,
      },
      body: JSON.stringify({
        merchantOrderId: params.merchantOrderId,
        amount: amountPaise,
        paymentFlow: {
          type: "PG_CHECKOUT",
          merchantUrls: { redirectUrl: params.redirectUrl },
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    const checkoutUrl = data?.redirectUrl;
    if (!res.ok || !checkoutUrl) {
      throw new Error(`PhonePe v2 pay failed (${res.status}): ${data?.code || ""} ${data?.message || JSON.stringify(data)}`);
    }
    return checkoutUrl as string;
  }

  if (hasV1Creds()) {
    const merchantId = process.env.PHONEPE_MERCHANT_ID || "";
    const saltKey = process.env.PHONEPE_SALT_KEY || "";
    const saltIndex = process.env.PHONEPE_SALT_INDEX || "1";
    const base = isSandbox()
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
      : "https://api.phonepe.com/apis/hermes";

    const payloadObj = {
      merchantId,
      merchantTransactionId: params.merchantOrderId,
      merchantUserId: `MUID_${params.merchantOrderId}`,
      amount: amountPaise,
      redirectUrl: params.redirectUrl,
      redirectMode: "REDIRECT",
      callbackUrl: params.callbackUrl,
      mobileNumber: params.customerPhone ? params.customerPhone.replace(/\D/g, "").slice(-10) : undefined,
      paymentInstrument: { type: "PAY_PAGE" },
    };
    const base64Payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64");
    const checksum =
      crypto
        .createHash("sha256")
        .update(`${base64Payload}/pg/v1/pay${saltKey}`)
        .digest("hex") + `###${saltIndex}`;

    const res = await fetch(`${base}/pg/v1/pay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VERIFY": checksum,
      },
      body: JSON.stringify({ request: base64Payload }),
    });
    const data = await res.json().catch(() => ({}));
    const checkoutUrl = data?.data?.instrumentResponse?.redirectInfo?.url;
    if (!res.ok || !data?.success || !checkoutUrl) {
      throw new Error(`PhonePe v1 pay failed (${res.status}): ${data?.code || ""} ${data?.message || JSON.stringify(data)}`);
    }
    return checkoutUrl as string;
  }

  throw new Error("PhonePe credentials are not configured on riseupsolutions.in");
}

export async function verifyPhonePeStatus(merchantOrderId: string) {
  if (hasV2Creds()) {
    const token = await getV2AccessToken();
    const base = isSandbox()
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
      : "https://api.phonepe.com/apis/pg";
    const res = await fetch(`${base}/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status`, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `O-Bearer ${token}`,
      },
    });
    const data = await res.json();
    const state = String(data?.state || "").toUpperCase();
    const txnId = data?.paymentDetails?.[0]?.transactionId || data?.orderId || merchantOrderId;
    return { paid: state === "COMPLETED", state, transactionId: String(txnId) };
  }

  if (hasV1Creds()) {
    const merchantId = process.env.PHONEPE_MERCHANT_ID || "";
    const saltKey = process.env.PHONEPE_SALT_KEY || "";
    const saltIndex = process.env.PHONEPE_SALT_INDEX || "1";
    const base = isSandbox()
      ? "https://api-preprod.phonepe.com/apis/pg-sandbox"
      : "https://api.phonepe.com/apis/hermes";
    const apiPath = `/pg/v1/status/${merchantId}/${merchantOrderId}`;
    const checksum =
      crypto
        .createHash("sha256")
        .update(`${apiPath}${saltKey}`)
        .digest("hex") + `###${saltIndex}`;

    const res = await fetch(`${base}${apiPath}`, {
      headers: {
        "Content-Type": "application/json",
        "X-VERIFY": checksum,
        "X-MERCHANT-ID": merchantId,
      },
    });
    const data = await res.json();
    const paid = Boolean(data?.success) && data?.code === "PAYMENT_SUCCESS";
    const txnId = data?.data?.transactionId || merchantOrderId;
    return { paid, state: String(data?.code || ""), transactionId: String(txnId) };
  }

  return { paid: false, state: "NO_CREDENTIALS", transactionId: merchantOrderId };
}

export async function notifyPrintBroPaid(orderId: string, transactionId: string) {
  const apiUrl = getPrintBroApiUrl();
  if (!apiUrl) throw new Error("PRINTBRO_API_URL is not configured on riseupsolutions.in");
  const secret = process.env.GATEWAY_BRIDGE_SECRET || "";
  const res = await fetch(`${apiUrl}/api/public/orders/${encodeURIComponent(orderId)}/gateway-confirm`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "x-gateway-secret": secret } : {}),
    },
    body: JSON.stringify({ transactionId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `PrintBro gateway-confirm failed (${res.status})`);
  }
  return res.json();
}
