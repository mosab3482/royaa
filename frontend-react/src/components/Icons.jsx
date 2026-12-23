// src/components/Icons.jsx — Custom line-icon set (replaces emoji icons everywhere)
// One consistent stroke style across the whole app: 1.75 stroke, rounded caps, 24x24 grid.
const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

function Svg({ size = 20, className, style, children, ...rest }) {
  return (
    <svg width={size} height={size} className={className} style={style} {...base} {...rest}>
      {children}
    </svg>
  );
}

export const IconMail = (p) => (
  <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M4 7l7.4 5.4a1 1 0 0 0 1.2 0L20 7" /></Svg>
);

export const IconBolt = (p) => (
  <Svg {...p}><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" /></Svg>
);

export const IconChat = (p) => (
  <Svg {...p}><path d="M3 12a9 9 0 1 1 4 7.5L3 21l1.4-4.2A8.9 8.9 0 0 1 3 12Z" /><path d="M8 11h.01M12 11h.01M16 11h.01" /></Svg>
);

export const IconGlobe = (p) => (
  <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18Z" /></Svg>
);

export const IconChart = (p) => (
  <Svg {...p}><path d="M4 20V10M12 20V4M20 20v-7" /><path d="M3 20h18" /></Svg>
);

export const IconBook = (p) => (
  <Svg {...p}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5v-17Z" /></Svg>
);

export const IconShield = (p) => (
  <Svg {...p}><path d="M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6l-8-3Z" /><path d="m9 12 2.2 2.2L15.5 10" /></Svg>
);

export const IconArrowRight = (p) => (
  <Svg {...p}><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></Svg>
);

export const IconCheck = (p) => (
  <Svg {...p}><path d="m4 12 5.5 5.5L20 7" /></Svg>
);

export const IconX = (p) => (
  <Svg {...p}><path d="M6 6l12 12M18 6 6 18" /></Svg>
);

export const IconSpark = (p) => (
  <Svg {...p}><path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l4 4M15 15l4 4M19 5l-4 4M9 15l-4 4" /></Svg>
);

export const IconLock = (p) => (
  <Svg {...p}><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></Svg>
);

export const IconClock = (p) => (
  <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></Svg>
);

export const IconPlus = (p) => (
  <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>
);

export const IconGrid = (p) => (
  <Svg {...p}><rect x="3" y="3" width="7.5" height="7.5" rx="1.5" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" /></Svg>
);

export const IconInbox = (p) => (
  <Svg {...p}><path d="M4 12h4l2 3h4l2-3h4" /><path d="M5.5 5h13l1.5 7v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6l1.5-7Z" /></Svg>
);

export const IconGear = (p) => (
  <Svg {...p}><circle cx="12" cy="12" r="3.2" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.9-1.3-2-3.4-2.2.7a7.5 7.5 0 0 0-2.6-1.5L14 2h-4l-.5 2.3a7.5 7.5 0 0 0-2.6 1.5l-2.2-.7-2 3.4L4.6 10a7.6 7.6 0 0 0 0 3l-1.9 1.3 2 3.4 2.2-.7c.76.66 1.64 1.17 2.6 1.5L10 22h4l.5-2.3a7.5 7.5 0 0 0 2.6-1.5l2.2.7 2-3.4-1.9-1.3Z" /></Svg>
);

export const IconCard = (p) => (
  <Svg {...p}><rect x="2.5" y="5.5" width="19" height="13" rx="2.5" /><path d="M2.5 10h19" /><path d="M6 15h4" /></Svg>
);

export const IconBell = (p) => (
  <Svg {...p}><path d="M7 9a5 5 0 0 1 10 0v4.5l1.8 2.5H5.2L7 13.5V9Z" /><path d="M10 19a2 2 0 0 0 4 0" /></Svg>
);

export const IconLogout = (p) => (
  <Svg {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></Svg>
);

export const IconFolder = (p) => (
  <Svg {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" /></Svg>
);

export const IconUsers = (p) => (
  <Svg {...p}><circle cx="9" cy="8" r="3.3" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M16.5 4.8A3.3 3.3 0 0 1 17 11.3" /><path d="M19 14.3c2.3.6 3.5 2.3 3.5 5.7" /></Svg>
);

export const IconUpload = (p) => (
  <Svg {...p}><path d="M12 16V4M7.5 8.5 12 4l4.5 4.5" /><path d="M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5" /></Svg>
);

export const IconAlert = (p) => (
  <Svg {...p}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17.5h.01" /></Svg>
);

export const IconEye = (p) => (
  <Svg {...p}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></Svg>
);

export const IconInfo = (p) => (
  <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5h.01" /></Svg>
);

export const IconFile = (p) => (
  <Svg {...p}><path d="M6 2.5h8l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 20V4a1.5 1.5 0 0 1 2-1.5Z" /><path d="M14 2.5V7h4" /></Svg>
);

export const IconRefresh = (p) => (
  <Svg {...p}><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></Svg>
);

export const IconSend = (p) => (
  <Svg {...p}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></Svg>
);

export const IconBot = (p) => (
  <Svg {...p}><rect x="4" y="9" width="16" height="10" rx="3" /><path d="M12 9V5" /><circle cx="12" cy="3.5" r="1.3" /><path d="M9 14h.01M15 14h.01" /></Svg>
);

export const IconTrash = (p) => (
  <Svg {...p}><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13" /><path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" /></Svg>
);

export const IconBuilding = (p) => (
  <Svg {...p}><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M8 7h2M8 11h2M8 15h2M14 7h2M14 11h2M14 15h2" /><path d="M10 21v-3h4v3" /></Svg>
);

export const IconSave = (p) => (
  <Svg {...p}><path d="M5 3h12l4 4v14H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M8 3v5h8V3" /><rect x="7" y="13" width="10" height="7" rx="1" /></Svg>
);

export const IconEdit = (p) => (
  <Svg {...p}><path d="M4 20h4L19.5 8.5a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16v4Z" /><path d="M14 6l4 4" /></Svg>
);

export const IconClipboard = (p) => (
  <Svg {...p}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" /><path d="M8.5 11h7M8.5 15h7" /></Svg>
);

export const IconPlug = (p) => (
  <Svg {...p}><path d="M9 2v5M15 2v5M7 7h10v4a5 5 0 0 1-10 0V7Z" /><path d="M12 16v6" /></Svg>
);

export const IconChevronDown = (p) => (
  <Svg {...p}><path d="m6 9 6 6 6-6" /></Svg>
);

export const IconExternal = (p) => (
  <Svg {...p}><path d="M9 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" /><path d="M14 4h6v6M20 4l-10 10" /></Svg>
);

export const IconDoor = IconLogout;

export const IconMute = (p) => (
  <Svg {...p}><path d="M3 9.5v5h4l5 4.5v-14L7 9.5H3Z" /><path d="M16 8l6 8M22 8l-6 8" /></Svg>
);

export const IconPieChart = (p) => (
  <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 3v9h9" /></Svg>
);

export const IconLink = (p) => (
  <Svg {...p}><path d="M9 15 15 9" /><path d="M11 6.5 13 4.5a4 4 0 0 1 5.5 5.5L16.5 12" /><path d="M13 17.5 11 19.5a4 4 0 0 1-5.5-5.5L7.5 12" /></Svg>
);

export const IconList = (p) => (
  <Svg {...p}><path d="M4 6h16M4 12h16M4 18h10" /></Svg>
);
