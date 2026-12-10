import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
  X,
} from "lucide-react";
import type { ResponseStyleMode, SiteConfig } from "../types";

interface AdminGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminToken: string | null;
  siteConfig: SiteConfig;
  onAuthSuccess: (token: string, config: SiteConfig) => void;
  onConfigUpdated: (config: SiteConfig) => void;
  onLockAdmin: () => void;
}

const STYLE_OPTIONS: { id: ResponseStyleMode; label: string; desc: string }[] = [
  {
    id: "balanced",
    label: "متوازن واحترافي",
    desc: "إجابات منظمة بعناوين ونقاط واضحة.",
  },
  {
    id: "fast",
    label: "سريع ومباشر",
    desc: "خلاصة سريعة بدون مقدمات طويلة.",
  },
  {
    id: "analytical",
    label: "تحليلي ومعمّق",
    desc: "شرح تفصيلي ومقارنات دقيقة.",
  },
  {
    id: "creative",
    label: "إبداعي وملهم",
    desc: "أسلوب مبتكر وأفكار جديدة.",
  },
];

export const AdminGateModal: React.FC<AdminGateModalProps> = ({
  isOpen,
  onClose,
  adminToken,
  siteConfig,
  onAuthSuccess,
  onConfigUpdated,
  onLockAdmin,
}) => {
  const [password, setPassword] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [siteTitle, setSiteTitle] = useState(siteConfig.siteTitle);
  const [defaultResponseStyle, setDefaultResponseStyle] =
    useState<ResponseStyleMode>(siteConfig.defaultResponseStyle);
  const [defaultIdentityPrompt, setDefaultIdentityPrompt] = useState(
    siteConfig.defaultIdentityPrompt
  );

  const [envStatus, setEnvStatus] = useState<{
    geminiConfigured: boolean;
    customAdminPasswordSet: boolean;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    setSiteTitle(siteConfig.siteTitle);
    setDefaultResponseStyle(siteConfig.defaultResponseStyle);
    setDefaultIdentityPrompt(siteConfig.defaultIdentityPrompt);
  }, [siteConfig]);

  useEffect(() => {
    if (!isOpen || !adminToken) return;
    fetch("/api/admin/status", {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.envStatus) {
          setEnvStatus(data.envStatus);
        }
      })
      .catch(() => {
        // Ignore transient status fetch failure
      });
  }, [isOpen, adminToken]);

  if (!isOpen) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || isVerifying) return;

    setIsVerifying(true);
    setAuthError(null);

    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        config?: SiteConfig;
        envStatus?: {
          geminiConfigured: boolean;
          customAdminPasswordSet: boolean;
        };
        error?: string;
      };

      if (!res.ok || !data.token || !data.config) {
        throw new Error(data.error || "كلمة المرور غير صحيحة.");
      }

      setPassword("");
      if (data.envStatus) setEnvStatus(data.envStatus);
      onAuthSuccess(data.token, data.config);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "تعذر التحقق من كلمة مرور الإدارة."
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || isSaving) return;

    setIsSaving(true);
    setSaveMessage(null);
    setAuthError(null);

    try {
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          siteTitle,
          defaultResponseStyle,
          defaultIdentityPrompt,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        config?: SiteConfig;
        error?: string;
      };

      if (!res.ok || !data.config) {
        if (res.status === 401) {
          onLockAdmin();
        }
        throw new Error(data.error || "تعذر حفظ إعدادات الإدارة.");
      }

      onConfigUpdated(data.config);
      setSaveMessage("تم حفظ الهوية والإعدادات الافتراضية على الخادم بنجاح.");
      setTimeout(() => setSaveMessage(null), 2600);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "حدث خطأ أثناء الحفظ.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-sky-100 dark:border-slate-800 flex items-center justify-between gap-3 bg-sky-50/70 dark:bg-slate-950/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                بوابة الإدارة (Admin Gate)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                تخصيص الهوية الافتراضية وأسلوب الإجابة وحالة الخادم
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-sky-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!adminToken ? (
          <form onSubmit={handleVerify} className="p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 bg-sky-50/70 dark:bg-slate-800/70 border border-sky-100 dark:border-slate-700 rounded-xl p-3">
              <KeyRound className="w-4 h-4 text-sky-600 shrink-0" />
              <span>
                يتم التحقق من كلمة مرور الإدارة على الخادم عبر جلسة مؤقتة مشفّرة داخل الذاكرة.
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                كلمة مرور بوابة الإدارة
              </label>
              <input
                type="password"
                dir="ltr"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="أدخل كلمة المرور..."
                className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>

            {authError && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {authError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-sky-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isVerifying || !password}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                {isVerifying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>فتح بوابة الإدارة</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSaveConfig} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
            {envStatus && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Gemini API:{" "}
                    {envStatus.geminiConfigured ? "مربوط بالخادم" : "غير مضبوط"}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 flex items-center gap-2 text-sky-800 dark:text-sky-200 font-semibold">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    كلمة المرور:{" "}
                    {envStatus.customAdminPasswordSet ? "مخصّصة (Secrets)" : "افتراضية"}
                  </span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                اسم المنصة الافتراضي
              </label>
              <input
                dir="auto"
                type="text"
                maxLength={40}
                value={siteTitle}
                onChange={(e) => setSiteTitle(e.target.value)}
                className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                أسلوب الإجابة الافتراضي للموقع
              </label>
              <div className="grid grid-cols-2 gap-2">
                {STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDefaultResponseStyle(opt.id)}
                    className={`text-start p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      defaultResponseStyle === opt.id
                        ? "bg-sky-50 dark:bg-sky-950/60 border-sky-500 text-sky-900 dark:text-sky-100"
                        : "bg-white dark:bg-slate-800 border-sky-100 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.label}</p>
                    <p className="text-[11px] opacity-80 mt-0.5">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                توجيهات الهوية المخصّصة (System Instructions)
              </label>
              <textarea
                dir="auto"
                rows={4}
                maxLength={1200}
                value={defaultIdentityPrompt}
                onChange={(e) => setDefaultIdentityPrompt(e.target.value)}
                placeholder="مثال: ركّز على مخاطبة طلبة الجامعات العراقية بأسلوب رسمي مع إضافة أمثلة تطبيقية..."
                className="w-full rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 p-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400 resize-none leading-relaxed"
              />
            </div>

            {authError && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {authError}
              </p>
            )}
            {saveMessage && (
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {saveMessage}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-sky-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onLockAdmin}
                className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>قفل الإدارة</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-sky-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  إغلاق
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>حفظ الإعدادات</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
