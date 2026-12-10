import React, { useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowLeft,
  BookOpen,
  Landmark,
  LogIn,
  Mic,
  Moon,
  Scale,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Sun,
} from "lucide-react";
import type { User } from "firebase/auth";
import { QUESTION_SUGGESTIONS } from "../data/suggestions";
import type { GuideCategory, SiteConfig } from "../types";
import { AnimatedLinesBackground } from "./AnimatedLinesBackground";
import { PWAInstallButton } from "./PWAInstallButton";

interface WelcomeHeroProps {
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  isDark: boolean;
  siteConfig: SiteConfig;
  isAdminUnlocked: boolean;
  onOpenAdmin: () => void;
  onToggleTheme: () => void;
  onGoogleSignIn: () => void;
  onEnterWorkspace: (initialCategory?: GuideCategory) => void;
}

function getDynamicGreeting(): { title: string; subtitle: string } {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) {
    return {
      title: "صباح الخير — فريا مستعدة لمساعدتك",
      subtitle: "ابدأ يومك باستكشاف المعاملات، القوانين، أو مناهجك الدراسية بنقرة واحدة.",
    };
  }
  if (h >= 12 && h < 17) {
    return {
      title: "طاب مساؤك — اسأل فريا عن أي شيء",
      subtitle: "دليلك السريع للمعاملات العراقية والدراسة الجامعية والمدرسية.",
    };
  }
  return {
    title: "مساء الخير — رفيقك الذكي في أي وقت",
    subtitle: "تحليل نصوص، محادثة صوتية، ملازم دراسية، وإجابات موثّقة بالبحث المباشر.",
  };
}

export const WelcomeHero: React.FC<WelcomeHeroProps> = ({
  user,
  authReady,
  authLoading,
  authError,
  isDark,
  siteConfig,
  isAdminUnlocked,
  onOpenAdmin,
  onToggleTheme,
  onGoogleSignIn,
  onEnterWorkspace,
}) => {
  const [chipSeed, setChipSeed] = useState(() =>
    Math.floor(Math.random() * QUESTION_SUGGESTIONS.length)
  );

  const greeting = useMemo(() => getDynamicGreeting(), []);

  const quickChips = useMemo(() => {
    const len = QUESTION_SUGGESTIONS.length;
    if (len === 0) return [];
    const items = [];
    for (let i = 0; i < Math.min(3, len); i++) {
      items.push(QUESTION_SUGGESTIONS[(chipSeed + i) % len]);
    }
    return items;
  }, [chipSeed]);

  const handleAskFreyaClick = () => {
    if (user) {
      onEnterWorkspace("general");
    } else {
      onGoogleSignIn();
    }
  };

  return (
    <div className="min-h-screen freya-sky-gradient flex flex-col justify-between relative overflow-hidden">
      <AnimatedLinesBackground variant="hero" />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute top-10 left-1/2 -translate-x-1/2 w-[460px] h-[460px] rounded-full opacity-25"
          style={{
            background:
              "radial-gradient(circle, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 70%)",
          }}
        />
      </div>

      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8">
        <span className="font-brand text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 drop-shadow-[0_0_12px_rgba(255,255,255,0.85)]">
          {siteConfig.siteTitle || "freya"}
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-white/95">
          <button
            type="button"
            onClick={() => (user ? onEnterWorkspace("government") : onGoogleSignIn())}
            className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            المعاملات الحكومية
          </button>
          <button
            type="button"
            onClick={() => (user ? onEnterWorkspace("laws") : onGoogleSignIn())}
            className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            القوانين والحقوق
          </button>
          <button
            type="button"
            onClick={() => (user ? onEnterWorkspace("curriculum") : onGoogleSignIn())}
            className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            المناهج والجامعات
          </button>
          <button
            type="button"
            onClick={() => (user ? onEnterWorkspace("analysis") : onGoogleSignIn())}
            className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            تحليل النصوص
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="hero" />

          <button
            type="button"
            onClick={onOpenAdmin}
            aria-label="بوابة الإدارة"
            title="بوابة الإدارة"
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              isAdminUnlocked
                ? "bg-emerald-500/80 text-white border-white/50"
                : "bg-white/20 hover:bg-white/30 text-white border-white/30"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الداكن"}
            className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white border border-white/30 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => onEnterWorkspace("general")}
              className="px-4 py-2 rounded-xl bg-white/95 dark:bg-sky-500 text-sky-800 dark:text-white text-xs font-bold shadow-sm hover:bg-white dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              دخول إلى المحادثة
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={authLoading}
              className="px-4 py-2 rounded-xl bg-white/95 dark:bg-sky-500 text-sky-800 dark:text-white text-xs font-bold shadow-sm hover:bg-white dark:hover:bg-sky-400 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              تسجيل الدخول
            </button>
          )}
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 pt-4 pb-8 text-center">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-3xl mx-auto flex flex-col items-center"
        >
          <p className="mb-2 text-xs md:text-sm font-bold text-white/95 tracking-wide drop-shadow-sm">
            {greeting.title}
          </p>

          <h1
            className="font-brand font-extrabold tracking-tight text-white neon-white-title select-none"
            style={{ fontSize: "clamp(3.6rem, 8vw, 6rem)", lineHeight: 1.05 }}
          >
            {siteConfig.siteTitle || "freya"}
          </h1>

          <p
            className="mt-3 font-bold text-white neon-white-subtitle text-balance"
            style={{ fontSize: "clamp(1.3rem, 2.8vw, 2rem)" }}
          >
            مرشدك المواطن العراقي الاول
          </p>

          <p className="mt-3 max-w-xl text-sm md:text-base text-white/95 font-medium leading-relaxed text-balance">
            {greeting.subtitle}
          </p>

          <div className="relative mt-7 flex items-center justify-center">
            <motion.button
              type="button"
              onClick={handleAskFreyaClick}
              disabled={authLoading}
              whileHover={{ scale: 1.03, y: -2 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.15 }}
              className="relative overflow-hidden group px-10 py-4 rounded-2xl bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 border border-white/80 dark:border-sky-400/50 font-extrabold text-lg md:text-xl shadow-[0_12px_32px_rgba(2,132,199,0.28),0_0_20px_rgba(255,255,255,0.85)] dark:shadow-[0_12px_32px_rgba(14,165,233,0.3)] flex items-center gap-3 cursor-pointer disabled:opacity-70 whitespace-nowrap"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-sky-200/55 dark:via-sky-400/20 to-transparent freya-gpu-shimmer"
              />
              <Sparkles className="w-5 h-5 text-sky-500 dark:text-sky-400 transition-transform duration-150 group-hover:rotate-12" />
              <span className="relative z-10">اسأل فريا</span>
              <ArrowLeft className="w-5 h-5 text-sky-600 dark:text-sky-400 transition-transform duration-150 group-hover:-translate-x-1" />
            </motion.button>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 max-w-2xl">
            {quickChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() =>
                  user ? onEnterWorkspace(chip.category) : onGoogleSignIn()
                }
                className="px-3.5 py-2 rounded-xl bg-white/90 dark:bg-slate-900/85 hover:bg-white dark:hover:bg-slate-800 border border-white dark:border-slate-700 text-sky-900 dark:text-sky-200 text-xs font-bold shadow-sm transition-all cursor-pointer freya-glow-btn"
              >
                {chip.title}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setChipSeed((s) => s + 3)}
              title="تبديل الاقتراحات"
              aria-label="تبديل الاقتراحات"
              className="p-2 rounded-xl bg-white/25 hover:bg-white/35 text-white border border-white/40 transition-colors cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-6 w-full max-w-md">
            {!authReady ? (
              <div className="bg-white/90 dark:bg-slate-900/90 border border-white dark:border-slate-700 rounded-2xl px-5 py-4 text-sm text-sky-900 dark:text-sky-200 font-medium shadow-sm">
                جاري التحقق من جلسة حساب جوجل...
              </div>
            ) : user ? (
              <div className="bg-white/95 dark:bg-slate-900/95 border border-white dark:border-slate-700 rounded-2xl px-5 py-3.5 shadow-md flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || "صورة الحساب"}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover border border-sky-200 dark:border-sky-700 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300 flex items-center justify-center font-bold text-sm shrink-0">
                      {(user.displayName || "ف")[0]}
                    </div>
                  )}
                  <div className="text-start min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      مرحباً، {user.displayName || "مستخدم فريا"}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                      {user.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onEnterWorkspace("general")}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  افتح المحادثة
                </button>
              </div>
            ) : (
              <div className="bg-white/95 dark:bg-slate-900/95 border border-white dark:border-slate-700 rounded-2xl p-5 shadow-[0_12px_36px_rgba(14,165,233,0.16)]">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">
                  تسجيل الدخول بحساب جوجل (Gmail)
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
                  سجّل دخولك للبدء بطرح الأسئلة على فريا واستخدام المحادثة الصوتية وتوليد الصور وحفظ دليلك الشخصي.
                </p>

                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={authLoading}
                  className="w-full py-3 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm transition-colors flex items-center justify-center gap-3 shadow-sm cursor-pointer disabled:opacity-60 freya-glow-btn"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#FFFFFF"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  <span>
                    {authLoading
                      ? "جاري فتح نافذة تسجيل الدخول..."
                      : "تسجيل الدخول عبر Gmail للمتابعة"}
                  </span>
                  <LogIn className="w-4 h-4 opacity-90" />
                </button>

                {authError && (
                  <p className="mt-3 text-xs text-rose-600 dark:text-rose-400 font-medium leading-relaxed">
                    {authError}
                  </p>
                )}

                <p
                  dir="ltr"
                  className="mt-3.5 pt-3 border-t border-sky-100 dark:border-slate-800 text-xs font-brand font-semibold tracking-wide text-sky-700 dark:text-sky-300"
                >
                  made by Hayder Azhr
                </p>
              </div>
            )}
          </div>
        </motion.div>
      </main>

      <section className="relative z-10 w-full max-w-6xl mx-auto px-6 pb-8 space-y-4">
        <div className="bg-white/95 dark:bg-slate-900/95 border border-sky-100 dark:border-slate-800 rounded-2xl p-6 md:p-7 shadow-[0_8px_30px_rgba(14,165,233,0.08)] grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-800 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                المعاملات الحكومية
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                البطاقة الوطنية، الجواز، المرور، الطابو، وخطوات منصة أور.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-800 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                القوانين والعرائض
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                شرح القوانين العراقية وتحليل النصوص والعقود وصياغة الكتب.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-800 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                المدارس والجامعات
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                الإعدادية (عربي، متميزين، أدبي، مهني) وكليات الجامعات العراقية.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-800 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                صوت مباشر وصور
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                محادثة صوتية فورية مع فريا واستوديو تحويل النص إلى صور.
              </p>
            </div>
          </div>
        </div>

        <footer className="text-center">
          <p
            dir="ltr"
            className="font-brand text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-400"
          >
            made by Hayder Azhr
          </p>
        </footer>
      </section>
    </div>
  );
};
