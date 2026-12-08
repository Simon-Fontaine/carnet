/**
 * Carnet's icons, by what they mean. The shapes are Papicons glyphs
 * (packages/core/src/papicons.ts), a few of our own (glyphs.ts, and below),
 * drawn by the shared Icon component.
 */
import { Sun } from "@carnet/core/glyphs";
import { Icon as Base, type Glyph, type IconSize } from "@carnet/core/icon";
import {
  Add,
  AlertTriangle,
  Archive,
  ArrowDownBox,
  ArrowLeft,
  ArrowRight,
  ArrowRightUp,
  ArrowUp,
  ArrowUpBox,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ColorTheme,
  Cross,
  Dots,
  ExternalLink,
  Folder,
  Gears,
  Globe,
  GraduationHat,
  Grid,
  Link,
  List,
  Lock,
  Mail,
  MapPin,
  Menu,
  Moon,
  Newspaper,
  Paper,
  PenAlt,
  Search,
  Sparkles,
  Sunrise,
  Tasks,
  TextBubble,
  Trash,
  User,
} from "@carnet/core/papicons";

// Papicons has no undo or redo arrow: these two are drawn as strokes of the
// same weight as its shapes.
const Undo: Glyph = [
  { d: "M9 14 4 9l5-5", stroke: true },
  { d: "M4 9h10.5a5.5 5.5 0 0 1 0 11H11", stroke: true },
];
const Redo: Glyph = [
  { d: "m15 14 5-5-5-5", stroke: true },
  { d: "M20 9H9.5a5.5 5.5 0 0 0 0 11H13", stroke: true },
];
// Moving an item one place up or down in a list.
const MoveUp: Glyph = [
  { d: "M12 19V5", stroke: true },
  { d: "m6 11 6-6 6 6", stroke: true },
];
const MoveDown: Glyph = [
  { d: "M12 5v14", stroke: true },
  { d: "m6 13 6 6 6-6", stroke: true },
];
const Printer: Glyph = [
  { d: "M6 9V4h12v5", stroke: true },
  {
    d: "M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2",
    stroke: true,
  },
  { d: "M6 14h12v6H6z", stroke: true },
];
const EyeOff: Glyph = [
  { d: "M3 3l18 18", stroke: true },
  { d: "M10.6 10.6a2 2 0 0 0 2.8 2.8", stroke: true },
  {
    d: "M9.9 5.1A10.4 10.4 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-4.1 4.9",
    stroke: true,
  },
  {
    d: "M6.2 6.2A18 18 0 0 0 2 12s4 7 10 7a10.4 10.4 0 0 0 4.8-1.2",
    stroke: true,
  },
];
const Sliders: Glyph = [
  { d: "M4 6h16M4 12h16M4 18h16", stroke: true },
  { d: "M8 4v4M16 10v4M10 16v4", stroke: true },
];
const ChevronLeft: Glyph = [{ d: "m15 18-6-6 6-6", stroke: true }];
const Clock: Glyph = [
  { d: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", stroke: true },
  { d: "M12 7v5l3 2", stroke: true },
];
const Info: Glyph = [
  { d: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", stroke: true },
  { d: "M12 11v5", stroke: true },
  { d: "M12 8h.01", stroke: true },
];
const Stop: Glyph = [
  {
    d: "M7 9a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9Z",
  },
];
const NewChat: Glyph = [
  {
    d: "M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6",
    stroke: true,
  },
  { d: "M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z", stroke: true },
];
const PanelLeft: Glyph = [
  {
    d: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    stroke: true,
  },
  { d: "M9 4v16", stroke: true },
];

const glyphs = {
  logo: Bookmark,
  today: Sunrise,
  applications: List,
  activities: Calendar,
  documents: Paper,
  profile: User,
  report: Newspaper,
  settings: Gears,
  plus: Add,
  pen: PenAlt,
  trash: Trash,
  copy: Paper,
  send: Mail,
  download: ArrowDownBox,
  print: Printer,
  eyeOff: EyeOff,
  sliders: Sliders,
  upload: ArrowUpBox,
  publish: ArrowUpBox,
  undo: Undo,
  redo: Redo,
  moveUp: MoveUp,
  moveDown: MoveDown,
  restore: Undo,
  sparkles: Sparkles,
  search: Search,
  archive: Archive,
  external: ExternalLink,
  link: Link,
  more: Dots,
  grip: Menu,
  x: Cross,
  stop: Stop,
  newChat: NewChat,
  panelLeft: PanelLeft,
  chat: TextBubble,
  globe: Globe,
  school: GraduationHat,
  arrowUp: ArrowUp,
  arrowRightUp: ArrowRightUp,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  chevronDown: ChevronDown,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  calendar: Calendar,
  clock: Clock,
  info: Info,
  pin: MapPin,
  folder: Folder,
  sheet: Grid,
  lock: Lock,
  check: Check,
  done: Tasks,
  warning: AlertTriangle,
  sun: Sun,
  moon: Moon,
  system: ColorTheme,
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof glyphs;

export function Icon({
  name,
  size,
  label,
  className,
}: {
  name: IconName;
  size?: IconSize;
  label?: string;
  className?: string;
}) {
  return (
    <Base
      glyph={glyphs[name]}
      size={size}
      label={label}
      className={className}
    />
  );
}
