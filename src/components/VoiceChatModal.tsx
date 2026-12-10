import React, { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Mic, MicOff, PhoneOff, Volume2, X, Sparkles } from "lucide-react";

interface VoiceChatModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface TranscriptEntry {
  id: string;
  speaker: "user" | "freya";
  text: string;
}

function float32ToPcm16Base64(float32Array: Float32Array): string {
  const int16 = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32Array[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export const VoiceChatModal: React.FC<VoiceChatModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [status, setStatus] = useState<
    "idle" | "connecting" | "connected" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isFreyaSpeaking, setIsFreyaSpeaking] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef<boolean>(false);
  const speakingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const stopPlaybackQueue = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setIsFreyaSpeaking(false);
  };

  const cleanupSession = () => {
    stopPlaybackQueue();
    if (speakingTimeoutRef.current) {
      window.clearTimeout(speakingTimeoutRef.current);
      speakingTimeoutRef.current = null;
    }
    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    setStatus("idle");
  };

  const playAudioChunk = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const float32 = base64Pcm16ToFloat32(base64Pcm);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.add(source);
    setIsFreyaSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        if (speakingTimeoutRef.current) {
          window.clearTimeout(speakingTimeoutRef.current);
        }
        speakingTimeoutRef.current = window.setTimeout(() => {
          if (activeSourcesRef.current.size === 0) {
            setIsFreyaSpeaking(false);
          }
        }, 250);
      }
    };
  };

  const appendTranscript = (speaker: "user" | "freya", delta: string) => {
    const clean = delta.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text} ${clean}`.trim() },
        ];
      }
      return [
        ...prev.slice(-14),
        { id: `${Date.now()}-${Math.random()}`, speaker, text: clean },
      ];
    });
  };

  const startVoiceCall = async () => {
    cleanupSession();
    setErrorMsg(null);
    setTranscripts([]);
    setStatus("connecting");

    try {
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = mediaStream;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(mediaStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const samples = event.inputBuffer.getChannelData(0);
          const base64 = float32ToPcm16Base64(samples);
          ws.send(JSON.stringify({ audio: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          error?: string;
          closed?: boolean;
        };

        if (msg.ready) {
          setStatus("connected");
        }
        if (msg.audio) {
          setStatus("connected");
          playAudioChunk(msg.audio);
        }
        if (msg.inputTranscript) {
          appendTranscript("user", msg.inputTranscript);
        }
        if (msg.outputTranscript) {
          appendTranscript("freya", msg.outputTranscript);
        }
        if (msg.interrupted) {
          stopPlaybackQueue();
        }
        if (msg.error) {
          setErrorMsg(msg.error);
          setStatus("error");
        }
        if (msg.closed) {
          setStatus("idle");
        }
      };

      ws.onerror = () => {
        setErrorMsg("تعذر الاتصال بالخادم الصوتي المباشر.");
        setStatus("error");
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === "error" ? "error" : "idle"));
      };
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "تعذر الوصول إلى الميكروفون. يرجى السماح بصلاحية الميكروفون.";
      setErrorMsg(msg);
      setStatus("error");
      cleanupSession();
    }
  };

  useEffect(() => {
    if (isOpen) {
      startVoiceCall();
    } else {
      cleanupSession();
    }
    return () => {
      cleanupSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-sky-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-900/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                المحادثة الصوتية المباشرة مع فريا
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {status === "connecting"
                  ? "جاري فتح الخط الصوتي..."
                  : status === "connected"
                  ? isFreyaSpeaking
                    ? "فريا تتحدث الآن..."
                    : isMuted
                    ? "الميكروفون مكتوم"
                    : "تحدّث الآن، فريا تستمع إليك"
                  : status === "error"
                  ? "تعذر الاتصال"
                  : "المكالمة متوقفة"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الصوت"
            className="p-2 rounded-xl text-slate-500 hover:bg-sky-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Animated Voice Orb */}
        <div className="py-8 px-6 flex flex-col items-center justify-center bg-gradient-to-b from-sky-50/80 to-white dark:from-slate-900 dark:to-slate-950 relative overflow-hidden">
          <div className="relative flex items-center justify-center w-36 h-36">
            <motion.div
              animate={
                status === "connected"
                  ? {
                      scale: isFreyaSpeaking ? [1, 1.32, 1] : [1, 1.15, 1],
                      opacity: [0.4, 0.15, 0.4],
                    }
                  : { scale: 1, opacity: 0.2 }
              }
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              className="absolute inset-0 rounded-full border-2 border-sky-400/50 dark:border-sky-400/40"
            />
            <motion.div
              animate={
                status === "connected"
                  ? {
                      scale: isFreyaSpeaking ? [1, 1.18, 1] : [1, 1.06, 1],
                    }
                  : { scale: 1 }
              }
              transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
              className="relative w-24 h-24 rounded-full bg-gradient-to-br from-sky-500 to-sky-600 text-white shadow-[0_0_35px_rgba(14,165,233,0.45)] flex items-center justify-center"
            >
              <Sparkles className="w-9 h-9" />
            </motion.div>
          </div>

          {errorMsg && (
            <div className="mt-4 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium text-center">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Live Transcripts */}
        <div className="flex-1 overflow-y-auto px-6 py-3 space-y-2.5 border-t border-sky-100 dark:border-slate-800 min-h-[140px] bg-white dark:bg-slate-900">
          {transcripts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
              تحدّث بأي لغة عن أي معاملة، قانون، أو درس مدرسي وسيظهر النص هنا مباشرةً.
            </p>
          ) : (
            transcripts.map((item) => (
              <div
                key={item.id}
                className={`text-xs leading-relaxed px-3.5 py-2.5 rounded-xl ${
                  item.speaker === "user"
                    ? "bg-sky-50 dark:bg-sky-950/50 text-sky-950 dark:text-sky-100 border border-sky-100 dark:border-sky-900"
                    : "bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-100 dark:border-slate-700"
                }`}
              >
                <span className="font-bold ml-1.5">
                  {item.speaker === "user" ? "أنت:" : "فريا:"}
                </span>
                <span dir="auto">{item.text}</span>
              </div>
            ))
          )}
        </div>

        {/* Controls */}
        <div className="px-6 py-4 border-t border-sky-100 dark:border-slate-800 bg-sky-50/40 dark:bg-slate-950/60 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            disabled={status !== "connected"}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
              isMuted
                ? "bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800"
                : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-sky-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-700"
            }`}
          >
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{isMuted ? "إلغاء الكتم" : "كتم الميكروفون"}</span>
          </button>

          {status === "error" || status === "idle" ? (
            <button
              type="button"
              onClick={startVoiceCall}
              className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>إعادة الاتصال</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>إنهاء المكالمة</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
