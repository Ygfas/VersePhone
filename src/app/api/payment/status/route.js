import { GET as getPaymentStatus } from "../route";

export async function GET(req) {
  return getPaymentStatus(req);
}
