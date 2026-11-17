import { SignJWT } from 'jose';
import type { VercelRequest, VercelResponse } from '@vercel/node';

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

  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'user_demo_1';
  const role = typeof req.query.role === 'string' ? req.query.role : 'owner';

  const token = await new SignJWT({ role, account_id: 'acct_demo_42', email: 'jordan.hale@acme.example.com', name: 'Jordan Hale' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secret));

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ token, user: { id: userId, role } });
}
