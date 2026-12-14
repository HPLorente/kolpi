import {
  Award,
  Clock,
  Gift,
  Percent,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";

export type BenefitIconKey =
  | "percent"
  | "sparkles"
  | "award"
  | "users"
  | "gift"
  | "clock";

export const BENEFIT_ICON_OPTIONS: {
  key: BenefitIconKey;
  label: string;
  icon: LucideIcon;
}[] = [
  { key: "percent", label: "Discount", icon: Percent },
  { key: "sparkles", label: "Gear / Perk", icon: Sparkles },
  { key: "award", label: "Loyalty", icon: Award },
  { key: "users", label: "Guest Pass", icon: Users },
  { key: "gift", label: "Reward", icon: Gift },
  { key: "clock", label: "Priority", icon: Clock },
];

const ICON_MAP: Record<BenefitIconKey, LucideIcon> = {
  percent: Percent,
  sparkles: Sparkles,
  award: Award,
  users: Users,
  gift: Gift,
  clock: Clock,
};

export function getBenefitIcon(key: BenefitIconKey): LucideIcon {
  return ICON_MAP[key] ?? Gift;
}
