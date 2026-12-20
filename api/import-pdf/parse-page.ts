import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface ParsePageRequestBody {
  imageBase64?: unknown;
  mimeType?: unknown;
  pageNumber?: unknown;
  textHint?: unknown;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: VercelRequest): Promise<ParsePageRequestBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as ParsePageRequestBody;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as ParsePageRequestBody;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as ParsePageRequestBody;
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

export default async function handler(req: VercelRequest, res: ServerResponse) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      sendJson(res, 500, {
        error:
          'GEMINI_API_KEY সেট করা নেই। Vercel Project Settings > Environment Variables-এ GEMINI_API_KEY যোগ করে Redeploy করুন।',
      });
      return;
    }

    const body = await readJsonBody(req);
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'image/jpeg';
    const pageNumber = Number(body.pageNumber) || 1;
    const textHint = typeof body.textHint === 'string' ? body.textHint : '';

    if (!imageBase64 || imageBase64.length > 4_200_000) {
      sendJson(res, 400, { error: 'অবৈধ বা অতিরিক্ত বড় PDF পৃষ্ঠার ডেটা পাঠানো হয়েছে।' });
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      sendJson(res, 400, { error: 'সমর্থিত ছবির ফরম্যাট নয়।' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const customers = await extractCustomersFromPageWithRetry({
      ai,
      imageBase64,
      mimeType,
      pageNumber,
      textHint,
    });

    sendJson(res, 200, { pageNumber, customers });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'PDF পৃষ্ঠা বিশ্লেষণ করা যায়নি।';
    console.error('Vercel PDF page parse error:', message);
    sendJson(res, 500, { error: message });
  }
}
