interface GameCoverArtProps {
  iconKind: string;
  accentHex: string;
  secondaryHex: string;
  index: number;
}

function renderGlyph(kind: string, accent: string, secondary: string) {
  switch (kind) {
    case 'crash':
    case 'cannon':
      return (
        <g>
          <polygon points="72,62 118,46 130,66 84,82" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <circle cx="62" cy="76" r="14" fill={secondary} stroke="#F8FAFC" strokeWidth="2" />
          <rect x="130" y="36" width="16" height="44" rx="2" fill="#E2E8F0" opacity="0.88" />
          <rect x="148" y="48" width="14" height="32" rx="2" fill={accent} opacity="0.7" />
        </g>
      );
    case 'car':
    case 'plow':
      return (
        <g>
          <path d="M52 72 L70 50 H126 L146 72 Z" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <rect x="44" y="68" width="110" height="16" rx="4" fill={secondary} stroke="#0B0F17" strokeWidth="2" />
          <circle cx="68" cy="86" r="10" fill="#0F172A" stroke="#E2E8F0" strokeWidth="3" />
          <circle cx="132" cy="86" r="10" fill="#0F172A" stroke="#E2E8F0" strokeWidth="3" />
          <line x1="32" y1="96" x2="168" y2="96" stroke={accent} strokeWidth="2" strokeDasharray="8 6" opacity="0.7" />
        </g>
      );
    case 'runner':
      return (
        <g>
          <rect x="44" y="76" width="46" height="22" rx="3" fill={secondary} />
          <rect x="108" y="54" width="48" height="44" rx="3" fill={secondary} opacity="0.85" />
          <circle cx="94" cy="40" r="10" fill="#F8FAFC" />
          <path d="M84 54 L102 48 L112 66 M92 54 L76 68" stroke={accent} strokeWidth="5" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'hook':
      return (
        <g>
          <rect x="36" y="30" width="22" height="72" rx="2" fill={secondary} opacity="0.85" />
          <rect x="142" y="24" width="24" height="78" rx="2" fill={secondary} />
          <line x1="88" y1="74" x2="142" y2="26" stroke="#E2E8F0" strokeWidth="2.5" strokeDasharray="5 3" />
          <circle cx="142" cy="26" r="6" fill="#FACC15" />
          <circle cx="84" cy="76" r="11" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
        </g>
      );
    case 'parkour':
      return (
        <g>
          <rect x="34" y="58" width="44" height="44" rx="2" fill="#1E293B" stroke={secondary} strokeWidth="2" />
          <rect x="116" y="42" width="50" height="60" rx="2" fill="#1E293B" stroke={accent} strokeWidth="2" />
          <path d="M74 52 Q100 22 126 38" fill="none" stroke={accent} strokeWidth="3" strokeDasharray="4 4" />
          <circle cx="102" cy="32" r="8" fill="#F8FAFC" />
        </g>
      );
    case 'board':
      return (
        <g>
          <path d="M36 44 Q100 108 164 44" fill="none" stroke={secondary} strokeWidth="10" strokeLinecap="round" opacity="0.7" />
          <rect x="74" y="48" width="52" height="12" rx="6" transform="rotate(-14 100 54)" fill={accent} stroke="#0B0F17" strokeWidth="2" />
          <ellipse cx="82" cy="60" rx="8" ry="4" fill="#E0F2FE" />
          <ellipse cx="118" cy="50" rx="8" ry="4" fill="#E0F2FE" />
        </g>
      );
    case 'arena':
    case 'mech':
    case 'bot':
      return (
        <g>
          <polygon points="100,22 146,48 146,84 100,104 54,84 54,48" fill="none" stroke={accent} strokeWidth="2.5" opacity="0.7" />
          <rect x="78" y="42" width="44" height="36" rx="6" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <rect x="86" y="52" width="10" height="8" rx="2" fill="#0B0F17" />
          <rect x="104" y="52" width="10" height="8" rx="2" fill="#0B0F17" />
          <rect x="64" y="48" width="10" height="22" rx="3" fill={secondary} />
          <rect x="126" y="48" width="10" height="22" rx="3" fill={secondary} />
        </g>
      );
    case 'portal':
    case 'mirror':
    case 'clock':
      return (
        <g>
          <ellipse cx="74" cy="60" rx="22" ry="30" fill="none" stroke={accent} strokeWidth="5" />
          <ellipse cx="126" cy="60" rx="22" ry="30" fill="none" stroke={secondary} strokeWidth="5" />
          <circle cx="74" cy="60" r="9" fill={accent} opacity="0.6" />
          <circle cx="126" cy="60" r="9" fill={secondary} opacity="0.6" />
        </g>
      );
    case 'island':
    case 'volcano':
    case 'globe':
      return (
        <g>
          <polygon points="48,66 100,48 152,66 128,96 72,96" fill={secondary} stroke="#0B0F17" strokeWidth="2" />
          <polygon points="48,66 100,48 152,66 100,80" fill={accent} />
          <polygon points="94,30 108,56 80,56" fill="#F8FAFC" opacity="0.9" />
          <polygon points="118,38 130,58 106,58" fill="#E2E8F0" opacity="0.85" />
        </g>
      );
    case 'blob':
      return (
        <g>
          <path d="M62 82 C62 46 138 46 138 82 C138 94 62 94 62 82 Z" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <circle cx="86" cy="68" r="5" fill="#0B0F17" />
          <circle cx="114" cy="68" r="5" fill="#0B0F17" />
          <circle cx="88" cy="66" r="1.8" fill="#FFFFFF" />
          <circle cx="116" cy="66" r="1.8" fill="#FFFFFF" />
          <circle cx="144" cy="48" r="10" fill={secondary} opacity="0.8" />
        </g>
      );
    case 'pet':
    case 'creature':
      return (
        <g>
          <polygon points="68,46 82,22 92,46" fill={secondary} />
          <polygon points="108,46 118,22 132,46" fill={secondary} />
          <circle cx="100" cy="64" r="28" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <circle cx="90" cy="60" r="4.5" fill="#0B0F17" />
          <circle cx="110" cy="60" r="4.5" fill="#0B0F17" />
          <polygon points="96,70 104,70 100,75" fill={secondary} />
        </g>
      );
    case 'sub':
    case 'pipe':
      return (
        <g>
          <rect x="54" y="48" width="84" height="34" rx="17" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <rect x="86" y="34" width="24" height="16" rx="4" fill={secondary} />
          <circle cx="78" cy="65" r="7" fill="#E0F2FE" />
          <circle cx="104" cy="65" r="7" fill="#E0F2FE" />
          <polygon points="138,65 154,52 154,78" fill={secondary} />
        </g>
      );
    case 'tower':
    case 'dungeon':
    case 'mall':
      return (
        <g>
          <rect x="64" y="64" width="72" height="28" rx="3" fill={secondary} stroke="#0B0F17" strokeWidth="2" />
          <rect x="76" y="42" width="48" height="24" rx="3" fill={accent} stroke="#0B0F17" strokeWidth="2" />
          <polygon points="100,20 124,42 76,42" fill="#F8FAFC" />
        </g>
      );
    case 'stack':
    case 'bridge':
      return (
        <g>
          <rect x="62" y="78" width="76" height="16" rx="2" fill={secondary} stroke="#0B0F17" strokeWidth="2" />
          <rect x="68" y="58" width="64" height="16" rx="2" fill={accent} stroke="#0B0F17" strokeWidth="2" />
          <rect x="76" y="38" width="52" height="16" rx="2" fill="#F8FAFC" stroke="#0B0F17" strokeWidth="2" />
          <line x1="100" y1="12" x2="100" y2="38" stroke={accent} strokeWidth="2.5" strokeDasharray="4 3" />
        </g>
      );
    case 'magnet':
      return (
        <g>
          <path d="M66 36 V68 A34 34 0 0 0 134 68 V36" fill="none" stroke={accent} strokeWidth="14" strokeLinecap="butt" />
          <rect x="59" y="28" width="14" height="14" fill="#E2E8F0" />
          <rect x="127" y="28" width="14" height="14" fill={secondary} />
          <circle cx="100" cy="48" r="9" fill="#F8FAFC" />
        </g>
      );
    case 'golf':
    case 'flag':
      return (
        <g>
          <ellipse cx="100" cy="84" rx="54" ry="14" fill={secondary} />
          <ellipse cx="100" cy="82" rx="46" ry="10" fill={accent} />
          <line x1="112" y1="26" x2="112" y2="82" stroke="#F8FAFC" strokeWidth="3" />
          <polygon points="112,26 144,36 112,46" fill="#EF4444" />
          <circle cx="76" cy="80" r="6" fill="#FFFFFF" />
        </g>
      );
    case 'pinball':
      return (
        <g>
          <rect x="58" y="22" width="84" height="78" rx="10" fill="#1E293B" stroke={accent} strokeWidth="3" />
          <circle cx="84" cy="46" r="9" fill={secondary} />
          <circle cx="116" cy="46" r="9" fill={accent} />
          <circle cx="100" cy="64" r="7" fill="#F8FAFC" />
          <path d="M70 84 L94 92 M130 84 L106 92" stroke={accent} strokeWidth="6" strokeLinecap="round" />
        </g>
      );
    case 'fossil':
    case 'bone':
      return (
        <g>
          <path d="M66 64 L134 46" stroke="#FDE68A" strokeWidth="12" strokeLinecap="round" />
          <circle cx="64" cy="58" r="9" fill="#FDE68A" />
          <circle cx="68" cy="70" r="9" fill="#FDE68A" />
          <circle cx="134" cy="40" r="9" fill="#FDE68A" />
          <circle cx="138" cy="52" r="9" fill="#FDE68A" />
        </g>
      );
    case 'chef':
    case 'flame':
    case 'tray':
      return (
        <g>
          <path d="M60 72 H140 A40 36 0 0 0 60 72 Z" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <circle cx="100" cy="32" r="7" fill="#F8FAFC" />
          <rect x="52" y="74" width="96" height="8" rx="4" fill={secondary} />
        </g>
      );
    case 'cloud':
      return (
        <g>
          <circle cx="122" cy="44" r="14" fill={secondary} />
          <path d="M62 76 H134 A16 16 0 0 0 130 46 A22 22 0 0 0 88 42 A18 18 0 0 0 62 76 Z" fill={accent} stroke="#0B0F17" strokeWidth="2" />
          <line x1="80" y1="84" x2="74" y2="96" stroke="#BAE6FD" strokeWidth="3" strokeLinecap="round" />
          <line x1="100" y1="84" x2="94" y2="96" stroke="#BAE6FD" strokeWidth="3" strokeLinecap="round" />
          <line x1="120" y1="84" x2="114" y2="96" stroke="#BAE6FD" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'compass':
    case 'magnifier':
    case 'camera':
      return (
        <g>
          <circle cx="100" cy="58" r="30" fill="#1E293B" stroke={accent} strokeWidth="4" />
          <polygon points="100,32 108,58 100,84 92,58" fill={secondary} />
          <polygon points="100,32 108,58 92,58" fill={accent} />
          <circle cx="100" cy="58" r="5" fill="#F8FAFC" />
        </g>
      );
    case 'rocket':
    case 'starship':
      return (
        <g>
          <polygon points="100,18 120,56 114,84 86,84 80,56" fill="#F8FAFC" stroke="#0B0F17" strokeWidth="2.5" />
          <polygon points="80,62 64,84 86,80" fill={accent} />
          <polygon points="120,62 136,84 114,80" fill={accent} />
          <circle cx="100" cy="48" r="7" fill={secondary} />
          <polygon points="92,84 108,84 100,104" fill="#F59E0B" />
        </g>
      );
    case 'circuit':
    case 'bolt':
      return (
        <g>
          <path d="M40 60 H74 L88 40 H114 L128 60 H160" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" />
          <path d="M56 84 H92 L110 66 H148" fill="none" stroke={secondary} strokeWidth="4" strokeLinecap="round" />
          <circle cx="100" cy="60" r="13" fill="#0B0F17" stroke="#F8FAFC" strokeWidth="3" />
          <circle cx="100" cy="60" r="5" fill={accent} />
        </g>
      );
    case 'train':
    case 'subway':
      return (
        <g>
          <rect x="64" y="28" width="72" height="56" rx="10" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <rect x="74" y="38" width="52" height="20" rx="4" fill="#0F172A" />
          <circle cx="80" cy="72" r="5" fill="#FDE047" />
          <circle cx="120" cy="72" r="5" fill="#FDE047" />
          <line x1="68" y1="96" x2="54" y2="108" stroke="#94A3B8" strokeWidth="4" />
          <line x1="132" y1="96" x2="146" y2="108" stroke="#94A3B8" strokeWidth="4" />
        </g>
      );
    case 'plane':
      return (
        <g>
          <polygon points="100,22 110,50 152,68 152,78 110,70 108,92 124,100 124,106 100,100 76,106 76,100 92,92 90,70 48,78 48,68 90,50" fill={accent} stroke="#0B0F17" strokeWidth="2" />
        </g>
      );
    case 'music':
    case 'spark':
      return (
        <g>
          <rect x="52" y="76" width="20" height="22" rx="4" fill={accent} />
          <rect x="78" y="54" width="20" height="44" rx="4" fill={secondary} />
          <rect x="104" y="34" width="20" height="64" rx="4" fill={accent} />
          <rect x="130" y="60" width="20" height="38" rx="4" fill="#F8FAFC" opacity="0.85" />
        </g>
      );
    case 'crystal':
    case 'gem':
      return (
        <g>
          <polygon points="100,18 134,48 118,96 82,96 66,48" fill={accent} stroke="#0B0F17" strokeWidth="2.5" />
          <polygon points="100,18 116,50 100,96 84,50" fill="#F8FAFC" opacity="0.32" />
          <polygon points="50,62 66,48 74,88 54,88" fill={secondary} opacity="0.85" />
        </g>
      );
    case 'potion':
      return (
        <g>
          <rect x="88" y="24" width="24" height="16" rx="3" fill="#E2E8F0" />
          <path d="M88 40 L64 78 A18 18 0 0 0 80 98 H120 A18 18 0 0 0 136 78 L112 40 Z" fill="#1E293B" stroke="#E2E8F0" strokeWidth="2.5" />
          <path d="M72 74 Q100 66 128 74 L120 92 H80 Z" fill={accent} />
          <circle cx="94" cy="54" r="4" fill={secondary} />
          <circle cx="108" cy="48" r="3" fill={accent} />
        </g>
      );
    default:
      return (
        <g>
          <polygon points="100,22 140,44 100,66 60,44" fill={accent} stroke="#0B0F17" strokeWidth="2" />
          <polygon points="60,44 100,66 100,98 60,76" fill={secondary} stroke="#0B0F17" strokeWidth="2" />
          <polygon points="140,44 100,66 100,98 140,76" fill="#E2E8F0" opacity="0.78" stroke="#0B0F17" strokeWidth="2" />
        </g>
      );
  }
}

export function GameCoverArt({ iconKind, accentHex, secondaryHex, index }: GameCoverArtProps) {
  const gradId = `cg-${index}-${iconKind}`;
  return (
    <svg
      viewBox="0 0 200 120"
      className="w-full h-full block select-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradId} cx="50%" cy="35%" r="72%">
          <stop offset="0%" stopColor={accentHex} stopOpacity="0.34" />
          <stop offset="55%" stopColor={secondaryHex} stopOpacity="0.16" />
          <stop offset="100%" stopColor="#0B0F17" stopOpacity="1" />
        </radialGradient>
      </defs>
      <rect width="200" height="120" fill="#0B0F17" />
      <rect width="200" height="120" fill={`url(#${gradId})`} />
      {/* Subtle 3D perspective floor grid */}
      <g stroke="#94A3B8" strokeOpacity="0.12" strokeWidth="1">
        <line x1="20" y1="108" x2="180" y2="108" />
        <line x1="36" y1="94" x2="164" y2="94" />
        <line x1="56" y1="120" x2="80" y2="82" />
        <line x1="100" y1="120" x2="100" y2="82" />
        <line x1="144" y1="120" x2="120" y2="82" />
      </g>
      {renderGlyph(iconKind, accentHex, secondaryHex)}
    </svg>
  );
}
