import midtransClient from "midtrans-client";

export function getMidtransConfig() {
  const serverKey =
    process.env.MIDTRANS_SERVER_KEY ||
    process.env.server_key_sandbox ||
    process.env.server_key ||
    "";
  const clientKey =
    process.env.MIDTRANS_CLIENT_KEY ||
    process.env.client_key_sandbox ||
    process.env.client_key ||
    "";

  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum diatur di .env");
  }

  // Auto-detection:
  // Midtrans Sandbox keys ALWAYS start with "SB-" (e.g. SB-Mid-server-...).
  // Midtrans Production keys start with "Mid-server-".
  // If the key starts with "SB-", it MUST use Sandbox (isProduction = false).
  // If the key starts with "Mid-", it MUST use Production (isProduction = true) because
  // sending a production key to sandbox endpoint returns HTTP 401 Unauthorized.
  const isKeySandbox = serverKey.startsWith("SB-");
  let isProduction = false;

  if (isKeySandbox) {
    isProduction = false;
  } else if (process.env.MIDTRANS_IS_PRODUCTION === "true") {
    isProduction = true;
  } else if (process.env.MIDTRANS_IS_PRODUCTION === "false" && !serverKey.startsWith("Mid-")) {
    isProduction = false;
  } else {
    // Production key detected
    isProduction = true;
  }

  return { serverKey, clientKey, isProduction };
}

export function getSnapClient() {
  const { serverKey, clientKey, isProduction } = getMidtransConfig();
  return new midtransClient.Snap({
    isProduction,
    serverKey,
    clientKey,
  });
}
