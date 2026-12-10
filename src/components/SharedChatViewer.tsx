import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { getSharedChatSnapshot } from "../lib/firestoreService";
import { CATEGORY_META } from "../data/suggestions";
import type { SharedChatSnapshot } from "../types";

interface SharedChatViewerProps {
  shareId: string;
  onExitShare: () => void;
}

export const SharedChatViewer: React.FC<SharedChatViewerProps> = ({
  shareId,
  onExitShare,
}) => {
  const [snapshot, setSnapshot] = useState<SharedChatSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    getSharedChatSnapshot(shareId)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setErrorMsg("تعذر العثور على هذه المحادثة المشتركة أو قد تكون غير متاحة.");
        } else {
          setSnapshot(res);
        }
      })
      .catch(() => {
        if (active) setErrorMsg("حدث خطأ أثناء تحميل المحادثة المشتركة.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareId]);

  return (
    <div className="min-h-screen freya-workspace-bg flex flex-col">
      <header className="h-16 bg-white/95 dark:bg-slate-900/95 border-b border-sky-100 dark:border-slate-800 px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="font-brand text-2xl font-extrabold text-sky-600 dark:text-sky-400">
            freya
          </span>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            محادثة مشتركة
          </span>
        </div>
        <button
          type="button"
          onClick={onExitShare}
          className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <span>دخول إلى فريا</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 md:px-8 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-20 gap-2 text-sm text-sky-700 dark:text-sky-300 font-semibold">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>جاري تحميل المحادثة المشتركة...</span>
          </div>
        ) : errorMsg || !snapshot ? (
          <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-2xl p-6 text-center space-y-4">
            <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
              {errorMsg || "المحادثة غير متوفرة."}
            </p>
            <button
              type="button"
              onClick={onExitShare}
              className="px-5 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"
            >
              العودة للصفحة الرئيسية
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-600 dark:text-sky-400 mb-1">
                <Sparkles className="w-4 h-4" />
                <span>{CATEGORY_META[snapshot.category]?.label || "محادثة فريا"}</span>
              </div>
              <h1
                dir="auto"
                className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-slate-100"
              >
                {snapshot.title}
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                بواسطة: {snapshot.authorName} · نسخة للقراءة فقط
              </p>
            </div>

            <div className="space-y-4">
              {snapshot.messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex ${
                    msg.role === "user" ? "justify-start" : "justify-end"
                  }`}
                >
                  <div
                    className={`max-w-[92%] md:max-w-[85%] rounded-2xl px-5 py-4 ${
                      msg.role === "user"
                        ? "bg-gradient-to-l from-sky-600 to-sky-500 text-white shadow-sm"
                        : "bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-sm"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </p>
                    ) : (
                      <div dir="auto" className="freya-markdown text-sm">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
