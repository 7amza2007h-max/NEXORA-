import { Bell, CalendarDays, Clapperboard, Gamepad2, Home, LayoutDashboard, LayoutGrid, Menu, MessageSquare, Mic, MonitorPlay, Puzzle, Radar, Radio, Settings, ShieldCheck, ShoppingBag, Sparkles, Swords, Target, Trophy, UserRound, Users, UsersRound, Video, Zap, type LucideIcon } from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  Home, 'Games Library': LayoutGrid, 'Find Squad': UsersRound, 'Gamer Match': Zap, Tournaments: Trophy, Challenges: Target, 'Game Radar': Radar,
  'Live Now': Radio, Streamers: Video, 'Zom Short': Clapperboard, 'Watch Party': MonitorPlay, 'Clip Battle': Swords, 'Stream Schedule': CalendarDays,
  Communities: Users, Messages: MessageSquare, 'Voice Rooms': Mic, 'Talent Arena': Sparkles, 'Gaming Market': ShoppingBag,
  'My Profile': UserRound, Notifications: Bell, Settings, 'Creator Dashboard': LayoutDashboard, 'Admin Dashboard': ShieldCheck, Menu
};

export default function Icon({ name }: { name: string }) {
  const Glyph = ICONS[name] ?? (name.startsWith('custom:') ? Puzzle : Gamepad2);
  return <span aria-hidden="true" className="icon"><Glyph size={19} strokeWidth={1.8} /></span>;
}
