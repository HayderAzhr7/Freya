import React from "react";

interface AnimatedLinesBackgroundProps {
  variant?: "hero" | "workspace";
}

export const AnimatedLinesBackground: React.FC<AnimatedLinesBackgroundProps> =
  React.memo(({ variant = "workspace" }) => {
    const isHero = variant === "hero";

    const lineColor = isHero
      ? "from-transparent via-white/30 to-transparent"
      : "from-transparent via-sky-400/20 dark:via-sky-400/18 to-transparent";

    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0 contain-strict"
      >
        {/* Ultra-subtle static grid */}
        <div
          className={`absolute inset-0 ${
            isHero ? "opacity-[0.08]" : "opacity-[0.04] dark:opacity-[0.05]"
          }`}
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.3) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)",
            backgroundSize: "120px 120px",
          }}
        />

        {/* Calm, minimal slow-drifting background lines */}
        <div className="absolute top-[28%] inset-x-0 overflow-hidden">
          <div
            className={`h-px w-[34%] bg-gradient-to-r ${lineColor} freya-gpu-line`}
            style={{ animationDuration: "26s" }}
          />
        </div>

        <div className="absolute top-[72%] inset-x-0 overflow-hidden">
          <div
            className={`h-px w-[36%] bg-gradient-to-r ${lineColor} freya-gpu-line-slow`}
            style={{ animationDuration: "32s", animationDelay: "-10s" }}
          />
        </div>
      </div>
    );
  });

AnimatedLinesBackground.displayName = "AnimatedLinesBackground";
