import React, { useRef, useState } from "react";
import { Download, Image as ImageIcon, Loader2, Sparkles, Upload, X } from "lucide-react";

const IMAGE_PRESETS = [
  "رسم تعليمي واضح ومرتب للخلية النباتية مع التسميات",
  "منظر جوي حديث لنهر دجلة وبغداد عند الغروب بألوان سمائية دافئة",
  "إنفوجرافيك مبسط لدورة الماء في الطبيعة بأسلوب مدرسي جميل",
  "تصميم شعار عصري هادئ باللون الأزرق السمائي والأبيض",
];

const ASPECT_RATIOS = [
  { value: "1:1", label: "مربع 1:1" },
  { value: "16:9", label: "عرضي 16:9" },
  { value: "9:16", label: "طولي 9:16" },
  { value: "4:3", label: "أفقي 4:3" },
  { value: "3:4", label: "عمودي 3:4" },
];

export const ImageStudioPanel: React.FC = () => {
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [sourceImage, setSourceImage] = useState<{
    name: string;
    mimeType: string;
    data: string;
    previewUrl: string;
  } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generatedImage, setGeneratedImage] = useState<{
    imageUrl: string;
    caption?: string;
    prompt: string;
  } | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleUploadSource = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("حجم الصورة المرفقة يجب أن يكون أقل من 5 ميغابايت.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : "";
      if (base64) {
        setSourceImage({
          name: file.name,
          mimeType: file.type || "image/png",
          data: base64,
          previewUrl: result,
        });
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleGenerate = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || isGenerating) return;
    if (overridePrompt) setPrompt(overridePrompt);

    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const response = await fetch("/api/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: text,
          aspectRatio,
          sourceImage: sourceImage
            ? { data: sourceImage.data, mimeType: sourceImage.mimeType }
            : null,
        }),
      });

      const data = (await response.json()) as {
        imageUrl?: string;
        caption?: string;
        error?: string;
      };

      if (!response.ok || !data.imageUrl) {
        throw new Error(data.error || "تعذر إنشاء الصورة المطلوبة.");
      }

      setGeneratedImage({
        imageUrl: data.imageUrl,
        caption: data.caption,
        prompt: text,
      });
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : "حدث خطأ أثناء تحويل النص إلى صورة."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-4 space-y-6">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-600 text-white shadow-md mb-3">
          <ImageIcon className="w-6 h-6" />
        </div>
        <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          استوديو فريا لتحويل النص إلى صور
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          اكتب وصفاً للصورة التعليمية أو الفنية التي تريدها، أو أرفق صورة لتعديلها بالذكاء الاصطناعي.
        </p>
      </div>

      {/* Form Box */}
      <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-5 shadow-sm space-y-4">
        <div>
          <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
            وصف الصورة المطلوبة
          </label>
          <textarea
            dir="auto"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="مثال: رسم تعليمي واضح لدورة حياة الفراشة بألوان هادئة... (أو بأي لغة)"
            className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400 resize-none"
          />
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-2">
          {IMAGE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleGenerate(preset)}
              className="text-xs px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-800 dark:text-sky-300 border border-sky-100 dark:border-slate-700 transition-colors cursor-pointer text-start"
            >
              {preset}
            </button>
          ))}
        </div>

        {/* Aspect Ratio & Optional Source Image */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-sky-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {ASPECT_RATIOS.map((ar) => (
              <button
                key={ar.value}
                type="button"
                onClick={() => setAspectRatio(ar.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  aspectRatio === ar.value
                    ? "bg-sky-600 text-white"
                    : "bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-sky-100 dark:hover:bg-slate-700"
                }`}
              >
                {ar.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleUploadSource}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-xs font-semibold text-sky-800 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>تعديل صورة موجودة</span>
            </button>

            <button
              type="button"
              onClick={() => handleGenerate()}
              disabled={isGenerating || !prompt.trim()}
              className="px-5 py-2 rounded-xl bg-gradient-to-l from-sky-600 to-sky-500 hover:from-sky-700 hover:to-sky-600 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{isGenerating ? "جاري إنشاء الصورة..." : "إنشاء الصورة"}</span>
            </button>
          </div>
        </div>

        {sourceImage && (
          <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-sky-50 dark:bg-slate-800 border border-sky-200 dark:border-slate-700">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={sourceImage.previewUrl}
                alt="صورة مرجعية"
                className="w-10 h-10 rounded-lg object-cover shrink-0"
              />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                سيتم التعديل على: {sourceImage.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSourceImage(null)}
              className="p-1 text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium leading-relaxed">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Generated Result */}
      {generatedImage && (
        <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
              {generatedImage.prompt}
            </p>
            <a
              href={generatedImage.imageUrl}
              download={`freya-${Date.now()}.png`}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل الصورة</span>
            </a>
          </div>
          <div className="overflow-hidden rounded-xl border border-sky-100 dark:border-slate-800 bg-sky-50/40 dark:bg-slate-950 flex items-center justify-center">
            <img
              src={generatedImage.imageUrl}
              alt={generatedImage.prompt}
              referrerPolicy="no-referrer"
              className="max-h-[480px] w-auto object-contain"
            />
          </div>
          {generatedImage.caption && (
            <p dir="auto" className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {generatedImage.caption}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
