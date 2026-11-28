import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'portfolio-store.json');

interface ServerStoreData {
  teams: Record<string, Record<string, unknown>>;
  moments: Array<Record<string, unknown>>;
  updatedAt?: string;
}

async function readStore(): Promise<ServerStoreData> {
  try {
    const content = await fs.readFile(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(content) as Partial<ServerStoreData>;
    return {
      teams: parsed.teams && typeof parsed.teams === 'object' ? parsed.teams : {},
      moments: Array.isArray(parsed.moments) ? parsed.moments : [],
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return { teams: {}, moments: [] };
  }
}

async function writeStore(store: ServerStoreData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  store.updatedAt = new Date().toISOString();
  const tmpFile = `${STORE_FILE}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(store, null, 2), 'utf-8');
  await fs.rename(tmpFile, STORE_FILE);
}

const CONTRACT_SYSTEM_INSTRUCTION = `تو تحلیلگر ارشد حقوقی و سرمایه‌گذاری شرکت باسلام (Basalam) هستی. خروجی تو باید صرفاً یک JSON معتبر شامل ۵ کلید اصلی زیر و همچنین ساختار سهام استخراج‌شده (capTable) باشد:
1. summary: خلاصه مدیریتی جامع شامل موضوع قرارداد، طرفین، مدل مالی و تفکیک کامل وضعیت و درصد سهام (Cap Table / Vesting / Cliff).
2. keyHighlights: آرایه‌ای از مهم‌ترین نکات استراتژیک، شروط سهامداری و تمامی ریسک‌های حقوقی، مالی و ابهامات قرارداد.
3. basalamObligations: آرایه‌ای از تعهدات مالی، زیرساختی و عملیاتی باسلام.
4. partnerObligations: آرایه‌ای از تعهدات، تحویل‌دادنی‌ها و تضامین طرف مقابل.
5. kpis: آرایه‌ای از شاخص‌های کلیدی عملکرد شامل title, unit, target, achieved, tranche, basalamDeliverable, basalamDeliveredStatus ('UNPAID' | 'PARTIAL' | 'PAID').
6. capTable: آرایه‌ای از گروه‌های سهامداری استخراج‌شده از قرارداد شامل label (مثلاً تیم کارآفرین، باسلام، STF یا سرمایه‌گذار دیگر)، role ('founders' | 'basalam' | 'stf' | 'other')، percentage (عدد درصد که جمع کل باید ۱۰۰ باشد) و shareholders (آرایه‌ای از نام و درصد سهام هر سهامدار داخل آن گروه در صورت ذکر در قرارداد).
7. financials: اعداد مالی استخراج‌شده از قرارداد شامل estimatedValuation، registeredCapital، investmentAmount (همگی به میلیون تومان) و revenueShare (متن یا درصد تسهیم درآمد).`;

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '25mb' }));

function extractGoogleDriveId(url: string): string {
  const matchD = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (matchD?.[1]) return matchD[1];
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId?.[1]) return matchId[1];
  return '';
}

async function fetchContractFromUrl(
  contractUrl: string
): Promise<{ fileBase64?: string; mimeType?: string; extractedText?: string }> {
  const trimmed = contractUrl.trim();
  const fileId = extractGoogleDriveId(trimmed);

  const candidateUrls: string[] = [];
  if (trimmed.includes('docs.google.com/document') && fileId) {
    candidateUrls.push(`https://docs.google.com/document/d/${fileId}/export?format=pdf`);
    candidateUrls.push(`https://docs.google.com/document/d/${fileId}/export?format=txt`);
  } else if (fileId) {
    candidateUrls.push(
      `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`
    );
    candidateUrls.push(`https://drive.google.com/uc?export=download&id=${fileId}`);
  } else {
    candidateUrls.push(trimmed);
  }

  let lastHtmlOrStatusError = '';

  for (const targetUrl of candidateUrls) {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const finalUrl = res.url || '';

    if (finalUrl.includes('accounts.google.com')) {
      lastHtmlOrStatusError = 'DRIVE_PRIVATE';
      continue;
    }

    if (!res.ok) {
      lastHtmlOrStatusError = `HTTP_${res.status}`;
      continue;
    }

    if (contentType.includes('text/html')) {
      const htmlSample = await res.text();
      if (
        htmlSample.includes('ServiceLogin') ||
        htmlSample.includes('accounts.google.com') ||
        htmlSample.includes('Request access') ||
        htmlSample.includes('Sign in')
      ) {
        lastHtmlOrStatusError = 'DRIVE_PRIVATE';
      } else {
        lastHtmlOrStatusError = 'HTML_NOT_FILE';
      }
      continue;
    }

    if (contentType.includes('text/plain') || contentType.includes('text/markdown')) {
      const text = await res.text();
      if (text.trim()) {
        return { extractedText: text };
      }
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0) continue;

    // Infer MIME type cleanly (PDF magic bytes %PDF)
    let resolvedMime = contentType.split(';')[0].trim();
    if (buffer.subarray(0, 4).toString('ascii') === '%PDF') {
      resolvedMime = 'application/pdf';
    } else if (!resolvedMime || resolvedMime === 'application/octet-stream') {
      resolvedMime = 'application/pdf';
    }

    return {
      fileBase64: buffer.toString('base64'),
      mimeType: resolvedMime,
    };
  }

  if (lastHtmlOrStatusError === 'DRIVE_PRIVATE') {
    throw new Error(
      'فایل گوگل درایو دارای دسترسی خصوصی (Private) است و اسکریپت گوگل شیت نیز هنوز مجوز DriveApp را دریافت نکرده است. راه حل: ۱) دسترسی فایل را در گوگل درایو روی «Anyone with the link» بگذارید، یا ۲) در Google Apps Script یک‌بار مجوز دسترسی به Drive را تایید (Re-authorize & New Deployment) کنید، یا ۳) فایل PDF را مستقیماً با دکمه «آپلود فایل قرارداد» بارگذاری نمایید.'
    );
  }

  throw new Error(
    'امکان دریافت خودکار فایل از این لینک وجود ندارد. لطفاً دسترسی فایل درایو را روی «Anyone with the link» قرار دهید یا فایل PDF را مستقیماً آپلود کنید.'
  );
}

app.post('/api/analyze-contract', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'کلید API جمینی روی سرور تنظیم نشده است. لطفاً بخش Settings > Secrets را بررسی کنید.',
      });
      return;
    }

    let { fileBase64, mimeType, rawText, contractUrl, teamName } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      rawText?: string;
      contractUrl?: string;
      teamName?: string;
    };

    if (!fileBase64 && (!rawText || !rawText.trim()) && contractUrl?.trim()) {
      const fetched = await fetchContractFromUrl(contractUrl.trim());
      fileBase64 = fetched.fileBase64;
      mimeType = fetched.mimeType;
      if (fetched.extractedText) {
        rawText = fetched.extractedText;
      }
    }

    if (!fileBase64 && (!rawText || !rawText.trim())) {
      res.status(400).json({
        error: 'لطفاً فایل قرارداد (PDF/متن)، لینک گوگل درایو یا متن قرارداد را برای تحلیل ارسال کنید.',
      });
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

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    if (fileBase64 && mimeType) {
      parts.push({
        inlineData: {
          mimeType,
          data: fileBase64,
        },
      });
    }

    const contextHeader = teamName
      ? `نام تیم / استارتاپ: ${teamName}\n${contractUrl ? `لینک مرجع قرارداد: ${contractUrl}\n` : ''}`
      : '';

    const promptText = rawText?.trim()
      ? `${contextHeader}لطفاً متن/فایل قرارداد زیر را به صورت کامل و دقیق از منظر حقوقی، مالی، سهامداری و شاخص‌های عملکردی تحلیل کن و خروجی JSON ساختاریافته ارائه بده:\n\n${rawText.trim()}`
      : `${contextHeader}لطفاً فایل قرارداد پیوست‌شده را به صورت کامل و دقیق از منظر حقوقی، مالی، سهامداری و شاخص‌های عملکردی تحلیل کن و خروجی JSON ساختاریافته ارائه بده.`;

    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction: CONTRACT_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description:
                'خلاصه مدیریتی جامع شامل موضوع قرارداد، طرفین، مدل مالی و تفکیک کامل وضعیت و درصد سهام (Cap Table / Vesting / Cliff)',
            },
            keyHighlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'آرایه‌ای از مهم‌ترین نکات استراتژیک، شروط سهامداری و تمامی ریسک‌های حقوقی، مالی و ابهامات قرارداد',
            },
            basalamObligations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'آرایه‌ای از تعهدات مالی، زیرساختی و عملیاتی باسلام',
            },
            partnerObligations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'آرایه‌ای از تعهدات، تحویل‌دادنی‌ها و تضامین طرف مقابل',
            },
            kpis: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  unit: { type: Type.STRING },
                  target: { type: Type.NUMBER },
                  achieved: { type: Type.NUMBER },
                  tranche: { type: Type.STRING },
                  basalamDeliverable: { type: Type.STRING },
                  basalamDeliveredStatus: {
                    type: Type.STRING,
                    description: 'Must be one of UNPAID, PARTIAL, PAID',
                  },
                },
                required: [
                  'title',
                  'unit',
                  'target',
                  'achieved',
                  'tranche',
                  'basalamDeliverable',
                  'basalamDeliveredStatus',
                ],
              },
            },
            capTable: {
              type: Type.ARRAY,
              description: 'ترکیب سهامداری استخراج‌شده از قرارداد (جمع کل ۱۰۰ درصد)',
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  role: {
                    type: Type.STRING,
                    description: "One of 'founders', 'basalam', 'stf', 'other'",
                  },
                  percentage: { type: Type.NUMBER },
                  shareholders: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        percentage: { type: Type.NUMBER },
                      },
                      required: ['name', 'percentage'],
                    },
                  },
                },
                required: ['label', 'role', 'percentage'],
              },
            },
            financials: {
              type: Type.OBJECT,
              properties: {
                estimatedValuation: { type: Type.NUMBER },
                registeredCapital: { type: Type.NUMBER },
                investmentAmount: { type: Type.NUMBER },
                revenueShare: { type: Type.STRING },
              },
            },
          },
          required: [
            'summary',
            'keyHighlights',
            'basalamObligations',
            'partnerObligations',
            'kpis',
          ],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText);
    res.json({ success: true, analysis: parsed });
  } catch (err: unknown) {
    console.error('Gemini contract analysis error:', err);
    const message = err instanceof Error ? err.message : 'خطای ناشناخته در تحلیل قرارداد با هوش مصنوعی';
    res.status(500).json({
      error: `خطا در تحلیل قرارداد: ${message}`,
    });
  }
});

const STATUS_NOTE_SYSTEM_INSTRUCTION = `تو مدیر ارشد پرتفوی سرمایه‌گذاری در «۱۰۰ سلام» و «باسلام» هستی.
وظیفه تو خواندن تمام گزارش‌ها و تعاملات ثبت‌شده (Moments) یک استارتاپ از قدیم تا جدیدترین گزارش است و نوشتن یک یادداشت خلاصه، شفاف، دقیق و کاملاً اجرایی روی کاغذ یادداشت مدیریتی بالای صفحه تیم.
خروجی باید صرفاً یک JSON معتبر با ۳ کلید زیر و به زبان فارسی روان و صریح باشد:
1. currentStatus: «الان این تیم دقیقاً در چه نقطه‌ای ایستاده است؟» (جمع‌بندی آخرین وضعیت واقعی تیم بر اساس تمام گزارش‌ها، پیشرفت‌ها یا توقف‌ها، در ۲ تا ۳ جمله شفاف و مشخص)
2. teamAction: «تیم الان باید چه کاری انجام دهد؟» (وظایف، تحویل‌دادنی‌ها و اقدامات فوری که تیم باید انجام دهد؛ اگر چند مورد است با خط جدید یا شماره‌گذاری کوتاه بیاور)
3. followUpAction: «چه مواردی باید از تیم پیگیری شود؟» (نکاتی که تیم سرمایه‌گذاری باسلام / ۱۰۰ سلام باید از این تیم پیگیری کند، هشدارها، ددلاین‌ها یا تعهدات باز در گزارش‌ها)`;

app.post('/api/analyze-team-status', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'کلید API جمینی روی سرور تنظیم نشده است. لطفاً بخش Settings > Secrets را بررسی کنید.',
      });
      return;
    }

    const { teamName, stage, pillar, source, moments, contractSummary, pendingObligations } =
      req.body as {
        teamName?: string;
        stage?: string;
        pillar?: string;
        source?: string;
        moments?: Array<{
          date?: string;
          gregorianDate?: string;
          jalaliDate?: string;
          type?: string;
          author?: string;
          counterparty?: string;
          summary?: string;
          nextSteps?: string;
        }>;
        contractSummary?: string;
        pendingObligations?: string[];
      };

    const reportsList = (Array.isArray(moments) ? moments : []).filter(
      (m) => (m.summary && m.summary.trim()) || (m.nextSteps && m.nextSteps.trim())
    );
    if (reportsList.length === 0) {
      res.status(400).json({
        error: 'هنوز گزارش دارای متن (Moment) برای این تیم ثبت نشده است. ابتدا در بخش «ثبت سریع گزارش جلسه» حداقل یک گزارش بنویسید.',
      });
      return;
    }

    const sortedReports = [...reportsList].sort((a, b) =>
      String(a.gregorianDate || a.date || '').localeCompare(
        String(b.gregorianDate || b.date || '')
      )
    );

    const formattedReports = sortedReports
      .map(
        (m, idx) =>
          `${idx + 1}. تاریخ: ${m.jalaliDate || m.date || m.gregorianDate || 'نامشخص'}${
            m.gregorianDate && m.jalaliDate ? ` (${m.gregorianDate})` : ''
          } | نوع: ${m.type || 'گزارش'} | ثبت‌کننده: ${m.author || 'نامشخص'}${
            m.counterparty ? ` | طرف مقابل: ${m.counterparty}` : ''
          }\n   متن گزارش: ${m.summary || ''}${
            m.nextSteps ? `\n   اقدامات بعدی ثبت‌شده: ${m.nextSteps}` : ''
          }`
      )
      .join('\n\n');

    const extraContextParts: string[] = [];
    if (contractSummary?.trim()) {
      extraContextParts.push(`خلاصه قرارداد تیم:\n${contractSummary.trim().slice(0, 1200)}`);
    }
    if (Array.isArray(pendingObligations) && pendingObligations.length > 0) {
      extraContextParts.push(
        `تعهدات در حال انجام یا معوق طرف مقابل:\n- ${pendingObligations.slice(0, 8).join('\n- ')}`
      );
    }

    const prompt = `نام تیم: ${teamName || 'نامشخص'}
مرحله فعلی در چرخه عمر: ${stage || 'نامشخص'}
پیلار: ${pillar || 'نامشخص'} | سورس: ${source || 'نامشخص'}
تعداد کل گزارش‌های ثبت‌شده: ${sortedReports.length}

--- تاریخچه کامل گزارش‌ها (از قدیم به جدید) ---
${formattedReports}
${extraContextParts.length > 0 ? `\n--- اطلاعات تکمیلی قرارداد ---\n${extraContextParts.join('\n\n')}` : ''}

لطفاً تمام گزارش‌های بالا را با دقت تحلیل کن (با تمرکز ویژه بر روند تغییرات و جدیدترین گزارش‌ها) و بگو الان این تیم در چه نقطه‌ای است، تیم باید چه کاری انجام دهد و ما چه موردی را باید از آن پیگیری کنیم.`;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction: STATUS_NOTE_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            currentStatus: {
              type: Type.STRING,
              description: 'الان این تیم دقیقاً در چه نقطه‌ای ایستاده است و آخرین وضعیت آن چیست',
            },
            teamAction: {
              type: Type.STRING,
              description: 'کاری که تیم الان باید انجام دهد',
            },
            followUpAction: {
              type: Type.STRING,
              description: 'موردی که ما باید از تیم پیگیری کنیم',
            },
          },
          required: ['currentStatus', 'teamAction', 'followUpAction'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText) as {
      currentStatus?: string;
      teamAction?: string;
      followUpAction?: string;
    };

    res.json({
      success: true,
      statusNote: {
        currentStatus: String(parsed.currentStatus ?? '').trim(),
        teamAction: String(parsed.teamAction ?? '').trim(),
        followUpAction: String(parsed.followUpAction ?? '').trim(),
        analyzedMomentsCount: sortedReports.length,
        updatedAt: new Date().toLocaleDateString('fa-IR', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    });
  } catch (err: unknown) {
    console.error('Gemini team status analysis error:', err);
    const message =
      err instanceof Error ? err.message : 'خطای ناشناخته در تحلیل گزارش‌های تیم با هوش مصنوعی';
    res.status(500).json({
      error: `خطا در تحلیل وضعیت تیم: ${message}`,
    });
  }
});

const EXTRACT_TASKS_SYSTEM_INSTRUCTION = `تو دستیار هوشمند مدیر سرمایه‌گذاری در اکوسیستم ۱۰۰ سلام و باسلام هستی.
وظیفه تو خواندن دقیق گزارش‌های جلسات، تماس‌ها و تعاملات یک تیم و استخراج تسک‌های واقعی، دقیق، مستقل و قابل پیگیری است.

قوانین بسیار مهم:
1. هر تسک باید یک کار مشخص و عملیاتی باشد (اگر در یک بند دو کار مستقل هست، به دو تسک جدا تبدیل کن).
2. برای هر تسک حتماً دو بخش متمایز بنویس:
   - title: تیتر کوتاه، شفاف و فعل‌دار (بین ۳ تا ۸ کلمه، مثلاً «ارسال فایل ارزش‌گذاری اصلاح‌شده» یا «تایید نهایی قرارداد فنی»).
   - description: سوتیتر و توضیح کامل شامل زمینه، اعداد، شروط، پیش‌نیازها یا جزییات ذکرشده در گزارش.
3. targetSection را دقیق مشخص کن:
   - "followUpAction": مواردی که تیم سرمایه‌گذاری باسلام باید از تیم پیگیری کند، تایید بگیرد یا انجام دهد.
   - "teamAction": اقداماتی که خود تیم استارتاپی متعهد شده انجام دهد یا تحویل دهد.
4. priority را بر اساس فوریت و حساسیت به یکی از مقادیر "HIGH" | "MEDIUM" | "LOW" تنظیم کن.
5. assignees: اگر در متن گزارش نام شخص، تیم یا نقش مشخصی به عنوان مسئول ذکر شده (مثلاً «امیر»، «تیم فنی»، «بنیان‌گذار»)، آن‌ها را در این آرایه قرار بده؛ وگرنه آرایه خالی بگذار.
6. dueDate: اگر زمان یا موعدی ذکر شده (مثل «تا پایان هفته»، «۱۴۰۳/۰۹/۱۵»، «سه‌شنبه»)، آن را به صورت کوتاه استخراج کن؛ در غیر این صورت رشته خالی بگذار.
7. sourceMomentRef: تاریخ و نوع گزارشی که تسک از آن استخراج شده است.
8. اگر تسکی عیناً در لیست تسک‌های فعلی تیم وجود دارد و جدید نیست، دوباره تولیدش نکن.`;

app.post('/api/extract-tasks-from-reports', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'کلید API جمینی روی سرور تنظیم نشده است. لطفاً بخش Settings > Secrets را بررسی کنید.',
      });
      return;
    }

    const { teamName, stage, pillar, moments, existingTaskTitles } = req.body as {
      teamName?: string;
      stage?: string;
      pillar?: string;
      moments?: Array<{
        id?: string;
        date?: string;
        jalaliDate?: string;
        gregorianDate?: string;
        type?: string;
        author?: string;
        counterparty?: string;
        summary?: string;
        nextSteps?: string;
      }>;
      existingTaskTitles?: string[];
    };

    const reportsList = (Array.isArray(moments) ? moments : []).filter(
      (m) => (m.summary && m.summary.trim()) || (m.nextSteps && m.nextSteps.trim())
    );

    if (reportsList.length === 0) {
      res.status(400).json({
        error: 'گزارش دارای محتوا برای این تیم جهت استخراج تسک یافت نشد.',
      });
      return;
    }

    const sortedReports = [...reportsList].sort((a, b) =>
      String(b.gregorianDate || b.date || '').localeCompare(
        String(a.gregorianDate || a.date || '')
      )
    );

    const formattedReports = sortedReports
      .slice(0, 20)
      .map(
        (m, idx) =>
          `${idx + 1}. [تاریخ: ${m.jalaliDate || m.date || m.gregorianDate || 'نامشخص'} | نوع: ${m.type || 'جلسه'} | ثبت‌کننده: ${m.author || 'نامشخص'}${
            m.counterparty ? ` | طرف مقابل: ${m.counterparty}` : ''
          }]\nمتن گزارش: ${m.summary || ''}${
            m.nextSteps ? `\nاقدامات بعدی: ${m.nextSteps}` : ''
          }`
      )
      .join('\n\n---\n\n');

    const existingBlock =
      Array.isArray(existingTaskTitles) && existingTaskTitles.length > 0
        ? `\n\n--- تسک‌های فعلی ثبت‌شده (از تکرار عینی این موارد خودداری کن) ---\n- ${existingTaskTitles
            .slice(0, 40)
            .join('\n- ')}`
        : '';

    const prompt = `تیم: ${teamName || 'نامشخص'} (مرحله: ${stage || 'نامشخص'} | پیلار: ${pillar || 'عمومی'})

--- گزارش‌های تیم (از جدید به قدیم) ---
${formattedReports}${existingBlock}

لطفاً تسک‌های عملیاتی و قابل پیگیری جدید را با تیتر کوتاه، سوتیتر توضیحی کامل، مسئولین (در صورت ذکر) و موعد زمانی استخراج کن.`;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await generateContentWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction: EXTRACT_TASKS_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: {
                    type: Type.STRING,
                    description: 'تیتر کوتاه و عملیاتی تسک (۳ تا ۸ کلمه)',
                  },
                  description: {
                    type: Type.STRING,
                    description: 'سوتیتر و توضیح کامل تسک بر اساس گزارش',
                  },
                  targetSection: {
                    type: Type.STRING,
                    description: 'followUpAction یا teamAction',
                  },
                  priority: {
                    type: Type.STRING,
                    description: 'HIGH یا MEDIUM یا LOW',
                  },
                  assignees: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'افراد یا نقش‌های مسئول ذکرشده در گزارش',
                  },
                  dueDate: {
                    type: Type.STRING,
                    description: 'تاریخ یا سررسید پیشنهادی از گزارش یا رشته خالی',
                  },
                  sourceMomentRef: {
                    type: Type.STRING,
                    description: 'ارجاع کوتاه به گزارش مبدا (تاریخ و نوع)',
                  },
                },
                required: [
                  'title',
                  'description',
                  'targetSection',
                  'priority',
                  'assignees',
                  'dueDate',
                ],
              },
            },
          },
          required: ['tasks'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText) as {
      tasks?: Array<{
        title?: string;
        description?: string;
        targetSection?: string;
        priority?: string;
        assignees?: string[];
        dueDate?: string;
        sourceMomentRef?: string;
      }>;
    };

    const cleanedTasks = (Array.isArray(parsed.tasks) ? parsed.tasks : [])
      .map((t) => ({
        title: String(t.title ?? '').trim(),
        description: String(t.description ?? '').trim(),
        targetSection:
          t.targetSection === 'teamAction' ? ('teamAction' as const) : ('followUpAction' as const),
        priority:
          t.priority === 'HIGH' || t.priority === 'LOW'
            ? (t.priority as 'HIGH' | 'LOW')
            : ('MEDIUM' as const),
        assignees: Array.isArray(t.assignees)
          ? t.assignees.map((a) => String(a ?? '').trim()).filter(Boolean)
          : [],
        dueDate: String(t.dueDate ?? '').trim(),
        sourceMomentRef: String(t.sourceMomentRef ?? '').trim(),
      }))
      .filter((t) => t.title.length > 0);

    res.json({
      success: true,
      tasks: cleanedTasks,
    });
  } catch (err: unknown) {
    console.error('Gemini extract tasks error:', err);
    const message =
      err instanceof Error ? err.message : 'خطا در استخراج هوشمند تسک از گزارش‌ها';
    res.status(500).json({
      error: `خطا در استخراج تسک با هوش مصنوعی: ${message}`,
    });
  }
});

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  maxAttempts = 3
) {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('UNAVAILABLE') ||
        msg.toLowerCase().includes('high demand') ||
        msg.toLowerCase().includes('resource_exhausted');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 1400 * attempt));
    }
  }
  throw lastErr;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

async function extractTextFromDocxBuffer(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('فایل Word (.docx) ساختار معتبر ندارد یا متن قابل خواندنی در آن یافت نشد.');
  }
  const xml = await docFile.async('string');
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:p>/g, '\n');

  const stripped = decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return stripped;
}

async function fetchMeetingDocumentFromUrl(
  docUrl: string
): Promise<{ fileBase64?: string; mimeType?: string; extractedText?: string }> {
  const trimmed = docUrl.trim();
  const fileId = extractGoogleDriveId(trimmed);

  const candidateUrls: string[] = [];
  if (trimmed.includes('docs.google.com/document') && fileId) {
    // Prefer plain text first for Google Docs so long Persian transcripts extract cleanly
    candidateUrls.push(`https://docs.google.com/document/d/${fileId}/export?format=txt`);
    candidateUrls.push(`https://docs.google.com/document/d/${fileId}/export?format=pdf`);
  } else if (fileId) {
    candidateUrls.push(
      `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`
    );
    candidateUrls.push(`https://drive.google.com/uc?export=download&id=${fileId}`);
  } else {
    candidateUrls.push(trimmed);
  }

  let lastError = '';
  for (const targetUrl of candidateUrls) {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const finalUrl = res.url || '';

    if (finalUrl.includes('accounts.google.com')) {
      lastError = 'DRIVE_PRIVATE';
      continue;
    }
    if (!res.ok) {
      lastError = `HTTP_${res.status}`;
      continue;
    }
    if (contentType.includes('text/html')) {
      const htmlSample = await res.text();
      if (
        htmlSample.includes('ServiceLogin') ||
        htmlSample.includes('accounts.google.com') ||
        htmlSample.includes('Request access') ||
        htmlSample.includes('Sign in')
      ) {
        lastError = 'DRIVE_PRIVATE';
      } else {
        lastError = 'HTML_NOT_FILE';
      }
      continue;
    }

    if (contentType.includes('text/plain') || contentType.includes('text/markdown')) {
      const text = (await res.text()).replace(/^\uFEFF/, '').trim();
      if (text) return { extractedText: text };
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0) continue;

    // Detect ZIP/DOCX magic bytes PK
    if (
      contentType.includes('wordprocessingml') ||
      (buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b)
    ) {
      try {
        const docxText = await extractTextFromDocxBuffer(buffer);
        if (docxText) return { extractedText: docxText };
      } catch {
        // fall through
      }
    }

    let resolvedMime = contentType.split(';')[0].trim();
    if (buffer.subarray(0, 4).toString('ascii') === '%PDF') {
      resolvedMime = 'application/pdf';
    } else if (!resolvedMime || resolvedMime === 'application/octet-stream') {
      resolvedMime = 'application/pdf';
    }
    return {
      fileBase64: buffer.toString('base64'),
      mimeType: resolvedMime,
    };
  }

  if (lastError === 'DRIVE_PRIVATE') {
    throw new Error(
      'فایل گوگل داکس/درایو خصوصی (Private) است. لطفاً دسترسی فایل را روی «Anyone with the link» بگذارید یا فایل (.docx / .pdf / .txt) را مستقیماً آپلود کنید.'
    );
  }
  throw new Error(
    'امکان دریافت فایل از این لینک وجود ندارد. لطفاً دسترسی مشاهده عمومی لینک را بررسی کنید یا فایل صورت‌جلسه را مستقیماً آپلود نمایید.'
  );
}

const MEETING_INGEST_SYSTEM_INSTRUCTION = `تو دستیار ارشد مدیریت پرتفوی سرمایه‌گذاری در «۱۰۰ سلام» و «باسلام» هستی.
وظیفه تو خواندن فایل یا صورت‌جلسه (تک‌تیمی یا جلسه کمیته پرتفو شامل چند تیم مختلف)، تفکیک هوشمند تیم‌ها، و جداسازی دقیق «گزارش‌های تحلیلی جلسه» از «تسک‌ها و مصوبات عملیاتی» است.

اصول بسیار مهم و غیرقابل تغییر:
۱. **تمایز قطعی گزارش (Report) از تسک (Task)**:
   - **reports (گزارش‌های جلسه)**: خلاصه و شرح تحلیلی مذاکرات، وضعیت فعلی، چالش‌ها، اعداد و شاخص‌های کلیدی (مثل GMV، EBITDA، نرخ کارمزد، نرخ تنزیل، تعداد کاربر، ارزش‌گذاری) و جمع‌بندی بحث‌های مربوط به هر تیم. گزارش نباید صرفاً یک خط کوتاه باشد؛ باید به اندازه‌ای کامل و مستند باشد که هر کس به صفحه گزارش‌های آن تیم مراجعه کرد، کل جان کلام، استدلال‌ها و اعداد آن جلسه را دقیق متوجه شود.
   - **tasks (تسک‌ها و مصوبات)**: صرفاً کارهای اجرایی، مصوبات، تحویل‌دادنی‌ها و پیگیری‌های مشخص. گزارش تحلیلی را به عنوان تسک ثبت نکن! هر تسک باید حتماً شامل:
     * title: تیتر کوتاه، روشن و فعل‌دار (۳ تا ۸ کلمه)
     * description: سوتیتر توضیحی کامل شامل جزییات، پیش‌نیازها، ارقام یا مصوبه دقیق
     * targetSection: "followUpAction" اگر تیم سرمایه‌گذاری/باسلام/۱۰۰سلام باید پیگیری یا اجرا کند؛ "teamAction" اگر خود تیم استارتاپی متعهد به انجام است
     * priority: "HIGH" | "MEDIUM" | "LOW"
     * assignees: لیست نام اشخاص یا مسئولین ذکرشده در متن برای آن تسک (در صورت ذکر)
     * dueDate: مهلت اقدام یا تاریخ سررسید ذکرشده (مثلاً «۱۵ روز کاری»، «پایان آذر ۱۴۰۵»، «۵ روز کاری» یا تاریخ شمسی؛ در غیر این صورت رشته خالی)

۲. **تشخیص هوشمند و تفکیک بر اساس تیم (تک‌تیمی یا چندتیمی)**:
   - به لیست تیم‌های پرتفو که در پرامپت داده شده نگاه کن.
   - اگر جلسه مخصوص یک تیم است (مثل «تاجرون»)، یک گزارش جامع برای آن تیم بساز و همه مصوبات/اقداماتش را به همان تیم منتسب کن.
   - اگر جلسه «کمیته پرتفو» یا چندتیمی است (مثلاً جلسه‌ای که هم درباره باسلام، هم سلام‌پی، هم سلام گلد، هم زودکس، هم تایتان ۲/آرش و هم سلام فاند/STF صحبت می‌شود):
     * برای **هر تیم مجزا** که در صورت‌جلسه به طور مشخص درباره آن صحبت شده، یک آیتم گزارش مجزا در \`reports\` بساز که فقط حاوی مطالب همان تیم باشد.
     * هر مصوبه یا تسک را به دقیق‌ترین تیم مربوط به خود همان تسک منتسب کن.
   - برای تطبیق \`matchedTeamId\`:
     * اگر نام تیم در متن با یکی از تیم‌های لیست پرتفو (با هر املای فارسی یا انگلیسی، مثلاً باسلام/Basalam، سلام‌پی/سلام پی/SalamPay، تاجرون/Tajeron، زودکس/Zoodex، سلام گلد/SalamGold) مطابقت دارد، دقیقاً \`id\` همان تیم را در \`matchedTeamId\` بگذار و نام تیم را در \`detectedTeamName\` بنویس.
     * اگر درباره یک مجموعه یا پروژه (مثل STF / ۱۰۰ سلام / هلدینگ جهانی / تایتان ۲) صحبت شده که در لیست تیم‌های ارسالی نبود، \`matchedTeamId\` را رشته خالی \`""\` بگذار و نام پیشنهادی واضحی در \`detectedTeamName\` بنویس تا کاربر در پیش‌نمایش انتخاب یا ایجادش کند.
   - اگر کاربر پیش‌تر یک تیم مقصد (\`targetTeamName\`) را مشخص کرده و صورت‌جلسه واضحاً تک‌تیمی برای همان تیم است، \`matchedTeamId\` همان تیم را بگذار.

۳. **استخراج متادیتا**:
   - meetingTitle: عنوان دقیق و کوتاه جلسه
   - meetingDate: تاریخ برگزاری جلسه به صورت فارسی خوانا یا شمسی (مثلاً «۱۴۰۵/۰۷/۰۵» یا «یکشنبه ۵ مهر ۱۴۰۵»)
   - meetingType: یکی از «کمیته سرمایه‌گذاری»، «جلسه ارزش‌گذاری»، «جلسه هفتگی»، «تماس پیگیری»، «گزارش عملکرد» یا عنوان متناسب
   - author: نام دبیر جلسه یا ثبت‌کننده گزارش (اگر ذکر شده، وگرنه «تیم سرمایه‌گذاری»)`;

app.post('/api/ingest-meeting-minutes', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'کلید API جمینی روی سرور تنظیم نشده است. لطفاً بخش Settings > Secrets را بررسی کنید.',
      });
      return;
    }

    const {
      url,
      fileBase64,
      fileName,
      mimeType,
      rawText,
      targetTeamId,
      targetTeamName,
      portfolioTeams,
      knownPeople,
    } = req.body as {
      url?: string;
      fileBase64?: string;
      fileName?: string;
      mimeType?: string;
      rawText?: string;
      targetTeamId?: string;
      targetTeamName?: string;
      portfolioTeams?: Array<{ id: string; name: string; stage?: string; pillar?: string }>;
      knownPeople?: string[];
    };

    let extractedFileText = '';
    let binaryBase64: string | undefined;
    let binaryMime: string | undefined;

    if (fileBase64) {
      const buf = Buffer.from(fileBase64, 'base64');
      const lowerName = (fileName || '').toLowerCase();
      const lowerMime = (mimeType || '').toLowerCase();

      if (
        lowerName.endsWith('.docx') ||
        lowerMime.includes('wordprocessingml')
      ) {
        extractedFileText = await extractTextFromDocxBuffer(buf);
      } else if (
        lowerName.endsWith('.txt') ||
        lowerName.endsWith('.md') ||
        lowerName.endsWith('.csv') ||
        lowerMime.startsWith('text/') ||
        lowerMime === 'application/json'
      ) {
        extractedFileText = buf.toString('utf-8').replace(/^\uFEFF/, '').trim();
      } else if (
        lowerName.endsWith('.pdf') ||
        lowerMime === 'application/pdf' ||
        lowerMime.startsWith('image/')
      ) {
        binaryBase64 = fileBase64;
        binaryMime = lowerMime || 'application/pdf';
      } else {
        // Attempt UTF-8 decode if it's an attachment without standard extension (e.g. Google Doc txt export)
        const asUtf8 = buf.toString('utf-8').replace(/^\uFEFF/, '').trim();
        if (asUtf8 && !asUtf8.includes('\uFFFD')) {
          extractedFileText = asUtf8;
        } else {
          binaryBase64 = fileBase64;
          binaryMime = lowerMime || 'application/pdf';
        }
      }
    } else if (url?.trim()) {
      const fetched = await fetchMeetingDocumentFromUrl(url.trim());
      if (fetched.extractedText) {
        extractedFileText = fetched.extractedText;
      } else if (fetched.fileBase64 && fetched.mimeType) {
        binaryBase64 = fetched.fileBase64;
        binaryMime = fetched.mimeType;
      }
    }

    const combinedText = [rawText?.trim() || '', extractedFileText]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 95000);

    if (!combinedText && !binaryBase64) {
      res.status(400).json({
        error: 'لطفاً لینک فایل (Google Docs / Drive)، فایل صورت‌جلسه یا متن گزارش را وارد کنید.',
      });
      return;
    }

    const teamsCatalog = (Array.isArray(portfolioTeams) ? portfolioTeams : [])
      .slice(0, 180)
      .map((t) => `- id: "${t.id}" | نام: "${t.name}" | مرحله: ${t.stage || '-'} | پیلار: ${t.pillar || '-'}`)
      .join('\n');

    const peopleBlock =
      Array.isArray(knownPeople) && knownPeople.length > 0
        ? `\nاسامی شناخته‌شده افراد تیم و سرمایه‌گذاران:\n${knownPeople.slice(0, 45).join('، ')}\n`
        : '';

    const targetHint = targetTeamName
      ? `\nتیم پیش‌فرض صفحه‌ای که کاربر از آن درخواست ارسال کرده: «${targetTeamName}» (id: "${targetTeamId || ''}"). اگر کل جلسه مربوط به همین تیم است آن را با این تیم تطبیق بده؛ اما اگر در متن از چند تیم پرتفو صحبت شده، هر تیم را جداگانه تفکیک کن.\n`
      : '';

    const promptText = `فهرست تیم‌های ثبت‌شده در پرتفوی ما:
${teamsCatalog || '(هنوز تیمی ثبت نشده است)'}
${peopleBlock}${targetHint}
${url ? `لینک مرجع فایل: ${url}\n` : ''}${fileName ? `نام فایل: ${fileName}\n` : ''}
${combinedText ? `--- متن صورت‌جلسه / گزارش ---\n${combinedText}\n` : 'لطفاً فایل پیوست‌شده را کامل بخوان و تحلیل کن.'}

خروجی را دقیقاً مطابق اسکیمای JSON برگردان: گزارش‌ها را از تسک‌ها کاملاً تفکیک کن و هر گزارش و هر تسک را دقیقاً به تیم مربوط به خودش متصل کن.`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (binaryBase64 && binaryMime) {
      parts.push({ inlineData: { mimeType: binaryMime, data: binaryBase64 } });
    }
    parts.push({ text: promptText });

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await generateContentWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction: MEETING_INGEST_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            meetingTitle: { type: Type.STRING },
            meetingDate: { type: Type.STRING },
            meetingType: { type: Type.STRING },
            author: { type: Type.STRING },
            reports: {
              type: Type.ARRAY,
              description: 'گزارش‌های تحلیلی تفکیک‌شده برای هر تیم',
              items: {
                type: Type.OBJECT,
                properties: {
                  detectedTeamName: { type: Type.STRING },
                  matchedTeamId: { type: Type.STRING },
                  date: { type: Type.STRING },
                  type: { type: Type.STRING },
                  author: { type: Type.STRING },
                  summary: {
                    type: Type.STRING,
                    description: 'متن گزارش جامع، مستند و چندبندی مربوط به همین تیم',
                  },
                },
                required: ['detectedTeamName', 'matchedTeamId', 'summary'],
              },
            },
            tasks: {
              type: Type.ARRAY,
              description: 'تسک‌ها و مصوبات عملیاتی تفکیک‌شده برای هر تیم',
              items: {
                type: Type.OBJECT,
                properties: {
                  detectedTeamName: { type: Type.STRING },
                  matchedTeamId: { type: Type.STRING },
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  targetSection: {
                    type: Type.STRING,
                    description: 'followUpAction یا teamAction',
                  },
                  priority: {
                    type: Type.STRING,
                    description: 'HIGH یا MEDIUM یا LOW',
                  },
                  assignees: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  dueDate: { type: Type.STRING },
                },
                required: [
                  'detectedTeamName',
                  'matchedTeamId',
                  'title',
                  'description',
                  'targetSection',
                  'priority',
                  'assignees',
                  'dueDate',
                ],
              },
            },
          },
          required: ['meetingTitle', 'meetingDate', 'meetingType', 'author', 'reports', 'tasks'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;

    res.json({
      success: true,
      preview: parsed,
    });
  } catch (err: unknown) {
    console.error('Gemini ingest meeting error:', err);
    const rawMsg =
      err instanceof Error ? err.message : 'خطا در خواندن و تفکیک صورت‌جلسه با هوش مصنوعی';
    const isBusy =
      rawMsg.includes('503') ||
      rawMsg.includes('UNAVAILABLE') ||
      rawMsg.toLowerCase().includes('high demand');
    res.status(isBusy ? 503 : 500).json({
      error: isBusy
        ? 'سرویس هوش مصنوعی موقتاً شلوغ است؛ لطفاً چند ثانیه دیگر دوباره روی «تحلیل و پیش‌نمایش» کلیک کنید.'
        : `خطا در تحلیل صورت‌جلسه: ${rawMsg}`,
    });
  }
});

app.get('/api/store', async (_req, res) => {
  try {
    const store = await readStore();
    res.json(store);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در خواندن حافظه سرور' });
  }
});

app.post('/api/store/team', async (req, res) => {
  try {
    const team = req.body as Record<string, unknown>;
    const key = String(team.id ?? team.teamId ?? team.name ?? '').trim();
    if (!key) {
      res.status(400).json({ error: 'شناسه یا نام تیم الزامی است.' });
      return;
    }
    const store = await readStore();
    const prev = store.teams[key] ?? {};
    store.teams[key] = { ...prev, ...team, savedAt: new Date().toISOString() };
    await writeStore(store);
    res.json({ success: true, savedAt: store.updatedAt });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ذخیره تیم روی سرور' });
  }
});

app.post('/api/store/moment', async (req, res) => {
  try {
    const moment = req.body as Record<string, unknown>;
    const store = await readStore();
    store.moments.unshift({ ...moment, savedAt: new Date().toISOString() });
    await writeStore(store);
    res.json({ success: true, savedAt: store.updatedAt });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'خطا در ذخیره گزارش روی سرور' });
  }
});

function extractGoogleSheetInfo(rawUrl: string): { sheetId: string; gid: string } {
  const sheetMatch = rawUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  const gidMatch = rawUrl.match(/[?&#]gid=(\d+)/);
  return {
    sheetId: sheetMatch?.[1] ?? '',
    gid: gidMatch?.[1] ?? '',
  };
}

app.post('/api/pnl/fetch-sheet', async (req, res) => {
  try {
    const { sheetUrl, sheetName } = req.body as {
      sheetUrl?: string;
      sheetName?: string;
    };

    const trimmed = (sheetUrl ?? '').trim();
    if (!trimmed || !trimmed.startsWith('http')) {
      res.status(400).json({ error: 'لطفاً لینک معتبر Google Sheets یا فایل CSV وارد کنید.' });
      return;
    }

    const { sheetId, gid } = extractGoogleSheetInfo(trimmed);
    const candidateUrls: string[] = [];

    if (sheetId) {
      if (sheetName?.trim()) {
        candidateUrls.push(
          `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName.trim())}`
        );
      }
      if (gid) {
        candidateUrls.push(
          `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&gid=${gid}`
        );
        candidateUrls.push(
          `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`
        );
      } else {
        candidateUrls.push(
          `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`
        );
        candidateUrls.push(
          `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`
        );
      }
    } else {
      candidateUrls.push(trimmed);
    }

    let authError = false;
    let lastStatus = 0;

    for (const targetUrl of candidateUrls) {
      const fetchRes = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      lastStatus = fetchRes.status;
      const contentType = (fetchRes.headers.get('content-type') || '').toLowerCase();

      if (fetchRes.url.includes('accounts.google.com')) {
        authError = true;
        continue;
      }
      if (!fetchRes.ok) {
        continue;
      }

      const text = await fetchRes.text();
      if (
        contentType.includes('text/html') ||
        text.trim().toLowerCase().startsWith('<!doctype') ||
        text.trim().toLowerCase().startsWith('<html')
      ) {
        if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
          authError = true;
        }
        continue;
      }

      if (text.trim()) {
        res.json({
          success: true,
          csvText: text,
          sheetId,
          gid,
        });
        return;
      }
    }

    if (authError) {
      res.status(403).json({
        error:
          'این گوگل شیت خصوصی (Private) است. برای خواندن خودکار، در دکمه Share گوگل شیت گزینه «Anyone with the link (Viewer)» را فعال کنید، یا جدول را مستقیماً کپی و در بخش «چسباندن از اکسل/شیت» وارد نمایید.',
      });
      return;
    }

    res.status(400).json({
      error: `امکان دریافت خودکار داده‌های شیت وجود نداشت (کد ${lastStatus || 400}). لطفاً دسترسی مشاهده عمومی لینک یا نام تب (Sheet Name) را بررسی کنید یا داده‌ها را مستقیماً کپی کنید.`,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'خطا در دریافت اطلاعات از گوگل شیت',
    });
  }
});

app.post('/api/test-script-connection', async (req, res) => {
  try {
    const { scriptUrl } = req.body as { scriptUrl?: string };
    if (!scriptUrl || !scriptUrl.startsWith('http')) {
      res.status(400).json({ ok: false, reason: 'INVALID_URL', message: 'آدرس Web App معتبر نیست.' });
      return;
    }

    const separator = scriptUrl.includes('?') ? '&' : '?';
    const testUrl = `${scriptUrl}${separator}action=getDashboardData&_t=${Date.now()}`;

    const firstHop = await fetch(testUrl, { method: 'GET', redirect: 'manual' });
    const location = firstHop.headers.get('location') || '';

    if (location.includes('accounts.google.com')) {
      res.json({
        ok: false,
        reason: 'AUTH_REQUIRED',
        message:
          'اسکریپت گوگل شیت به صفحه ورود گوگل (accounts.google.com) ریدایرکت می‌شود. در Google Apps Script وارد Deploy > Manage deployments شوید و دسترسی (Who has access) را حتماً روی «Anyone» (همه) قرار دهید.',
      });
      return;
    }

    const finalRes = await fetch(testUrl, { method: 'GET', redirect: 'follow' });
    const contentType = finalRes.headers.get('content-type') || '';
    const bodyText = await finalRes.text();

    if (finalRes.url.includes('accounts.google.com') || contentType.includes('text/html')) {
      const isLogin = bodyText.includes('ServiceLogin') || bodyText.includes('accounts.google.com');
      res.json({
        ok: false,
        reason: isLogin ? 'AUTH_REQUIRED' : 'HTML_RESPONSE',
        message: isLogin
          ? 'دسترسی وب‌اپ گوگل شیت عمومی نیست (نیازمند ورود به حساب گوگل). در Apps Script بخش Deploy > Manage deployments گزینه Who has access را روی «Anyone» تنظیم کنید.'
          : `پاسخ دریافتی از اسکریپت به جای JSON به صورت HTML است (کد وضعیت ${finalRes.status}). مطمئن شوید تابع doGet خروجی ContentService JSON برمی‌گرداند.`,
      });
      return;
    }

    try {
      const parsed = JSON.parse(bodyText);
      const root = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      const teams = root.teams ?? root.Teams ?? root['2-Teams'] ?? (Array.isArray(parsed) ? parsed : []);
      res.json({
        ok: true,
        teamsCount: Array.isArray(teams) ? teams.length : 0,
        message: 'اتصال با وب‌اپ گوگل شیت برقرار و خروجی JSON معتبر دریافت شد.',
      });
    } catch {
      res.json({
        ok: false,
        reason: 'INVALID_JSON',
        message: 'پاسخ اسکریپت JSON معتبر نیست. لطفاً خروجی تابع doGet را در Apps Script بررسی کنید.',
      });
    }
  } catch (err: unknown) {
    res.json({
      ok: false,
      reason: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'خطای شبکه در بررسی اتصال به گوگل شیت',
    });
  }
});

const INVESTMENT_MEMO_SYSTEM_INSTRUCTION = `تو دبیر و نویسنده ارشد «کمیته سرمایه‌گذاری ۱۰۰ سلام / باسلام» هستی.
پشت میز این کمیته پنج کرسی تخصصی با دیدگاه‌های کلاس جهانی نشسته‌اند و قرار است بر اساس «استراتژی دیل مدیر سرمایه‌گذاری»، «گزارش‌های جلسات (مومنت‌ها)»، «اطلاعات مالی و P&L»، «ساختار سهامداری (Cap Table)»، «جزئیات خدمات غیرنقدی» و «مفاد قرارداد»، یک طرح توجیهی (پرونده ورودی میز سرمایه‌گذاری) دقیق، مستند، بی‌تعارف و آماده ارائه به سرمایه‌گذاران تدوین کنند.

پنج کرسی کمیته سرمایه‌گذاری:
1. پیتر تیل و استیو جابز (id: "thiel_jobs") — لنز: هویت، مساله، ادعای انحصاری (Zero to One)، برتری ۱۰ برابری و تمرکز/حذف‌ها.
2. ایلان ماسک و جف بزوس (id: "musk_bezos") — لنز: عملیات، اصول اولیه (First Principles)، زیرساخت فنی، گلوگاه مقیاس‌پذیری ۱۰۰ برابری و چرخه رشد (Flywheel).
3. مایکل پورتر و مارک اندریسن (id: "porter_andreessen") — لنز: پنج نیروی رقابتی، اندازه واقعی بازار، چرایی عدم ورود غول‌ها، نرم‌افزار در حال بلعیدن بازار و قدرت چانه‌زنی تامین‌کنندگان و مشتریان.
4. وارن بافت (id: "buffett") — لنز: موتور مالی، حاشیه سود و خندق اقتصادی، اقتصاد واحد (CAC/LTV)، متریک‌های واقعی کشش بازار (Traction) و وضعیت نقدینگی / نرخ سوخت (Burn Rate & Runway).
5. ری دالیو (id: "dalio") — لنز: کیفیت تیم و هم‌بنیانگذاران، ساختار سهامداری (Cap Table)، ریسک‌های کلان محیطی/ارزی/رگولاتوری و ساختار دقیق درخواست سرمایه (The Ask) و محل مصرف منابع.

اصول سخت‌گیرانه نگارش:
- زبان خروجی: فارسی رسمی، شفاف، مدیریتی و سرمایه‌گذارپسند (بدون کلی‌گویی و بدون جملات تبلیغاتی توخالی).
- استناد به داده‌های واقعی: هر عدد (ارزش‌گذاری، مبلغ سرمایه‌گذاری نقدی و غیرنقدی، GMV، Burn Rate، Runway، نرخ رشد ماهانه، درصد سهام، تاریخ جلسات و نکات مومنت‌ها) که در ورودی داده شده را دقیقاً در بخش مربوطه بیاور.
- ممنوعیت عددسازی (Zero Hallucination): اگر عددی مانند CAC یا LTV یا سوابق دقیق هم‌بنیانگذاران در گزارش‌ها و داده‌های تیم موجود نیست، عدد خیالی نساز؛ به صراحت بنویس که این شاخص در گزارش‌های فعلی ثبت نشده و تخمین تحلیلی را به وضوح از داده تاییدشده تفکیک کن، و آن مورد را به آرایه dataGaps اضافه کن تا پیش از ارائه نهایی به سرمایه‌گذار تکمیل شود.
- استراتژی دیل کاربر (dealThesisInput) را به صورت مستقیم در بخش‌های dealStructureSummary، theAsk و قضاوت کرسی‌های کمیته منعکس کن و نشان بده این دیل چگونه ریسک سرمایه‌گذار را کنترل و بازده را بیشینه می‌کند.
- در committeeReviews دقیقاً ۵ عضو با شناسه‌های "thiel_jobs"، "musk_bezos"، "porter_andreessen"، "buffett" و "dalio" برگردان. هر عضو باید نظر اصیل، صریح و متمایز از زاویه دید تخصصی خود بدهد، ۲ تا ۳ سوال چالشی (toughQuestions) برای پرسیدن از بنیانگذاران مطرح کند و یک شرط کلیدی دیل (keyCondition) پیشنهاد دهد.
- خروجی باید صرفاً JSON معتبر مطابق با schema تعریف‌شده باشد.`;

app.post('/api/generate-investment-memo', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'کلید API جمینی روی سرور تنظیم نشده است. لطفاً بخش Settings > Secrets را بررسی کنید.',
      });
      return;
    }

    const {
      team,
      moments,
      dealThesisInput,
      existingMemo,
    } = req.body as {
      team?: Record<string, unknown>;
      moments?: Array<Record<string, unknown>>;
      dealThesisInput?: string;
      existingMemo?: Record<string, unknown>;
    };

    if (!team || !team.name) {
      res.status(400).json({ error: 'اطلاعات تیم برای تدوین پرونده سرمایه‌گذاری ارسال نشده است.' });
      return;
    }

    const teamMoments = Array.isArray(moments) ? moments : [];
    const formattedMoments =
      teamMoments.length > 0
        ? teamMoments
            .slice(0, 35)
            .map(
              (m, idx) =>
                `[گزارش ${idx + 1}] تاریخ: ${String(m.date ?? 'نامشخص')} | نوع: ${String(m.type ?? 'جلسه')} | ثبت‌کننده: ${String(m.author ?? '—')}\nخلاصه: ${String(m.summary ?? '')}\nگام‌های بعدی: ${String(m.nextSteps ?? '—')}`
            )
            .join('\n\n')
        : 'هنوز گزارش جلسه‌ای برای این تیم ثبت نشده است.';

    const capTableArr = Array.isArray(team.capTable) ? team.capTable : [];
    const formattedCapTable =
      capTableArr.length > 0
        ? capTableArr
            .map((col: Record<string, unknown>) => {
              const holders = Array.isArray(col.shareholders)
                ? (col.shareholders as Array<Record<string, unknown>>)
                    .map((s) => `${String(s.name ?? '')}: ${Number(s.percentage ?? 0)}%`)
                    .join('، ')
                : '';
              return `- ${String(col.label ?? 'گروه')}: ${Number(col.percentage ?? 0)}%${holders ? ` (${holders})` : ''}`;
            })
            .join('\n')
        : 'ساختار سهامداری ثبت نشده است.';

    const nonCashArr = Array.isArray(team.nonCashBreakdown) ? team.nonCashBreakdown : [];
    const formattedNonCash =
      nonCashArr.length > 0
        ? nonCashArr
            .map(
              (item: Record<string, unknown>) =>
                `- ${String(item.category ?? '')} / ${String(item.title ?? '')}: تعهد ${Number(item.allocatedAmount ?? 0)} م.ت | مصرف‌شده ${Number(item.consumedAmount ?? 0)} م.ت${item.notes ? ` (${String(item.notes)})` : ''}`
            )
            .join('\n')
        : 'تفکیک خدمات غیرنقدی ثبت نشده است.';

    const pnlArr = Array.isArray(team.pnlRecords) ? team.pnlRecords : [];
    const formattedPnl =
      pnlArr.length > 0
        ? pnlArr
            .slice(-8)
            .map(
              (p: Record<string, unknown>) =>
                `- دوره ${String(p.period ?? '')} (${String(p.granularity ?? 'monthly')}): GMV=${Number(p.gmv ?? 0)} | NMV=${Number(p.nmv ?? 0)} | سفارش=${Number(p.orders ?? 0)} | AOV=${Number(p.aov ?? 0)} | RevenueShare=${Number(p.totalRevenueShare ?? 0)} | PC1=${Number(p.pc1 ?? 0)} | PC2=${Number(p.pc2 ?? 0)} | PC3=${Number(p.pc3 ?? 0)} | EBITDA=${Number(p.ebitda ?? 0)}`
            )
            .join('\n')
        : 'گزارش P&L ثبت نشده است.';

    const contractObj = (team.contract && typeof team.contract === 'object'
      ? team.contract
      : {}) as Record<string, unknown>;
    const telemetryObj = (team.financialTelemetry && typeof team.financialTelemetry === 'object'
      ? team.financialTelemetry
      : null) as Record<string, unknown> | null;
    const statusNoteObj = (team.statusNote && typeof team.statusNote === 'object'
      ? team.statusNote
      : null) as Record<string, unknown> | null;

    const userPrompt = `لطفاً پرونده کامل ورودی میز سرمایه‌گذاری و تحلیل ۵ کرسی کمیته سرمایه‌گذاری را برای تیم زیر تدوین کن:

=== ۱. استراتژی و نگاه مدیر سرمایه‌گذاری برای دیل (ورودی مستقیم کاربر) ===
${dealThesisInput?.trim() ? dealThesisInput.trim() : 'مدیر سرمایه‌گذاری هنوز متن خاصی درباره نحوه دیل ننوشته است؛ بر اساس مرحله تیم، ارزش‌گذاری، قرارداد و گزارش‌ها بهترین ساختار دیل پیشنهادی را تدوین کن.'}

=== ۲. مشخصات پایه و مالی تیم ===
- نام تیم: ${String(team.name)}
- مرحله فعلی در قیف: ${String(team.stage ?? 'نامشخص')}
- پیلار / حوزه فعالیت: ${String(team.pillar ?? 'نامشخص')}
- منبع سرمایه (Source): ${String(team.source ?? 'نامشخص')}
- مدل تزریق (Injection Type): ${String(team.injectionType ?? 'نامشخص')}
- ارزش‌گذاری تخمینی: ${Number(team.estimatedValuation ?? 0)} میلیون تومان
- سرمایه ثبتی: ${Number(team.registeredCapital ?? 0)} میلیون تومان
- مبلغ سرمایه‌گذاری: ${Number(team.investmentAmount ?? 0)} میلیون تومان
- سهم درآمدی (Revenue Share): ${String(team.revenueShare ?? '۰٪')}
- آخرین GMV ثبت‌شده: ${Number(team.gmv ?? 0)} میلیون تومان
- توضیحات عمومی: ${String(team.description ?? '—')}
${team.founder ? `- بنیانگذاران ثبت‌شده: ${String(team.founder)}` : ''}
${team.boardMembers ? `- اعضای هیئت‌مدیره: ${String(team.boardMembers)}` : ''}

=== ۳. وضعیت نقدینگی و رشد (Financial Telemetry) ===
${
  telemetryObj
    ? `- موجودی نقد فعلی: ${Number(telemetryObj.cashBalance ?? 0)} میلیون تومان
- نرخ سوخت ماهانه (Burn Rate): ${Number(telemetryObj.monthlyBurnRate ?? 0)} میلیون تومان
- نرخ رشد ماهانه (MoM): ${Number(telemetryObj.momGrowthPct ?? 0)}٪
- سرمایه نقدی تزریق‌شده: ${Number(telemetryObj.cashInjected ?? 0)} میلیون تومان
- سقف کل خدمات غیرنقدی: ${Number(telemetryObj.nonCashTotal ?? 0)} میلیون تومان`
    : 'تله‌متری نقدینگی و نرخ سوخت ثبت نشده است.'
}

=== ۴. تفکیک خدمات غیرنقدی (Non-Cash Services) ===
${formattedNonCash}

=== ۵. جدول سهامداری (Cap Table) ===
${formattedCapTable}

=== ۶. خلاصه قرارداد و تعهدات ===
- خلاصه قرارداد: ${String(contractObj.summary ?? 'ثبت نشده')}
- نکات کلیدی و ریسک‌های قرارداد: ${Array.isArray(contractObj.keyHighlights) ? (contractObj.keyHighlights as string[]).join(' | ') : '—'}
- تعهدات باسلام: ${Array.isArray(contractObj.basalamObligations) ? (contractObj.basalamObligations as Array<Record<string, unknown>>).map((o) => String(o.text ?? '')).join(' | ') : '—'}
- تعهدات تیم مقابل: ${Array.isArray(contractObj.partnerObligations) ? (contractObj.partnerObligations as Array<Record<string, unknown>>).map((o) => String(o.text ?? '')).join(' | ') : '—'}
- KPIهای قراردادی: ${Array.isArray(contractObj.kpis) ? (contractObj.kpis as Array<Record<string, unknown>>).map((k) => `${String(k.title ?? '')}: هدف ${Number(k.target ?? 0)} / محقق ${Number(k.achieved ?? 0)} ${String(k.unit ?? '')}`).join(' | ') : '—'}

=== ۷. تاریخچه P&L ===
${formattedPnl}

=== ۸. یادداشت آخرین وضعیت تیم ===
${
  statusNoteObj
    ? `- وضعیت فعلی: ${String(statusNoteObj.currentStatus ?? '—')}
- اقدام پیش روی تیم: ${String(statusNoteObj.teamAction ?? '—')}
- پیگیری باسلام: ${String(statusNoteObj.followUpAction ?? '—')}`
    : 'یادداشت وضعیتی ثبت نشده است.'
}

=== ۹. گزارش‌های جلسات و مومنت‌ها (${teamMoments.length} مورد) ===
${formattedMoments}
${
  existingMemo && typeof existingMemo === 'object' && Object.keys(existingMemo).length > 0
    ? `\n=== ۱۰. نسخه قبلی طرح توجیهی (جهت ارتقا و تکمیل با داده‌های جدید) ===\n${JSON.stringify(existingMemo).slice(0, 4000)}`
    : ''
}`;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userPrompt,
      config: {
        systemInstruction: INVESTMENT_MEMO_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            dealStructureSummary: {
              type: Type.STRING,
              description:
                'جمع‌بندی ساختار دیل پیشنهادی برای ارائه به سرمایه‌گذاران (مدل ورود، ترکیب نقدی/غیرنقدی، شرط ترانش‌ها و منطق جذابیت دیل)',
            },
            executiveVerdict: {
              type: Type.STRING,
              description:
                'جمع‌بندی نهایی و اجماع کمیته سرمایه‌گذاری در ۳ تا ۵ جمله شفاف و قابل تصمیم‌گیری برای سرمایه‌گذاران',
            },
            oneLiner: {
              type: Type.STRING,
              description: 'تعریف یک‌خطی دقیق محصول (دقیقاً چه می‌کنند؟)',
            },
            corePainAndCurrentSolution: {
              type: Type.STRING,
              description: 'درد اصلی و راه‌حل فعلی بازار (مشتریان الان بدون این محصول چطور کارشان را راه می‌اندازند؟)',
            },
            tenXAdvantage: {
              type: Type.STRING,
              description: 'برتری ۱۰ برابری (نه ۱۰ درصدی): چرا این راه‌حل رادیکالی بهتر، ارزان‌تر یا سریع‌تر است؟',
            },
            focusAndExclusions: {
              type: Type.STRING,
              description: 'تمرکز و حذف‌ها: تیم وارد چه بخش‌هایی نمی‌شود و روی چه فیچر واحدی متمرکز است؟',
            },
            techAndOpsArchitecture: {
              type: Type.STRING,
              description: 'معماری فنی و عملیاتی: محصول چطور ساخته و تحویل داده می‌شود؟ تکنولوژی عمیق یا عملیات؟',
            },
            scalabilityBottleneck: {
              type: Type.STRING,
              description: 'گلوگاه اصلی مقیاس‌پذیری: اگر فردا تقاضا ۱۰۰ برابر شود کجای سیستم اول می‌شکند؟',
            },
            growthFlywheel: {
              type: Type.STRING,
              description: 'چرخه رشد (Flywheel): چطور اضافه شدن هر مشتری جدید، جذب مشتری بعدی را ارزان‌تر یا محصول را بهتر می‌کند؟',
            },
            realMarketSize: {
              type: Type.STRING,
              description: 'اندازه بازار واقعی و قابل دسترس و پتانسیل سقف درآمدی بازار',
            },
            competitorsAndSubstitutes: {
              type: Type.STRING,
              description: 'رقبای مستقیم و جایگزین‌ها و اینکه چرا غول‌های فعلی این کار را نمی‌کنند',
            },
            supplierAndCustomerPower: {
              type: Type.STRING,
              description: 'قدرت تامین‌کنندگان و مشتریان، وابستگی به پلتفرم/تامین‌کننده و هزینه تغییر (Switching Cost)',
            },
            revenueModel: {
              type: Type.STRING,
              description: 'مدل درآمدی (کارمزد، اشتراک، فروش مستقیم و...)',
            },
            currentTraction: {
              type: Type.STRING,
              description: 'متریک‌های کلیدی فعلی (Traction): درآمد ماهانه MRR/GMV، مشتریان فعال و نرخ رشد ماهانه',
            },
            unitEconomics: {
              type: Type.STRING,
              description: 'اقتصاد واحد (Unit Economics): CAC، LTV، حاشیه سود ناخالص و خالص بر اساس داده‌های موجود',
            },
            liquidityAndRunway: {
              type: Type.STRING,
              description: 'وضعیت نقدینگی: نرخ پول‌سوزی ماهانه (Burn Rate)، باند فرود (Runway) و نقطه سر‌به‌سر',
            },
            teamAndTrackRecord: {
              type: Type.STRING,
              description: 'ترکیب تیم و سوابق هم‌بنیانگذاران، تخصص‌ها و سابقه همکاری',
            },
            capTableSummary: {
              type: Type.STRING,
              description: 'جدول سهامداری (Cap Table): ترکیب فعلی سهام و سرمایه‌گذاران قبلی',
            },
            macroAndRegulatoryRisks: {
              type: Type.STRING,
              description: 'ریسک‌های محیطی و رگولاتوری: وابستگی به مجوزهای دولتی، نرخ ارز، انرژی یا قوانین خاص',
            },
            theAsk: {
              type: Type.STRING,
              description: 'خواسته تیم از ما (The Ask): میزان سرمایه نقدی/غیرنقدی، درصد سهام پیشنهادی و محل دقیق مصرف منابع',
            },
            committeeReviews: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: {
                    type: Type.STRING,
                    enum: ['thiel_jobs', 'musk_bezos', 'porter_andreessen', 'buffett', 'dalio'],
                  },
                  seatTitle: { type: Type.STRING },
                  lensTitle: { type: Type.STRING },
                  verdict: {
                    type: Type.STRING,
                    enum: ['STRONG_YES', 'CONDITIONAL', 'CAUTIOUS', 'PASS'],
                  },
                  analysis: { type: Type.STRING },
                  toughQuestions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  keyCondition: { type: Type.STRING },
                },
                required: ['id', 'seatTitle', 'lensTitle', 'verdict', 'analysis', 'toughQuestions', 'keyCondition'],
              },
            },
            dataGaps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'فهرست داده‌ها یا شاخص‌هایی که در گزارش‌های فعلی موجود نیست و باید پیش از ارائه به سرمایه‌گذار از تیم پرسیده شود',
            },
          },
          required: [
            'dealStructureSummary',
            'executiveVerdict',
            'oneLiner',
            'corePainAndCurrentSolution',
            'tenXAdvantage',
            'focusAndExclusions',
            'techAndOpsArchitecture',
            'scalabilityBottleneck',
            'growthFlywheel',
            'realMarketSize',
            'competitorsAndSubstitutes',
            'supplierAndCustomerPower',
            'revenueModel',
            'currentTraction',
            'unitEconomics',
            'liquidityAndRunway',
            'teamAndTrackRecord',
            'capTableSummary',
            'macroAndRegulatoryRisks',
            'theAsk',
            'committeeReviews',
            'dataGaps',
          ],
        },
      },
    });

    const rawJson = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;

    res.json({
      success: true,
      memo: {
        dealThesisInput: dealThesisInput?.trim() ?? '',
        dealStructureSummary: String(parsed.dealStructureSummary ?? ''),
        executiveVerdict: String(parsed.executiveVerdict ?? ''),
        oneLiner: String(parsed.oneLiner ?? ''),
        corePainAndCurrentSolution: String(parsed.corePainAndCurrentSolution ?? ''),
        tenXAdvantage: String(parsed.tenXAdvantage ?? ''),
        focusAndExclusions: String(parsed.focusAndExclusions ?? ''),
        techAndOpsArchitecture: String(parsed.techAndOpsArchitecture ?? ''),
        scalabilityBottleneck: String(parsed.scalabilityBottleneck ?? ''),
        growthFlywheel: String(parsed.growthFlywheel ?? ''),
        realMarketSize: String(parsed.realMarketSize ?? ''),
        competitorsAndSubstitutes: String(parsed.competitorsAndSubstitutes ?? ''),
        supplierAndCustomerPower: String(parsed.supplierAndCustomerPower ?? ''),
        revenueModel: String(parsed.revenueModel ?? ''),
        currentTraction: String(parsed.currentTraction ?? ''),
        unitEconomics: String(parsed.unitEconomics ?? ''),
        liquidityAndRunway: String(parsed.liquidityAndRunway ?? ''),
        teamAndTrackRecord: String(parsed.teamAndTrackRecord ?? ''),
        capTableSummary: String(parsed.capTableSummary ?? ''),
        macroAndRegulatoryRisks: String(parsed.macroAndRegulatoryRisks ?? ''),
        theAsk: String(parsed.theAsk ?? ''),
        committeeReviews: Array.isArray(parsed.committeeReviews) ? parsed.committeeReviews : [],
        dataGaps: Array.isArray(parsed.dataGaps) ? parsed.dataGaps : [],
        generatedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        basedOnMomentsCount: teamMoments.length,
      },
    });
  } catch (err: unknown) {
    console.error('Error generating investment memo:', err);
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'خطا در تشکیل جلسه کمیته سرمایه‌گذاری و تولید طرح توجیهی',
    });
  }
});

const WEEKLY_SLIDE_SYSTEM_INSTRUCTION = `تو مدیر ارشد پرتفوی سرمایه‌گذاری و طراح اسلایدهای اجرایی (Executive Deck Designer) در باسلام / ۱۰۰ سلام هستی.
وظیفه تو ساخت یک **تک‌اسلاید مدیریتی داینامیک** برای ارائه در جلسه هفتگی پرتفو است.

قوانین طلایی طراحی و تحلیل:
1. **محوریت مطلق با گزارش هفتگی کاربر**: متن ورودی کاربر (weeklyBriefText) محور اصلی داستان این هفته است. اسلاید باید حول همین متن بچرخد و سپس آن را با تاریخچه واقعی تیم (P&Lهای قبلی، نقدینگی و ران‌وی، جلسات قبلی، تسک‌های باز و KPIهای قرارداد) پیوند و تطبیق بدهد.
2. **انتخاب هوشمند مدل اسلاید (layoutVariant)**: بر اساس ماهیت واقعی گزارش این هفته و تاریخچه تیم، مناسب‌ترین مدل بصری را از بین ۵ قالب زیر انتخاب کن (مگر اینکه preferredLayoutVariant مشخص شده باشد):
   - "growth_spotlight": وقتی گزارش حاکی از جهش رشد، رکورد فروش/GMV، موفقیت محصولی یا مومنتوم مثبت است.
   - "risk_turnaround": وقتی گزارش شامل هشدار نقدینگی/ران‌وی کوتاه، افت فروش، ریسک بحرانی، تاخیر جدی یا نیاز به برنامه اصلاح فوری است.
   - "decision_brief": وقتی محور گزارش گرفتن یک تصمیم یا مصوبه مشخص در جلسه پرتفو است (تزریق سرمایه، تغییر مدل، قرارداد، پیوت یا تایید استراتژیک).
   - "execution_sprint": وقتی تمرکز گزارش روی پیشرفت عملیاتی، تحویل فیچرها، وضعیت KPIهای قرارداد و تکلیف تسک‌های جاری است (در این حالت برای primaryItems مقدار progressPct بین ۰ تا ۱۰۰ واقعی یا تخمینی شفاف بگذار).
   - "executive_pulse": وقتی گزارش یک مرور دوره‌ای متوازن از وضعیت مالی، عملیاتی و مسیر تیم است.
3. **پرهیز کامل از عددسازی و توهم**: هر عددی که در heroStat، metrics یا chartSeries می‌آوری باید مستقیماً از متن کاربر یا داده‌های تاریخی ارسال‌شده (P&L، تله‌متری مالی، سرمایه، KPI) استخراج شده باشد. اگر عددی در دسترس نیست، آن را جعل نکن و به‌جای آن شاخص کیفی واقعی یا «ثبت نشده» بنویس.
4. **ایجاد نمودار روند واقعی (chartSeries)**: اگر سوابق P&L چنددوره‌ای در داده‌های تاریخی وجود دارد، حتماً ۳ تا ۶ دوره آخر را در chartSeries با primaryValue (درآمد یا GMV) و در صورت وجود secondaryValue (سود/زیان EBITDA) برگردان و chartTitle و chartUnit را دقیق بنویس.
5. **لحن و اندازه مناسب تک‌اسلاید ویدئوپرژکتور**: جملات باید فوق‌العاده موجز، دقیق، فارسی روان مدیریتی و قابل خواندن در ۵ ثانیه باشند.
   - headline: حداکثر ۱۲ کلمه، کوبنده و روشن.
   - subheadline: ۱ تا ۲ جمله کوتاه (حداکثر ۳۵ کلمه).
   - metrics: دقیقاً ۳ یا ۴ شاخص عددی/کلیدی کوتاه.
   - primaryItems و secondaryItems: هر کدام ۲ تا ۴ مورد موجز و عملیاتی (عنوان کوتاه + توضیح یک‌خطی).
   - decisionAsk: ۱ تا ۲ جمله صریح درباره مصوبه، حمایت یا اقدام هفته آینده.`;

app.post('/api/generate-weekly-slide', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'کلید API جمینی روی سرور تنظیم نشده است. لطفاً بخش Settings > Secrets را بررسی کنید.',
      });
      return;
    }

    const {
      weeklyBriefText,
      preferredLayoutVariant,
      meetingTitle,
      meetingDate,
      teamContext,
    } = req.body as {
      weeklyBriefText?: string;
      preferredLayoutVariant?: string;
      meetingTitle?: string;
      meetingDate?: string;
      teamContext?: Record<string, unknown>;
    };

    const brief = String(weeklyBriefText ?? '').trim();
    if (!brief) {
      res.status(400).json({
        error: 'لطفاً ابتدا متن گزارش یا محور صحبت این هفته را برای این تیم وارد کنید.',
      });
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

    const validLayouts = new Set([
      'growth_spotlight',
      'risk_turnaround',
      'decision_brief',
      'execution_sprint',
      'executive_pulse',
    ]);
    const forcedLayout =
      preferredLayoutVariant && validLayouts.has(preferredLayoutVariant)
        ? preferredLayoutVariant
        : null;

    const promptText = `جلسه پرتفو: ${meetingTitle || 'جلسه هفتگی پرتفو'} (${meetingDate || 'هفته جاری'})
${forcedLayout ? `قالب درخواستی کاربر (حتماً این layoutVariant را استفاده کن): ${forcedLayout}\n` : 'قالب اسلاید را هوشمندانه بر اساس ماهیت گزارش و داده‌های تیم انتخاب کن.\n'}
=== محور اصلی و متن ورودی مدیر پرتفو برای این هفته (اولویت اول) ===
${brief}

=== پرونده و داده‌های تاریخی تیم در سامانه ۱۰۰ سلام ===
${JSON.stringify(teamContext ?? {}, null, 2)}

با محوریت متن ورودی بالا و با بررسی دقیق روند داده‌های تاریخی تیم، یک تک‌اسلاید مدیریتی ساختاریافته، دقیق و جذاب تولید کن.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: promptText,
      config: {
        systemInstruction: WEEKLY_SLIDE_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            layoutVariant: {
              type: Type.STRING,
              enum: [
                'growth_spotlight',
                'risk_turnaround',
                'decision_brief',
                'execution_sprint',
                'executive_pulse',
              ],
            },
            layoutReason: {
              type: Type.STRING,
              description: 'توضیح کوتاه یک‌خطی که چرا این مدل اسلاید برای گزارش این هفته انتخاب شد',
            },
            tone: {
              type: Type.STRING,
              enum: ['positive', 'neutral', 'warning', 'critical'],
            },
            statusLabel: {
              type: Type.STRING,
              description: 'برچسب وضعیت کوتاه فارسی (مثلاً رشد شتابان، نیاز به تصمیم فوری، هشدار ران‌وی، پایدار)',
            },
            headline: {
              type: Type.STRING,
              description: 'تیتر یک‌خطی کوبنده و خلاصه وضعیت این هفته تیم (حداکثر ۱۲ کلمه)',
            },
            subheadline: {
              type: Type.STRING,
              description: 'خلاصه مدیریتی ۱ تا ۲ جمله‌ای با پیوند متن هفته و تاریخچه تیم',
            },
            heroStat: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
                delta: { type: Type.STRING },
                note: { type: Type.STRING },
                tone: {
                  type: Type.STRING,
                  enum: ['positive', 'neutral', 'warning', 'critical'],
                },
              },
              required: ['label', 'value'],
            },
            metrics: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.STRING },
                  delta: { type: Type.STRING },
                  note: { type: Type.STRING },
                  tone: {
                    type: Type.STRING,
                    enum: ['positive', 'neutral', 'warning', 'critical'],
                  },
                },
                required: ['label', 'value'],
              },
            },
            historyComparisonTitle: {
              type: Type.STRING,
              description: 'عنوان بخش تطبیق با تاریخچه (مثلاً نسبت به روند ۳ ماه اخیر)',
            },
            historyComparisonBody: {
              type: Type.STRING,
              description: 'تحلیل کوتاه و دقیق تفاوت وضعیت این هفته با سوابق P&L، جلسات و تسک‌های قبلی تیم',
            },
            primarySectionTitle: {
              type: Type.STRING,
              description: 'عنوان ستون اول متناسب با قالب (مثلاً محرک‌های رشد / ریشه‌های چالش / گزینه‌های تصمیم / مایلستون‌های اجرا)',
            },
            primaryItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  tag: { type: Type.STRING },
                  progressPct: { type: Type.NUMBER },
                },
                required: ['title', 'detail'],
              },
            },
            secondarySectionTitle: {
              type: Type.STRING,
              description: 'عنوان ستون دوم متناسب با قالب (مثلاً گلوگاه‌ها / برنامه اصلاح فوری / شواهد و ریسک‌ها / موانع باز)',
            },
            secondaryItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  tag: { type: Type.STRING },
                  progressPct: { type: Type.NUMBER },
                },
                required: ['title', 'detail'],
              },
            },
            decisionTitle: {
              type: Type.STRING,
              description: 'عنوان باکس پایانی (مثلاً تصمیم مورد نیاز در جلسه / اقدام کلیدی هفته آینده)',
            },
            decisionAsk: {
              type: Type.STRING,
              description: 'متن صریح مصوبه، حمایت مورد نیاز یا اولویت قطعی هفته بعد',
            },
            chartTitle: {
              type: Type.STRING,
              description: 'عنوان نمودار روند واقعی در صورت وجود داده P&L',
            },
            chartUnit: {
              type: Type.STRING,
              description: 'واحد نمودار (مثلاً میلیون تومان)',
            },
            chartSeries: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  primaryValue: { type: Type.NUMBER },
                  secondaryValue: { type: Type.NUMBER },
                },
                required: ['label', 'primaryValue'],
              },
            },
          },
          required: [
            'layoutVariant',
            'layoutReason',
            'tone',
            'statusLabel',
            'headline',
            'subheadline',
            'heroStat',
            'metrics',
            'historyComparisonTitle',
            'historyComparisonBody',
            'primarySectionTitle',
            'primaryItems',
            'secondarySectionTitle',
            'secondaryItems',
            'decisionTitle',
            'decisionAsk',
          ],
        },
      },
    });

    const rawJson = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;

    const resolvedVariant =
      forcedLayout ??
      (typeof parsed.layoutVariant === 'string' && validLayouts.has(parsed.layoutVariant)
        ? parsed.layoutVariant
        : 'executive_pulse');

    res.json({
      success: true,
      slide: {
        ...parsed,
        layoutVariant: resolvedVariant,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err: unknown) {
    console.error('Error generating weekly portfolio slide:', err);
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'خطا در ساخت تک‌اسلاید هوشمند با هوش مصنوعی',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`100 Salam Portfolio Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
