import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { z } from 'zod';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Load public Firebase projectId strictly for IAM-less ID token verification
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = (parsed.projectId || '').trim();
  }
} catch {
  firebaseProjectId = '';
}

const adminApp =
  firebaseProjectId && firebaseProjectId !== 'remixed-project-id'
    ? getApps().length
      ? getApp()
      : initializeApp({ projectId: firebaseProjectId })
    : null;

const RAZORPAY_KEY_ID = (process.env.RAZORPAY_KEY_ID || '').trim();
const RAZORPAY_KEY_SECRET = (process.env.RAZORPAY_KEY_SECRET || '').trim();
const RAZORPAY_WEBHOOK_SECRET = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
const IS_LIVE_GATEWAY = Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET);

// Ephemeral CSPRNG fallback secrets (never hardcoded, never written to disk)
const SERVER_SIGNING_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const MFA_SIGNING_SECRET = process.env.MFA_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

// Role-Based Access Control allowlists (verified against Firebase Auth email_verified == true)
function parseEmailSet(raw: string | undefined, defaults: string[] = []): Set<string> {
  const set = new Set(defaults.map((e) => e.toLowerCase()));
  if (raw) {
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes('@'))
      .forEach((s) => set.add(s));
  }
  return set;
}

const ADMIN_EMAILS = parseEmailSet(process.env.ADMIN_EMAILS, ['arshhhhdip@gmail.com']);
const MANAGER_EMAILS = parseEmailSet(process.env.STORE_MANAGER_EMAILS);

type UserRole = 'admin' | 'store_manager' | 'customer';

function resolveRole(email: string | undefined, emailVerified: boolean | undefined): UserRole {
  if (!email || !emailVerified) return 'customer';
  const normalized = email.toLowerCase();
  if (ADMIN_EMAILS.has(normalized)) return 'admin';
  if (MANAGER_EMAILS.has(normalized)) return 'store_manager';
  return 'customer';
}

// Server-authoritative product catalog & inventory (single source of truth for checkout pricing)
interface CatalogEntry {
  id: string;
  name: string;
  mrpInr: number;
  priceInr: number;
  stock: number;
}

const serverCatalog = new Map<string, CatalogEntry>([
  ['botcap-core-650', { id: 'botcap-core-650', name: 'BotCap Core 650 ml', mrpInr: 599, priceInr: 499, stock: 24 }],
  ['botcap-steel-750', { id: 'botcap-steel-750', name: 'BotCap Steel 750 ml', mrpInr: 799, priceInr: 649, stock: 18 }],
  ['botcap-air-750', { id: 'botcap-air-750', name: 'BotCap Air 750 ml', mrpInr: 999, priceInr: 799, stock: 9 }],
]);

const PROMO_CODES: Record<
  string,
  { type: 'percent' | 'flat'; value: number; minOrderInr: number; label: string }
> = {
  BOTCAP10: { type: 'percent', value: 10, minOrderInr: 499, label: '10% off order' },
  FIRST50: { type: 'flat', value: 50, minOrderInr: 499, label: '₹50 launch discount' },
};

const FREE_SHIPPING_THRESHOLD = 600;
const FLAT_SHIPPING_INR = 49;

interface PendingOrderRecord {
  orderId: string;
  mode: 'live' | 'sandbox';
  status: 'PENDING' | 'PAID' | 'TEST_PAID' | 'REFUNDED';
  uid: string | null;
  customerEmail: string;
  customerPhone: string;
  shippingName: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPincode: string;
  subtotalInr: number;
  discountInr: number;
  promoCode: string | null;
  shippingInr: number;
  totalInr: number;
  itemCount: number;
  itemsSummary: string;
  lineItems: Array<{ id: string; quantity: number }>;
  paymentRef: string | null;
  paymentMethod: 'upi' | 'card' | 'netbanking' | 'razorpay' | null;
  createdAt: number;
  expiresAt: number;
}

const serverOrders = new Map<string, PendingOrderRecord>();
const processedPaymentIds = new Set<string>();

interface AuditEvent {
  id: string;
  timestamp: string;
  actorUid: string;
  actorEmail: string;
  role: UserRole;
  action: string;
  target: string;
  detail: string;
}

const auditLogRing: AuditEvent[] = [];

function recordAudit(event: Omit<AuditEvent, 'id' | 'timestamp'>): void {
  auditLogRing.unshift({
    id: `aud_${crypto.randomBytes(5).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...event,
  });
  if (auditLogRing.length > 150) auditLogRing.length = 150;
}

// Per-admin TOTP MFA secrets (in-memory; enroll once per server lifecycle)
const mfaSecrets = new Map<string, { base32: string; enrolled: boolean; lastStep: number }>();

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function decodeBase32(input: string): Buffer {
  const cleaned = input.replace(/=+$/g, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function computeTotp(base32Secret: string, counterStep: number): string {
  const key = decodeBase32(base32Secret);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counterStep / 0x100000000), 0);
  counterBuf.writeUInt32BE(counterStep >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function verifyTotp(uid: string, token: string): boolean {
  const entry = mfaSecrets.get(uid);
  if (!entry || !/^[0-9]{6}$/.test(token)) return false;
  const nowStep = Math.floor(Date.now() / 1000 / 30);
  for (const drift of [-1, 0, 1]) {
    const step = nowStep + drift;
    if (step <= entry.lastStep) continue; // Prevent TOTP replay
    const expected = computeTotp(entry.base32, step);
    if (safeEqualText(expected, token)) {
      entry.lastStep = step;
      entry.enrolled = true;
      return true;
    }
  }
  return false;
}

function signPayload(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function safeEqualText(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function issueMfaToken(uid: string, role: UserRole): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 15 * 60 * 1000; // 15-minute elevation window
  const payload = Buffer.from(JSON.stringify({ uid, role, exp: expiresAt }), 'utf8').toString('base64url');
  const sig = signPayload(MFA_SIGNING_SECRET, payload);
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyMfaToken(token: string | undefined, expectedUid: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  if (!safeEqualText(signPayload(MFA_SIGNING_SECRET, payload), sig)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    return data.uid === expectedUid && typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

// Sliding-window in-memory rate limiter (zero external dependency)
const rateBuckets = new Map<string, number[]>();

function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((windowMs - (now - list[0])) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    list.push(now);
    rateBuckets.set(key, list);
    if (rateBuckets.size > 5000) {
      rateBuckets.clear();
    }
    next();
  };
}

// Periodically purge expired unpaid pending orders
setInterval(() => {
  const now = Date.now();
  for (const [id, ord] of serverOrders.entries()) {
    if (ord.status === 'PENDING' && ord.expiresAt < now) {
      serverOrders.delete(id);
    }
  }
}, 5 * 60 * 1000).unref();

// Strict Zod schemas
const LineItemSchema = z.object({
  id: z.string().regex(/^[a-z0-9\-]+$/).max(64),
  quantity: z.number().int().min(1).max(20),
});

const CreateOrderSchema = z.object({
  items: z.array(LineItemSchema).min(1).max(20),
  promoCode: z.string().trim().max(32).optional().default(''),
  shipping: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(160),
    phone: z.string().trim().regex(/^[6-9][0-9]{9}$/, 'Enter a valid 10-digit Indian mobile number.'),
    address: z.string().trim().min(5).max(200),
    city: z.string().trim().min(2).max(80),
    pincode: z.string().trim().regex(/^[0-9]{6}$/, 'Enter a valid 6-digit pincode.'),
  }),
});

const VerifyPaymentSchema = z.object({
  mode: z.enum(['live', 'sandbox']),
  orderId: z.string().min(4).max(128).optional(),
  razorpay_order_id: z.string().min(4).max(128).optional(),
  razorpay_payment_id: z.string().min(4).max(128).optional(),
  razorpay_signature: z.string().min(8).max(256).optional(),
  serverToken: z.string().min(8).max(256).optional(),
  method: z.enum(['upi', 'card', 'netbanking']).optional(),
});

const InventoryUpdateSchema = z.object({
  productId: z.string().regex(/^[a-z0-9\-]+$/).max(64),
  stock: z.number().int().min(0).max(10000),
  priceInr: z.number().int().min(100).max(50000),
});

const RefundSchema = z.object({
  orderId: z.string().regex(/^[a-zA-Z0-9_\-]+$/).max(128),
  reason: z.string().trim().min(3).max(200),
});

interface AuthedRequest extends Request {
  authUser?: { uid: string; email: string; emailVerified: boolean; role: UserRole };
}

async function extractVerifiedUser(req: Request): Promise<AuthedRequest['authUser'] | null> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ') || !adminApp) return null;
  const idToken = header.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    const email = (decoded.email || '').toLowerCase();
    const emailVerified = Boolean(decoded.email_verified);
    return {
      uid: decoded.uid,
      email,
      emailVerified,
      role: resolveRole(email, emailVerified),
    };
  } catch {
    return null;
  }
}

async function requireStaff(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = await extractVerifiedUser(req);
  if (!user || !user.emailVerified) {
    res.status(401).json({ error: 'Verified sign-in is required.' });
    return;
  }
  if (user.role !== 'admin' && user.role !== 'store_manager') {
    res.status(403).json({ error: 'Insufficient permissions.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireAdminMfa(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const mfaToken = String(req.headers['x-admin-mfa-token'] || '');
  if (!verifyMfaToken(mfaToken, user.uid)) {
    res.status(403).json({ error: 'Admin two-factor verification required.' });
    return;
  }
  next();
}

function calculateTotals(items: Array<{ id: string; quantity: number }>, promoRaw: string) {
  let subtotalInr = 0;
  let itemCount = 0;
  const parts: string[] = [];

  for (const item of items) {
    const product = serverCatalog.get(item.id);
    if (!product) return { error: 'Unknown product selected.' as const };
    if (item.quantity > product.stock) {
      return { error: `${product.name} has only ${product.stock} unit(s) left in stock.` as const };
    }
    subtotalInr += product.priceInr * item.quantity;
    itemCount += item.quantity;
    parts.push(`${item.quantity}x ${product.name}`);
  }

  const normalizedPromo = promoRaw.trim().toUpperCase();
  let discountInr = 0;
  let appliedPromo: string | null = null;
  if (normalizedPromo) {
    const rule = PROMO_CODES[normalizedPromo];
    if (!rule) {
      return { error: 'Invalid promo code. Try BOTCAP10 or FIRST50.' as const };
    }
    if (subtotalInr < rule.minOrderInr) {
      return { error: `Promo ${normalizedPromo} requires minimum ₹${rule.minOrderInr}.` as const };
    }
    discountInr =
      rule.type === 'percent' ? Math.round((subtotalInr * rule.value) / 100) : rule.value;
    appliedPromo = normalizedPromo;
  }

  const afterDiscount = Math.max(0, subtotalInr - discountInr);
  const shippingInr = afterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_INR;
  const totalInr = afterDiscount + shippingInr;

  return {
    subtotalInr,
    discountInr,
    appliedPromo,
    shippingInr,
    totalInr,
    itemCount,
    itemsSummary: parts.join(', ').slice(0, 300),
  };
}

function isTrustedOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin fetch without Origin header (or server request)
  try {
    const parsedOrigin = new URL(origin);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (reqHost && parsedOrigin.host === reqHost) return true;
    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl && new URL(appUrl).origin === parsedOrigin.origin) return true;
    if (!IS_PROD && (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (iframe-safe for AI Studio preview: intentionally omit X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Strict origin-allowlist CORS for /api routes (no wildcard CORS)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isTrustedOrigin(req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Admin-MFA-Token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    }
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Webhook MUST receive exact raw body bytes for HMAC-SHA256 signature verification
  app.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json', limit: '64kb' }),
    createRateLimiter('webhook', 60, 60_000),
    (req: Request, res: Response) => {
      if (!RAZORPAY_WEBHOOK_SECRET) {
        res.status(503).json({ error: 'Webhook secret not configured.' });
        return;
      }
      const sig = String(req.headers['x-razorpay-signature'] || '');
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
      const expected = crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
      if (!safeEqualText(expected, sig)) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }
      try {
        const event = JSON.parse(rawBody.toString('utf8')) as {
          event?: string;
          payload?: { payment?: { entity?: { id?: string; order_id?: string } } };
        };
        if (event.event === 'payment.captured') {
          const paymentId = event.payload?.payment?.entity?.id || '';
          const orderId = event.payload?.payment?.entity?.order_id || '';
          if (paymentId && !processedPaymentIds.has(paymentId)) {
            processedPaymentIds.add(paymentId);
            const ord = serverOrders.get(orderId);
            if (ord && ord.status === 'PENDING') {
              ord.status = 'PAID';
              ord.paymentRef = paymentId;
              ord.paymentMethod = 'razorpay';
            }
          }
        }
        res.status(200).json({ received: true });
      } catch {
        res.status(400).json({ error: 'Malformed webhook payload.' });
      }
    }
  );

  app.use(express.json({ limit: '32kb' }));
  app.use('/api', createRateLimiter('api_general', 120, 60_000));

  // CSRF Guard for state-changing API routes
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!isTrustedOrigin(req) || req.headers['x-requested-with'] !== 'BOTCAP-Web') {
        res.status(403).json({ error: 'Request origin or CSRF validation failed.' });
        return;
      }
    }
    next();
  });

  // Public catalog with live server inventory & pricing
  app.get('/api/catalog', (_req: Request, res: Response) => {
    res.json({
      products: Array.from(serverCatalog.values()),
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      flatShippingInr: FLAT_SHIPPING_INR,
      availablePromos: Object.entries(PROMO_CODES).map(([code, meta]) => ({
        code,
        label: meta.label,
        minOrderInr: meta.minOrderInr,
      })),
    });
  });

  // Non-sensitive payment gateway config
  app.get('/api/payments/config', (_req: Request, res: Response) => {
    res.json({
      mode: IS_LIVE_GATEWAY ? 'live' : 'sandbox',
      keyId: IS_LIVE_GATEWAY ? RAZORPAY_KEY_ID : null,
      currency: 'INR',
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      flatShippingInr: FLAT_SHIPPING_INR,
    });
  });

  // Price preview / promo validation endpoint (strictly server-calculated)
  app.post('/api/cart/quote', createRateLimiter('quote', 40, 60_000), (req: Request, res: Response) => {
    const schema = z.object({
      items: z.array(LineItemSchema).min(1).max(20),
      promoCode: z.string().trim().max(32).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart selection.' });
      return;
    }
    const calc = calculateTotals(parsed.data.items, parsed.data.promoCode);
    if ('error' in calc) {
      res.status(400).json({ error: calc.error });
      return;
    }
    res.json(calc);
  });

  // Create server-priced order (guest checkout OR signed-in user)
  app.post(
    '/api/payments/create-order',
    createRateLimiter('payments', 15, 10 * 60_000),
    async (req: Request, res: Response) => {
      try {
        const parsed = CreateOrderSchema.safeParse(req.body);
        if (!parsed.success) {
          const firstIssue = parsed.error.issues[0];
          res.status(400).json({
            error: firstIssue?.message || 'Please review your checkout details.',
            field: firstIssue?.path.join('.') || null,
          });
          return;
        }

        const calc = calculateTotals(parsed.data.items, parsed.data.promoCode);
        if ('error' in calc) {
          res.status(400).json({ error: calc.error });
          return;
        }

        const authed = await extractVerifiedUser(req);
        const receipt = `btcp_${crypto.randomBytes(6).toString('hex')}`;
        const amountPaise = calc.totalInr * 100;

        let orderId = `order_test_${crypto.randomBytes(6).toString('hex')}`;
        let mode: 'live' | 'sandbox' = 'sandbox';
        let serverToken: string | undefined;

        if (IS_LIVE_GATEWAY) {
          const authHeader = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
          const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authHeader}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: amountPaise,
              currency: 'INR',
              receipt,
              notes: { summary: calc.itemsSummary },
            }),
          });
          if (!rzRes.ok) {
            res.status(502).json({ error: 'Payment gateway unavailable. Please try again.' });
            return;
          }
          const rzOrder = (await rzRes.json()) as { id: string };
          orderId = rzOrder.id;
          mode = 'live';
        } else {
          serverToken = signPayload(SERVER_SIGNING_SECRET, `${orderId}|${calc.totalInr}`);
        }

        serverOrders.set(orderId, {
          orderId,
          mode,
          status: 'PENDING',
          uid: authed?.uid || null,
          customerEmail: parsed.data.shipping.email.toLowerCase(),
          customerPhone: parsed.data.shipping.phone,
          shippingName: parsed.data.shipping.name,
          shippingAddress: parsed.data.shipping.address,
          shippingCity: parsed.data.shipping.city,
          shippingPincode: parsed.data.shipping.pincode,
          subtotalInr: calc.subtotalInr,
          discountInr: calc.discountInr,
          promoCode: calc.appliedPromo,
          shippingInr: calc.shippingInr,
          totalInr: calc.totalInr,
          itemCount: calc.itemCount,
          itemsSummary: calc.itemsSummary,
          lineItems: parsed.data.items,
          paymentRef: null,
          paymentMethod: null,
          createdAt: Date.now(),
          expiresAt: Date.now() + 30 * 60_000,
        });

        res.json({
          mode,
          keyId: mode === 'live' ? RAZORPAY_KEY_ID : null,
          orderId,
          amountPaise,
          currency: 'INR',
          ...calc,
          serverToken,
        });
      } catch {
        res.status(500).json({ error: 'Could not initialize order.' });
      }
    }
  );

  // Verify payment cryptographically & enforce idempotency (PENDING -> PAID / TEST_PAID)
  app.post(
    '/api/payments/verify',
    createRateLimiter('payments_verify', 20, 10 * 60_000),
    (req: Request, res: Response) => {
      const parsed = VerifyPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid verification request.' });
        return;
      }

      const data = parsed.data;
      if (data.mode === 'live' && IS_LIVE_GATEWAY) {
        const orderId = data.razorpay_order_id || '';
        const paymentId = data.razorpay_payment_id || '';
        const sig = data.razorpay_signature || '';
        const record = serverOrders.get(orderId);
        if (!record || !paymentId || !sig) {
          res.status(400).json({ error: 'Order record missing or expired.' });
          return;
        }
        if (record.status === 'PAID' || processedPaymentIds.has(paymentId)) {
          res.status(409).json({ error: 'This payment was already processed.' });
          return;
        }
        const expected = signPayload(RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`);
        if (!safeEqualText(expected, sig)) {
          res.status(400).json({ error: 'Payment signature check failed.' });
          return;
        }
        processedPaymentIds.add(paymentId);
        record.status = 'PAID';
        record.paymentRef = paymentId;
        record.paymentMethod = 'razorpay';
        for (const li of record.lineItems) {
          const item = serverCatalog.get(li.id);
          if (item) item.stock = Math.max(0, item.stock - li.quantity);
        }
        res.json({
          verified: true,
          mode: 'live',
          orderId,
          paymentRef: paymentId,
          paymentStatus: 'paid',
          paymentMethod: 'razorpay',
          totalInr: record.totalInr,
          itemsSummary: record.itemsSummary,
          itemCount: record.itemCount,
        });
        return;
      }

      // Sandbox verification
      const orderId = data.orderId || '';
      const serverToken = data.serverToken || '';
      const record = serverOrders.get(orderId);
      if (!record || record.mode !== 'sandbox' || !serverToken) {
        res.status(400).json({ error: 'Order record missing or expired.' });
        return;
      }
      if (record.status === 'TEST_PAID') {
        res.status(409).json({ error: 'This order was already paid.' });
        return;
      }
      const expected = signPayload(SERVER_SIGNING_SECRET, `${orderId}|${record.totalInr}`);
      if (!safeEqualText(expected, serverToken)) {
        res.status(400).json({ error: 'Order integrity check failed.' });
        return;
      }
      const paymentRef = `pay_test_${crypto.randomBytes(6).toString('hex')}`;
      if (processedPaymentIds.has(paymentRef)) {
        res.status(409).json({ error: 'Duplicate payment detected.' });
        return;
      }
      processedPaymentIds.add(paymentRef);
      record.status = 'TEST_PAID';
      record.paymentRef = paymentRef;
      record.paymentMethod = data.method || 'upi';
      for (const li of record.lineItems) {
        const item = serverCatalog.get(li.id);
        if (item) item.stock = Math.max(0, item.stock - li.quantity);
      }

      res.json({
        verified: true,
        mode: 'sandbox',
        orderId,
        paymentRef,
        paymentStatus: 'test_paid',
        paymentMethod: record.paymentMethod,
        totalInr: record.totalInr,
        itemsSummary: record.itemsSummary,
        itemCount: record.itemCount,
      });
    }
  );

  // Authenticated role probe for UI (never authoritative — every admin route re-verifies!)
  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const user = await extractVerifiedUser(req);
    if (!user) {
      res.json({ authenticated: false, role: 'customer' });
      return;
    }
    res.json({
      authenticated: true,
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
      role: user.role,
    });
  });

  // --- ADMIN / STORE MANAGER PROTECTED APIs (RBAC + TOTP MFA + Audit Logs) ---
  const adminLimiter = createRateLimiter('admin', 20, 5 * 60_000);

  app.post('/api/admin/mfa/enroll', adminLimiter, requireStaff, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    let entry = mfaSecrets.get(user.uid);
    if (!entry) {
      entry = {
        base32: encodeBase32(crypto.randomBytes(20)),
        enrolled: false,
        lastStep: -1,
      };
      mfaSecrets.set(user.uid, entry);
      recordAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        role: user.role,
        action: 'MFA_ENROLL_INIT',
        target: user.uid,
        detail: 'Generated new TOTP authenticator secret.',
      });
    }
    const label = encodeURIComponent(`BOTCAP:${user.email}`);
    const otpauthUri = `otpauth://totp/${label}?secret=${entry.base32}&issuer=BOTCAP&digits=6&period=30`;
    res.json({
      secret: entry.base32,
      otpauthUri,
      enrolled: entry.enrolled,
    });
  });

  app.post('/api/admin/mfa/verify', adminLimiter, requireStaff, (req: AuthedRequest, res: Response) => {
    const schema = z.object({ code: z.string().regex(/^[0-9]{6}$/) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid 6-digit authenticator code.' });
      return;
    }
    const user = req.authUser!;
    if (!verifyTotp(user.uid, parsed.data.code)) {
      recordAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        role: user.role,
        action: 'MFA_VERIFY_FAILED',
        target: user.uid,
        detail: 'Invalid or replayed 6-digit TOTP code.',
      });
      res.status(401).json({ error: 'Invalid or expired 6-digit code.' });
      return;
    }
    const { token, expiresAt } = issueMfaToken(user.uid, user.role);
    recordAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      role: user.role,
      action: 'MFA_VERIFIED',
      target: user.uid,
      detail: 'Elevated admin session verified for 15 minutes.',
    });
    res.json({ mfaToken: token, expiresAt, role: user.role });
  });

  app.get('/api/admin/overview', adminLimiter, requireStaff, requireAdminMfa, (_req: AuthedRequest, res: Response) => {
    const recentOrders = Array.from(serverOrders.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30)
      .map((o) => ({
        orderId: o.orderId,
        status: o.status,
        mode: o.mode,
        totalInr: o.totalInr,
        itemCount: o.itemCount,
        itemsSummary: o.itemsSummary,
        shippingCity: o.shippingCity,
        paymentRef: o.paymentRef,
        createdAt: o.createdAt,
      }));
    res.json({
      inventory: Array.from(serverCatalog.values()),
      orders: recentOrders,
      auditLogs: auditLogRing.slice(0, 40),
    });
  });

  app.patch('/api/admin/inventory', adminLimiter, requireStaff, requireAdminMfa, (req: AuthedRequest, res: Response) => {
    const parsed = InventoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stock or price value.' });
      return;
    }
    const product = serverCatalog.get(parsed.data.productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const user = req.authUser!;
    const prev = `${product.stock} units @ ₹${product.priceInr}`;
    product.stock = parsed.data.stock;
    product.priceInr = parsed.data.priceInr;
    recordAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      role: user.role,
      action: 'INVENTORY_UPDATE',
      target: product.id,
      detail: `${prev} → ${product.stock} units @ ₹${product.priceInr}`,
    });
    res.json({ product });
  });

  app.post('/api/admin/refund', adminLimiter, requireStaff, requireAdminMfa, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Only administrators may authorize refunds.' });
      return;
    }
    const parsed = RefundSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid order ID and refund reason.' });
      return;
    }
    const ord = serverOrders.get(parsed.data.orderId);
    if (!ord) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (ord.status === 'REFUNDED') {
      res.status(409).json({ error: 'Order is already refunded.' });
      return;
    }
    ord.status = 'REFUNDED';
    recordAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      role: user.role,
      action: 'ORDER_REFUNDED',
      target: ord.orderId,
      detail: `Refund authorized (₹${ord.totalInr}) — ${parsed.data.reason}`,
    });
    res.json({ orderId: ord.orderId, status: ord.status });
  });

  // Centralized non-leaking error handler for API routes
  app.use('/api', (_err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BOTCAP secure server running on port ${PORT} (payment mode: ${IS_LIVE_GATEWAY ? 'live' : 'sandbox'})`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start BOTCAP server:', err);
  process.exit(1);
});
