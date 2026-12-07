import { History, LayoutDashboard, LockKeyhole, Settings2 } from "lucide-react";

type Tab = "overview" | "rules" | "history";
type SidebarProps = { tab: Tab; onTabChange: (tab: Tab) => void };

export function Sidebar({ tab, onTabChange }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" className="brand-symbol"><rect x="4.5" y="5" width="23" height="22" rx="6"/><path d="M10 11.5h12M10 16h8M10 20.5h6"/><path d="m20.5 21 2 2 4-5"/></svg></div><div className="brand-copy"><strong>sortlume</strong><span>LOCAL FILE ORGANIZER</span></div></div>
      <div className="side-label">WORKSPACE</div>
      <nav aria-label="Main navigation">
        <button className={tab === "overview" ? "nav-item active" : "nav-item"} aria-current={tab === "overview" ? "page" : undefined} title="Overview" onClick={() => onTabChange("overview")}><LayoutDashboard size={17}/>Overview</button>
        <button className={tab === "rules" ? "nav-item active" : "nav-item"} aria-current={tab === "rules" ? "page" : undefined} title="Organization rules" onClick={() => onTabChange("rules")}><Settings2 size={17}/>Organization rules</button>
        <button className={tab === "history" ? "nav-item active" : "nav-item"} aria-current={tab === "history" ? "page" : undefined} title="Activity history" onClick={() => onTabChange("history")}><History size={17}/>Activity history</button>
      </nav>
      <div className="sidebar-bottom">
        <div className="privacy-card"><div className="privacy-icon"><LockKeyhole size={16}/></div><strong>Nothing moves by itself.</strong><p>Sortlume shows you what will happen. You choose what gets moved.</p><div className="privacy-foot"><span className="live-dot"/> LOCAL BY DESIGN</div></div>
        <div className="version">SORTLUME <span>v0.1.0 · EARLY ACCESS</span></div>
      </div>
    </aside>
  );
}
