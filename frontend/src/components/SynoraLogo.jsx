import React from "react";

export default function SynoraLogo({ size = "md", showTagline = true, className = "" }) {
  const isSm = size === "sm";
  const isLg = size === "lg";

  const iconDim = isSm ? 28 : isLg ? 44 : 36;

  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      <div className="relative flex items-center justify-center shrink-0">
        <svg
          width={iconDim}
          height={iconDim}
          viewBox="0 0 100 100"
          className="relative z-10"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="synoraGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F3C87B" />
              <stop offset="55%" stopColor="#D4963A" />
              <stop offset="100%" stopColor="#8C6228" />
            </linearGradient>
          </defs>

          {/* Outer Ring */}
          <circle
            cx="50"
            cy="50"
            r="44"
            stroke="url(#synoraGoldGrad)"
            strokeWidth="2.5"
            strokeOpacity="0.85"
          />

          {/* Connected Neural Links */}
          <line
            x1="50"
            y1="26"
            x2="28"
            y2="68"
            stroke="url(#synoraGoldGrad)"
            strokeWidth="2"
            strokeDasharray="3 3"
            strokeOpacity="0.7"
          />
          <line
            x1="50"
            y1="26"
            x2="72"
            y2="68"
            stroke="url(#synoraGoldGrad)"
            strokeWidth="2"
            strokeDasharray="3 3"
            strokeOpacity="0.7"
          />
          <line
            x1="28"
            y1="68"
            x2="72"
            y2="68"
            stroke="url(#synoraGoldGrad)"
            strokeWidth="2"
            strokeDasharray="3 3"
            strokeOpacity="0.7"
          />

          {/* Model Nodes */}
          <circle cx="50" cy="26" r="9" fill="#D4963A" />
          <circle cx="50" cy="26" r="4" fill="#FAF5EE" />

          <circle cx="28" cy="68" r="8" fill="#B57B2C" />
          <circle cx="28" cy="68" r="3.5" fill="#F4EDE4" />

          <circle cx="72" cy="68" r="8" fill="#B57B2C" />
          <circle cx="72" cy="68" r="3.5" fill="#F4EDE4" />

          {/* Central Synthesis Core */}
          <circle cx="50" cy="54" r="5.5" fill="#FAF5EE" />
        </svg>
      </div>

      <div className="flex flex-col">
        <div className="flex items-center gap-2">
          <span
            className={`font-bold tracking-tight text-[#F4EDE4] ${
              isSm ? "text-base" : isLg ? "text-2xl tracking-wide" : "text-lg tracking-wide"
            }`}
          >
            SYNORA
          </span>
        </div>
        {showTagline && (
          <span
            className={`text-[#857969] font-medium ${isSm ? "text-[10px]" : isLg ? "text-xs" : "text-[11px]"}`}
          >
            Many Minds. One Intelligence.
          </span>
        )}
      </div>
    </div>
  );
}
