import { OAuth2Client } from "google-auth-library";
import { LINE_DAILY_CRON_URL, LINE_SCHEDULER_SERVICE_ACCOUNT } from "./config";

type GoogleCerts = Awaited<
  ReturnType<OAuth2Client["getFederatedSignonCertsAsync"]>
>["certs"];

const client = new OAuth2Client();
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

/**
 * Cloud Scheduler が付ける OIDC トークン（Google が署名した短命の ID トークン）を確かめる。
 *
 * 署名・期限・発行元に加えて、宛先がこの入口であること、呼び出し元が専用の
 * サービスアカウントであることを見る。ジョブの設定に秘密の値を置かずに済む。
 * 理由はログにも応答にも出さない（ライブラリの例外文にはトークンが入る）。
 */
export async function verifySchedulerToken(
  authHeader: string | null,
  loadCerts: () => Promise<GoogleCerts> = async () =>
    (await client.getFederatedSignonCertsAsync()).certs,
): Promise<boolean> {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(authHeader ?? "")?.[1];
  if (!token) return false;
  try {
    const ticket = await client.verifySignedJwtWithCertsAsync(
      token,
      await loadCerts(),
      LINE_DAILY_CRON_URL,
      ISSUERS,
    );
    const payload = ticket.getPayload();
    return (
      payload?.email_verified === true &&
      payload.email === LINE_SCHEDULER_SERVICE_ACCOUNT
    );
  } catch {
    return false;
  }
}
