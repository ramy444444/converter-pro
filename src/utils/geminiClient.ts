import {
  GenerateContentParameters,
  GenerateContentResponse,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  AiEnhancePreset,
  Language,
  TranslateSourceLang,
  TranslateTargetLang,
  TranslateTone,
} from '../types';

export const GEMINI_API_KEY_STORAGE_KEY = 'converter_pro_gemini_api_key';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export class MissingApiKeyError extends Error {
  constructor(message = 'Gemini API key is not configured.') {
    super(message);
    this.name = 'MissingApiKeyError';
  }
}

export function getStoredGeminiApiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(key: string): void {
  const trimmed = key.trim();
  try {
    if (trimmed) {
      localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function removeStoredGeminiApiKey(): void {
  try {
    localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function hasStoredGeminiApiKey(): boolean {
  return getStoredGeminiApiKey().length > 0;
}

function getAiClient(): GoogleGenAI {
  const apiKey = getStoredGeminiApiKey();
  if (!apiKey) {
    throw new MissingApiKeyError();
  }
  return new GoogleGenAI({ apiKey });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; message?: string };
  const msg = anyErr.message || '';
  return (
    anyErr.status === 503 ||
    anyErr.status === 429 ||
    msg.includes('"code":503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('ECONNRESET')
  );
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Omit<GenerateContentParameters, 'model'>
): Promise<GenerateContentResponse> {
  const delays = [500, 1200];
  let lastError: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await ai.models.generateContent({
        model: PRIMARY_MODEL,
        ...params,
      });
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || attempt === delays.length) {
        break;
      }
      await sleep(delays[attempt]);
    }
  }

  // If primary model is temporarily overloaded (503), fall back to lite model
  if (isTransientError(lastError)) {
    const fallbackConfig = params.config ? { ...params.config } : undefined;
    if (fallbackConfig && 'thinkingConfig' in fallbackConfig) {
      delete fallbackConfig.thinkingConfig;
    }
    return await ai.models.generateContent({
      model: FALLBACK_MODEL,
      ...params,
      config: fallbackConfig,
    });
  }

  throw lastError;
}

function formatGeminiError(err: unknown, uiLang: Language): Error {
  if (err instanceof MissingApiKeyError) {
    return err;
  }

  if (err && typeof err === 'object') {
    const anyErr = err as { message?: string };
    let msg = anyErr.message || 'AI service request failed';

    // Unwrap nested JSON error messages from SDK errors
    try {
      if (msg.trim().startsWith('{')) {
        const parsed = JSON.parse(msg) as { error?: { message?: string; code?: number } };
        if (parsed?.error?.message) {
          msg = parsed.error.message;
        }
      }
    } catch {
      // keep original message
    }

    if (
      msg.includes('API_KEY_INVALID') ||
      msg.includes('API key not valid') ||
      msg.includes('PERMISSION_DENIED')
    ) {
      return new Error(
        uiLang === 'ar'
          ? 'مفتاح Gemini API غير صالح. يُرجى فتح الإعدادات والتحقق من المفتاح.'
          : 'Invalid Gemini API key. Please open Settings and check your saved key.'
      );
    }

    if (msg.includes('RESOURCE_EXHAUSTED')) {
      return new Error(
        uiLang === 'ar'
          ? 'تم الوصول إلى حد الاستخدام أو الحصة المتاحة. يُرجى المحاولة لاحقاً.'
          : 'Rate limit or quota reached. Please try again shortly.'
      );
    }

    return new Error(msg);
  }

  return new Error(
    uiLang === 'ar' ? 'حدث خطأ غير متوقع في خدمة الذكاء الاصطناعي.' : 'Unexpected AI service error.'
  );
}

export interface TranslateDocumentParams {
  imageBase64: string;
  mimeType: string;
  sourceLang: TranslateSourceLang;
  targetLang: TranslateTargetLang;
  tone: TranslateTone;
  uiLang: Language;
}

export interface TranslateDocumentResult {
  translatedText: string;
  detectedSourceLang: 'ar' | 'en';
}

export async function translateDocumentWithGemini({
  imageBase64,
  mimeType,
  sourceLang,
  targetLang,
  tone,
  uiLang,
}: TranslateDocumentParams): Promise<TranslateDocumentResult> {
  if (!imageBase64) {
    throw new Error('Document image data is required.');
  }

  const safeMime =
    typeof mimeType === 'string' && mimeType.startsWith('image/')
      ? mimeType
      : 'image/jpeg';

  const validTarget = targetLang === 'ar' ? 'Arabic' : 'English';
  const validSource =
    sourceLang === 'ar'
      ? 'Arabic'
      : sourceLang === 'en'
      ? 'English'
      : 'Auto-detect (Arabic or English)';

  const toneGuide =
    tone === 'formal'
      ? 'Use a polished, formal, professional register suitable for official documents.'
      : tone === 'concise'
      ? 'Use clear, concise wording while keeping all facts, numbers, and structure intact.'
      : 'Use natural, fluent, idiomatic phrasing.';

  try {
    const ai = getAiClient();
    const response = await generateWithRetry(ai, {
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: imageBase64,
            },
          },
          {
            text:
              `Read all text visible in this document page image accurately (including headings, paragraphs, bullet points, tables, labels, and captions) and translate it completely into ${validTarget}.\n` +
              `Source language hint: ${validSource}.\n` +
              `Preserve the logical document structure, headings, line breaks, and numbering. If there is no readable text on this page, return an empty translatedText.`,
          },
        ],
      },
      config: {
        systemInstruction:
          `You are an expert bilingual Arabic-English document translator and OCR specialist. ` +
          `${toneGuide} Translate faithfully without omitting sections, adding commentary, or wrapping output in markdown code fences.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            translatedText: {
              type: Type.STRING,
              description: 'The complete translated document text in the target language.',
            },
            detectedSourceLang: {
              type: Type.STRING,
              description: 'Detected dominant language of the document: "ar" or "en".',
            },
          },
          required: ['translatedText', 'detectedSourceLang'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      translatedText?: string;
      detectedSourceLang?: string;
    };

    return {
      translatedText: parsed.translatedText ?? '',
      detectedSourceLang: parsed.detectedSourceLang === 'ar' ? 'ar' : 'en',
    };
  } catch (err) {
    throw formatGeminiError(err, uiLang);
  }
}

export interface EnhanceAnalyzeParams {
  imageBase64: string;
  mimeType: string;
  preset: AiEnhancePreset;
  uiLang: Language;
}

export interface EnhanceAnalyzeResult {
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  denoise: number;
  sharpen: number;
  summary: string;
}

export async function analyzeImageForEnhanceWithGemini({
  imageBase64,
  mimeType,
  preset,
  uiLang,
}: EnhanceAnalyzeParams): Promise<EnhanceAnalyzeResult> {
  if (!imageBase64) {
    throw new Error('Image preview data is required.');
  }

  const safeMime =
    typeof mimeType === 'string' && mimeType.startsWith('image/')
      ? mimeType
      : 'image/jpeg';

  const presetInstruction =
    preset === 'portrait'
      ? 'Optimize for natural skin tones, gentle smoothing/denoise, balanced warmth, and soft clarity.'
      : preset === 'vivid'
      ? 'Optimize for rich, vibrant colors, crisp contrast, and punchy clarity without clipping.'
      : preset === 'lowlight'
      ? 'Focus on lifting dark shadows, brightening exposure safely, and strong noise reduction.'
      : preset === 'document'
      ? 'Optimize for high text/line legibility, strong contrast, clean background, and sharp edges.'
      : 'Provide balanced, natural automatic photo restoration and enhancement.';

  const summaryLang = uiLang === 'ar' ? 'Arabic' : 'English';

  try {
    const ai = getAiClient();
    const response = await generateWithRetry(ai, {
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: imageBase64,
            },
          },
          {
            text:
              `Inspect this image's exposure, contrast, color saturation, white balance warmth, noise/compression artifacts, and edge softness. ` +
              `Target style: ${presetInstruction} ` +
              `Return optimal numeric adjustment parameters and a brief 1-sentence summary in ${summaryLang}.`,
          },
        ],
      },
      config: {
        systemInstruction:
          'You are a professional photo colorist and image restoration expert. Return calibrated adjustment values within the requested integer bounds.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            brightness: {
              type: Type.INTEGER,
              description: 'Brightness adjustment from -40 to 40 (0 is neutral).',
            },
            contrast: {
              type: Type.INTEGER,
              description: 'Contrast adjustment from -25 to 45 (0 is neutral).',
            },
            saturation: {
              type: Type.INTEGER,
              description: 'Saturation adjustment from -30 to 45 (0 is neutral).',
            },
            warmth: {
              type: Type.INTEGER,
              description: 'Color temperature warmth adjustment from -30 (cooler) to 30 (warmer).',
            },
            denoise: {
              type: Type.INTEGER,
              description: 'Noise reduction strength from 0 to 90.',
            },
            sharpen: {
              type: Type.INTEGER,
              description: 'Edge sharpening strength from 10 to 90.',
            },
            summary: {
              type: Type.STRING,
              description: `Concise 1-sentence summary of the adjustments in ${summaryLang}.`,
            },
          },
          required: [
            'brightness',
            'contrast',
            'saturation',
            'warmth',
            'denoise',
            'sharpen',
            'summary',
          ],
        },
      },
    });

    const raw = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
    const clamp = (val: unknown, min: number, max: number, fallback: number) => {
      const num = typeof val === 'number' ? Math.round(val) : fallback;
      return Math.max(min, Math.min(max, num));
    };

    return {
      brightness: clamp(raw.brightness, -40, 40, 6),
      contrast: clamp(raw.contrast, -25, 45, 12),
      saturation: clamp(raw.saturation, -30, 45, 8),
      warmth: clamp(raw.warmth, -30, 30, 0),
      denoise: clamp(raw.denoise, 0, 90, 45),
      sharpen: clamp(raw.sharpen, 10, 90, 60),
      summary: typeof raw.summary === 'string' ? raw.summary : '',
    };
  } catch (err) {
    throw formatGeminiError(err, uiLang);
  }
}
