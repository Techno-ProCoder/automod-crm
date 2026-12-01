import React from "react";
import {
  ClipboardList,
  ShieldCheck,
  Users,
  Package,
  Wrench,
  Clock,
  BarChart3,
  Calendar,
  LayoutGrid,
} from "lucide-react";

const MAP = {
  clipboard: ClipboardList,
  shield: ShieldCheck,
  users: Users,
  box: Package,
  wrench: Wrench,
  clock: Clock,
  chart: BarChart3,
  calendar: Calendar,
  grid: LayoutGrid,
};

export default function Icon({ name, size = 16, ...rest }) {
  const Cmp = MAP[name] || LayoutGrid;
  return <Cmp size={size} {...rest} />;
}
