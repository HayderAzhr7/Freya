import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth, signInWithGoogle, signOutUser } from "./lib/firebase";
import { ensureUserProfile } from "./lib/firestoreService";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { WelcomeHero } from "./components/WelcomeHero";
import { ChatWorkspace } from "./components/ChatWorkspace";
import { AdminGateModal } from "./components/AdminGateModal";
import { SharedChatViewer } from "./components/SharedChatViewer";
import { OfflineIndicator } from "./components/OfflineIndicator";
import type { GuideCategory, SiteConfig, UserProfile } from "./types";

const DEFAULT_SITE_CONFIG: SiteConfig = {
  siteTitle: "freya",
  defaultResponseStyle: "balanced",
  defaultIdentityPrompt: "",
};

function FreyaAppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [view, setView] = useState<"hero" | "chat">("hero");
  const [initialCategory, setInitialCategory] = useState<GuideCategory>("general");

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);

  const [shareId, setShareId] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get("share");
    } catch {
      return null;
    }
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("freya-theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("freya-theme", isDark ? "dark" : "light");
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  useEffect(() => {
    fetch("/api/site-config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.siteTitle) {
          setSiteConfig({
            siteTitle: data.siteTitle,
            defaultResponseStyle: data.defaultResponseStyle || "balanced",
            defaultIdentityPrompt: data.defaultIdentityPrompt || "",
            updatedAt: data.updatedAt,
          });
        }
      })
      .catch(() => {
        // Fallback to default siteConfig
      });
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser) {
        try {
          const profile = await ensureUserProfile(firebaseUser);
          setUserProfile(profile);
        } catch (err) {
          console.error("Failed to sync user profile:", err);
        }
      } else {
        setUserProfile(null);
        setView("hero");
      }
    });

    return unsub;
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser) {
        const profile = await ensureUserProfile(signedInUser);
        setUserProfile(profile);
        setInitialCategory("general");
        setView("chat");
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "تعذر تسجيل الدخول عبر جوجل.";
      if (message.includes("popup-closed-by-user")) {
        setAuthError(
          "تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية. يرجى المحاولة مرة أخرى."
        );
      } else {
        setAuthError(
          "حدث خطأ أثناء تسجيل الدخول بحساب جوجل. يرجى التأكد من السماح بالنوافذ المنبثقة والمحاولة مجدداً."
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setView("hero");
  };

  const handleEnterWorkspace = (category: GuideCategory = "general") => {
    if (!user) {
      handleGoogleSignIn();
      return;
    }
    setInitialCategory(category);
    setView("chat");
  };

  const toggleTheme = () => setIsDark((prev) => !prev);

  const handleExitShare = () => {
    setShareId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("share");
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore history error
    }
  };

  if (shareId) {
    return (
      <>
        <SharedChatViewer shareId={shareId} onExitShare={handleExitShare} />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      {view === "chat" && user && authReady ? (
        <ChatWorkspace
          user={user}
          userProfile={userProfile}
          initialCategory={initialCategory}
          isDark={isDark}
          siteConfig={siteConfig}
          isAdminUnlocked={Boolean(adminToken)}
          onOpenAdmin={() => setAdminModalOpen(true)}
          onToggleTheme={toggleTheme}
          onBackToHero={() => setView("hero")}
          onSignOut={handleSignOut}
        />
      ) : (
        <WelcomeHero
          user={user}
          authReady={authReady}
          authLoading={authLoading}
          authError={authError}
          isDark={isDark}
          siteConfig={siteConfig}
          isAdminUnlocked={Boolean(adminToken)}
          onOpenAdmin={() => setAdminModalOpen(true)}
          onToggleTheme={toggleTheme}
          onGoogleSignIn={handleGoogleSignIn}
          onEnterWorkspace={handleEnterWorkspace}
        />
      )}

      <AdminGateModal
        isOpen={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        adminToken={adminToken}
        siteConfig={siteConfig}
        onAuthSuccess={(token, cfg) => {
          setAdminToken(token);
          setSiteConfig(cfg);
        }}
        onConfigUpdated={(cfg) => setSiteConfig(cfg)}
        onLockAdmin={() => setAdminToken(null)}
      />

      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FreyaAppContent />
    </ErrorBoundary>
  );
}
