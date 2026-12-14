import React from "react";

interface StaypalLogoProps {
  animated?: boolean;
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
}

export function StaypalLogo({
  animated = false,
  size = "lg",
  showWordmark = true,
}: StaypalLogoProps) {
  const iconBox =
    size === "sm"
      ? "h-10 w-10 rounded-2xl"
      : size === "md"
      ? "h-11 w-11 rounded-2xl"
      : "h-24 w-24 rounded-[28px]";

  const svgSize = size === "sm" ? 22 : size === "md" ? 24 : 52;

  return (
    <div
      className={`inline-flex flex-col items-center justify-center select-none ${
        animated ? "splash-logo-pop" : ""
      }`}
    >
      <div className="relative flex items-center justify-center">
        {animated && (
          <>
            <span
              aria-hidden="true"
              className="splash-ring-outer absolute inset-0 rounded-[28px] bg-teal-500/25"
            />
            <span
              aria-hidden="true"
              className="splash-ring-delayed absolute inset-0 rounded-[28px] bg-emerald-400/20"
            />
          </>
        )}

        <div
          className={`relative flex items-center justify-center bg-gradient-to-br from-teal-500 via-teal-700 to-emerald-800 text-white shadow-xl shadow-teal-900/20 ${iconBox} ${
            animated ? "splash-logo-float" : ""
          }`}
        >
          <svg
            width={svgSize}
            height={svgSize}
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Staypal logo"
          >
            {/* Roof / Arch */}
            <path
              d="M8 22L24 9L40 22"
              stroke="white"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* House body pillars */}
            <path
              d="M13 20.5V36C13 37.6569 14.3431 39 16 39H32C33.6569 39 35 37.6569 35 36V20.5"
              stroke="white"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Cozy key-bed / doorway detail */}
            <rect
              x="19.5"
              y="26"
              width="9"
              height="13"
              rx="3"
              fill="white"
              fillOpacity="0.22"
              stroke="white"
              strokeWidth="2.5"
            />
            <circle cx="24" cy="18.5" r="2.2" fill="#A7F3D0" />
          </svg>
        </div>
      </div>

      {showWordmark && (
        <span
          className={`mt-5 bg-gradient-to-r from-teal-900 via-teal-700 to-emerald-700 bg-clip-text font-extrabold tracking-tight text-transparent ${
            size === "lg" ? "text-3xl" : "text-lg"
          } ${animated ? "splash-wordmark-in" : ""}`}
        >
          Staypal
        </span>
      )}
    </div>
  );
}
