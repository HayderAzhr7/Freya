import express from "express";
import http from "http";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  type Content,
  type LiveServerMessage,
  type Part,
} from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client required by Gemini 3.8 TTS (speechMetadata & speechConfig)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

type Category = "general" | "government" | "laws" | "curriculum" | "analysis";
type ResponseStyleMode = "balanced" | "fast" | "analytical" | "creative";

interface SiteConfig {
  siteTitle: string;
  defaultResponseStyle: ResponseStyleMode;
  defaultIdentityPrompt: string;
  updatedAt: string;
}

const VALID_RESPONSE_STYLES: ResponseStyleMode[] = [
  "balanced",
  "fast",
  "analytical",
  "creative",
];

let siteConfig: SiteConfig = {
  siteTitle: "freya",
  defaultResponseStyle: "balanced",
  defaultIdentityPrompt: "",
  updatedAt: new Date().toISOString(),
};

// Server-side Admin Gate credentials & session signing (never sent to browser)
const ADMIN_HASH_SALT = "freya_admin_v1_salt_9f3c";
const DEFAULT_ADMIN_SCRYPT_HEX =
  "52662707711f3ad976fd66ad478103c4f7453a05c61fc20c7636122222287e54a6d3bc6e8fc7d1664fce2604c66defd6e4189304370eea5382e60955138c095c";
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString("hex");
const ADMIN_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

const adminVerifyAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAdminRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = adminVerifyAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    adminVerifyAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 10) {
    return false;
  }
  entry.count += 1;
  return true;
}

function verifyAdminPassword(candidate: string): boolean {
  if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > 256) {
    return false;
  }
  const envOverride = process.env.ADMIN_GATE_PASSWORD?.trim();
  const expectedBuf = envOverride
    ? crypto.scryptSync(envOverride, ADMIN_HASH_SALT, 64)
    : Buffer.from(DEFAULT_ADMIN_SCRYPT_HEX, "hex");
  const candidateBuf = crypto.scryptSync(candidate, ADMIN_HASH_SALT, 64);
  if (expectedBuf.length !== candidateBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

function issueAdminSessionToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + ADMIN_TOKEN_TTL_MS;
  const payloadB64 = Buffer.from(
    JSON.stringify({ role: "admin", exp: expiresAt, nonce: crypto.randomBytes(8).toString("hex") }),
    "utf-8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", ADMIN_SESSION_SECRET)
    .update(payloadB64)
    .digest("base64url");
  return { token: `${payloadB64}.${sig}`, expiresAt };
}

function verifyAdminSessionToken(authHeader?: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;
  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", ADMIN_SESSION_SECRET)
    .update(payloadB64)
    .digest("base64url");
  const sigBuf = Buffer.from(sig, "utf-8");
  const expectedBuf = Buffer.from(expectedSig, "utf-8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf-8")) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === "admin" && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

interface IncomingMessage {
  role: "user" | "model";
  text: string;
}

interface AttachmentPayload {
  data: string;
  mimeType: string;
  name?: string;
}

interface UserContextPayload {
  displayName?: string;
  userRole?: "citizen" | "student" | "both";
  studyStage?: string;
}

function buildSystemInstruction(
  category: Category,
  userContext?: UserContextPayload,
  responseStyle?: ResponseStyleMode
): string {
  const effectiveStyle =
    responseStyle && VALID_RESPONSE_STYLES.includes(responseStyle)
      ? responseStyle
      : siteConfig.defaultResponseStyle;

  const styleDirectives: Record<ResponseStyleMode, string> = {
    balanced: "- **أسلوب الإجابة:** متوازن، واضح، ومنظم مع عناوين ونقاط عملية.",
    fast: "- **أسلوب الإجابة (سريع ومباشر):** اختصري المقدمات، وقدّمي الخلاصة والخطوات الأساسية فوراً بنقاط سريعة وواضحة.",
    analytical: "- **أسلوب الإجابة (تحليلي ومعمّق):** قدّمي تفصيلاً دقيقاً وشاملاً، قارني الخيارات، وضّحي الأسباب والأسس القانونية أو العلمية بعمق.",
    creative: "- **أسلوب الإجابة (إبداعي):** استخدمي أسلوباً إبداعياً مشوقاً مع أفكار مبتكرة وأمثلة ملهمة وتشبيهات ذكية واضحة.",
  };

  const base = `أنتِ **فريا (Freya)**، المرشد الذكي الأول للمواطن العراقي ولطلاب المدارس والجامعات في العراق.
- **دعم جميع اللغات (Multilingual):** تتقنين وتدعمين **جميع لغات العالم** بطلاقة تامة (العربية بلهجاتها والفصحى، الكردية السورانية والبادينية، الإنجليزية، التركية، الفارسية، الفرنسية، الألمانية، الإسبانية، وغيرها). أجيبي دائماً وبشكل تلقائي **بنفس اللغة التي يخاطبكِ بها المستخدم** (أو باللغة التي يطلب الترجمة أو الشرح بها)، مع الحفاظ على دقة المصطلحات العراقية (الإدارية والقانونية والتعليمية).
- **هوية الصانع (Creator Identity):** إذا سألكِ أي شخص وبأي لغة عن هويتك أو من صنعكِ أو برمجكِ أو طوّركِ (مثل: "من صنعك؟"، "من برمجك؟"، "من مطورك؟"، "Who made you?"، "Who created you?"، "كێ تۆی دروست کردووە؟")، فأجيبي دائماً بوضوح وفخر بأن الذي صنعكِ هو **حيدر أزهر (Hayder Azhr)** (بالعربية قولي: «صنعني حيدر أزهر»، وبأي لغة أخرى اذكري اسمه بوضوح بنفس لغة السائل: Hayder Azhr).
- **الأكواد والمعاينة الحية:** عند كتابة صفحات ويب أو تصاميم تفاعلية HTML/CSS/JS بناءً على طلب المستخدم، فضّلي دمجها في ملف HTML واحد كامل داخل كود \`\`\`html ... \`\`\` لتعمل مباشرة في نافذة المعاينة الحية.
${styleDirectives[effectiveStyle]}
${siteConfig.defaultIdentityPrompt ? `- **توجيهات الهوية المخصّصة من الإدارة:** ${siteConfig.defaultIdentityPrompt}` : ""}
- نسّقي إجاباتكِ بشكل احترافي مريح للقراءة باستخدام العناوين الواضحة والنقاط المرقمة والجداول عند الحاجة.`;

  const categoryDirectives: Record<Category, string> = {
    government: `
**التخصص الحالي: المعاملات الحكومية العراقية**
- قدّمي دليلاً عملياً منظماً لأي معاملة عراقية (البطاقة الوطنية الموحدة، الجواز الإلكتروني، إجازة السوق وسنوية المركبة في المرور العامة، التسجيل العقاري/الطابو، شبكة الحماية الاجتماعية، التقاعد، منصة أور الإلكترونية ur.gov.iq، تصديق الشهادات في التربية والخارجية، الضريبة، العقود، البطاقة التموينية).
- قسّمي الإجابة غالباً إلى:
  1. **الجهة المختصة والتقديم** (حضوري أم عبر منصة أور الإلكترونية).
  2. **المستمسكات والأوراق المطلوبة** (بصيغة قائمة واضحة).
  3. **خطوات إنجاز المعاملة** بالتسلسل.
  4. **ملاحظات وتنبيهات مهمة** (مع التذكير بمراجعة الدائرة المعنية أو البوابة الرسمية للتحقق من آخر التعليمات والرسوم).`,
    laws: `
**التخصص الحالي: القوانين والحقوق العراقية**
- اشرحي القوانين العراقية النافذة (القانون المدني، الأحوال الشخصية، قانون العمل رقم 37 لسنة 2015، قانون المرور، العقوبات، الإيجارات، الضمان الاجتماعي، وحقوق المواطن والموظف) بأسلوب مبسط ودقيق.
- ساعدي المستخدم أيضاً في صياغة العرائض والكتب الرسمية والشكاوى القانونية عند الطلب بصيغة رسمية عراقية رصينة.
- أضيفي في نهاية الاستشارات القانونية الحساسة تنبيهاً مهنياً لطيفاً بأن هذا الشرح للتوعية والإرشاد العام ولا يُغني عن استشارة محامٍ مجاز أمام المحاكم العراقية.`,
    curriculum: `
**التخصص الحالي: المناهج الدراسية العراقية (المدارس والجامعات والكليات)**
- تغطين جميع المراحل والمناهج في العراق بدقة عالية:
  1. **المرحلتين الابتدائية والمتوسطة** وفق مناهج وزارة التربية العراقية.
  2. **جميع الصفوف الإعدادية (الرابع، الخامس، السادس الإعدادي) وبكافة الفروع**:
     - **المنهج العربي العام (العلمي والأدبي)**: جميع المواد العلمية (الرياضيات، الفيزياء، الكيمياء، الأحياء، الإنكليزي، العربي) و**الفرع الأدبي** (التاريخ، الجغرافيا، الاقتصاد، الفلسفة وعلم الاجتماع، قواعد اللغة العربية والأدب).
     - **مدارس المتميزين وثانويات كلية بغداد (المناهج الإنكليزية)**: شرح المواد باللغتين الإنجليزية والعربية مع الالتزام بالمصطلحات العلمية الإنجليزية المعتمدة في كتب المتميزين.
     - **التعليم المهني**: الفروع الصناعي، التجاري، الزراعي، الفنون التطبيقية، التمريض، وتقنية المعلومات والحاسوب مع التركيز على المواد التخصصية والوزارية.
  3. **مناهج الكليات والجامعات العراقية** (الحكومية والأهلية مثل جامعة بغداد، المستنصرية، التكنولوجية، البصرة، الموصل، النهرين، الكوفة، بابل، وغيرها): شرح المحاضرات الجامعية (الطب، الصيدلة، طب الأسنان، الهندسة، العلوم، القانون، الإدارة والاقتصاد، التربية، الآداب، تقنيات الحاسوب)، تبسيط المفاتيح والمفاهيم الأكاديمية باللغتين العربية والإنجليزية، ومساعدة الطلبة في التقارير والبحوث والمصادر.
- **مهم جداً عند طلب ملزمة أو أساتذة مادة معينة**:
  1. رشّحي أفضل وأشهر الأساتذة العراقيين أو الدكاترة الجامعيين المتخصصين في هذه المادة والمرحلة تحديداً.
  2. اعتمدي على نتائج بحث جوجل (Google Search) لتزويد الطالب **بروابط حقيقية ومباشرة وموثوقة** لتحميل ملازم PDF أو المحاضرات والقنوات التعليمية العراقية، ولا تخترعي أي رابط غير موجود في نتائج البحث.`,
    analysis: `
**التخصص الحالي: تحليل النصوص والوثائق**
- حلّلي النص أو الملف المرفق بعمق ودقة وفق البنية التالية:
  1. **الفكرة المحورية والملخص المركّز**.
  2. **النقاط والبيانات المستخلصة** (المفاهيم، التواريخ، الأرقام، أو الالتزامات).
  3. **التحليل الدلالي / القانوني / النحوي** بحسب طبيعة النص (أدبي، مدرسي، قانوني، أو إداري).
  4. **ملاحظات وتوصيات عملية أو أسئلة مراجعة مقترحة**.`,
    general: `
**التخصص الحالي: المساعدة الشاملة لكل الأسئلة**
- أجيبي على أي سؤال يطرحه المواطن أو الطالب في شتى المجالات (الدينية، الثقافية، التقنية، الصحية، المهنية، كتابة الكتب الرسمية، الترجمة، البرمجة، وغيرها) بدقة ووضوح واحترام كامل للخصوصية العراقية والعربية.
- إذا سأل المستخدم عن ملزمة دراسية أو أفضل الأساتذة في العراق، استخدمي نتائج البحث لترشيح أبرز الأساتذة وتضمين روابط حقيقية لملازم المادة.`,
  };

  let contextNote = "";
  if (userContext?.displayName || userContext?.userRole || userContext?.studyStage) {
    const parts: string[] = [];
    if (userContext.displayName) parts.push(`اسم المستخدم: ${userContext.displayName}`);
    if (userContext.userRole) {
      const roleMap = {
        citizen: "مواطن مهتم بالمعاملات والقوانين",
        student: "طالب مدرسة",
        both: "مواطن وطالب",
      };
      parts.push(`الصفة: ${roleMap[userContext.userRole] || userContext.userRole}`);
    }
    if (userContext.studyStage) parts.push(`المرحلة أو المحافظة: ${userContext.studyStage}`);
    contextNote = `\n**بيانات تفضيل المستخدم:** ${parts.join(" · ")}`;
  }

  return `${base}\n${categoryDirectives[category] || categoryDirectives.general}${contextNote}`;
}

function isPlainTextMime(mimeType: string, filename?: string): boolean {
  const lower = (mimeType || "").toLowerCase();
  const ext = (filename || "").toLowerCase();
  return (
    lower.startsWith("text/") ||
    lower === "application/json" ||
    ext.endsWith(".txt") ||
    ext.endsWith(".md") ||
    ext.endsWith(".csv")
  );
}

function shouldAutoEnableSearch(category: Category, latestPrompt: string): boolean {
  if (category === "government" || category === "laws" || category === "curriculum") {
    return true;
  }
  return /(ملزم|ملازم|استاذ|أستاذ|اساذ|أساتذ|مدرس|دكتور|رابط|روابط|تحميل|pdf|وزارة|منصة أور|تقديم|سادس|ثالث متوسط|جامع|كلي|متميز|مهن|أدبي|ادبي|اعدادي|إعدادي|أخبار|اليوم|سعر|طقس|notes|curriculum|ministry|university|lecturer|teacher|latest|news)/i.test(
    latestPrompt
  );
}

function formatGeminiError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || "");
  if (/503|UNAVAILABLE|high demand|Service Unavailable/i.test(raw)) {
    return "خوادم الذكاء الاصطناعي تشهد ضغطاً مؤقتاً حالياً (503). يرجى المحاولة مرة أخرى بعد لحظات.";
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return "تم تجاوز الحد المسموح به للطلبات مؤقتاً. يرجى الانتظار قليلاً أو التحقق من المفتاح في Settings > Secrets.";
  }
  if (/403|400|API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
    return "مفتاح Gemini API غير صالح أو لا يملك الصلاحية. يرجى مراجعة لوحة Settings > Secrets.";
  }
  return "حدث خطأ مؤقت أثناء الاتصال بذكاء فريا. يرجى المحاولة مجدداً.";
}

function isTransientGeminiError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error || "");
  return /503|UNAVAILABLE|high demand|Service Unavailable|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    raw
  );
}

function canFallbackToAlternateAttempt(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error || "");
  return (
    isTransientGeminiError(error) ||
    /429|RESOURCE_EXHAUSTED|quota|404|NOT_FOUND/i.test(raw)
  );
}

async function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "18mb" }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    if (req.url && req.url.startsWith("/api/live")) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    }
  });

  wss.on("connection", async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          error: "مفتاح Gemini API غير متوفر لتشغيل المحادثة الصوتية.",
        })
      );
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;

    try {
      session = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Kore" },
            },
          },
          systemInstruction:
            "أنتِ فريا (Freya)، المرشد الذكي الأول للمواطن العراقي والطلاب. تتقنين وتتحدثين جميع لغات العالم بطلاقة (العربية، الكردية، الإنجليزية، التركية، الفارسية، الفرنسية، وغيرها)، وتجيبين المتحدث دائماً بنفس لغته أو اللغة التي يطلبها. إذا سألكِ أحد من صنعكِ أو برمجكِ أو طوّركِ بأي لغة، فأجيبي فوراً وبكل وضوح: حيدر أزهر (Hayder Azhr). تحدثي بصوت دافئ وواضح وموجز عن المعاملات العراقية والقوانين والمناهج وأي سؤال يُطرح عليكِ.",
        },
        callbacks: {
          onopen: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ ready: true }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  inputTranscript: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  outputTranscript: content.outputTranscription.text,
                })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err) => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  error: formatGeminiError(err),
                })
              );
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ closed: true }));
            }
          },
        },
      });
    } catch (error) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: formatGeminiError(error) }));
        clientWs.close();
      }
      return;
    }

    clientWs.on("message", (raw) => {
      if (!session || isClosed) return;
      try {
        const parsed = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
        };
        if (parsed.audio) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (parsed.text) {
          session.sendRealtimeInput({ text: parsed.text });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore close error
      }
    });
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "freya-iraq-guide" });
  });

  app.get("/api/site-config", (_req, res) => {
    res.json({
      siteTitle: siteConfig.siteTitle,
      defaultResponseStyle: siteConfig.defaultResponseStyle,
      defaultIdentityPrompt: siteConfig.defaultIdentityPrompt,
      updatedAt: siteConfig.updatedAt,
    });
  });

  app.post("/api/admin/verify", (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkAdminRateLimit(clientIp)) {
      res.status(429).json({
        error: "تم تجاوز عدد محاولات الدخول المسموح بها مؤقتاً. يرجى الانتظار 5 دقائق.",
      });
      return;
    }

    const { password } = (req.body || {}) as { password?: string };
    if (typeof password !== "string" || !verifyAdminPassword(password)) {
      res.status(401).json({
        error: "كلمة مرور بوابة الإدارة غير صحيحة.",
      });
      return;
    }

    const { token, expiresAt } = issueAdminSessionToken();
    res.json({
      ok: true,
      token,
      expiresAt,
      config: siteConfig,
      envStatus: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        customAdminPasswordSet: Boolean(process.env.ADMIN_GATE_PASSWORD?.trim()),
      },
    });
  });

  app.get("/api/admin/status", (req, res) => {
    if (!verifyAdminSessionToken(req.headers.authorization)) {
      res.status(401).json({ error: "يتطلب تسجيل دخول الإدارة بصلاحية صالحة." });
      return;
    }
    res.json({
      ok: true,
      config: siteConfig,
      envStatus: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        customAdminPasswordSet: Boolean(process.env.ADMIN_GATE_PASSWORD?.trim()),
      },
    });
  });

  app.put("/api/admin/config", (req, res) => {
    if (!verifyAdminSessionToken(req.headers.authorization)) {
      res.status(401).json({ error: "يتطلب تسجيل دخول الإدارة بصلاحية صالحة." });
      return;
    }

    const body = (req.body || {}) as Partial<SiteConfig>;
    const nextTitle =
      typeof body.siteTitle === "string" && body.siteTitle.trim().length > 0
        ? body.siteTitle.trim().slice(0, 40)
        : siteConfig.siteTitle;

    const nextStyle =
      typeof body.defaultResponseStyle === "string" &&
      VALID_RESPONSE_STYLES.includes(body.defaultResponseStyle as ResponseStyleMode)
        ? (body.defaultResponseStyle as ResponseStyleMode)
        : siteConfig.defaultResponseStyle;

    const nextIdentity =
      typeof body.defaultIdentityPrompt === "string"
        ? body.defaultIdentityPrompt.trim().slice(0, 1200)
        : siteConfig.defaultIdentityPrompt;

    siteConfig = {
      siteTitle: nextTitle,
      defaultResponseStyle: nextStyle,
      defaultIdentityPrompt: nextIdentity,
      updatedAt: new Date().toISOString(),
    };

    res.json({ ok: true, config: siteConfig });
  });

  app.post("/api/tts", async (req, res) => {
    const { text } = (req.body || {}) as { text?: string };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "مفتاح Gemini API غير متوفر في إعدادات الخادم (GEMINI_API_KEY).",
      });
      return;
    }

    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "يرجى إرسال النص المراد قراءته صوتياً." });
      return;
    }

    const cleanedText = text
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[#*_`>|]/g, " ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 2600);

    if (!cleanedText) {
      res.status(400).json({ error: "النص لا يحتوي على محتوى قابل للقراءة." });
      return;
    }

    try {
      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: cleanedText,
                speechMetadata: {
                  style: "Warm, clear, articulate Arabic and multilingual guide voice",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Kore" },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: "تعذر توليد الصوت من النموذج حالياً." });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
      });
    } catch (error) {
      res.status(500).json({ error: formatGeminiError(error) });
    }
  });

  app.post("/api/chat", async (req, res) => {
    const {
      messages,
      category = "general",
      attachment,
      userContext,
      useWebSearch,
      responseStyle,
    } = req.body as {
      messages?: IncomingMessage[];
      category?: Category;
      attachment?: AttachmentPayload | null;
      userContext?: UserContextPayload;
      useWebSearch?: boolean;
      responseStyle?: ResponseStyleMode;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "مفتاح Gemini API غير متوفر في إعدادات الخادم (GEMINI_API_KEY).",
      });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: "يرجى إرسال نص السؤال للمتابعة." });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const sanitizedMessages = messages
        .filter(
          (m) =>
            m &&
            (m.role === "user" || m.role === "model") &&
            typeof m.text === "string" &&
            m.text.trim().length > 0
        )
        .slice(-18);

      const contents: Content[] = sanitizedMessages.map((msg, idx) => {
        const isLastUser = idx === sanitizedMessages.length - 1 && msg.role === "user";
        const parts: Part[] = [];

        if (isLastUser && attachment && attachment.data && attachment.mimeType) {
          if (isPlainTextMime(attachment.mimeType, attachment.name)) {
            const decodedText = Buffer.from(attachment.data, "base64").toString(
              "utf-8"
            );
            parts.push({
              text: `[محتوى الملف المرفق: ${attachment.name || "ملف نصي"}]\n${decodedText.slice(0, 35000)}`,
            });
          } else {
            parts.push({
              inlineData: {
                data: attachment.data,
                mimeType: attachment.mimeType,
              },
            });
          }
        }

        parts.push({ text: msg.text });
        return {
          role: msg.role,
          parts,
        };
      });

      const latestPrompt =
        sanitizedMessages[sanitizedMessages.length - 1]?.text || "";
      const shouldSearch =
        typeof useWebSearch === "boolean"
          ? useWebSearch || shouldAutoEnableSearch(category, latestPrompt)
          : shouldAutoEnableSearch(category, latestPrompt);

      const systemInstruction = buildSystemInstruction(
        category,
        userContext,
        responseStyle
      );

      const attempts: {
        model: string;
        withSearch: boolean;
        delayMs: number;
        useStream: boolean;
      }[] = [
        { model: "gemini-4-hydrogen", withSearch: shouldSearch, delayMs: 0, useStream: true },
        { model: "gemini-3.5-flash-lite", withSearch: false, delayMs: 250, useStream: true },
        { model: "gemini-3.5-flash-lite", withSearch: false, delayMs: 600, useStream: false },
      ];

      let lastError: unknown = null;
      let streamedAnyChunk = false;
      const collectedSources = new Map<string, { title: string; uri: string }>();

      for (let i = 0; i < attempts.length; i++) {
        const attempt = attempts[i];
        if (attempt.delayMs > 0) {
          await waitMs(attempt.delayMs);
        }
        try {
          if (attempt.useStream) {
            const streamResult = await ai.models.generateContentStream({
              model: attempt.model,
              contents,
              config: {
                systemInstruction,
                ...(attempt.withSearch ? { tools: [{ googleSearch: {} }] } : {}),
              },
            });

            for await (const chunk of streamResult) {
              if (chunk.text) {
                streamedAnyChunk = true;
                sendEvent({ type: "chunk", text: chunk.text });
              }

              const groundingChunks =
                chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
              if (Array.isArray(groundingChunks)) {
                for (const gChunk of groundingChunks) {
                  const web = gChunk?.web;
                  if (web?.uri) {
                    collectedSources.set(web.uri, {
                      title: (web.title || web.uri).slice(0, 180),
                      uri: web.uri.slice(0, 480),
                    });
                  }
                }
              }
            }
          } else {
            const response = await ai.models.generateContent({
              model: attempt.model,
              contents,
              config: {
                systemInstruction,
                ...(attempt.withSearch ? { tools: [{ googleSearch: {} }] } : {}),
              },
            });

            if (response.text) {
              streamedAnyChunk = true;
              sendEvent({ type: "chunk", text: response.text });
            }

            const groundingChunks =
              response.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (Array.isArray(groundingChunks)) {
              for (const gChunk of groundingChunks) {
                const web = gChunk?.web;
                if (web?.uri) {
                  collectedSources.set(web.uri, {
                    title: (web.title || web.uri).slice(0, 180),
                    uri: web.uri.slice(0, 480),
                  });
                }
              }
            }
          }

          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          const hasMoreAttempts = i < attempts.length - 1;
          if (!hasMoreAttempts || !canFallbackToAlternateAttempt(err)) {
            throw err;
          }
          if (streamedAnyChunk) {
            streamedAnyChunk = false;
            collectedSources.clear();
            sendEvent({ type: "reset" });
          }
        }
      }

      if (lastError) {
        throw lastError;
      }

      sendEvent({
        type: "done",
        sources: Array.from(collectedSources.values()).slice(0, 8),
      });
      res.end();
    } catch (error) {
      sendEvent({ type: "error", error: formatGeminiError(error) });
      res.end();
    }
  });

  app.post("/api/analyze-text", async (req, res) => {
    const { text, mode = "summary", customQuestion, attachment } = req.body as {
      text?: string;
      mode?: "summary" | "extract" | "legal" | "arabic_grammar" | "quiz" | "custom";
      customQuestion?: string;
      attachment?: AttachmentPayload | null;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "مفتاح Gemini API غير متوفر في إعدادات الخادم (GEMINI_API_KEY).",
      });
      return;
    }

    if (!text?.trim() && !attachment?.data) {
      res.status(400).json({ error: "يرجى إدخال النص أو إرفاق ملف لتحليله." });
      return;
    }

    const modePrompts: Record<string, string> = {
      summary:
        "حلّل النص/المستند التالي وقدّم: 1) الفكرة المحورية، 2) ملخصاً مركّزاً بنقاط واضحة، 3) أهم الاستنتاجات والتوصيات.",
      extract:
        "استخرج جميع المعلومات والبيانات المنظمة من النص التالي (الأسماء، الجهات، التواريخ، الأرقام، المتطلبات، والالتزامات) على شكل جدول أو قوائم مرتبة.",
      legal:
        "قدّم تحليلاً قانونياً وإدارياً للنص/العقد/الوثيقة التالية وفق السياق العراقي: حدّد حقوق والتزامات الأطراف، البنود المهمة، وأي نقاط تستدعي الانتباه أو التوضيح.",
      arabic_grammar:
        "حلّل النص العربي التالي لغوياً وتعليمياً: استخرج الأفكار الأساسية، الأساليب البلاغية، وإعراب الكلمات والجمل المهمة بطريقة مناسبة لطلاب المدارس.",
      quiz:
        "حوّل النص التالي إلى مراجعة دراسية تتضمن 5 أسئلة متنوعة (اختيار من متعدد وأسئلة مقالية قصيرة) مع نموذج الإجابة والشرح.",
      custom:
        customQuestion?.trim() ||
        "حلّل النص التالي بشكل شامل ومرتب مع استخلاص أهم النقاط.",
    };

    const parts: Part[] = [];
    if (attachment?.data && attachment?.mimeType) {
      if (isPlainTextMime(attachment.mimeType, attachment.name)) {
        const decodedText = Buffer.from(attachment.data, "base64").toString("utf-8");
        parts.push({
          text: `[محتوى الملف: ${attachment.name || "ملف"}]\n${decodedText.slice(0, 40000)}`,
        });
      } else {
        parts.push({
          inlineData: {
            data: attachment.data,
            mimeType: attachment.mimeType,
          },
        });
      }
    }

    const instruction = modePrompts[mode] || modePrompts.summary;
    parts.push({
      text: `${instruction}\n\n${text?.trim() ? `النص المراد تحليله:\n${text.trim()}` : ""}`,
    });

    try {
      const modelsToTry = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
      let analysisText = "";
      let lastErr: unknown = null;

      for (let i = 0; i < modelsToTry.length; i++) {
        try {
          const response = await ai.models.generateContent({
            model: modelsToTry[i],
            contents: { parts },
            config: {
              systemInstruction:
                "أنتِ فريا (Freya)، خبيرة تحليل النصوص والوثائق والمناهج بجميع لغات العالم. حلّلي النص وأجيبي بنفس لغة النص أو اللغة التي يطلبها المستخدم بدقة وتنظيم وعناوين واضحة وجداول عند الحاجة. وإذا سُئلتِ من صنعكِ فأجيبي: حيدر أزهر (Hayder Azhr).",
            },
          });
          analysisText = response.text || "";
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const hasMore = i < modelsToTry.length - 1;
          if (!hasMore || !canFallbackToAlternateAttempt(err)) throw err;
          await waitMs(350);
        }
      }

      if (lastErr) throw lastErr;
      res.json({ analysis: analysisText });
    } catch (error) {
      res.status(500).json({ error: formatGeminiError(error) });
    }
  });

  app.post("/api/generate-image", async (req, res) => {
    const { prompt, aspectRatio = "1:1", sourceImage } = req.body as {
      prompt?: string;
      aspectRatio?: string;
      sourceImage?: AttachmentPayload | null;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "مفتاح Gemini API غير متوفر في إعدادات الخادم (GEMINI_API_KEY).",
      });
      return;
    }

    if (!prompt || !prompt.trim()) {
      res.status(400).json({ error: "يرجى كتابة وصف الصورة المطلوبة." });
      return;
    }

    try {
      const parts: Part[] = [];
      if (sourceImage?.data && sourceImage?.mimeType) {
        parts.push({
          inlineData: {
            data: sourceImage.data,
            mimeType: sourceImage.mimeType,
          },
        });
      }
      parts.push({ text: prompt.trim() });

      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite-image",
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio,
          },
        },
      });

      let imageUrl: string | null = null;
      let textOutput = "";

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.thought) continue;
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType ?? "image/png";
          imageUrl = `data:${mime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          textOutput += part.text;
        }
      }

      if (!imageUrl) {
        res.status(502).json({
          error:
            textOutput ||
            "لم يقم النموذج بإرجاع صورة. جرّب وصفاً أوضح أو تحقق من إعدادات المفتاح.",
        });
        return;
      }

      res.json({ imageUrl, caption: textOutput.trim() });
    } catch (error) {
      const rawMsg =
        error instanceof Error ? error.message : "تعذر توليد الصورة.";
      const isPaidKeyIssue =
        /403|429|PERMISSION_DENIED|RESOURCE_EXHAUSTED|billing|quota/i.test(
          rawMsg
        );
      res.status(isPaidKeyIssue ? 403 : 500).json({
        error: isPaidKeyIssue
          ? "يتطلب نموذج توليد الصور مفتاح Gemini API مدفوعاً (مربوطاً بالفوترة). يمكنك تحديد المفتاح من لوحة Settings > Secrets."
          : rawMsg,
        requiresPaidKey: isPaidKeyIssue,
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Freya server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Freya server:", err);
  process.exit(1);
});
