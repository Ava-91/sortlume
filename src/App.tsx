import { useCallback, useEffect, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { ArrowDownToLine, ArrowLeftRight, ArrowUpRight, Check, ChevronDown, Clock3, File, FileArchive, FileAudio, FileImage, FileText, Folder, FolderOpen, HardDrive, History, Image, LayoutDashboard, LoaderCircle, LockKeyhole, Music2, RefreshCw, Search, Settings2, ShieldCheck, Sparkles, Undo2, Video, X } from "lucide-react";
import type { FileEntry, Operation, PlannedMove, ScanResult } from "./types";

type Tab = "overview" | "rules" | "history";
const fmtSize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : n < 1073741824 ? `${(n/1048576).toFixed(1)} MB` : `${(n/1073741824).toFixed(2)} GB`;
const iconFor = (ext: string) => {
  if (["jpg","jpeg","png","gif","webp","svg","heic","bmp"].includes(ext)) return Image;
  if (["mp3","wav","flac","m4a","ogg"].includes(ext)) return Music2;
  if (["mp4","mov","mkv","avi","webm"].includes(ext)) return Video;
  if (["pdf","doc","docx","txt","md","rtf","odt"].includes(ext)) return FileText;
  if (["zip","rar","7z","tar","gz"].includes(ext)) return FileArchive;
  return File;
};
const categories = ["Documents", "Images", "Videos", "Audio", "Archives", "Other"];

export default function App() {
  const [tab, setTab] = useState<Tab>("overview");
  const [folder, setFolder] = useState("");
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [plan, setPlan] = useState<PlannedMove[]>([]);
  const [history, setHistory] = useState<Operation[]>([]);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<{kind:"success"|"error"|"info";text:string}|null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [showPlan, setShowPlan] = useState(false);

  const refreshHistory = useCallback(async () => {
    try { setHistory(await invoke<Operation[]>("get_history")); } catch { /* app may be running in browser preview */ }
  }, []);
  useEffect(() => { void refreshHistory(); }, [refreshHistory]);

  const chooseFolder = async () => {
    try {
      const picked = await open({ directory: true, multiple: false, title: "Choose a folder to organize" });
      if (typeof picked === "string") await scan(picked);
    } catch (e) { setNotice({kind:"error",text:String(e)}); }
  };
  const scan = async (path = folder) => {
    if (!path) return;
    setLoading(true); setNotice(null); setPlan([]); setShowPlan(false);
    try {
      const result = await invoke<ScanResult>("scan_directory", { path });
      setFolder(result.folder); setFiles(result.files); setSelected(result.files.map(f=>f.path));
      setNotice({kind:"success",text:`Found ${result.files.length} files · ${fmtSize(result.total_size)}`});
    } catch (e) { setNotice({kind:"error",text:String(e)}); }
    finally { setLoading(false); }
  };
  const makePlan = async () => {
    if (!folder) return;
    setLoading(true);
    try {
      const result = await invoke<PlannedMove[]>("preview_organize", { path: folder, selectedPaths: selected });
      setPlan(result); setShowPlan(true);
      setNotice({kind:"info",text:`${result.filter(x=>!x.conflict).length} safe moves ready to review`});
    } catch(e) { setNotice({kind:"error",text:String(e)}); }
    finally { setLoading(false); }
  };
  const applyPlan = async () => {
    const safe = plan.filter(p=>!p.conflict);
    if (!safe.length) return;
    setApplying(true);
    try {
      const count = await invoke<number>("apply_moves", { moves: safe });
      setNotice({kind:"success",text:`Moved ${count} files. Your operation history is updated.`});
      setShowPlan(false); setPlan([]); await scan(folder); await refreshHistory();
    } catch(e) { setNotice({kind:"error",text:String(e)}); }
    finally { setApplying(false); }
  };
  const undo = async (id:number) => {
    try { await invoke("undo_operation", { id }); setNotice({kind:"success",text:"Move successfully undone."}); await scan(folder); await refreshHistory(); }
    catch(e) { setNotice({kind:"error",text:String(e)}); }
  };
  const filtered = useMemo(()=>files.filter(f=>f.name.toLowerCase().includes(query.toLowerCase())),[files,query]);
  const totalSize = files.reduce((a,f)=>a+f.size,0);
  const extCount = new Set(files.map(f=>f.extension)).size;
  const grouped = categories.map(category=>({category,items:plan.filter(p=>p.category===category)})).filter(g=>g.items.length>0);

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Sparkles size={19}/></div><div><strong>sortlume</strong><span>FILE ORGANIZER</span></div></div>
      <div className="side-label">WORKSPACE</div>
      <nav>
        <button className={tab==="overview"?"nav-item active":"nav-item"} onClick={()=>setTab("overview")}><LayoutDashboard size={17}/>Overview</button>
        <button className={tab==="rules"?"nav-item active":"nav-item"} onClick={()=>setTab("rules")}><Settings2 size={17}/>Organization rules</button>
        <button className={tab==="history"?"nav-item active":"nav-item"} onClick={()=>setTab("history")}><History size={17}/>Activity history</button>
      </nav>
      <div className="sidebar-bottom">
        <div className="privacy-card"><div className="privacy-icon"><LockKeyhole size={16}/></div><strong>Your files stay yours.</strong><p>Everything runs locally on this device. No uploads. No accounts. No tracking.</p><div className="privacy-foot"><span className="live-dot"/> LOCAL & PRIVATE</div></div>
        <div className="version">SORTLUME <span>v0.1.0 · EARLY ACCESS</span></div>
      </div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{tab==="overview"?"Overview":tab==="rules"?"Organization rules":"Activity history"}</b></div><div className="top-actions"><div className="secure"><ShieldCheck size={15}/> On-device processing</div><div className="avatar">A</div></div></header>
      <div className="content">
        {tab==="overview" && <>
          <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line"/> A LITTLE MORE ORDER, A LOT LESS EFFORT</div><h1>Your files,<br/><em>in their place.</em></h1><p className="intro">A calmer Downloads folder starts with one small step.<br/>Choose a folder and see what Sortlume can tidy up.</p></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-folder"><Folder size={72} strokeWidth={1.1}/><Sparkles className="hero-spark" size={23}/></div><div className="float-chip chip-a"><FileText size={14}/> Notes.pdf</div><div className="float-chip chip-b"><Image size={14}/> photo.png</div><div className="float-chip chip-c"><Music2 size={14}/> track.mp3</div></div></div>
          <div className="stats-grid"><div className="stat-card"><div className="stat-icon"><FolderOpen size={17}/></div><span>FILES SCANNED</span><strong>{files.length.toLocaleString()}</strong><small>{folder?"In selected folder":"Waiting for a folder"}</small></div><div className="stat-card"><div className="stat-icon mint"><HardDrive size={17}/></div><span>TOTAL SIZE</span><strong>{fmtSize(totalSize)}</strong><small>Local storage footprint</small></div><div className="stat-card"><div className="stat-icon peach"><File size={17}/></div><span>FILE TYPES</span><strong>{extCount}</strong><small>Unique extensions found</small></div><div className="stat-card"><div className="stat-icon lavender"><ArrowDownToLine size={17}/></div><span>RECENT MOVES</span><strong>{history.filter(h=>h.status==="moved").length}</strong><small>Recorded on this device</small></div></div>
          <section className="panel folder-panel"><div className="panel-heading"><div><div className="section-kicker">GET STARTED</div><h2>Choose your workspace</h2><p>Pick a folder to scan. Nothing moves until you review and approve a plan.</p></div><div className="step-pill"><span>01</span> SCAN & REVIEW</div></div><div className="folder-picker"><div className="folder-picker-icon"><FolderOpen size={23}/></div><div className="folder-info"><strong>{folder?folder.split(/[\\/]/).filter(Boolean).pop():"No folder selected yet"}</strong><span>{folder||"Choose a folder on your computer to get started"}</span></div><button className="button secondary" onClick={chooseFolder}><Folder size={16}/> Browse folders</button></div>{folder&&<div className="folder-controls"><button className="button secondary small" onClick={()=>scan()} disabled={loading}><RefreshCw size={14}/> Rescan</button><button className="button primary small" onClick={makePlan} disabled={loading||!files.length}><Sparkles size={15}/> Preview organization <ArrowUpRight size={14}/></button></div>}</section>
          {notice&&<div className={`notice ${notice.kind}`}><span>{notice.kind==="success"?<Check size={15}/>:notice.kind==="error"?<X size={15}/>:<Sparkles size={15}/>}</span>{notice.text}<button onClick={()=>setNotice(null)}><X size={14}/></button></div>}
          {files.length>0&&<section className="panel file-panel"><div className="file-heading"><div><div className="section-kicker">FOLDER CONTENTS</div><h2>What we found <span className="count-badge">{files.length}</span></h2></div><div className="searchbox"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a file..."/></div></div><div className="file-list">{filtered.slice(0,100).map(f=>{const Icon=iconFor(f.extension);return <div className="file-row" key={f.path}><div className="file-type-icon"><Icon size={17}/></div><div className="file-name"><strong>{f.name}</strong><span>{f.extension?f.extension.toUpperCase()+" file":"No extension"}</span></div><span className="file-size">{fmtSize(f.size)}</span><input aria-label={`Select ${f.name}`} type="checkbox" checked={selected.includes(f.path)} onChange={e=>setSelected(s=>e.target.checked?[...s,f.path]:s.filter(p=>p!==f.path))}/></div>})}{filtered.length>100&&<p className="list-foot">Showing first 100 of {filtered.length} files.</p>}</div></section>}
          {showPlan&&<section className="panel plan-panel"><div className="file-heading"><div><div className="section-kicker">REVIEW BEFORE APPLYING</div><h2>Your organization plan</h2><p>Conflicts are skipped. Existing files will never be overwritten.</p></div><button className="icon-button" onClick={()=>setShowPlan(false)}><X size={17}/></button></div>{grouped.map(g=><div className="plan-group" key={g.category}><div className="group-title"><Folder size={15}/>{g.category}<span>{g.items.length} files</span></div>{g.items.map(p=><div className={p.conflict?"plan-row conflict":"plan-row"} key={p.source}><span>{p.file_name}</span><ArrowLeftRight size={14}/><span>{p.destination.split(/[\\/]/).slice(-2).join("/")}</span>{p.conflict&&<small>Already exists</small>}</div>)}</div>)}<div className="plan-footer"><span>{plan.filter(p=>!p.conflict).length} safe · {plan.filter(p=>p.conflict).length} conflicts</span><button className="button primary" onClick={applyPlan} disabled={applying||!plan.some(p=>!p.conflict)}>{applying?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>} Approve & move files</button></div></section>}
        </>}
        {tab==="rules"&&<><div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> MAKE IT YOURS</div><h1>Simple rules.<br/><em>Neat results.</em></h1><p>Sortlume uses clear, predictable file-type rules. The first version keeps these defaults simple and transparent.</p></div><section className="panel rules-panel"><div className="panel-heading"><div><div className="section-kicker">DEFAULT DESTINATIONS</div><h2>Where things belong</h2><p>Files are grouped by their extension. Rules are applied only when you preview and approve.</p></div></div>{[{name:"Documents",ext:"PDF · DOCX · TXT · XLSX · PPTX",icon:FileText},{name:"Images",ext:"PNG · JPG · JPEG · GIF · WEBP · SVG",icon:Image},{name:"Videos",ext:"MP4 · MOV · MKV · AVI · WEBM",icon:Video},{name:"Audio",ext:"MP3 · WAV · FLAC · M4A · OGG",icon:Music2},{name:"Archives",ext:"ZIP · RAR · 7Z · TAR · GZ",icon:FileArchive},{name:"Other",ext:"Files without a recognized extension",icon:File}].map(r=><div className="rule-row" key={r.name}><div className="rule-icon"><r.icon size={18}/></div><div><strong>{r.name}</strong><span>{r.ext}</span></div><div className="rule-destination"><Folder size={14}/>{r.name}<ChevronDown size={13}/></div></div>)}</section><div className="hint-card"><Sparkles size={18}/><div><strong>Custom rules are on the roadmap.</strong><p>Extension, filename, and regular-expression rules with priorities and a preview for every change are planned for a future release.</p></div></div></>}
        {tab==="history"&&<><div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> YOUR ACTIVITY, YOUR CONTROL</div><h1>A clear trail<br/><em>of every move.</em></h1><p>Every successful organization is recorded locally. Undo is available when it is safe to restore the original location.</p></div><section className="panel history-panel"><div className="panel-heading"><div><div className="section-kicker">OPERATION JOURNAL</div><h2>Recent activity <span className="count-badge">{history.length}</span></h2></div><button className="button secondary small" onClick={refreshHistory}><RefreshCw size={14}/> Refresh</button></div>{history.length===0?<div className="empty-state"><div className="empty-icon"><Clock3 size={24}/></div><strong>Nothing moved. Nothing lost.</strong><p>Your completed file operations will appear here.</p></div>:history.map(h=><div className="history-row" key={h.id}><div className="history-icon"><ArrowLeftRight size={16}/></div><div className="history-details"><strong>{h.file_name}</strong><span>{h.source} <ArrowLeftRight size={11}/> {h.destination}</span><small>{new Date(h.created_at).toLocaleString()}</small></div><span className={h.status==="moved"?"status moved":"status"}>{h.status}</span>{h.status==="moved"&&<button className="button secondary small undo-button" onClick={()=>undo(h.id)}><Undo2 size={14}/> Undo</button>}</div>)}</section></>}
        <footer className="footer"><span>MADE FOR A LITTLE MORE CLARITY.</span><span><LockKeyhole size={12}/> YOUR FILES NEVER LEAVE YOUR DEVICE</span></footer>
      </div>
    </main>
    {loading&&<div className="loading-indicator"><LoaderCircle className="spin" size={16}/> Working locally…</div>}
  </div>;
}