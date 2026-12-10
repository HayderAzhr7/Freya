import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Loader2,
  LogOut,
  Menu,
  MessageSquarePlus,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { User } from "firebase/auth";
import { onSnapshot } from "firebase/firestore";
import {
  CATEGORY_META,
  QUESTION_SUGGESTIONS,
  STUDY_STAGE_OPTIONS,
} from "../data/suggestions";
import { handleFirestoreError, OperationType } from "../lib/firebase";
import {
  addChatMessage,
  buildBookmarksQuery,
  buildChatsQuery,
  buildMessagesQuery,
  createChatSession,
  createSharedChatSnapshot,
  deleteBookmarkGuide,
  deleteChatSession,
  deleteMessagesByIds,
  ensureUserProfile,
  saveBookmarkGuide,
  togglePinChatSession,
  updateUserPreferences,
} from "../lib/firestoreService";
import type {
  ChatMessage,
  ChatSession,
  GroundingSource,
  GuideCategory,
  ResponseStyleMode,
  SavedGuide,
  SiteConfig,
  UserProfile,
  UserRolePreference,
} from "../types";
import { AnimatedLinesBackground } from "./AnimatedLinesBackground";
import { VoiceChatModal } from "./VoiceChatModal";
import { ImageStudioPanel } from "./ImageStudioPanel";
import { TextAnalyzerPanel } from "./TextAnalyzerPanel";
import { MiniAppsPanel } from "./MiniAppsPanel";
import { LiveCodePreviewModal } from "./LiveCodePreviewModal";
import { ShareCardModal } from "./ShareCardModal";
import { PWAInstallButton } from "./PWAInstallButton";

interface ChatWorkspaceProps {
  user: User;
  userProfile: UserProfile | null;
  initialCategory: GuideCategory;
  isDark: boolean;
  siteConfig: SiteConfig;
  isAdminUnlocked: boolean;
  onOpenAdmin: () => void;
  onToggleTheme: () => void;
  onBackToHero: () => void;
  onSignOut: () => void;
}

interface PendingAttachment {
  name: string;
  mimeType: string;
  data: string;
}

type WorkspaceTool = "chat" | "miniapps" | "images" | "analyzer";

const PROMPT_PRESETS: { id: string; label: string; template: string; category: GuideCategory }[] = [
  {
    id: "summarize",
    label: "تلخيص",
    template: "لخّص لي النص أو الموضوع التالي بشكل منظم وبنقاط واضحة ومختصرة:\n",
    category: "analysis",
  },
  {
    id: "content",
    label: "كتابة محتوى",
    template: "اكتب لي محتوى احترافياً / كتاباً رسمياً منظماً حول:\n",
    category: "general",
  },
  {
    id: "simplify",
    label: "تبسيط مفهوم",
    template: "بسّط لي المفهوم التالي واشرحه خطوة بخطوة مع أمثلة واضحة:\n",
    category: "curriculum",
  },
  {
    id: "coding",
    label: "مساعدة بالبرمجة",
    template: "ساعدني في كتابة أو شرح الكود التالي (وإذا كان تصميم ويب فاكتبه في ملف HTML واحد للمعاينة الحية):\n",
    category: "general",
  },
];

const STYLE_LABELS: { id: ResponseStyleMode; label: string }[] = [
  { id: "balanced", label: "متوازن" },
  { id: "fast", label: "سريع ومباشر" },
  { id: "analytical", label: "تحليلي ومعمّق" },
  { id: "creative", label: "إبداعي" },
];

function getTimestampMillis(ts: unknown, fallbackNow = false): number {
  if (!ts) return fallbackNow ? Date.now() : 0;
  if (
    typeof ts === "object" &&
    ts !== null &&
    "toMillis" in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === "function"
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === "object" && ts !== null && "seconds" in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "صباح الخير";
  if (hour >= 12 && hour < 17) return "طاب مساؤك";
  return "مساء الخير";
}

function isPreviewableLanguage(lang: string): boolean {
  const lower = lang.toLowerCase();
  return ["html", "htm", "svg", "css", "js", "javascript"].includes(lower);
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  user,
  userProfile,
  initialCategory,
  isDark,
  siteConfig,
  isAdminUnlocked,
  onOpenAdmin,
  onToggleTheme,
  onBackToHero,
  onSignOut,
}) => {
  const [activeTool, setActiveTool] = useState<WorkspaceTool>(
    initialCategory === "analysis" ? "analyzer" : "chat"
  );
  const [activeCategory, setActiveCategory] = useState<GuideCategory>(initialCategory);
  const [suggestionFilter, setSuggestionFilter] = useState<GuideCategory | "all">(
    initialCategory === "general" ? "all" : initialCategory
  );
  const [shuffleOffset, setShuffleOffset] = useState(0);

  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bookmarks, setBookmarks] = useState<SavedGuide[]>([]);
  const [sidebarTab, setSidebarTab] = useState<"chats" | "bookmarks">("chats");
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  const [inputText, setInputText] = useState("");
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [useWebSearch, setUseWebSearch] = useState<boolean>(
    initialCategory === "government" ||
      initialCategory === "laws" ||
      initialCategory === "curriculum"
  );
  const [responseStyle, setResponseStyle] = useState<ResponseStyleMode>(
    siteConfig.defaultResponseStyle || "balanced"
  );

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedMsgIds, setSavedMsgIds] = useState<Record<string, boolean>>({});
  const [selectedStage, setSelectedStage] = useState<string>(
    userProfile?.studyStage || STUDY_STAGE_OPTIONS[0]
  );

  const [viewingBookmark, setViewingBookmark] = useState<SavedGuide | null>(null);

  // Edit / Regenerate / Export / Share / Preview / Dictation / TTS states
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const [previewCode, setPreviewCode] = useState<{ code: string; language: string } | null>(
    null
  );
  const [shareCardData, setShareCardData] = useState<{
    content: string;
    question?: string;
  } | null>(null);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [shareStatusMsg, setShareStatusMsg] = useState<string | null>(null);
  const [isSharingLink, setIsSharingLink] = useState(false);

  const [isDictating, setIsDictating] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [ttsPlayingId, setTtsPlayingId] = useState<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (userProfile?.studyStage) {
      setSelectedStage(userProfile.studyStage);
    }
  }, [userProfile?.studyStage]);

  useEffect(() => {
    setResponseStyle(siteConfig.defaultResponseStyle || "balanced");
  }, [siteConfig.defaultResponseStyle]);

  const [lastFailedPayload, setLastFailedPayload] = useState<{
    chatId: string;
    historyPayload: { role: "user" | "model"; text: string }[];
    category: GuideCategory;
    attachment: PendingAttachment | null;
  } | null>(null);

  useEffect(() => {
    const path = `users/${user.uid}/chats`;
    const q = buildChatsQuery(user.uid);
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatSession, "id">),
          }))
          .sort((a, b) => {
            const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
            if (pinDiff !== 0) return pinDiff;
            return (
              getTimestampMillis(b.updatedAt, true) -
              getTimestampMillis(a.updatedAt, true)
            );
          });
        setChats(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [user.uid]);

  useEffect(() => {
    const path = `users/${user.uid}/bookmarks`;
    const q = buildBookmarksQuery(user.uid);
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SavedGuide, "id">),
          }))
          .sort(
            (a, b) =>
              getTimestampMillis(b.createdAt, true) -
              getTimestampMillis(a.createdAt, true)
          );
        setBookmarks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [user.uid]);

  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }
    const path = `users/${user.uid}/chats/${activeChatId}/messages`;
    const q = buildMessagesQuery(user.uid, activeChatId);
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatMessage, "id">),
          }))
          .sort(
            (a, b) =>
              getTimestampMillis(a.createdAt, true) -
              getTimestampMillis(b.createdAt, true)
          );
        setMessages(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [user.uid, activeChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K for new chat)
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        handleNewChat();
        setTimeout(() => composerRef.current?.focus(), 60);
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

  // Cleanup audio & speech recognition on unmount
  useEffect(() => {
    return () => {
      audioPlayerRef.current?.pause();
      recognitionRef.current?.stop();
    };
  }, []);

  const handleCategoryChange = (cat: GuideCategory) => {
    setActiveTool("chat");
    setActiveCategory(cat);
    setSuggestionFilter(cat === "general" ? "all" : cat);
    setUseWebSearch(
      cat === "government" || cat === "laws" || cat === "curriculum"
    );
  };

  const handleStageChange = async (stage: string) => {
    setSelectedStage(stage);
    const inferredRole: UserRolePreference = stage.includes("مواطن")
      ? "citizen"
      : "student";
    try {
      await updateUserPreferences(user.uid, inferredRole, stage);
    } catch {
      // Logged by Firestore error handler
    }
  };

  const handleNewChat = () => {
    setActiveTool("chat");
    setActiveChatId(null);
    setViewingBookmark(null);
    setMessages([]);
    setStreamingText("");
    setErrorBanner(null);
    setEditingMsgId(null);
    setMobileSidebarOpen(false);
    setExportMenuOpen(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setErrorBanner("حجم الملف يتجاوز 6 ميغابايت. يرجى اختيار ملف أو صورة أصغر.");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : "";
      if (base64) {
        setAttachment({
          name: file.name,
          mimeType: file.type || "text/plain",
          data: base64,
        });
        setErrorBanner(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const streamReplyToChat = async (
    chatId: string,
    historyPayload: { role: "user" | "model"; text: string }[],
    effectiveCategory: GuideCategory,
    currentAttachment: PendingAttachment | null
  ) => {
    setIsStreaming(true);
    setStreamingText("");
    setErrorBanner(null);
    setLastFailedPayload(null);

    let fullReply = "";
    let collectedSources: GroundingSource[] = [];

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: historyPayload,
          category: effectiveCategory,
          attachment: currentAttachment
            ? {
                data: currentAttachment.data,
                mimeType: currentAttachment.mimeType,
                name: currentAttachment.name,
              }
            : null,
          userContext: {
            displayName: userProfile?.displayName || user.displayName || undefined,
            userRole: userProfile?.userRole || "both",
            studyStage: selectedStage,
          },
          useWebSearch,
          responseStyle,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "حدث خطأ أثناء الاتصال بخادم فريا.");
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error("تعذر قراءة البث المباشر من الخادم.");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          const line = rawEvent.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;

          const parsed = JSON.parse(line.slice(6)) as {
            type: "chunk" | "reset" | "done" | "error";
            text?: string;
            sources?: GroundingSource[];
            error?: string;
          };

          if (parsed.type === "chunk" && parsed.text) {
            fullReply += parsed.text;
            setStreamingText(fullReply);
          } else if (parsed.type === "reset") {
            fullReply = "";
            setStreamingText("");
          } else if (parsed.type === "done") {
            collectedSources = parsed.sources || [];
          } else if (parsed.type === "error") {
            throw new Error(parsed.error || "تعذر توليد الإجابة.");
          }
        }
      }

      if (fullReply.trim()) {
        await addChatMessage(user.uid, chatId, {
          role: "model",
          content: fullReply,
          category: effectiveCategory,
          sources: collectedSources,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "حدث خطأ أثناء استلام الرد من فريا.";
      setErrorBanner(msg);
      setLastFailedPayload({
        chatId,
        historyPayload,
        category: effectiveCategory,
        attachment: currentAttachment,
      });
    } finally {
      setIsStreaming(false);
      setStreamingText("");
    }
  };

  const sendMessage = async (
    overrideText?: string,
    overrideCategory?: GuideCategory
  ) => {
    const textToSend = (overrideText ?? inputText).trim();
    if (!textToSend || isStreaming) return;

    const effectiveCategory = overrideCategory ?? activeCategory;
    if (overrideCategory) {
      setActiveCategory(overrideCategory);
    }

    setActiveTool("chat");
    setErrorBanner(null);
    setLastFailedPayload(null);
    setViewingBookmark(null);
    if (!overrideText) setInputText("");

    const currentAttachment = attachment;
    setAttachment(null);

    let chatId = activeChatId;
    try {
      if (!userProfile) {
        await ensureUserProfile(user);
      }

      if (!chatId) {
        chatId = await createChatSession(user.uid, textToSend, effectiveCategory);
        setActiveChatId(chatId);
      }

      await addChatMessage(user.uid, chatId, {
        role: "user",
        content: textToSend,
        category: effectiveCategory,
        ...(currentAttachment ? { attachmentName: currentAttachment.name } : {}),
      });
    } catch (err) {
      console.error("Firestore message save error:", err);
      setErrorBanner("تعذر حفظ الرسالة في السحابة. يرجى المحاولة مرة أخرى.");
      if (!overrideText) setInputText(textToSend);
      if (currentAttachment) setAttachment(currentAttachment);
      return;
    }

    const historyPayload = [
      ...messages.map((m) => ({ role: m.role, text: m.content })),
      { role: "user" as const, text: textToSend },
    ];

    await streamReplyToChat(
      chatId,
      historyPayload,
      effectiveCategory,
      currentAttachment
    );
  };

  const handleRegenerateLast = async () => {
    if (!activeChatId || isStreaming || messages.length === 0) return;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg.role !== "model") return;

    const priorMsgs = messages.slice(0, -1);
    const historyPayload = priorMsgs.map((m) => ({
      role: m.role,
      text: m.content,
    }));
    if (historyPayload.length === 0) return;

    try {
      await deleteMessagesByIds(user.uid, activeChatId, [lastMsg.id]);
    } catch {
      setErrorBanner("تعذر تحضير إعادة التوليد. حاول مرة أخرى.");
      return;
    }

    await streamReplyToChat(activeChatId, historyPayload, activeCategory, null);
  };

  const handleSubmitEditedMessage = async (msgIndex: number) => {
    if (!activeChatId || isStreaming) return;
    const nextText = editingText.trim();
    if (!nextText) return;

    const idsToDelete = messages.slice(msgIndex).map((m) => m.id);
    const preserved = messages.slice(0, msgIndex);
    setEditingMsgId(null);
    setEditingText("");

    try {
      await deleteMessagesByIds(user.uid, activeChatId, idsToDelete);
      await addChatMessage(user.uid, activeChatId, {
        role: "user",
        content: nextText,
        category: activeCategory,
      });
    } catch {
      setErrorBanner("تعذر حفظ التعديل في السحابة.");
      return;
    }

    const historyPayload = [
      ...preserved.map((m) => ({ role: m.role, text: m.content })),
      { role: "user" as const, text: nextText },
    ];

    await streamReplyToChat(activeChatId, historyPayload, activeCategory, null);
  };

  const handleRetryLast = async () => {
    if (!lastFailedPayload || isStreaming) return;
    await streamReplyToChat(
      lastFailedPayload.chatId,
      lastFailedPayload.historyPayload,
      lastFailedPayload.category,
      lastFailedPayload.attachment
    );
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveBookmark = async (msg: ChatMessage) => {
    const firstLine =
      msg.content
        .split("\n")
        .map((l) => l.replace(/[#*`]/g, "").trim())
        .find((l) => l.length > 4) || "إرشاد محفوظ من فريا";
    await saveBookmarkGuide(
      user.uid,
      firstLine.slice(0, 100),
      msg.content,
      msg.category
    );
    setSavedMsgIds((prev) => ({ ...prev, [msg.id]: true }));
  };

  const handleReadAloud = async (msgId: string, text: string) => {
    if (ttsPlayingId === msgId) {
      audioPlayerRef.current?.pause();
      setTtsPlayingId(null);
      return;
    }

    audioPlayerRef.current?.pause();
    setTtsPlayingId(null);
    setTtsLoadingId(msgId);
    setErrorBanner(null);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || "تعذر تشغيل القراءة الصوتية.");
      }

      const audio = new Audio(
        `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`
      );
      audioPlayerRef.current = audio;
      audio.onended = () => setTtsPlayingId(null);
      audio.onerror = () => setTtsPlayingId(null);
      await audio.play();
      setTtsPlayingId(msgId);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "تعذر قراءة الرد صوتياً."
      );
    } finally {
      setTtsLoadingId(null);
    }
  };

  const handleToggleDictation = () => {
    if (isDictating) {
      recognitionRef.current?.stop();
      setIsDictating(false);
      return;
    }

    const SpeechRecognitionCtor =
      (window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (e: {
            results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
          }) => void;
          onerror: () => void;
          onend: () => void;
          start: () => void;
          stop: () => void;
        };
        webkitSpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (e: {
            results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
          }) => void;
          onerror: () => void;
          onend: () => void;
          start: () => void;
          stop: () => void;
        };
      }).SpeechRecognition ||
      (window as unknown as {
        webkitSpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (e: {
            results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
          }) => void;
          onerror: () => void;
          onend: () => void;
          start: () => void;
          stop: () => void;
        };
      }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setErrorBanner(
        "متصفحك لا يدعم الإملاء الصوتي المباشر. يمكنك استخدام زر «صوت مباشر» للتحدث مع فريا."
      );
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = "ar-IQ";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript || "";
      }
      if (transcript.trim()) {
        setInputText((prev) =>
          prev.trim() ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()
        );
      }
    };
    recognition.onerror = () => setIsDictating(false);
    recognition.onend = () => setIsDictating(false);

    recognitionRef.current = recognition;
    setIsDictating(true);
    recognition.start();
  };

  const handleExportChat = (format: "md" | "txt" | "pdf") => {
    setExportMenuOpen(false);
    if (messages.length === 0) return;

    if (format === "pdf") {
      window.print();
      return;
    }

    const activeSession = chats.find((c) => c.id === activeChatId);
    const title = activeSession?.title || "محادثة فريا";
    const lines =
      format === "md"
        ? [
            `# ${title}`,
            "",
            ...messages.map(
              (m) => `### ${m.role === "user" ? "أنت" : "فريا"}\n\n${m.content}\n`
            ),
          ]
        : [
            title,
            "=".repeat(32),
            "",
            ...messages.map(
              (m) => `[${m.role === "user" ? "أنت" : "فريا"}]\n${m.content}\n`
            ),
          ];

    const blob = new Blob([lines.join("\n")], {
      type: format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `freya-chat-${Date.now()}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShareConversationLink = async () => {
    if (!activeChatId || messages.length === 0 || isSharingLink) return;
    setIsSharingLink(true);
    setExportMenuOpen(false);
    try {
      const activeSession = chats.find((c) => c.id === activeChatId);
      const shareId = await createSharedChatSnapshot(user.uid, {
        title: activeSession?.title || "محادثة فريا",
        category: activeCategory,
        authorName: user.displayName || "مستخدم فريا",
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
          ...(m.attachmentName ? { attachmentName: m.attachmentName } : {}),
        })),
      });
      const shareUrl = `${window.location.origin}/?share=${shareId}`;
      await navigator.clipboard.writeText(shareUrl);
      setShareStatusMsg("تم نسخ رابط مشاركة المحادثة");
      setTimeout(() => setShareStatusMsg(null), 2600);
    } catch {
      setErrorBanner("تعذر إنشاء رابط مشاركة المحادثة.");
    } finally {
      setIsSharingLink(false);
    }
  };

  const filteredChats = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [chats, sidebarSearch]);

  const filteredBookmarks = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) || b.content.toLowerCase().includes(q)
    );
  }, [bookmarks, sidebarSearch]);

  const filteredSuggestions = useMemo(() => {
    const base =
      suggestionFilter === "all"
        ? QUESTION_SUGGESTIONS
        : QUESTION_SUGGESTIONS.filter((s) => s.category === suggestionFilter);
    if (shuffleOffset === 0 || base.length <= 1) return base;
    const shift = shuffleOffset % base.length;
    return [...base.slice(shift), ...base.slice(0, shift)];
  }, [suggestionFilter, shuffleOffset]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      sendMessage();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const applyPreset = (preset: (typeof PROMPT_PRESETS)[number]) => {
    setActiveTool("chat");
    setActiveCategory(preset.category);
    setInputText(preset.template);
    setTimeout(() => composerRef.current?.focus(), 30);
  };

  return (
    <div className="min-h-screen h-screen flex flex-col freya-workspace-bg overflow-hidden relative">
      <AnimatedLinesBackground variant="workspace" />

      <VoiceChatModal
        isOpen={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
      />

      <LiveCodePreviewModal
        code={previewCode?.code ?? null}
        language={previewCode?.language}
        onClose={() => setPreviewCode(null)}
      />

      <ShareCardModal
        content={shareCardData?.content ?? null}
        question={shareCardData?.question}
        onClose={() => setShareCardData(null)}
      />

      {/* Top Bar (Clean 3-Zone Contract) */}
      <header className="relative z-30 h-16 bg-white/95 dark:bg-slate-900/95 border-b border-sky-100 dark:border-slate-800 px-4 md:px-6 flex items-center justify-between gap-4 shrink-0">
        {/* Zone 1: Brand Wordmark + Mobile Sidebar Button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="فتح القائمة الجانبية"
            className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onBackToHero}
            className="font-brand text-2xl font-extrabold tracking-tight text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {siteConfig.siteTitle || "freya"}
          </button>
        </div>

        {/* Zone 2: Category Tabs */}
        <nav className="hidden md:flex items-center gap-1 p-1 bg-sky-50/90 dark:bg-slate-800/90 border border-sky-100 dark:border-slate-700 rounded-xl">
          {(
            [
              "general",
              "government",
              "laws",
              "curriculum",
              "analysis",
            ] as GuideCategory[]
          ).map((cat) => {
            const active = activeTool === "chat" && activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => handleCategoryChange(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-sm"
                    : "text-slate-600 dark:text-slate-300 hover:text-sky-800 dark:hover:text-white"
                }`}
              >
                {CATEGORY_META[cat].shortLabel}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: PWA + Admin Gate + Theme Toggle + Sign-Out */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="workspace" />

          <button
            type="button"
            onClick={onOpenAdmin}
            aria-label="بوابة الإدارة"
            title="بوابة الإدارة"
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              isAdminUnlocked
                ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                : "border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-700"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الداكن"}
            className="p-2 rounded-xl border border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="px-3 py-2 rounded-xl border border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-slate-700 text-sky-800 dark:text-slate-100 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">تسجيل الخروج</span>
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="relative z-10 flex-1 flex overflow-hidden">
        {/* Mobile Sidebar Backdrop */}
        <AnimatePresence>
          {mobileSidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-slate-950/40 z-40 lg:hidden"
            />
          )}
        </AnimatePresence>

        {/* Sidebar */}
        <aside
          className={`fixed lg:static inset-y-0 right-0 z-50 w-72 bg-white/95 dark:bg-slate-900/95 border-l border-sky-100 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
            mobileSidebarOpen ? "translate-x-0" : "translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="p-4 border-b border-sky-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleNewChat}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-l from-sky-600 to-sky-500 hover:from-sky-700 hover:to-sky-600 text-white text-sm font-bold shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap freya-glow-btn"
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>محادثة جديدة</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="إغلاق القائمة"
                className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Dedicated Interactive Studios */}
            <div className="grid grid-cols-1 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setVoiceModalOpen(true);
                  setMobileSidebarOpen(false);
                }}
                className="w-full px-3.5 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>محادثة صوتية مع فريا</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTool("miniapps");
                  setMobileSidebarOpen(false);
                }}
                className={`w-full px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                  activeTool === "miniapps"
                    ? "bg-sky-600 border-sky-600 text-white"
                    : "bg-white dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-700"
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span>الأدوات المصغرة (أفكار/صور/دراسة)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTool("images");
                  setMobileSidebarOpen(false);
                }}
                className={`w-full px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                  activeTool === "images"
                    ? "bg-sky-600 border-sky-600 text-white"
                    : "bg-white dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-700"
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                <span>صناعة الصور وتحويل النص</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTool("analyzer");
                  setMobileSidebarOpen(false);
                }}
                className={`w-full px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                  activeTool === "analyzer"
                    ? "bg-sky-600 border-sky-600 text-white"
                    : "bg-white dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-700"
                }`}
              >
                <FileSearch className="w-4 h-4" />
                <span>محلل النصوص والملفات</span>
              </button>
            </div>
          </div>

          {/* Study Stage / Profile Context Selector */}
          <div className="p-4 border-b border-sky-100 dark:border-slate-800 bg-sky-50/40 dark:bg-slate-950/40">
            <div className="flex items-center gap-2.5 mb-3">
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
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {user.displayName || "مستخدم فريا"}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                  {user.email}
                </p>
              </div>
            </div>

            <label className="block text-[11px] font-semibold text-sky-900 dark:text-sky-300 mb-1.5">
              تخصيص الإجابات حسب حالتك
            </label>
            <select
              value={selectedStage}
              onChange={(e) => handleStageChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              {STUDY_STAGE_OPTIONS.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          </div>

          {/* Sidebar Section Tabs & Quick Search */}
          <div className="px-4 pt-3 pb-2 space-y-2">
            <div className="grid grid-cols-2 gap-1 p-1 bg-sky-50 dark:bg-slate-800 rounded-xl border border-sky-100 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setSidebarTab("chats")}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  sidebarTab === "chats"
                    ? "bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:text-sky-800 dark:hover:text-white"
                }`}
              >
                المحادثات ({chats.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("bookmarks")}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  sidebarTab === "bookmarks"
                    ? "bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:text-sky-800 dark:hover:text-white"
                }`}
              >
                دليلي ({bookmarks.length})
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
              <input
                dir="auto"
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="ابحث في السجل أو دليلي..."
                className="w-full pr-8 pl-7 py-1.5 rounded-xl bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              {sidebarSearch && (
                <button
                  type="button"
                  onClick={() => setSidebarSearch("")}
                  className="absolute left-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable List */}
          <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1.5">
            {sidebarTab === "chats" ? (
              filteredChats.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8 px-3 leading-relaxed">
                  {sidebarSearch
                    ? "لا توجد نتائج مطابقة لبحثك."
                    : "لا توجد محادثات محفوظة بعد. اختر سؤالاً أو اكتب لتبدأ."}
                </p>
              ) : (
                filteredChats.map((chat) => {
                  const isActive =
                    activeTool === "chat" &&
                    activeChatId === chat.id &&
                    !viewingBookmark;
                  return (
                    <div
                      key={chat.id}
                      className={`group flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-xl transition-colors cursor-pointer ${
                        isActive
                          ? "bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-100"
                          : "hover:bg-sky-50/60 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300 border border-transparent"
                      }`}
                      onClick={() => {
                        setActiveTool("chat");
                        setViewingBookmark(null);
                        setActiveChatId(chat.id);
                        setActiveCategory(chat.category);
                        setMobileSidebarOpen(false);
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {chat.pinned && (
                            <Pin className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                          )}
                          <p dir="auto" className="text-xs font-bold truncate">
                            {chat.title}
                          </p>
                        </div>
                        <p
                          dir="auto"
                          className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5"
                        >
                          {CATEGORY_META[chat.category]?.shortLabel || "عام"} ·{" "}
                          {chat.lastMessagePreview}
                        </p>
                      </div>

                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          aria-label={chat.pinned ? "إلغاء التثبيت" : "تثبيت المحادثة"}
                          title={chat.pinned ? "إلغاء التثبيت" : "تثبيت بالأعلى"}
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePinChatSession(
                              user.uid,
                              chat.id,
                              !Boolean(chat.pinned)
                            );
                          }}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            chat.pinned
                              ? "text-sky-600 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-900/60"
                              : "opacity-50 group-hover:opacity-100 text-slate-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-slate-800"
                          }`}
                        >
                          {chat.pinned ? (
                            <PinOff className="w-3.5 h-3.5" />
                          ) : (
                            <Pin className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          aria-label="حذف المحادثة"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (activeChatId === chat.id) setActiveChatId(null);
                            deleteChatSession(user.uid, chat.id);
                          }}
                          className="opacity-50 group-hover:opacity-100 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )
            ) : filteredBookmarks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8 px-3 leading-relaxed">
                {sidebarSearch
                  ? "لا توجد محفوظات مطابقة لبحثك."
                  : "اضغط على «حفظ في دليلي» أسفل أي إجابة من فريا لحفظها هنا والرجوع إليها لاحقاً."}
              </p>
            ) : (
              filteredBookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors cursor-pointer ${
                    viewingBookmark?.id === bm.id
                      ? "bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-100"
                      : "hover:bg-sky-50/60 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300 border border-transparent"
                  }`}
                  onClick={() => {
                    setActiveTool("chat");
                    setViewingBookmark(bm);
                    setMobileSidebarOpen(false);
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="text-xs font-bold truncate">
                      {bm.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {CATEGORY_META[bm.category]?.shortLabel || "عام"}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="حذف من دليلي"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (viewingBookmark?.id === bm.id) setViewingBookmark(null);
                      deleteBookmarkGuide(user.uid, bm.id);
                    }}
                    className="opacity-60 group-hover:opacity-100 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Main Content Stage */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Quick Tool & Export Strip */}
          <div className="freya-no-print px-4 md:px-8 py-2 bg-white/80 dark:bg-slate-900/80 border-b border-sky-100 dark:border-slate-800 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTool("chat")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTool === "chat"
                    ? "bg-sky-600 text-white"
                    : "bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                المحادثة النصية
              </button>
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-sky-50 dark:bg-slate-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>صوت مباشر</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTool("miniapps")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  activeTool === "miniapps"
                    ? "bg-sky-600 text-white"
                    : "bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>الأدوات المصغرة</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTool("images")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  activeTool === "images"
                    ? "bg-sky-600 text-white"
                    : "bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>توليد الصور</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTool("analyzer")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  activeTool === "analyzer"
                    ? "bg-sky-600 text-white"
                    : "bg-sky-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                <FileSearch className="w-3.5 h-3.5" />
                <span>تحليل النصوص</span>
              </button>
            </div>

            {activeTool === "chat" && messages.length > 0 && !viewingBookmark && (
              <div className="relative flex items-center gap-1.5 shrink-0">
                {shareStatusMsg && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
                    {shareStatusMsg}
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleShareConversationLink}
                  disabled={isSharingLink}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-800 dark:text-sky-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {isSharingLink ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">مشاركة رابط</span>
                </button>

                <button
                  type="button"
                  onClick={() => setExportMenuOpen((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-800 dark:text-sky-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">تصدير</span>
                </button>

                {exportMenuOpen && (
                  <div className="absolute left-0 top-10 z-40 w-44 bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-xl shadow-lg p-1.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => handleExportChat("md")}
                      className="w-full text-start px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      حفظ كملف Markdown (.md)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportChat("txt")}
                      className="w-full text-start px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      حفظ كملف نصي (.txt)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportChat("pdf")}
                      className="w-full text-start px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>طباعة / حفظ PDF</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {activeTool === "miniapps" ? (
            <div className="flex-1 overflow-y-auto px-4 md:px-8 py-4">
              <MiniAppsPanel
                onSaveGuide={async (title, content, cat) => {
                  await saveBookmarkGuide(user.uid, title, content, cat);
                }}
                onOpenInChat={(prompt, cat) => {
                  sendMessage(prompt, cat);
                }}
              />
            </div>
          ) : activeTool === "images" ? (
            <div className="flex-1 overflow-y-auto px-4 md:px-8 py-4">
              <ImageStudioPanel />
            </div>
          ) : activeTool === "analyzer" ? (
            <div className="flex-1 overflow-y-auto px-4 md:px-8 py-4">
              <TextAnalyzerPanel
                onSaveResult={async (title, content) => {
                  await saveBookmarkGuide(user.uid, title, content, "analysis");
                }}
              />
            </div>
          ) : (
            <>
              {/* Scrollable Chat Thread or Starter Suggestions */}
              <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
                <div className="max-w-3xl mx-auto">
                  {viewingBookmark ? (
                    <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-2xl p-6 shadow-sm">
                      <div className="flex items-center justify-between gap-4 pb-4 mb-4 border-b border-sky-100 dark:border-slate-800">
                        <div>
                          <p className="text-xs text-sky-700 dark:text-sky-400 font-semibold">
                            محفوظ في دليلي ·{" "}
                            {CATEGORY_META[viewingBookmark.category]?.label}
                          </p>
                          <h2
                            dir="auto"
                            className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1"
                          >
                            {viewingBookmark.title}
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => setViewingBookmark(null)}
                          className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-800 dark:text-sky-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          العودة للمحادثة
                        </button>
                      </div>
                      <div dir="auto" className="freya-markdown text-sm md:text-[15px]">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {viewingBookmark.content}
                        </ReactMarkdown>
                      </div>
                    </div>
                  ) : messages.length === 0 && !isStreaming ? (
                    <motion.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3 }}
                      className="py-3"
                    >
                      <div className="text-center mb-6">
                        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-600 text-white shadow-[0_8px_24px_rgba(14,165,233,0.28)] mb-3">
                          <Sparkles className="w-6 h-6" />
                        </div>
                        <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-slate-100 text-balance">
                          {getTimeGreeting()} {user.displayName?.split(" ")[0] || ""}، أهلاً بك في فريا
                        </h1>
                        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
                          اسأل فريا بأي لغة في العالم، أو جرّب القوالب الجاهزة والأدوات المصغرة ومعاينة الكود الحية.
                        </p>
                      </div>

                      {/* Quick Prompt Presets */}
                      <div className="flex flex-wrap items-center justify-center gap-2 mb-5">
                        {PROMPT_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyPreset(preset)}
                            className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 hover:border-sky-400 hover:bg-sky-50 dark:hover:bg-slate-800 text-xs font-bold text-sky-800 dark:text-sky-200 shadow-xs transition-all cursor-pointer freya-glow-btn"
                          >
                            + {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center justify-center gap-2 mb-6 flex-wrap">
                        <div className="flex items-center gap-1 p-1 bg-sky-50/90 dark:bg-slate-800/90 border border-sky-100 dark:border-slate-700 rounded-xl overflow-x-auto">
                          {(
                            [
                              { key: "all", label: "الكل" },
                              { key: "curriculum", label: "المناهج والجامعات" },
                              { key: "government", label: "المعاملات" },
                              { key: "laws", label: "القوانين" },
                              { key: "analysis", label: "تحليل النصوص" },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setSuggestionFilter(tab.key)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                suggestionFilter === tab.key
                                  ? "bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-sm"
                                  : "text-slate-600 dark:text-slate-400 hover:text-sky-800 dark:hover:text-white"
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setShuffleOffset((s) => s + 2)}
                          title="تبديل الاقتراحات عشوائياً"
                          className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {filteredSuggestions.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => sendMessage(item.prompt, item.category)}
                            className="group text-start bg-white/95 dark:bg-slate-900/90 hover:bg-sky-50/80 dark:hover:bg-slate-800 border border-sky-100 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 rounded-2xl p-4 transition-all shadow-[0_2px_10px_rgba(14,165,233,0.04)] hover:shadow-[0_6px_20px_rgba(14,165,233,0.1)] cursor-pointer flex flex-col justify-between gap-2 freya-glow-btn"
                          >
                            <div>
                              <p className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 mb-1">
                                {item.hint}
                              </p>
                              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-sky-800 dark:group-hover:text-sky-300 transition-colors">
                                {item.title}
                              </h3>
                              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                                {item.prompt}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  ) : (
                    <div className="space-y-5">
                      {messages.map((msg, msgIndex) => {
                        const isUser = msg.role === "user";
                        const isLastModel =
                          !isUser && msgIndex === messages.length - 1;
                        const prevUserMsg =
                          !isUser && msgIndex > 0 && messages[msgIndex - 1]?.role === "user"
                            ? messages[msgIndex - 1].content
                            : undefined;

                        return (
                          <motion.div
                            key={msg.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.22 }}
                            className={`flex ${isUser ? "justify-start" : "justify-end"}`}
                          >
                            <div
                              className={`max-w-[92%] md:max-w-[85%] rounded-2xl px-5 py-4 ${
                                isUser
                                  ? "bg-gradient-to-l from-sky-600 to-sky-500 text-white shadow-sm"
                                  : "bg-white/95 dark:bg-slate-900/95 border border-sky-100 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-[0_4px_18px_rgba(14,165,233,0.06)]"
                              }`}
                            >
                              {msg.attachmentName && (
                                <div
                                  className={`mb-2.5 flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg ${
                                    isUser
                                      ? "bg-white/15 text-white"
                                      : "bg-sky-50 dark:bg-slate-800 text-sky-800 dark:text-sky-300"
                                  }`}
                                >
                                  <FileText className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{msg.attachmentName}</span>
                                </div>
                              )}

                              {isUser ? (
                                editingMsgId === msg.id ? (
                                  <div className="space-y-2 min-w-[240px]">
                                    <textarea
                                      dir="auto"
                                      rows={3}
                                      value={editingText}
                                      onChange={(e) => setEditingText(e.target.value)}
                                      className="w-full rounded-xl bg-white/15 border border-white/30 p-2.5 text-sm text-white placeholder:text-white/70 focus:outline-none"
                                    />
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingMsgId(null)}
                                        className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
                                      >
                                        إلغاء
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSubmitEditedMessage(msgIndex)}
                                        className="px-3 py-1 rounded-lg bg-white text-sky-700 text-xs font-bold cursor-pointer"
                                      >
                                        حفظ وإعادة الإرسال
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div>
                                    <p
                                      dir="auto"
                                      className="text-sm md:text-[15px] leading-relaxed whitespace-pre-wrap"
                                    >
                                      {msg.content}
                                    </p>
                                    <div className="freya-no-print mt-2 flex justify-end">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingMsgId(msg.id);
                                          setEditingText(msg.content);
                                        }}
                                        disabled={isStreaming}
                                        className="inline-flex items-center gap-1 text-[11px] text-white/80 hover:text-white cursor-pointer disabled:opacity-40"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>تعديل</span>
                                      </button>
                                    </div>
                                  </div>
                                )
                              ) : (
                                <>
                                  <div
                                    dir="auto"
                                    className="freya-markdown text-sm md:text-[15px]"
                                  >
                                    <ReactMarkdown
                                      remarkPlugins={[remarkGfm]}
                                      components={{
                                        code(props) {
                                          const { className, children, ...rest } = props;
                                          const match = /language-(\w+)/.exec(className || "");
                                          const lang = match?.[1] || "";
                                          const rawCode = String(children).replace(/\n$/, "");
                                          const isBlock = Boolean(match) || rawCode.includes("\n");

                                          if (!isBlock) {
                                            return (
                                              <code className={className} {...rest}>
                                                {children}
                                              </code>
                                            );
                                          }

                                          return (
                                            <div className="my-3 rounded-xl overflow-hidden border border-sky-200 dark:border-slate-700 bg-[#f0f9ff] dark:bg-[#071324]">
                                              <div
                                                dir="rtl"
                                                className="freya-no-print px-3.5 py-2 bg-sky-100/80 dark:bg-slate-800/90 border-b border-sky-200 dark:border-slate-700 flex items-center justify-between gap-2"
                                              >
                                                <span className="text-[11px] font-mono font-bold text-sky-800 dark:text-sky-300 uppercase">
                                                  {lang || "code"}
                                                </span>
                                                <div className="flex items-center gap-2">
                                                  {isPreviewableLanguage(lang) && (
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setPreviewCode({
                                                          code: rawCode,
                                                          language: lang || "html",
                                                        })
                                                      }
                                                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                                    >
                                                      <Code2 className="w-3 h-3" />
                                                      <span>معاينة حية</span>
                                                    </button>
                                                  )}
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      navigator.clipboard.writeText(rawCode)
                                                    }
                                                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-600 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                                                  >
                                                    <Copy className="w-3 h-3" />
                                                    <span>نسخ</span>
                                                  </button>
                                                </div>
                                              </div>
                                              <pre className="!m-0 !border-0 !rounded-none">
                                                <code className={className} {...rest}>
                                                  {children}
                                                </code>
                                              </pre>
                                            </div>
                                          );
                                        },
                                      }}
                                    >
                                      {msg.content}
                                    </ReactMarkdown>
                                  </div>

                                  {msg.sources && msg.sources.length > 0 && (
                                    <div className="mt-4 pt-3 border-t border-sky-100 dark:border-slate-800">
                                      <p className="text-[11px] font-bold text-sky-800 dark:text-sky-300 mb-1.5">
                                        روابط ومصادر مقترحة:
                                      </p>
                                      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                                        {msg.sources.map((src, idx) => (
                                          <a
                                            key={`${src.uri}-${idx}`}
                                            href={src.uri}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-xs text-sky-700 dark:text-sky-300 hover:text-sky-900 dark:hover:text-sky-100 underline underline-offset-2"
                                          >
                                            <span className="truncate max-w-[240px]">
                                              {src.title}
                                            </span>
                                            <ExternalLink className="w-3 h-3 shrink-0" />
                                          </a>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  <div className="freya-no-print mt-3 pt-2.5 border-t border-sky-50 dark:border-slate-800 flex flex-wrap items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(msg.id, msg.content)}
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
                                    >
                                      {copiedId === msg.id ? (
                                        <>
                                          <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                                          <span className="text-sky-700 dark:text-sky-300">
                                            تم النسخ
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3.5 h-3.5" />
                                          <span>نسخ</span>
                                        </>
                                      )}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleReadAloud(msg.id, msg.content)}
                                      disabled={ttsLoadingId === msg.id}
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      {ttsLoadingId === msg.id ? (
                                        <>
                                          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                                          <span>جاري تحضير الصوت...</span>
                                        </>
                                      ) : ttsPlayingId === msg.id ? (
                                        <>
                                          <Square className="w-3.5 h-3.5 text-rose-600" />
                                          <span className="text-rose-600">إيقاف الصوت</span>
                                        </>
                                      ) : (
                                        <>
                                          <Volume2 className="w-3.5 h-3.5" />
                                          <span>استماع</span>
                                        </>
                                      )}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShareCardData({
                                          content: msg.content,
                                          question: prevUserMsg,
                                        })
                                      }
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
                                    >
                                      <Share2 className="w-3.5 h-3.5" />
                                      <span>بطاقة مشاركة</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleSaveBookmark(msg)}
                                      disabled={savedMsgIds[msg.id]}
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer disabled:text-sky-700 dark:disabled:text-sky-300"
                                    >
                                      {savedMsgIds[msg.id] ? (
                                        <>
                                          <BookmarkCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                                          <span>تم الحفظ</span>
                                        </>
                                      ) : (
                                        <>
                                          <Bookmark className="w-3.5 h-3.5" />
                                          <span>حفظ في دليلي</span>
                                        </>
                                      )}
                                    </button>

                                    {isLastModel && (
                                      <button
                                        type="button"
                                        onClick={handleRegenerateLast}
                                        disabled={isStreaming}
                                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:text-sky-900 dark:hover:text-sky-100 transition-colors cursor-pointer disabled:opacity-40"
                                      >
                                        <RefreshCw className="w-3.5 h-3.5" />
                                        <span>إعادة التوليد</span>
                                      </button>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}

                      {isStreaming && (
                        <div className="flex justify-end">
                          <div className="max-w-[92%] md:max-w-[85%] rounded-2xl px-5 py-4 bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 shadow-sm">
                            {streamingText ? (
                              <div
                                dir="auto"
                                className="freya-markdown text-sm md:text-[15px]"
                              >
                                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                  {streamingText}
                                </ReactMarkdown>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                                <Sparkles className="w-4 h-4 animate-spin" />
                                <span>
                                  {useWebSearch
                                    ? "جاري التفكير والبحث في الويب والمصادر..."
                                    : "جاري التفكير وتجهيز الإجابة..."}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>
              </div>

              {errorBanner && (
                <div className="freya-no-print px-4 md:px-8 pb-2">
                  <div className="max-w-3xl mx-auto bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium px-4 py-2.5 rounded-xl flex items-center justify-between gap-3">
                    <span>{errorBanner}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {lastFailedPayload && (
                        <button
                          type="button"
                          onClick={handleRetryLast}
                          disabled={isStreaming}
                          className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>إعادة المحاولة</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setErrorBanner(null);
                          setLastFailedPayload(null);
                        }}
                        className="text-rose-600 dark:text-rose-300 hover:text-rose-800 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Composer Bar */}
              <div className="freya-no-print bg-white/95 dark:bg-slate-900/95 border-t border-sky-100 dark:border-slate-800 px-4 md:px-8 py-3 shrink-0">
                <div className="max-w-3xl mx-auto">
                  {attachment && (
                    <div className="mb-2 inline-flex items-center gap-2 bg-sky-50 dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-sky-900 dark:text-sky-200 px-3 py-1.5 rounded-xl text-xs font-semibold">
                      <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span className="truncate max-w-[220px]">
                        {attachment.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachment(null)}
                        aria-label="إزالة المرفق"
                        className="text-sky-600 dark:text-sky-400 hover:text-sky-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="freya-glow-box bg-[#F8FCFF] dark:bg-slate-950 border border-sky-200 dark:border-slate-700 focus-within:border-sky-500 rounded-2xl p-2.5">
                    <textarea
                      ref={composerRef}
                      dir="auto"
                      rows={2}
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="اسأل فريا بأي لغة في العالم... (Ctrl + Enter للإرسال، Ctrl + K لمحادثة جديدة)"
                      className="w-full bg-transparent resize-none px-2 py-1 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none leading-relaxed"
                    />

                    <div className="mt-2 pt-2 border-t border-sky-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*,application/pdf,.txt,.md,.csv"
                          onChange={handleFileSelect}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-700 text-sky-800 dark:text-sky-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">إرفاق</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleToggleDictation}
                          title="إملاء صوتي بالمايكروفون"
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            isDictating
                              ? "bg-rose-500 border-rose-500 text-white animate-pulse"
                              : "bg-white dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-700"
                          }`}
                        >
                          {isDictating ? (
                            <MicOff className="w-3.5 h-3.5" />
                          ) : (
                            <Mic className="w-3.5 h-3.5" />
                          )}
                          <span>{isDictating ? "يستمع..." : "إملاء صوتي"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setUseWebSearch((prev) => !prev)}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            useWebSearch
                              ? "bg-sky-100 dark:bg-sky-900/70 border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-100"
                              : "bg-white dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-700"
                          }`}
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>بحث الويب</span>
                        </button>

                        <select
                          aria-label="أسلوب الإجابة"
                          value={responseStyle}
                          onChange={(e) =>
                            setResponseStyle(e.target.value as ResponseStyleMode)
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                        >
                          {STYLE_LABELS.map((st) => (
                            <option key={st.id} value={st.id}>
                              أسلوب: {st.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() => sendMessage()}
                        disabled={isStreaming || !inputText.trim()}
                        className="px-5 py-2 rounded-xl bg-gradient-to-l from-sky-600 to-sky-500 hover:from-sky-700 hover:to-sky-600 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-2 transition-all shadow-sm cursor-pointer whitespace-nowrap freya-glow-btn"
                      >
                        <span>إرسال</span>
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
};
