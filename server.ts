import express, { type Request, type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0003815375';
const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'bigheart.arif2@gmail.com').trim().toLowerCase();
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { map: Record<string, string>; expiresAt: number } | null = null;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.map;
  }
  const resp = await fetch(FIREBASE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Firebase পাবলিক সার্টিফিকেট লোড করা যায়নি।');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  const map = (await resp.json()) as Record<string, string>;
  cachedCerts = { map, expiresAt: now + maxAgeSec * 1000 };
  return map;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

async function verifySuperAdminRequest(
  req: Request
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'লগইন সেশন পাওয়া যায়নি। অনুগ্রহ করে আবার সাইন-ইন করুন।' };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { ok: false, status: 401, error: 'অবৈধ অথেনটিকেশন টোকেন।' };
  }

  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    iss?: unknown;
    aud?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email?: unknown;
    email_verified?: unknown;
  };
  try {
    header = decodeBase64UrlJson(parts[0]);
    payload = decodeBase64UrlJson(parts[1]);
  } catch {
    return { ok: false, status: 401, error: 'টোকেন পড়া যায়নি।' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { ok: false, status: 401, error: 'অসমর্থিত টোকেন ফরম্যাট।' };
  }

  let certs = await getFirebasePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await getFirebasePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    return { ok: false, status: 401, error: 'টোকেন সার্টিফিকেট যাচাই করা যায়নি।' };
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const sigNormalized = parts[2].replace(/-/g, '+').replace(/_/g, '/');
  const sigBuf = Buffer.from(
    sigNormalized.padEnd(sigNormalized.length + ((4 - (sigNormalized.length % 4)) % 4), '='),
    'base64'
  );
  if (!verifier.verify(cert, sigBuf)) {
    return { ok: false, status: 401, error: 'টোকেনের স্বাক্ষর সঠিক নয়।' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.iss !== expectedIss ||
    payload.aud !== FIREBASE_PROJECT_ID ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 60 ||
    (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 60)
  ) {
    return { ok: false, status: 401, error: 'সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার সাইন-ইন করুন।' };
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (payload.email_verified !== true || email !== SUPER_ADMIN_EMAIL) {
    return { ok: false, status: 403, error: 'শুধুমাত্র সুপার অ্যাডমিন PDF ইমপোর্ট ব্যবহার করতে পারবেন।' };
  }

  return { ok: true, uid: payload.sub, email };
}

interface ParsePageRequestBody {
  imageBase64?: unknown;
  mimeType?: unknown;
  pageNumber?: unknown;
  textHint?: unknown;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY সার্ভার এনভায়রনমেন্টে সেট করা নেই। Settings > Secrets পরীক্ষা করুন।');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function extractCustomersFromPageWithRetry(params: {
  ai: GoogleGenAI;
  imageBase64: string;
  mimeType: string;
  pageNumber: number;
  textHint: string;
}) {
  const { ai, imageBase64, mimeType, pageNumber, textHint } = params;
  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const promptParts: Array<
        | { inlineData: { mimeType: string; data: string } }
        | { text: string }
      > = [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: [
            `Extract EVERY customer row shown on page ${pageNumber} of this ISP customer billing PDF.`,
            `If the page is blank or has only headers/totals/footers with no customer rows, return { "customers": [] }.`,
            `Rules:`,
            `1. Preserve exact Bengali and English names, PPPoE usernames, package names, and addresses.`,
            `2. Convert all Bengali digits (০১২৩৪৫৬৭৮৯) into standard ASCII digits (0123456789) for customer_code, mobile, expiry_date, monthly_bill, and balance.`,
            `3. Format expiry_date strictly as YYYY-MM-DD (convert DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY to YYYY-MM-DD; if missing, leave empty string "").`,
            `4. Parse monthly_bill as a non-negative number and balance as a signed number (keep negative sign for dues like -500 or বকেয়া).`,
            `5. Map status: "disabled" ONLY if explicitly closed/disabled/inactive/বন্ধ; otherwise "active" (including চালু, বিল বাকি, Active).`,
            `6. Keep area and address strictly separate. Only fill area if the table has a dedicated Area/Zone/এলাকা/জোন column; otherwise set area to empty string "" and do NOT copy any part of address into area.`,
            `7. Extract package_name only if clearly shown in a Package/Plan/Profile/প্যাকেজ column; otherwise leave package_name as empty string "" (do NOT guess or invent package names).`,
            `8. Do NOT include summary/total rows (like মোট / Total).`,
            textHint ? `\nExtracted PDF text hint for reference:\n${textHint.slice(0, 6000)}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: promptParts },
        config: {
          systemInstruction:
            'You are a high-precision OCR and tabular data extractor for Bangladeshi ISP billing PDFs. Return clean, complete JSON strictly matching the schema without inventing rows.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              customers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    customer_code: { type: Type.STRING },
                    pppoe_username: { type: Type.STRING },
                    full_name: { type: Type.STRING },
                    mobile: { type: Type.STRING },
                    package_name: { type: Type.STRING },
                    address: { type: Type.STRING },
                    area: { type: Type.STRING },
                    expiry_date: { type: Type.STRING },
                    monthly_bill: { type: Type.NUMBER },
                    balance: { type: Type.NUMBER },
                    status: { type: Type.STRING },
                    notes: { type: Type.STRING },
                  },
                  required: [
                    'customer_code',
                    'pppoe_username',
                    'full_name',
                    'mobile',
                    'package_name',
                    'address',
                    'expiry_date',
                    'monthly_bill',
                    'balance',
                    'status',
                  ],
                },
              },
            },
            required: ['customers'],
          },
        },
      });

      const rawText = (response.text ?? '{"customers":[]}').trim();
      const parsed = JSON.parse(rawText) as { customers?: unknown[] };
      return Array.isArray(parsed.customers) ? parsed.customers : [];
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = msg.includes('429') || msg.includes('503') || msg.includes('RESOURCE_EXHAUSTED');
      if (!retryable || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 900 * attempt));
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/import-pdf/parse-page', async (req: Request, res: Response) => {
    try {
      const authResult = await verifySuperAdminRequest(req);
      if (!authResult.ok) {
        res.status(authResult.status).json({ error: authResult.error });
        return;
      }

      const body = (req.body || {}) as ParsePageRequestBody;
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'image/jpeg';
      const pageNumber = Number(body.pageNumber) || 1;
      const textHint = typeof body.textHint === 'string' ? body.textHint : '';

      if (!imageBase64 || imageBase64.length > 14_000_000) {
        res.status(400).json({ error: 'অবৈধ বা অতিরিক্ত বড় PDF পৃষ্ঠার ডেটা পাঠানো হয়েছে।' });
        return;
      }
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'সমর্থিত ছবির ফরম্যাট নয়।' });
        return;
      }

      const ai = getGeminiClient();
      const customers = await extractCustomersFromPageWithRetry({
        ai,
        imageBase64,
        mimeType,
        pageNumber,
        textHint,
      });

      res.json({ pageNumber, customers });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'PDF পৃষ্ঠা বিশ্লেষণ করা যায়নি।';
      console.error('PDF page parse error:', message);
      res.status(500).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NetBill Pro server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
