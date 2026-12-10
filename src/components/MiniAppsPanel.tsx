import React, { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  Copy,
  GraduationCap,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MessageSquare,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { GuideCategory } from "../types";

interface MiniAppsPanelProps {
  onSaveGuide: (title: string, content: string, cat: GuideCategory) => Promise<void>;
  onOpenInChat: (prompt: string, cat: GuideCategory) => void;
}

type MiniAppTab = "ideas" | "vision" | "study";

export const MiniAppsPanel: React.FC<MiniAppsPanelProps> = ({
  onSaveGuide,
  onOpenInChat,
}) => {
  const [tab, setTab] = useState<MiniAppTab>("ideas");

  const [ideaTopic, setIdeaTopic] = useState("");
  const [ideaAudience, setIdeaAudience] = useState("مشاريع وطلاب العراق");

  const [visionPrompt, setVisionPrompt] = useState(
    "اشرحي محتوى هذه الصورة بالتفصيل، واستخرجي أي نصوص أو معادلات أو مستمسكات ظاهرة فيها."
  );
  const [visionImage, setVisionImage] = useState<{
    name: string;
    mimeType: string;
    data: string;
    previewUrl: string;
  } | null>(null);
  const visionFileRef = useRef<HTMLInputElement | null>(null);

  const [studyStage, setStudyStage] = useState("السادس الإعدادي (عربي / متميزين)");
  const [studySubject, setStudySubject] = useState("");
  const [studyGoal, setStudyGoal] = useState<"explain" | "quiz" | "summary" | "plan">(
    "explain"
  );

  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [resultTitle, setResultTitle] = useState("نتيجة الأداة الذكية");
  const [resultCategory, setResultCategory] = useState<GuideCategory>("general");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const runAnalyzerRequest = async (
    payload: {
      text: string;
      mode?: "summary" | "extract" | "legal" | "arabic_grammar" | "quiz" | "custom";
      customQuestion?: string;
      attachment?: { name: string; mimeType: string; data: string } | null;
    },
    title: string,
    category: GuideCategory
  ) => {
    setIsLoading(true);
    setErrorMsg(null);
    setResult(null);
    setSaved(false);
    setResultTitle(title);
    setResultCategory(category);

    try {
      const res = await fetch("/api/analyze-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { analysis?: string; error?: string };
      if (!res.ok || !data.analysis) {
        throw new Error(data.error || "تعذر إتمام الطلب حالياً.");
      }
      setResult(data.analysis);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "حدث خطأ غير متوقع.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateIdeas = () => {
    if (!ideaTopic.trim() || isLoading) return;
    const prompt = `بصفتك خبير أفكار ومشاريع إبداعية، اقترح 8 أفكار مبتكرة وعملية حول: "${ideaTopic.trim()}"، موجهة إلى: "${ideaAudience.trim()}".
لكل فكرة اذكر: العنوان الجذاب، الفكرة الأساسية، خطوة التنفيذ الأولى، وميزة التميّز.`;
    runAnalyzerRequest(
      {
        text: prompt,
        mode: "custom",
        customQuestion: "ولّد أفكاراً إبداعية مرتبة بنقاط وعناوين واضحة.",
      },
      `أفكار: ${ideaTopic.trim().slice(0, 60)}`,
      "general"
    );
  };

  const handleVisionUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg("حجم الصورة يجب أن يكون أقل من 6 ميغابايت.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === "string" ? reader.result : "";
      const base64 = url.includes(",") ? url.split(",")[1] : "";
      if (base64) {
        setVisionImage({
          name: file.name,
          mimeType: file.type || "image/png",
          data: base64,
          previewUrl: url,
        });
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleAnalyzeImage = () => {
    if (!visionImage || isLoading) return;
    runAnalyzerRequest(
      {
        text: visionPrompt.trim() || "حلّل هذه الصورة واستخرج محتواها.",
        mode: "custom",
        customQuestion: visionPrompt.trim(),
        attachment: {
          name: visionImage.name,
          mimeType: visionImage.mimeType,
          data: visionImage.data,
        },
      },
      `تحليل صورة: ${visionImage.name}`,
      "analysis"
    );
  };

  const handleStudyRun = () => {
    if (!studySubject.trim() || isLoading) return;
    const goalMap = {
      explain: "اشرح هذا الموضوع خطوة بخطوة مع أمثلة وزارية/جامعية واضحة",
      quiz: "أنشئ اختباراً تدريبياً من 6 أسئلة متنوعة مع الحل النموذجي والشرح",
      summary: "لخّص هذا الموضوع في خريطة ذهنية ونقاط مركزة للمراجعة السريعة",
      plan: "ضع جدول دراسة أسبوعي عملي لهذا الموضوع مع نصائح التركيز",
    };
    const prompt = `المرحلة / الكلية: ${studyStage}\nالمادة أو الموضوع: ${studySubject.trim()}\nالمطلوب: ${goalMap[studyGoal]}`;
    runAnalyzerRequest(
      {
        text: prompt,
        mode: studyGoal === "quiz" ? "quiz" : "custom",
        customQuestion: goalMap[studyGoal],
      },
      `مساعد الدراسة: ${studySubject.trim().slice(0, 50)}`,
      "curriculum"
    );
  };

  return (
    <div className="max-w-3xl mx-auto py-4 space-y-6">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-600 text-white shadow-md mb-3">
          <Sparkles className="w-6 h-6" />
        </div>
        <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          أدوات فريا المصغرة (Mini-Apps)
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          واجهات متخصصة لتوليد الأفكار، تحليل الصور، ومساعدة الدراسة العراقية بسرعة ودقة.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 p-1.5 bg-sky-50 dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl">
        <button
          type="button"
          onClick={() => setTab("ideas")}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            tab === "ideas"
              ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400"
          }`}
        >
          <Lightbulb className="w-4 h-4" />
          <span>مولّد الأفكار</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("vision")}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            tab === "vision"
              ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400"
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>محلل الصور</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("study")}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            tab === "study"
              ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400"
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>مساعد الدراسة</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-5 shadow-sm space-y-4">
        {tab === "ideas" && (
          <>
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                مجال أو موضوع الأفكار
              </label>
              <input
                dir="auto"
                type="text"
                value={ideaTopic}
                onChange={(e) => setIdeaTopic(e.target.value)}
                placeholder="مثال: مشروع تخرج هندسي، محتوى قناة تعليمية، مشروع صغير في بغداد..."
                className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                الفئة المستهدفة
              </label>
              <input
                dir="auto"
                type="text"
                value={ideaAudience}
                onChange={(e) => setIdeaAudience(e.target.value)}
                className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleGenerateIdeas}
                disabled={isLoading || !ideaTopic.trim()}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Lightbulb className="w-4 h-4" />
                )}
                <span>{isLoading ? "جاري توليد الأفكار..." : "توليد 8 أفكار ذكية"}</span>
              </button>
            </div>
          </>
        )}

        {tab === "vision" && (
          <>
            <input
              ref={visionFileRef}
              type="file"
              accept="image/*"
              onChange={handleVisionUpload}
              className="hidden"
            />
            {!visionImage ? (
              <button
                type="button"
                onClick={() => visionFileRef.current?.click()}
                className="w-full border-2 border-dashed border-sky-300 dark:border-slate-700 hover:border-sky-500 rounded-2xl p-8 flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-slate-300 hover:bg-sky-50/60 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
              >
                <Upload className="w-7 h-7 text-sky-600 dark:text-sky-400" />
                <span className="text-sm font-bold">ارفع صورة للتحليل أو قراءة النص</span>
                <span className="text-xs text-slate-400">
                  ورقة امتحان، كتاب، مستمسك، معادلة رياضية، أو تصميم (حتى 6MB)
                </span>
              </button>
            ) : (
              <div className="relative rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-slate-950 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={visionImage.previewUrl}
                    alt={visionImage.name}
                    className="w-16 h-16 rounded-lg object-cover border border-sky-200 dark:border-slate-700 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                      {visionImage.name}
                    </p>
                    <button
                      type="button"
                      onClick={() => visionFileRef.current?.click()}
                      className="mt-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      تغيير الصورة
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setVisionImage(null)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                ماذا تريد من فريا أن تحلّل في الصورة؟
              </label>
              <textarea
                dir="auto"
                rows={2}
                value={visionPrompt}
                onChange={(e) => setVisionPrompt(e.target.value)}
                className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400 resize-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAnalyzeImage}
                disabled={isLoading || !visionImage}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
                <span>{isLoading ? "جاري فحص الصورة..." : "تحليل الصورة الآن"}</span>
              </button>
            </div>
          </>
        )}

        {tab === "study" && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                  المرحلة / الكلية
                </label>
                <input
                  dir="auto"
                  type="text"
                  value={studyStage}
                  onChange={(e) => setStudyStage(e.target.value)}
                  className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                  المادة أو الفصل
                </label>
                <input
                  dir="auto"
                  type="text"
                  value={studySubject}
                  onChange={(e) => setStudySubject(e.target.value)}
                  placeholder="مثال: الوراثة، الدوائر الكهربائية، قواعد السادس..."
                  className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "explain", label: "شرح مبسّط" },
                  { id: "quiz", label: "اختبار مع الحل" },
                  { id: "summary", label: "ملخص ومراجعة" },
                  { id: "plan", label: "خطة دراسة" },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setStudyGoal(g.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                    studyGoal === g.id
                      ? "bg-sky-600 text-white"
                      : "bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={!studySubject.trim()}
                onClick={() =>
                  onOpenInChat(
                    `ابحثي لي عن أفضل الأساتذة وروابط ملازم PDF لمادة "${studySubject.trim()}" للمرحلة: ${studyStage}`,
                    "curriculum"
                  )
                }
                className="px-3.5 py-2 rounded-xl border border-sky-200 dark:border-slate-700 text-xs font-semibold text-sky-800 dark:text-sky-200 hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>بحث عن ملازم وأساتذة في المحادثة</span>
              </button>

              <button
                type="button"
                onClick={handleStudyRun}
                disabled={isLoading || !studySubject.trim()}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <BookOpen className="w-4 h-4" />
                )}
                <span>{isLoading ? "جاري الإعداد..." : "بدء المساعدة الدراسية"}</span>
              </button>
            </div>
          </>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
            {errorMsg}
          </div>
        )}
      </div>

      {result && (
        <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-sky-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-sky-800 dark:text-sky-300 truncate">
              {resultTitle}
            </h3>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(result);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "تم النسخ" : "نسخ"}</span>
              </button>
              <button
                type="button"
                disabled={saved}
                onClick={async () => {
                  await onSaveGuide(resultTitle, result, resultCategory);
                  setSaved(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 cursor-pointer disabled:text-sky-600"
              >
                {saved ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" />
                )}
                <span>{saved ? "تم الحفظ" : "حفظ في دليلي"}</span>
              </button>
            </div>
          </div>

          <div dir="auto" className="freya-markdown text-sm md:text-[15px]">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result}</ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
};
