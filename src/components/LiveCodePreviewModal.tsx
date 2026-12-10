import React, { useEffect, useMemo, useState } from "react";
import { Code2, Eye, Monitor, Smartphone, X } from "lucide-react";

interface LiveCodePreviewModalProps {
  code: string | null;
  language?: string;
  onClose: () => void;
}

function buildPreviewDocument(rawCode: string, language: string): string {
  const lower = language.toLowerCase();
  const trimmed = rawCode.trim();

  if (lower === "css") {
    return `<!doctype html><html><head><meta charset="utf-8"><style>${trimmed}</style></head><body><div class="preview-box"><h2>CSS Live Preview</h2><p>معاينة تنسيقات CSS المولّدة.</p><button>زر تجريبي</button></div></body></html>`;
  }

  if (lower === "js" || lower === "javascript") {
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:16px;background:#f8fcff;color:#0f172a}#out{white-space:pre-wrap;background:#fff;border:1px solid #bae6fd;padding:12px;border-radius:8px;margin-top:8px}</style></head><body><strong>JavaScript Output:</strong><pre id="out"></pre><script>const out=document.getElementById('out');console.log=(...a)=>{out.textContent+=a.map(x=>typeof x==='object'?JSON.stringify(x,null,2):String(x)).join(' ')+'\\n';};try{${trimmed}}catch(e){out.textContent='Error: '+e.message;}</script></body></html>`;
  }

  if (/<!doctype|<html/i.test(trimmed)) {
    return trimmed;
  }

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body>${trimmed}</body></html>`;
}

export const LiveCodePreviewModal: React.FC<LiveCodePreviewModalProps> = ({
  code,
  language = "html",
  onClose,
}) => {
  const [editableCode, setEditableCode] = useState(code ?? "");
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [viewMode, setViewMode] = useState<"preview" | "code">("preview");

  useEffect(() => {
    setEditableCode(code ?? "");
    setViewMode("preview");
  }, [code]);

  const srcDoc = useMemo(
    () => buildPreviewDocument(editableCode, language),
    [editableCode, language]
  );

  if (code === null) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 md:p-6">
      <div className="w-full max-w-5xl h-[86vh] rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-sky-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-sky-50/70 dark:bg-slate-950/70">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              معاينة الكود الحية ({language.toUpperCase()})
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode("preview")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                viewMode === "preview"
                  ? "bg-sky-600 text-white"
                  : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-sky-200 dark:border-slate-700"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>معاينة</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("code")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                viewMode === "code"
                  ? "bg-sky-600 text-white"
                  : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-sky-200 dark:border-slate-700"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>تحرير الكود</span>
            </button>

            {viewMode === "preview" && (
              <div className="hidden sm:flex items-center gap-1 mr-2 border-r border-sky-200 dark:border-slate-700 pr-2">
                <button
                  type="button"
                  onClick={() => setViewport("desktop")}
                  aria-label="عرض سطح المكتب"
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    viewport === "desktop"
                      ? "bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300"
                      : "text-slate-500"
                  }`}
                >
                  <Monitor className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport("mobile")}
                  aria-label="عرض الجوال"
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    viewport === "mobile"
                      ? "bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300"
                      : "text-slate-500"
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المعاينة"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 dark:bg-slate-950 p-3 flex items-center justify-center overflow-hidden">
          {viewMode === "preview" ? (
            <iframe
              title="Freya Sandboxed Code Preview"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              className={`h-full bg-white rounded-xl border border-sky-200 dark:border-slate-700 shadow-sm transition-all ${
                viewport === "mobile" ? "w-[390px] max-w-full" : "w-full"
              }`}
            />
          ) : (
            <textarea
              dir="ltr"
              value={editableCode}
              onChange={(e) => setEditableCode(e.target.value)}
              className="w-full h-full rounded-xl bg-slate-900 text-sky-100 font-mono text-xs p-4 focus:outline-none resize-none"
            />
          )}
        </div>
      </div>
    </div>
  );
};
