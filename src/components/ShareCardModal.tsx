import React, { useEffect, useRef, useState } from "react";
import { Download, Share2, X } from "lucide-react";

interface ShareCardModalProps {
  content: string | null;
  question?: string;
  onClose: () => void;
}

type CardTheme = "sky" | "night" | "emerald";

const THEME_PALETTES: Record<
  CardTheme,
  {
    label: string;
    bgTop: string;
    bgBottom: string;
    cardBg: string;
    titleColor: string;
    textColor: string;
    accentColor: string;
  }
> = {
  sky: {
    label: "سمائي",
    bgTop: "#0284c7",
    bgBottom: "#38bdf8",
    cardBg: "rgba(255,255,255,0.96)",
    titleColor: "#0369a1",
    textColor: "#0f172a",
    accentColor: "#0ea5e9",
  },
  night: {
    label: "ليلي",
    bgTop: "#040d1c",
    bgBottom: "#0c2a4d",
    cardBg: "rgba(15,23,42,0.92)",
    titleColor: "#38bdf8",
    textColor: "#f1f5f9",
    accentColor: "#7dd3fc",
  },
  emerald: {
    label: "زمردي",
    bgTop: "#047857",
    bgBottom: "#10b981",
    cardBg: "rgba(255,255,255,0.96)",
    titleColor: "#047857",
    textColor: "#0f172a",
    accentColor: "#10b981",
  },
};

function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[#*_`>]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = "";
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = w;
        if (lines.length >= maxLines) return lines;
      } else {
        current = candidate;
      }
    }
    if (current) {
      lines.push(current);
      if (lines.length >= maxLines) return lines;
    }
  }
  return lines;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  content,
  question,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [theme, setTheme] = useState<CardTheme>("sky");
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    if (!content) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palette = THEME_PALETTES[theme];
    const W = 1080;
    const H = 1080;
    canvas.width = W;
    canvas.height = H;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, palette.bgTop);
    grad.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W - 90, 100, 180, 0, Math.PI * 2);
    ctx.stroke();

    const pad = 72;
    const cardX = pad;
    const cardY = pad;
    const cardW = W - pad * 2;
    const cardH = H - pad * 2;
    const radius = 36;

    ctx.fillStyle = palette.cardBg;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, radius);
    ctx.fill();

    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.font = "800 44px Outfit, sans-serif";
    ctx.fillStyle = palette.titleColor;
    ctx.fillText("freya", cardX + 54, cardY + 88);

    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.font = "700 26px Cairo, sans-serif";
    ctx.fillStyle = palette.accentColor;
    ctx.fillText("إجابة مميزة من فريا", cardX + cardW - 54, cardY + 84);

    ctx.strokeStyle = "rgba(14,165,233,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 54, cardY + 118);
    ctx.lineTo(cardX + cardW - 54, cardY + 118);
    ctx.stroke();

    let cursorY = cardY + 172;
    if (question && question.trim()) {
      ctx.font = "700 28px Cairo, sans-serif";
      ctx.fillStyle = palette.titleColor;
      const qLines = wrapLines(ctx, `س: ${question.trim()}`, cardW - 110, 2);
      for (const ql of qLines) {
        ctx.fillText(ql, cardX + cardW - 54, cursorY);
        cursorY += 44;
      }
      cursorY += 16;
    }

    ctx.font = "600 28px Cairo, sans-serif";
    ctx.fillStyle = palette.textColor;
    const bodyText = stripMarkdown(content).slice(0, 720);
    const bodyLines = wrapLines(ctx, bodyText, cardW - 110, 13);
    for (const line of bodyLines) {
      ctx.fillText(line, cardX + cardW - 54, cursorY);
      cursorY += 48;
    }

    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.font = "700 22px Outfit, sans-serif";
    ctx.fillStyle = palette.accentColor;
    ctx.fillText("freya AI · made by Hayder Azhr", W / 2, cardY + cardH - 42);

    setDataUrl(canvas.toDataURL("image/png"));
  }, [content, question, theme]);

  if (!content) return null;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `freya-card-${Date.now()}.png`;
    a.click();
  };

  const handleNativeShare = async () => {
    if (!canvasRef.current || !navigator.share) return;
    canvasRef.current.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], "freya-answer.png", { type: "image/png" });
      try {
        await navigator.share({
          title: "إجابة من فريا",
          files: [file],
        });
      } catch {
        // User cancelled share
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-sky-100 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            بطاقة مشاركة الإجابة
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-center gap-2">
            {(Object.keys(THEME_PALETTES) as CardTheme[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setTheme(key)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  theme === key
                    ? "bg-sky-600 border-sky-600 text-white"
                    : "bg-sky-50 dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {THEME_PALETTES[key].label}
              </button>
            ))}
          </div>

          <canvas ref={canvasRef} className="hidden" />
          {dataUrl && (
            <div className="rounded-xl overflow-hidden border border-sky-200 dark:border-slate-700 bg-sky-50 dark:bg-slate-950">
              <img
                src={dataUrl}
                alt="بطاقة إجابة فريا"
                className="w-full h-auto object-contain max-h-[380px]"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            {typeof navigator !== "undefined" && "share" in navigator && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="px-4 py-2 rounded-xl border border-sky-200 dark:border-slate-700 text-xs font-bold text-sky-800 dark:text-sky-200 hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>مشاركة</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل البطاقة (PNG)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
