import { ArrowLeftRight, Clock3, RefreshCw, Search, Undo2 } from "lucide-react";
import type { Operation } from "../types";

type HistoryPageProps = {
  history: Operation[];
  filteredHistory: Operation[];
  query: string;
  onQueryChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  onRefresh: () => unknown;
  onUndo: (id: number) => unknown;
};
export function HistoryPage({
  history,
  filteredHistory,
  query,
  onQueryChange,
  status,
  onStatusChange,
  onRefresh,
  onUndo,
}: HistoryPageProps) {
  return (
    <>
<div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> YOUR ACTIVITY, YOUR CONTROL</div><h1>Every move, accounted for.</h1><p>A local record of what changed, with undo available whenever the original location can be safely restored.</p></div><section className="panel history-panel"><div className="history-toolbar"><div className="searchbox"><Search size={14}/><input aria-label="Search activity history" value={query} onChange={event=>onQueryChange(event.target.value)} placeholder="Search filenames or paths"/></div><select aria-label="Filter history by status" value={status} onChange={event=>onStatusChange(event.target.value)}><option value="all">All activity</option><option value="moved">Moved</option><option value="undone">Undone</option><option value="failed">Not moved</option><option value="pending">Moving</option><option value="undo_pending">Restoring</option><option value="needs_attention">Needs review</option></select><span>{filteredHistory.length} of {history.length}</span><button className="button secondary small" onClick={onRefresh}><RefreshCw size={14}/> Refresh</button></div>{filteredHistory.length===0?<div className="empty-state"><div className="empty-icon"><Clock3 size={24}/></div><strong>{history.length?"No matching activity":"No file moves yet"}</strong><p>{history.length?"Change the search or status filter.":"Approved file moves will appear here."}</p></div>:filteredHistory.map(h=><div className="history-row" key={h.id}><div className="history-icon"><ArrowLeftRight size={16}/></div><div className="history-details"><strong>{h.file_name}</strong><span title={h.source+" -> "+h.destination}><small>FROM</small> {h.source} <ArrowLeftRight size={11}/> <small>TO</small> {h.destination}</span><small>{new Date(h.created_at).toLocaleString()}</small></div><span className={"status "+h.status}>{h.status==="moved"?"Moved":h.status==="undone"?"Undone":h.status==="failed"?"Not moved":h.status==="pending"?"Moving":h.status==="undo_pending"?"Restoring":"Needs review"}</span>{h.status==="moved"&&<button className="button secondary small undo-button" onClick={()=>onUndo(h.id)}><Undo2 size={14}/> Undo</button>}</div>)}</section>
    </>
  );
}
