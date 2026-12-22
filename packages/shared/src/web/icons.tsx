import {
  Banknote, BellRing, BedDouble, Briefcase, CalendarDays, Clock3, Compass, Drumstick, Droplet, Heart, IdCard, Info, Landmark, MapPin, Cross,
  MessageCircle, Settings, Shield, ShoppingBag, Sparkles, Star, Thermometer, Users, UsersRound, UtensilsCrossed, Zap, Activity, Trophy, Megaphone,
  type LucideIcon,
} from 'lucide-react';
import type { HudIcon, PhoneAppId } from '../ui.ts';

export const HUD_ICON_COMPONENTS: Record<HudIcon, LucideIcon | null> = {
  heart: Heart, drumstick: Drumstick, drop: Droplet, bolt: Zap, shield: Shield, star: Star, thermometer: Thermometer, compass: Compass,
  pin: MapPin, id: IdCard, cash: Banknote, bank: Landmark, clock: Clock3, calendar: CalendarDays, bell: BellRing, status: Activity,
  cross: Cross, utensils: UtensilsCrossed, none: null,
};

/** Original app icons: a gradient tile with a simple glyph. No third-party app artwork. */
export const APP_STYLE: Record<PhoneAppId, { icon: LucideIcon; from: string; to: string }> = {
  messages: { icon: MessageCircle, from: '#22c55e', to: '#0f766e' },
  contacts: { icon: Users, from: '#a78bfa', to: '#6d28d9' },
  social: { icon: Megaphone, from: '#60a5fa', to: '#1d4ed8' },
  bank: { icon: Landmark, from: '#34d399', to: '#047857' },
  jobs: { icon: Briefcase, from: '#fbbf24', to: '#b45309' },
  properties: { icon: BedDouble, from: '#fb7185', to: '#be123c' },
  shop: { icon: ShoppingBag, from: '#f472b6', to: '#a21caf' },
  orgs: { icon: UsersRound, from: '#818cf8', to: '#3730a3' },
  missions: { icon: Trophy, from: '#fcd34d', to: '#d97706' },
  info: { icon: Info, from: '#38bdf8', to: '#0369a1' },
  settings: { icon: Settings, from: '#9ca3af', to: '#4b5563' },
};

export function AppIcon({ id, size = 52 }: { id: PhoneAppId; size?: number }) {
  const style = APP_STYLE[id] ?? { icon: Sparkles, from: '#8b5cf6', to: '#4c1d95' };
  const Glyph = style.icon;
  return (
    <span className="app-icon" style={{ width: size, height: size, background: `linear-gradient(160deg, ${style.from}, ${style.to})`, borderRadius: size * 0.27 }}>
      <Glyph size={size * 0.52} strokeWidth={2.2} />
    </span>
  );
}
