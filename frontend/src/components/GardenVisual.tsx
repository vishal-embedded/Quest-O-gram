export function GardenVisual({
  stage,
  size = "md",
}: {
  stage: number;
  size?: "sm" | "md" | "lg";
}) {
  const dims =
    size === "sm"
      ? "h-24 w-24"
      : size === "lg"
      ? "h-52 w-52"
      : "h-36 w-36";

  return (
    <div
      className={`relative flex items-center justify-center rounded-2xl border border-forest-100 bg-gradient-to-b from-forest-50 via-cream-50 to-cream-100 ${dims}`}
    >
      <svg
        viewBox="0 0 160 160"
        className="h-full w-full"
        aria-label={`Garden growth stage ${stage} of 5`}
      >
        {/* Warm sun halo for higher stages */}
        {stage >= 3 && (
          <circle cx="122" cy="36" r={stage >= 5 ? 20 : 14} fill="#f4d8a8" opacity="0.55" />
        )}
        {/* Soil mound */}
        <ellipse cx="80" cy="134" rx="54" ry="12" fill="#c8b89d" />
        <ellipse cx="80" cy="132" rx="44" ry="8" fill="#8b6f52" />

        {/* Stage 1: Planted seed */}
        {stage === 1 && (
          <g>
            <ellipse cx="80" cy="126" rx="7" ry="5" fill="#5b4331" />
            <path
              d="M80 123 C80 116 84 112 88 112"
              stroke="#4d8b62"
              strokeWidth="3"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        )}

        {/* Stage 2: Leafy sprout */}
        {stage === 2 && (
          <g>
            <path
              d="M80 130 C80 112 79 98 80 86"
              stroke="#3d7853"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
            />
            <path d="M80 100 C62 96 56 80 68 78 C75 78 80 88 80 100 Z" fill="#6ca87d" />
            <path d="M80 94 C98 90 104 74 92 72 C85 72 80 82 80 94 Z" fill="#4f9165" />
          </g>
        )}

        {/* Stage 3: Budding shrub */}
        {stage === 3 && (
          <g>
            <path
              d="M80 130 C80 106 78 86 80 68"
              stroke="#2b5e3f"
              strokeWidth="5"
              strokeLinecap="round"
              fill="none"
            />
            <path d="M80 108 C54 102 48 80 64 78 C74 78 80 92 80 108 Z" fill="#5d9571" />
            <path d="M80 102 C106 96 112 74 96 72 C86 72 80 86 80 102 Z" fill="#3d7853" />
            <path d="M80 82 C64 72 62 54 74 56 C80 58 80 70 80 82 Z" fill="#77b188" />
            <path d="M80 78 C96 68 98 52 86 54 C80 56 80 68 80 78 Z" fill="#5d9571" />
            <circle cx="80" cy="60" r="7" fill="#d97b58" />
            <circle cx="80" cy="60" r="3" fill="#f6d28b" />
          </g>
        )}

        {/* Stage 4: Blooming canopy */}
        {stage === 4 && (
          <g>
            <path
              d="M80 130 C79 102 80 84 80 64"
              stroke="#5b4331"
              strokeWidth="8"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="62" cy="76" r="24" fill="#4f9165" />
            <circle cx="98" cy="76" r="24" fill="#3d7853" />
            <circle cx="80" cy="58" r="27" fill="#63a176" />
            <circle cx="62" cy="68" r="6" fill="#e07a5f" />
            <circle cx="92" cy="60" r="6.5" fill="#f2b880" />
            <circle cx="78" cy="46" r="6" fill="#e8997e" />
            <circle cx="104" cy="80" r="5" fill="#f6d28b" />
            <circle cx="56" cy="86" r="4.5" fill="#f2e6cf" />
          </g>
        )}

        {/* Stage 5: Flourishing grove */}
        {stage >= 5 && (
          <g>
            <path
              d="M80 130 C78 104 80 84 80 60"
              stroke="#5b4331"
              strokeWidth="9"
              strokeLinecap="round"
              fill="none"
            />
            <path d="M50 130 C50 116 49 108 50 100" stroke="#3d7853" strokeWidth="3.5" fill="none" />
            <path d="M110 130 C110 116 111 108 110 100" stroke="#3d7853" strokeWidth="3.5" fill="none" />
            <circle cx="54" cy="74" r="26" fill="#3d7853" />
            <circle cx="106" cy="74" r="26" fill="#2b5e3f" />
            <circle cx="80" cy="52" r="30" fill="#5d9571" />
            <circle cx="58" cy="66" r="6.5" fill="#e07a5f" />
            <circle cx="80" cy="40" r="7" fill="#f4a261" />
            <circle cx="102" cy="64" r="6.5" fill="#e9c46a" />
            <circle cx="72" cy="62" r="5.5" fill="#fdf1e3" />
            <circle cx="90" cy="48" r="5" fill="#f2b880" />
            <circle cx="50" cy="96" r="6" fill="#e07a5f" />
            <circle cx="110" cy="96" r="6" fill="#e9c46a" />
            <circle cx="122" cy="36" r="3" fill="#fff7e6" />
          </g>
        )}
      </svg>
    </div>
  );
}
