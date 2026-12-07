import { ShieldCheck } from "lucide-react";

type Tab = "overview" | "rules" | "history";
type TopbarProps = { tab: Tab };

const tabTitles: Record<Tab, string> = {
  overview: "Overview",
  rules: "Organization rules",
  history: "Activity history",
};

export function Topbar({ tab }: TopbarProps) {
  return (
    <header className="topbar">
      <div className="breadcrumb">Workspace <span>/</span> <b>{tabTitles[tab]}</b></div>
      <div className="top-actions">
        <div className="secure"><ShieldCheck size={15}/> On-device processing</div>
        <div className="workspace-mode"><span className="mode-indicator"/> LOCAL MODE</div>
      </div>
    </header>
  );
}
