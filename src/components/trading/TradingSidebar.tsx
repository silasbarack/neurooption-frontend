import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  Award,
  CandlestickChart,
  ChartNoAxesColumn,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
  ClipboardList,
  History,
  Trophy,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";

const items: Array<[LucideIcon, string, string?]> = [
  [CandlestickChart, "Trade", "/trading"],
  [ChartNoAxesColumn, "Markets", "/markets"],
  [Wallet, "Finance", "/finance"],
  [ClipboardList, "Open", "/open-trades"],
  [History, "History", "/history"],
  [Users, "Social", "/social-trading"],
  [Trophy, "Tournaments", "/tournaments"],
  [Award, "Achievements", "/achievements"],
  [UserRound, "Profile", "/profile"],
  [CircleHelp, "Support", "/help"],
];

const COLLAPSED_KEY = "neurooption_nav_collapsed";

function initialCollapsed() {
  try {
    const saved = localStorage.getItem(COLLAPSED_KEY);
    if (saved !== null) return saved === "1";
  } catch {
    // Storage can be unavailable (private mode); fall back to the screen width.
  }
  return typeof window !== "undefined" && window.innerWidth < 1560;
}

export default function TradingSidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  function toggle() {
    setCollapsed((value) => {
      try { localStorage.setItem(COLLAPSED_KEY, value ? "0" : "1"); } catch { /* not saved */ }
      return !value;
    });
  }

  return (
    <aside className={`nt-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Platform navigation">
      {items.map(([Icon, label, path]) => (
        <button
          key={label}
          type="button"
          className={path && location.pathname === path ? "active" : ""}
          onClick={path ? () => navigate(path) : undefined}
          disabled={!path}
          title={path ? label : `${label} (coming soon)`}
          aria-current={path && location.pathname === path ? "page" : undefined}
        >
          <span><Icon size={19} strokeWidth={1.9} aria-hidden="true" /></span>
          <small>{label}</small>
        </button>
      ))}
      <button
        type="button"
        className="nt-sidebar-toggle"
        onClick={toggle}
        aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
        aria-expanded={!collapsed}
        title={collapsed ? "Expand navigation" : "Collapse navigation"}
      >
        <span>{collapsed ? <ChevronsRight size={18} aria-hidden="true" /> : <ChevronsLeft size={18} aria-hidden="true" />}</span>
        <small>Collapse</small>
      </button>
    </aside>
  );
}
