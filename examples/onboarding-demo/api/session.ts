import { SignJWT } from 'jose';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { buildDemoSessionClaims } from '../sessionClaims.js';

/**
 * Production stand-in for the Vite dev-server `/dev/session` route.
 * Mints a host session JWT server-side so the signing secret never ships to the browser.
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const secret = process.env.HOST_JWT_SECRET;
  if (!secret) {
    res.status(500).json({ error: 'HOST_JWT_SECRET is not configured on Vercel' });
    return;
  }

  const q = req.query;
  const str = (key: string): string | undefined => {
    const value = q[key];
    return typeof value === 'string' ? value : undefined;
  };

  const { userId, role, claims } = buildDemoSessionClaims({
    userId: str('userId'),
    role: str('role'),
    name: str('name'),
    email: str('email'),
    account_id: str('account_id'),
    brands: str('brands'),
    company: str('company'),
  });

  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secret));

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ token, user: { id: userId, role } });
}
