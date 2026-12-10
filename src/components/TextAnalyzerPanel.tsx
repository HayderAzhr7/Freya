import React, { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  FileSearch,
  FileText,
  Loader2,
  Paperclip,
  Sparkles,
  X,
} from "lucide-react";

interface TextAnalyzerPanelProps {
  onSaveResult: (title: string, content: string) => Promise<void>;
}

type AnalysisMode =
  | "summary"
  | "extract"
  | "legal"
  | "arabic_grammar"
  | "quiz"
  | "custom";

const ANALYSIS_MODES: { id: AnalysisMode; label: string }[] = [
  { id: "summary", label: "تلخيص شامل" },
  { id: "extract", label: "استخراج البيانات" },
  { id: "legal", label: "تحليل قانوني وإداري" },
  { id: "arabic_grammar", label: "إعراب وتحليل لغوي" },
  { id: "quiz", label: "تحويل إلى اختبار" },
  { id: "custom", label: "طلب مخصص" },
];

export const TextAnalyzerPanel: React.FC<TextAnalyzerPanelProps> = ({
  onSaveResult,
}) => {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<AnalysisMode>("summary");
  const [customQuestion, setCustomQuestion] = useState("");
  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType: string;
    data: string;
  } | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg("حجم الملف يتجاوز 6 ميغابايت.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
      if (base64) {
        setAttachment({
          name: file.name,
          mimeType: file.type || "text/plain",
          data: base64,
        });
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleAnalyze = async () => {
    if ((!text.trim() && !attachment) || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorMsg(null);
    setSaved(false);

    try {
      const response = await fetch("/api/analyze-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          mode,
          customQuestion,
          attachment,
        }),
      });

      const data = (await response.json()) as {
        analysis?: string;
        error?: string;
      };

      if (!response.ok || !data.analysis) {
        throw new Error(data.error || "تعذر تحليل النص.");
      }

      setResult(data.analysis);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "حدث خطأ أثناء تحليل النص."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSave = async () => {
    if (!result || saved) return;
    const label =
      ANALYSIS_MODES.find((m) => m.id === mode)?.label || "تحليل نص";
    await onSaveResult(`${label} — فريا`, result);
    setSaved(true);
  };

  return (
    <div className="max-w-3xl mx-auto py-4 space-y-6">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-600 text-white shadow-md mb-3">
          <FileSearch className="w-6 h-6" />
        </div>
        <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          محلل النصوص والوثائق الذكي
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          ألصق أي نص أو مقالة أو عقد أو قصيدة أو أرفق ملفاً (.txt، .pdf، صورة) لتحليله وتلخيصه واستخراج بياناته بدقة.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-5 shadow-sm space-y-4">
        {/* Mode Selector */}
        <div className="flex flex-wrap gap-1.5">
          {ANALYSIS_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                mode === m.id
                  ? "bg-sky-600 text-white shadow-sm"
                  : "bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-sky-100 dark:hover:bg-slate-700"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === "custom" && (
          <input
            dir="auto"
            type="text"
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            placeholder="اكتب ماذا تريد أن تستخرج أو تحلل من النص بأي لغة..."
            className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        )}

        <textarea
          dir="auto"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="ألصق النص هنا بأي لغة (عقد، كتاب رسمي، نص مدرسي، مقالة، إلخ)..."
          className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 p-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400 leading-relaxed"
        />

        {attachment && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-xs font-semibold text-sky-900 dark:text-sky-200">
            <FileText className="w-3.5 h-3.5" />
            <span className="truncate max-w-[220px]">{attachment.name}</span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              className="text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-sky-100 dark:border-slate-800">
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.csv,application/pdf,image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-xs font-semibold text-sky-800 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span>إرفاق ملف نصي أو PDF أو صورة</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isAnalyzing || (!text.trim() && !attachment)}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-l from-sky-600 to-sky-500 hover:from-sky-700 hover:to-sky-600 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
          >
            {isAnalyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{isAnalyzing ? "جاري التحليل..." : "تحليل النص الآن"}</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
            {errorMsg}
          </div>
        )}
      </div>

      {result && (
        <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-sky-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-sky-800 dark:text-sky-300">
              نتيجة التحليل
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "تم النسخ" : "نسخ"}</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saved}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 cursor-pointer disabled:text-sky-600"
              >
                {saved ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" />
                )}
                <span>{saved ? "تم الحفظ في دليلي" : "حفظ في دليلي"}</span>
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
