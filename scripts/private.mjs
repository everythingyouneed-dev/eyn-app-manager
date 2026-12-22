/* Privé-apps: het bestand staat versleuteld online. De sleutel staat bij onze eigen dienst (/api/apps/ in de Cloudflare-worker
 * multi-language van everythingyouneed), die hem alleen geeft aan wie een geldige downloadcode invulde.
 * Formaat: 16 bytes IV, daarna AES-256-CTR. De controle gebeurt met de SHA-256 van de APK in de catalogus. */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export function encrypt(apk) {
  const key = randomBytes(32), iv = randomBytes(16), c = createCipheriv('aes-256-ctr', key, iv);
  return { key: key.toString('base64'), data: Buffer.concat([iv, c.update(apk), c.final()]) };
}
export function decrypt(data, key) {
  const c = createDecipheriv('aes-256-ctr', Buffer.from(key, 'base64'), data.subarray(0, 16));
  return Buffer.concat([c.update(data.subarray(16)), c.final()]);
}
/** Een naam die niets zegt over de app. */
export const blindName = () => randomBytes(6).toString('hex');

/** Meldt een sleutel aan of af. GitHub tekent voor deze workflow (OIDC), dus er is geen geheim nodig. */
export async function tell(what, body, { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: token, APPS_API = 'https://everythingyouneed.dev/api/apps/' } = process.env) {
  const id = await (await fetch(`${url}&audience=everythingyouneed.dev`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const res = await fetch(APPS_API + what, { method: 'POST', headers: { Authorization: `Bearer ${id.value}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`everythingyouneed.dev antwoordt met ${res.status}`);
}
