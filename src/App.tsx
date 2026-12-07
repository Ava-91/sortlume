import { useCallback, useEffect, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeftRight, Check, Clock3, File, FileArchive, FileText, Folder, FolderOpen, History, Image, LayoutDashboard, LoaderCircle, LockKeyhole, Music2, RefreshCw, Search, Settings2, ShieldCheck, Undo2, Video, X } from "lucide-react";
import type { FileEntry, Operation, PlannedMove, ScanResult } from "./types";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";

type Tab = "overview" | "rules" | "history";
type OrganizingRule = { name: string; extensions: string[]; priority: number };
const isDesktop = "__TAURI_INTERNALS__" in window;
const fmtSize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : n < 1073741824 ? `${(n/1048576).toFixed(1)} MB` : `${(n/1073741824).toFixed(2)} GB`;
const iconFor = (ext: string) => {
  if (["jpg","jpeg","png","gif","webp","svg","heic","bmp"].includes(ext)) return Image;
  if (["mp3","wav","flac","m4a","ogg"].includes(ext)) return Music2;
  if (["mp4","mov","mkv","avi","webm"].includes(ext)) return Video;
  if (["pdf","doc","docx","txt","md","rtf","odt"].includes(ext)) return FileText;
  if (["zip","rar","7z","tar","gz"].includes(ext)) return FileArchive;
  return File;
};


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
  const [planSelected, setPlanSelected] = useState<string[]>([]);
  const [rules, setRules] = useState<OrganizingRule[]>([]);
  const [savedRules, setSavedRules] = useState<OrganizingRule[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyStatus, setHistoryStatus] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [lastScanAt, setLastScanAt] = useState<number | null>(null);
  const [lastFolderChangeAt, setLastFolderChangeAt] = useState<number | null>(null);
  const [newRuleName, setNewRuleName] = useState("");
  const [newRuleExtensions, setNewRuleExtensions] = useState("");
  const [watching, setWatching] = useState(false);
  const [visibleFileCount, setVisibleFileCount] = useState(100);

  const refreshHistory = useCallback(async () => {
    try { setHistory(await invoke<Operation[]>("get_history")); } catch { /* app may be running in browser preview */ }
  }, []);
  const refreshRules = useCallback(async () => {
    if (!isDesktop) return;
    try {
      const loaded = await invoke<OrganizingRule[]>("list_organizing_rules");
      setRules(loaded);
      setSavedRules(loaded);
    } catch (error) {
      setNotice({ kind: "error", text: String(error) });
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
    void refreshRules();
  }, [refreshHistory, refreshRules]);

  const chooseFolder = async () => {
    try {
      const picked = await open({ directory: true, multiple: false, title: "Choose a folder to organize" });
      if (typeof picked === "string") {
        if (watching) {
          await invoke("stop_folder_watch");
          setWatching(false);
        }
        await scan(picked, false);
      }
    } catch (e) { setNotice({kind:"error",text:String(e)}); }
  };
  const scan = useCallback(async (path = folder, preserveSelection = false, quiet = false) => {
    if (!path) return;
    setLoading(true); if (!quiet) setNotice(null); setPlan([]); setPlanSelected([]); setShowPlan(false);
    try {
      const result = await invoke<ScanResult>("scan_directory", { path });
      setFolder(result.folder);
      setFiles(result.files);
      setLastScanAt(Date.now());
      setVisibleFileCount(100);
      const availablePaths = new Set(result.files.map(file => file.path));
      setSelected(current => preserveSelection ? current.filter(item => availablePaths.has(item)) : []);
      if (!quiet) setNotice({kind:"success",text:`Found ${result.files.length} files · ${fmtSize(result.total_size)}`});
    } catch (e) { if (!quiet) setNotice({kind:"error",text:String(e)}); else setNotice({kind:"error",text:"Folder refresh failed: "+String(e)}); }
    finally { setLoading(false); }
  }, [folder]);

  const saveRules = async () => {
    if (ruleErrors.length) { setNotice({ kind: "error", text: "Fix the rule issues shown below before saving." }); return; }
    setLoading(true);
    try {
      const saved = await invoke<OrganizingRule[]>("save_organizing_rules", { rules });
      setRules(saved);
      setSavedRules(saved);
      if (folder) await scan(folder, true);
      setNotice({ kind: "success", text: "Your organizing rules were saved on this device." });
    } catch (error) {
      setNotice({ kind: "error", text: String(error) });
    } finally {
      setLoading(false);
    }
  };

  const updateRule = (index: number, patch: Partial<OrganizingRule>) => setRules(current => current.map((rule,i) => i === index ? { ...rule, ...patch } : rule));
  const addRule = () => {
    const name = newRuleName.trim();
    const extensions = newRuleExtensions.split(",").map(value => value.trim().replace(/^\./, "").toLowerCase()).filter(Boolean);
    if (!name || extensions.length === 0) {
      setNotice({ kind: "error", text: "Enter a category name and at least one comma-separated extension." });
      return;
    }
    const nextPriority = rules.reduce((maximum, rule) => Math.max(maximum, rule.priority), 0) + 10;
    setRules(current => [...current, { name, extensions, priority: nextPriority }]);
    setNewRuleName("");
    setNewRuleExtensions("");
    setNotice({ kind: "info", text: "Category added to the draft. Save your changes to use it." });
  };

  const selectVisibleEligible = () => setSelected(current => [...new Set([...current, ...visibleEligible.map(file => file.path)])]);
  const invertVisibleEligible = () => {
    const paths = new Set(visibleEligible.map(file => file.path));
    setSelected(current => [...current.filter(path => !paths.has(path)), ...visibleEligible.filter(file => !selected.includes(file.path)).map(file => file.path)]);
  };
  const togglePlanItem = (source: string, checked: boolean) => setPlanSelected(current => checked ? [...current, source] : current.filter(path => path !== source));

  const toggleWatching = async () => {
    if (!folder || !isDesktop) return;
    try {
      if (watching) {
        await invoke("stop_folder_watch");
        setWatching(false);
        setNotice({ kind: "info", text: "Folder monitoring stopped." });
      } else {
        await invoke("start_folder_watch", { path: folder });
        setWatching(true);
        setLastFolderChangeAt(null);
        setNotice({ kind: "success", text: "Monitoring is on. New files refresh the list but remain unselected; nothing moves automatically." });
      }
    } catch (error) {
      setNotice({ kind: "error", text: String(error) });
    }
  };

  useEffect(() => {
    if (!watching || !folder || !isDesktop) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    let debounce: number | undefined;

    void listen("folder-changed", () => {
      if (debounce !== undefined) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        if (active) { setLastFolderChangeAt(Date.now()); void scan(folder, true, true); }
      }, 650);
    }).then(stop => {
      if (active) unlisten = stop;
      else stop();
    }).catch(error => {
      if (active) setNotice({ kind: "error", text: String(error) });
    });

    return () => {
      active = false;
      if (debounce !== undefined) window.clearTimeout(debounce);
      unlisten?.();
    };
  }, [watching, folder, scan]);
  const makePlan = async () => {
    if (!folder) return;
    setLoading(true);
    try {
      const result = await invoke<PlannedMove[]>("preview_organize", { path: folder, selectedPaths: selected });
      setPlan(result);
      setPlanSelected(result.filter(item => !item.conflict).map(item => item.source));
      setShowPlan(true);
      setNotice({kind:"info",text:`${result.filter(x=>!x.conflict).length} safe moves ready to review`});
    } catch(e) { setNotice({kind:"error",text:String(e)}); }
    finally { setLoading(false); }
  };
  const applyPlan = async () => {
    const safe = plan.filter(p=>!p.conflict && planSelected.includes(p.source));
    if (!safe.length) return;
    if (!window.confirm("Move " + safe.length + " selected files? Existing files will never be overwritten.")) return;
    setApplying(true);
    try {
      const count = await invoke<number>("apply_moves", { moves: safe });
      setShowPlan(false); setPlan([]); setPlanSelected([]); await scan(folder, true, true); await refreshHistory();
      setNotice({kind:"success",text:`Moved ${count} files. Your operation history is updated.`});
    } catch(e) {
      // A later OS-level failure can happen after earlier files have moved.
      await refreshHistory();
      await scan(folder, true);
      setNotice({kind:"error",text:String(e)});
    }
    finally { setApplying(false); }
  };
  const undo = async (id:number) => {
    try {
      await invoke("undo_operation", { id });
      await scan(folder, true, true);
      await refreshHistory();
      setNotice({kind:"success",text:"Move successfully undone."});
    } catch(e) { setNotice({kind:"error",text:String(e)}); }
  };
  const ruleForExtension = (extension: string) => rules.filter(rule => rule.extensions.some(value => value.replace(/^\./, "").toLowerCase() === extension.toLowerCase())).sort((a,b) => a.priority-b.priority)[0];
  const eligibleFiles = files.filter(file => Boolean(ruleForExtension(file.extension)));
  const filtered = useMemo(()=>files.filter(file=>{
    const category = rules.find(rule => rule.extensions.some(value => value.replace(/^\./, "").toLowerCase() === file.extension.toLowerCase()))?.name ?? "Unmatched";
    return file.name.toLowerCase().includes(query.toLowerCase()) && (categoryFilter === "all" || category === categoryFilter);
  }),[files,query,categoryFilter,rules]);
  const visibleFiles = filtered.slice(0,visibleFileCount);
  const visibleEligible = visibleFiles.filter(file => Boolean(ruleForExtension(file.extension)));
  const totalSize = files.reduce((a,f)=>a+f.size,0);
  const extCount = new Set(files.map(f=>f.extension)).size;
  const grouped = [...new Set(plan.map(item => item.category))].map(category=>({category,items:plan.filter(p=>p.category===category)}));
  const rulesDirty = JSON.stringify(rules) !== JSON.stringify(savedRules);
  const ruleErrors = (() => {
    const errors: string[] = [];
    const names = new Set<string>();
    const extensions = new Map<string,string>();
    for (const rule of rules) {
      const name = rule.name.trim();
      if (!name || name !== rule.name || name.length > 32 || !/^[a-zA-Z0-9 _-]+$/.test(name) || name.toLowerCase() === "other") errors.push("Invalid folder name: " + (rule.name || "Untitled"));
      if (names.has(name.toLowerCase())) errors.push("Duplicate category name: " + name);
      names.add(name.toLowerCase());
      if (!Number.isInteger(rule.priority) || rule.priority < 0 || rule.priority > 1000) errors.push("Priority for " + name + " must be 0–1000.");
      if (!rule.extensions.length) errors.push(name + " needs at least one extension.");
      for (const raw of rule.extensions) {
        const ext = raw.trim().replace(/^\./, "").toLowerCase();
        if (!/^[a-z0-9]{1,12}$/.test(ext)) errors.push("Invalid extension in " + name + ": " + raw);
        if (extensions.has(ext)) errors.push("." + ext + " is assigned to both " + extensions.get(ext) + " and " + name + ".");
        else extensions.set(ext,name);
      }
    }
    return [...new Set(errors)];
  })();
  const historyFiltered = history.filter(item => {
    const value = (item.file_name + " " + item.source + " " + item.destination).toLowerCase();
    return value.includes(historyQuery.toLowerCase()) && (historyStatus === "all" || item.status === historyStatus);
  });
  const safePlanCount = plan.filter(item => !item.conflict && planSelected.includes(item.source)).length;
  const conflictCount = plan.filter(item => item.conflict).length;

  useEffect(() => {
    const eligiblePaths = new Set(eligibleFiles.map(file => file.path));
    setSelected(current => current.filter(path => eligiblePaths.has(path)));
  }, [files, rules]);

  return <div className="app-shell">
    <Sidebar tab={tab} onTabChange={setTab} />
    <main className="main">
      <Topbar tab={tab} />llback, useEffect, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeftRight, Check, Clock3, File, FileArchive, FileText, Folder, FolderOpen, History, Image, LayoutDashboard, LoaderCircle, LockKeyhole, Music2, RefreshCw, Search, Settings2, ShieldCheck, Undo2, Video, X } from "lucide-react";
import type { FileEntry, Operation, PlannedMove, ScanResult } from "./types";

type Tab = "overview" | "rules" | "history";
type OrganizingRule = { name: string; extensions: string[]; priority: number };
const isDesktop = "__TAURI_INTERNALS__" in window;
const fmtSize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : n < 1073741824 ? `${(n/1048576).toFixed(1)} MB` : `${(n/1073741824).toFixed(2)} GB`;
const iconFor = (ext: string) => {
  if (["jpg","jpeg","png","gif","webp","svg","heic","bmp"].includes(ext)) return Image;
  if (["mp3","wav","flac","m4a","ogg"].includes(ext)) return Music2;
  if (["mp4","mov","mkv","avi","webm"].includes(ext)) return Video;
  if (["pdf","doc","docx","txt","md","rtf","odt"].includes(ext)) return FileText;
  if (["zip","rar","7z","tar","gz"].includes(ext)) return FileArchive;
  return File;
};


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
  const [planSelected, setPlanSelected] = useState<string[]>([]);
  const [rules, setRules] = useState<OrganizingRule[]>([]);
  const [savedRules, setSavedRules] = useState<OrganizingRule[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyStatus, setHistoryStatus] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [lastScanAt, setLastScanAt] = useState<number | null>(null);
  const [lastFolderChangeAt, setLastFolderChangeAt] = useState<number | null>(null);
  const [newRuleName, setNewRuleName] = useState("");
  const [newRuleExtensions, setNewRuleExtensions] = useState("");
  const [watching, setWatching] = useState(false);
  const [visibleFileCount, setVisibleFileCount] = useState(100);

  const refreshHistory = useCallback(async () => {
    try { setHistory(await invoke<Operation[]>("get_history")); } catch { /* app may be running in browser preview */ }
  }, []);
  const refreshRules = useCallback(async () => {
    if (!isDesktop) return;
    try {
      const loaded = await invoke<OrganizingRule[]>("list_organizing_rules");
      setRules(loaded);
      setSavedRules(loaded);
    } catch (error) {
      setNotice({ kind: "error", text: String(error) });
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
    void refreshRules();
  }, [refreshHistory, refreshRules]);

  const chooseFolder = async () => {
    try {
      const picked = await open({ directory: true, multiple: false, title: "Choose a folder to organize" });
      if (typeof picked === "string") {
        if (watching) {
          await invoke("stop_folder_watch");
          setWatching(false);
        }
        await scan(picked, false);
      }
    } catch (e) { setNotice({kind:"error",text:String(e)}); }
  };
  const scan = useCallback(async (path = folder, preserveSelection = false, quiet = false) => {
    if (!path) return;
    setLoading(true); if (!quiet) setNotice(null); setPlan([]); setPlanSelected([]); setShowPlan(false);
    try {
      const result = await invoke<ScanResult>("scan_directory", { path });
      setFolder(result.folder);
      setFiles(result.files);
      setLastScanAt(Date.now());
      setVisibleFileCount(100);
      const availablePaths = new Set(result.files.map(file => file.path));
      setSelected(current => preserveSelection ? current.filter(item => availablePaths.has(item)) : []);
      if (!quiet) setNotice({kind:"success",text:`Found ${result.files.length} files · ${fmtSize(result.total_size)}`});
    } catch (e) { if (!quiet) setNotice({kind:"error",text:String(e)}); else setNotice({kind:"error",text:"Folder refresh failed: "+String(e)}); }
    finally { setLoading(false); }
  }, [folder]);

  const saveRules = async () => {
    if (ruleErrors.length) { setNotice({ kind: "error", text: "Fix the rule issues shown below before saving." }); return; }
    setLoading(true);
    try {
      const saved = await invoke<OrganizingRule[]>("save_organizing_rules", { rules });
      setRules(saved);
      setSavedRules(saved);
      if (folder) await scan(folder, true);
      setNotice({ kind: "success", text: "Your organizing rules were saved on this device." });
    } catch (error) {
      setNotice({ kind: "error", text: String(error) });
    } finally {
      setLoading(false);
    }
  };

  const updateRule = (index: number, patch: Partial<OrganizingRule>) => setRules(current => current.map((rule,i) => i === index ? { ...rule, ...patch } : rule));
  const addRule = () => {
    const name = newRuleName.trim();
    const extensions = newRuleExtensions.split(",").map(value => value.trim().replace(/^\./, "").toLowerCase()).filter(Boolean);
    if (!name || extensions.length === 0) {
      setNotice({ kind: "error", text: "Enter a category name and at least one comma-separated extension." });
      return;
    }
    const nextPriority = rules.reduce((maximum, rule) => Math.max(maximum, rule.priority), 0) + 10;
    setRules(current => [...current, { name, extensions, priority: nextPriority }]);
    setNewRuleName("");
    setNewRuleExtensions("");
    setNotice({ kind: "info", text: "Category added to the draft. Save your changes to use it." });
  };

  const selectVisibleEligible = () => setSelected(current => [...new Set([...current, ...visibleEligible.map(file => file.path)])]);
  const invertVisibleEligible = () => {
    const paths = new Set(visibleEligible.map(file => file.path));
    setSelected(current => [...current.filter(path => !paths.has(path)), ...visibleEligible.filter(file => !selected.includes(file.path)).map(file => file.path)]);
  };
  const togglePlanItem = (source: string, checked: boolean) => setPlanSelected(current => checked ? [...current, source] : current.filter(path => path !== source));

  const toggleWatching = async () => {
    if (!folder || !isDesktop) return;
    try {
      if (watching) {
        await invoke("stop_folder_watch");
        setWatching(false);
        setNotice({ kind: "info", text: "Folder monitoring stopped." });
      } else {
        await invoke("start_folder_watch", { path: folder });
        setWatching(true);
        setLastFolderChangeAt(null);
        setNotice({ kind: "success", text: "Monitoring is on. New files refresh the list but remain unselected; nothing moves automatically." });
      }
    } catch (error) {
      setNotice({ kind: "error", text: String(error) });
    }
  };

  useEffect(() => {
    if (!watching || !folder || !isDesktop) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    let debounce: number | undefined;

    void listen("folder-changed", () => {
      if (debounce !== undefined) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        if (active) { setLastFolderChangeAt(Date.now()); void scan(folder, true, true); }
      }, 650);
    }).then(stop => {
      if (active) unlisten = stop;
      else stop();
    }).catch(error => {
      if (active) setNotice({ kind: "error", text: String(error) });
    });

    return () => {
      active = false;
      if (debounce !== undefined) window.clearTimeout(debounce);
      unlisten?.();
    };
  }, [watching, folder, scan]);
  const makePlan = async () => {
    if (!folder) return;
    setLoading(true);
    try {
      const result = await invoke<PlannedMove[]>("preview_organize", { path: folder, selectedPaths: selected });
      setPlan(result);
      setPlanSelected(result.filter(item => !item.conflict).map(item => item.source));
      setShowPlan(true);
      setNotice({kind:"info",text:`${result.filter(x=>!x.conflict).length} safe moves ready to review`});
    } catch(e) { setNotice({kind:"error",text:String(e)}); }
    finally { setLoading(false); }
  };
  const applyPlan = async () => {
    const safe = plan.filter(p=>!p.conflict && planSelected.includes(p.source));
    if (!safe.length) return;
    if (!window.confirm("Move " + safe.length + " selected files? Existing files will never be overwritten.")) return;
    setApplying(true);
    try {
      const count = await invoke<number>("apply_moves", { moves: safe });
      setShowPlan(false); setPlan([]); setPlanSelected([]); await scan(folder, true, true); await refreshHistory();
      setNotice({kind:"success",text:`Moved ${count} files. Your operation history is updated.`});
    } catch(e) {
      // A later OS-level failure can happen after earlier files have moved.
      await refreshHistory();
      await scan(folder, true);
      setNotice({kind:"error",text:String(e)});
    }
    finally { setApplying(false); }
  };
  const undo = async (id:number) => {
    try {
      await invoke("undo_operation", { id });
      await scan(folder, true, true);
      await refreshHistory();
      setNotice({kind:"success",text:"Move successfully undone."});
    } catch(e) { setNotice({kind:"error",text:String(e)}); }
  };
  const ruleForExtension = (extension: string) => rules.filter(rule => rule.extensions.some(value => value.replace(/^\./, "").toLowerCase() === extension.toLowerCase())).sort((a,b) => a.priority-b.priority)[0];
  const eligibleFiles = files.filter(file => Boolean(ruleForExtension(file.extension)));
  const filtered = useMemo(()=>files.filter(file=>{
    const category = rules.find(rule => rule.extensions.some(value => value.replace(/^\./, "").toLowerCase() === file.extension.toLowerCase()))?.name ?? "Unmatched";
    return file.name.toLowerCase().includes(query.toLowerCase()) && (categoryFilter === "all" || category === categoryFilter);
  }),[files,query,categoryFilter,rules]);
  const visibleFiles = filtered.slice(0,visibleFileCount);
  const visibleEligible = visibleFiles.filter(file => Boolean(ruleForExtension(file.extension)));
  const totalSize = files.reduce((a,f)=>a+f.size,0);
  const extCount = new Set(files.map(f=>f.extension)).size;
  const grouped = [...new Set(plan.map(item => item.category))].map(category=>({category,items:plan.filter(p=>p.category===category)}));
  const rulesDirty = JSON.stringify(rules) !== JSON.stringify(savedRules);
  const ruleErrors = (() => {
    const errors: string[] = [];
    const names = new Set<string>();
    const extensions = new Map<string,string>();
    for (const rule of rules) {
      const name = rule.name.trim();
      if (!name || name !== rule.name || name.length > 32 || !/^[a-zA-Z0-9 _-]+$/.test(name) || name.toLowerCase() === "other") errors.push("Invalid folder name: " + (rule.name || "Untitled"));
      if (names.has(name.toLowerCase())) errors.push("Duplicate category name: " + name);
      names.add(name.toLowerCase());
      if (!Number.isInteger(rule.priority) || rule.priority < 0 || rule.priority > 1000) errors.push("Priority for " + name + " must be 0–1000.");
      if (!rule.extensions.length) errors.push(name + " needs at least one extension.");
      for (const raw of rule.extensions) {
        const ext = raw.trim().replace(/^\./, "").toLowerCase();
        if (!/^[a-z0-9]{1,12}$/.test(ext)) errors.push("Invalid extension in " + name + ": " + raw);
        if (extensions.has(ext)) errors.push("." + ext + " is assigned to both " + extensions.get(ext) + " and " + name + ".");
        else extensions.set(ext,name);
      }
    }
    return [...new Set(errors)];
  })();
  const historyFiltered = history.filter(item => {
    const value = (item.file_name + " " + item.source + " " + item.destination).toLowerCase();
    return value.includes(historyQuery.toLowerCase()) && (historyStatus === "all" || item.status === historyStatus);
  });
  const safePlanCount = plan.filter(item => !item.conflict && planSelected.includes(item.source)).length;
  const conflictCount = plan.filter(item => item.conflict).length;

  useEffect(() => {
    const eligiblePaths = new Set(eligibleFiles.map(file => file.path));
    setSelected(current => current.filter(path => eligiblePaths.has(path)));
  }, [files, rules]);

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" className="brand-symbol"><rect x="4.5" y="5" width="23" height="22" rx="6"/><path d="M10 11.5h12M10 16h8M10 20.5h6"/><path d="m20.5 21 2 2 4-5"/></svg></div><div className="brand-copy"><strong>sortlume</strong><span>LOCAL FILE ORGANIZER</span></div></div>
      <div className="side-label">WORKSPACE</div>
      <nav>
        <button className={tab==="overview"?"nav-item active":"nav-item"} onClick={()=>setTab("overview")}><LayoutDashboard size={17}/>Overview</button>
        <button className={tab==="rules"?"nav-item active":"nav-item"} onClick={()=>setTab("rules")}><Settings2 size={17}/>Organization rules</button>
        <button className={tab==="history"?"nav-item active":"nav-item"} onClick={()=>setTab("history")}><History size={17}/>Activity history</button>
      </nav>
      <div className="sidebar-bottom">
        <div className="privacy-card"><div className="privacy-icon"><LockKeyhole size={16}/></div><strong>Nothing moves by itself.</strong><p>Sortlume shows you what will happen. You choose what gets moved.</p><div className="privacy-foot"><span className="live-dot"/> LOCAL BY DESIGN</div></div>
        <div className="version">SORTLUME <span>v0.1.0 · EARLY ACCESS</span></div>
      </div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{tab==="overview"?"Overview":tab==="rules"?"Organization rules":"Activity history"}</b></div><div className="top-actions"><div className="secure"><ShieldCheck size={15}/> On-device processing</div><div className="workspace-mode"><span className="mode-indicator"/> LOCAL MODE</div></div></header>
      <div className="content">
        {tab==="overview" && <>
          <div className="workspace-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> FILE WORKSPACE</div><h1>{folder ? "Your files, in view." : "Bring order to your files."}</h1><p>{folder ? "Choose what belongs together. Review every destination before anything moves." : "Start with a folder. Sortlume scans it without changing a thing."}</p></div><button className="button primary" onClick={chooseFolder}><FolderOpen size={16}/> {folder ? "Change folder" : "Choose folder"}</button></div><div className="workspace-stats"><span><strong>{files.length.toLocaleString()}</strong> files</span><span><strong>{fmtSize(totalSize)}</strong> total size</span><span><strong>{eligibleFiles.length.toLocaleString()}</strong> match rules</span><span><strong>{extCount}</strong> file types</span></div>          <section className="panel folder-panel"><div className="panel-heading"><div><div className="section-kicker">GET STARTED</div><h2>Choose your workspace</h2><p>Pick a folder to scan. Nothing moves until you review and approve a plan.</p></div><div className="step-pill"><span>01</span> SCAN & REVIEW</div></div><div className="folder-picker"><div className="folder-picker-icon"><FolderOpen size={23}/></div><div className="folder-info"><strong>{folder?folder.split(/[\\\\/]/).filter(Boolean).pop():"No folder selected yet"}</strong><span title={folder}>{folder||"Choose a folder on your computer to get started"}</span></div>{folder&&<div className="folder-controls"><button className="button secondary small" onClick={()=>scan(folder,true)} disabled={loading}><RefreshCw size={14}/> Rescan</button><button className={watching?"button secondary small watching":"button secondary small"} onClick={toggleWatching} disabled={loading}><ShieldCheck size={14}/>{watching?"Stop monitoring":"Monitor folder"}</button></div>}</div>{folder&&<div className="workspace-meta"><span>{files.length} files</span><span>{fmtSize(totalSize)}</span><span>{eligibleFiles.length} match rules</span><span>{lastScanAt ? "Scanned "+new Date(lastScanAt).toLocaleTimeString() : "Not scanned yet"}</span></div>}{watching&&<div className="monitor-status"><span className="live-dot"/> Monitoring is on. Changes refresh the list only; new files remain unselected.{lastFolderChangeAt ? " Last change "+new Date(lastFolderChangeAt).toLocaleTimeString()+"." : ""}</div>}</section>
          {notice&&<div className={"notice "+notice.kind}><span>{notice.kind==="success"?<Check size={15}/>:notice.kind==="error"?<X size={15}/>:<ShieldCheck size={15}/>}</span>{notice.text}<button onClick={()=>setNotice(null)}><X size={14}/></button></div>}
          {files.length>0&&<><section className="selection-panel"><div><strong>{selected.length} selected</strong><span>{eligibleFiles.length} files match saved rules · {files.length-eligibleFiles.length} stay in place</span></div><div className="selection-actions"><button className="text-action" onClick={selectVisibleEligible} disabled={!visibleEligible.length}>Select visible eligible</button><button className="text-action" onClick={invertVisibleEligible} disabled={!visibleEligible.length}>Invert visible</button><button className="text-action" onClick={()=>setSelected([])} disabled={!selected.length}>Clear selection</button><button className="button primary small" onClick={makePlan} disabled={loading||!selected.length}>Review {selected.length} selected <ArrowLeftRight size={14}/></button></div></section><section className="panel file-panel"><div className="file-heading"><div><h2>Files in this folder <span className="count-badge">{filtered.length}</span></h2><p>Unmatched extensions are shown but cannot be moved with current rules.</p></div><div className="file-filters"><div className="searchbox"><Search size={14}/><input value={query} onChange={e=>{setQuery(e.target.value);setVisibleFileCount(100);}} placeholder="Search files"/></div><select aria-label="Filter by category" value={categoryFilter} onChange={e=>{setCategoryFilter(e.target.value);setVisibleFileCount(100);}}><option value="all">All categories</option>{rules.map(rule=><option key={rule.name} value={rule.name}>{rule.name}</option>)}<option value="Unmatched">Unmatched</option></select></div></div><div className="file-list"><div className="file-list-head"><span>NAME</span><span>TYPE</span><span>SIZE</span><span>DESTINATION</span><span>SELECT</span></div>{visibleFiles.map(f=>{const Icon=iconFor(f.extension);const rule=ruleForExtension(f.extension);return <div className="file-row" key={f.path}><div className="file-name"><span className="file-type-icon"><Icon size={16}/></span><span><strong title={f.name}>{f.name}</strong><small>{f.extension?"."+f.extension:"No extension"}</small></span></div><span className="file-type-label">{f.extension?f.extension.toUpperCase():"—"}</span><span className="file-size">{fmtSize(f.size)}</span><span className={rule?"destination-label":"destination-label unmatched"}>{rule?rule.name:"Stays here"}</span><input type="checkbox" aria-label={"Select "+f.name} disabled={!rule} checked={selected.includes(f.path)} onChange={e=>setSelected(current=>e.target.checked?[...current,f.path]:current.filter(p=>p!==f.path))}/></div>})}{filtered.length>visibleFileCount&&<div className="list-more"><span>Showing {Math.min(visibleFileCount,filtered.length)} of {filtered.length}</span><button className="button secondary small" onClick={()=>setVisibleFileCount(count=>count+100)}>Show 100 more</button></div>}{!filtered.length&&<div className="empty-state"><strong>No matching files</strong><p>Try a different search or category filter.</p></div>}</div></section></>}{showPlan&&<section className="panel plan-panel"><div className="file-heading"><div><div className="section-kicker">FINAL REVIEW</div><h2>Review proposed moves</h2><p>Uncheck files to leave them where they are. Conflicts cannot be approved.</p></div><button className="icon-button" onClick={()=>setShowPlan(false)}><X size={17}/></button></div><div className="review-summary"><span><strong>{safePlanCount}</strong> ready to move</span><span><strong>{conflictCount}</strong> conflicts</span><span><strong>{plan.length-conflictCount-safePlanCount}</strong> unchecked</span></div>{grouped.map(g=><div className="plan-group" key={g.category}><div className="group-title"><Folder size={15}/>{g.category}<span>{g.items.length} files</span></div>{g.items.map(p=><label className={p.conflict?"plan-row conflict":"plan-row"} key={p.source}><input type="checkbox" disabled={p.conflict} checked={!p.conflict&&planSelected.includes(p.source)} onChange={e=>togglePlanItem(p.source,e.target.checked)}/><span className="plan-file"><strong>{p.file_name}</strong><small>{fmtSize(p.size)}</small></span><span className="plan-path"><small>FROM</small>{p.source}</span><ArrowLeftRight size={14}/><span className="plan-path"><small>TO</small>{p.destination}</span>{p.conflict&&<small className="conflict-label">Already exists</small>}</label>)}</div>)}<div className="plan-footer"><span>{safePlanCount} file(s) will move after confirmation.</span><button className="button primary" onClick={applyPlan} disabled={applying||!safePlanCount}>{applying?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>} Confirm and move</button></div></section>}
        </>}
        {tab==="rules"&&<><div className="workspace-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> ORGANIZATION</div><h1>Organizing rules</h1><p>Changes stay as drafts until saved. Each extension should belong to one category.</p></div><div className="rule-header-actions">{rulesDirty&&<span className="unsaved-label">Unsaved changes</span>}<button className="button secondary small" onClick={()=>{setRules(savedRules);setNotice({kind:"info",text:"Unsaved changes discarded."});}} disabled={!rulesDirty}>Discard</button><button className="button primary" onClick={saveRules} disabled={loading||!rulesDirty||ruleErrors.length>0}><Check size={14}/> Save rules</button></div></div>
          <section className="panel rules-panel">
            <div className="panel-heading"><div><h2>Destination categories</h2><p>Lower priority numbers win if rules overlap. Save to apply changes.</p></div><span className="count-badge">{rules.length} categories</span></div>
            {rules.map((rule,index)=>{
              const Icon = rule.name.toLowerCase().includes("image") ? Image : rule.name.toLowerCase().includes("video") ? Video : rule.name.toLowerCase().includes("audio") ? Music2 : rule.name.toLowerCase().includes("archive") ? FileArchive : rule.name.toLowerCase().includes("document") ? FileText : Folder;
              return <div className="editable-rule" key={index}>
                <div className="rule-icon"><Icon size={18}/></div>
                <div className="rule-fields">
                  <label>Folder name<input value={rule.name} onChange={event=>updateRule(index,{name:event.target.value})}/></label>
                  <label>Extensions<input value={rule.extensions.join(", ")} onChange={event=>updateRule(index,{extensions:event.target.value.split(",").map(value=>value.trim()).filter(Boolean)})}/></label>
                  <details className="priority-details"><summary>Priority: {rule.priority}</summary><label>Priority<input type="number" min="0" max="1000" value={rule.priority} onChange={event=>updateRule(index,{priority:Number(event.target.value)})}/></label></details>
                </div>
                <button className="remove-rule" title={`Remove ${rule.name}`} onClick={()=>setRules(current=>current.filter((_,i)=>i!==index))}><X size={15}/></button>
              </div>;
            })}
            {ruleErrors.length>0&&<div className="rule-errors"><strong>Fix these before saving</strong><ul>{ruleErrors.map(error=><li key={error}>{error}</li>)}</ul></div>}
            <div className="add-rule">
              <h3>Add a category</h3>
              <div className="rule-fields add-rule-fields">
                <label>Folder name<input placeholder="e.g. School" value={newRuleName} onChange={event=>setNewRuleName(event.target.value)}/></label>
                <label>Extensions<input placeholder="pdf, docx, txt" value={newRuleExtensions} onChange={event=>setNewRuleExtensions(event.target.value)}/></label>
              </div>
              <button className="button secondary small" onClick={addRule}><Folder size={14}/> Add category</button>
              <p className="rule-help">Use letters, numbers, spaces, hyphens, or underscores in folder names. Windows reserved device names are not allowed. The special “Other” category is left untouched.</p>
            </div>
          </section>
          <div className="hint-card"><ShieldCheck size={18}/><div><strong>Preview before applying.</strong><p>Saving a rule never moves existing files. Scan your folder again, select the files you want, then review the proposed destinations.</p></div></div>
        </>}
        {tab==="history"&&<><div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> YOUR ACTIVITY, YOUR CONTROL</div><h1>Every move, accounted for.</h1><p>A local record of what changed, with undo available whenever the original location can be safely restored.</p></div><section className="panel history-panel"><div className="history-toolbar"><div className="searchbox"><Search size={14}/><input value={historyQuery} onChange={event=>setHistoryQuery(event.target.value)} placeholder="Search filenames or paths"/></div><select aria-label="Filter history by status" value={historyStatus} onChange={event=>setHistoryStatus(event.target.value)}><option value="all">All activity</option><option value="moved">Moved</option><option value="undone">Undone</option></select><span>{historyFiltered.length} of {history.length}</span><button className="button secondary small" onClick={refreshHistory}><RefreshCw size={14}/> Refresh</button></div>{historyFiltered.length===0?<div className="empty-state"><div className="empty-icon"><Clock3 size={24}/></div><strong>{history.length?"No matching activity":"No file moves yet"}</strong><p>{history.length?"Change the search or status filter.":"Approved file moves will appear here."}</p></div>:historyFiltered.map(h=><div className="history-row" key={h.id}><div className="history-icon"><ArrowLeftRight size={16}/></div><div className="history-details"><strong>{h.file_name}</strong><span title={h.source+" -> "+h.destination}><small>FROM</small> {h.source} <ArrowLeftRight size={11}/> <small>TO</small> {h.destination}</span><small>{new Date(h.created_at).toLocaleString()}</small></div><span className={h.status==="moved"?"status moved":"status"}>{h.status==="moved"?"Moved":"Undone"}</span>{h.status==="moved"&&<button className="button secondary small undo-button" onClick={()=>undo(h.id)}><Undo2 size={14}/> Undo</button>}</div>)}</section></>}
        <footer className="footer"><span>MAKE ROOM FOR WHAT MATTERS.</span><span><LockKeyhole size={12}/> LOCAL PROCESSING · REVIEW BEFORE MOVING</span></footer>
      </div>
    </main>
    {loading&&<div className="loading-indicator"><LoaderCircle className="spin" size={16}/> Working locally…</div>}
  </div>;
}