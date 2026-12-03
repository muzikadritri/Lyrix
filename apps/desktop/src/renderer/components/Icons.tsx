export {
  ArrowUpRight,
  AudioLines,
  Captions,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleStop,
  CircleX,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  Disc3,
  Ellipsis,
  EighthNote,
  ExternalLink,
  Eye,
  EyeOff,
  FileMusic,
  FolderOpen,
  GripVertical,
  Heart,
  House,
  Info,
  Keyboard,
  KeyRound,
  Library,
  Link,
  ListMusic,
  ListPlus,
  LoaderCircle,
  LogOut,
  Maximize2,
  MicVocal,
  Minimize2,
  Minus,
  Monitor,
  MonitorPlay,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Sun,
  Trash,
  Type,
  User,
  WifiOff,
  X,
} from 'lucide-react';

/** Small "plays on YouTube" mark for badges (attribution, not a control). */
export function YouTubeMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="yt-mark">
      <rect x="1" y="5" width="22" height="14" rx="4" fill="#FF0033" />
      <path d="M10 9v6l5-3z" fill="#fff" />
    </svg>
  );
}

/** The Lyrix mark: three lyric lines, the middle one mid-karaoke. */
export function LogoMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 484) / 624} viewBox="200 270 624 484" aria-hidden="true">
      <defs>
        <linearGradient id="lyrix-ember" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FF8A4C" />
          <stop offset="1" stopColor="#FF3D5E" />
        </linearGradient>
      </defs>
      <rect x="212" y="284" width="440" height="76" rx="38" fill="currentColor" fillOpacity="0.5" />
      <rect x="212" y="466" width="600" height="92" rx="46" fill="#FF5C3D" fillOpacity="0.3" />
      <rect x="212" y="466" width="392" height="92" rx="46" fill="url(#lyrix-ember)" />
      <rect x="212" y="664" width="330" height="76" rx="38" fill="currentColor" fillOpacity="0.5" />
    </svg>
  );
}

/* Windows 11 caption-button glyphs (Segoe Fluent style, 10px, 1px strokes). */
export function GlyphMinimize() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0 5.5h10" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
export function GlyphMaximize() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="0.5" y="0.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
export function GlyphRestore() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="0.5" y="2.5" width="7" height="7" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M2.5 2.5V1.8c0-.7.6-1.3 1.3-1.3h4.4c.7 0 1.3.6 1.3 1.3v4.4c0 .7-.6 1.3-1.3 1.3h-.7" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
export function GlyphClose() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
