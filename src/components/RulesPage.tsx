import { Check, FileArchive, FileText, Folder, Image, Music2, ShieldCheck, Video, X } from "lucide-react";
import type { OrganizingRule } from "../types";

type RulesPageProps = {
  rules: OrganizingRule[];
  rulesDirty: boolean;
  loading: boolean;
  ruleErrors: string[];
  newRuleName: string;
  newRuleExtensions: string;
  onNewRuleNameChange: (value: string) => void;
  onNewRuleExtensionsChange: (value: string) => void;
  onDiscard: () => void;
  onSave: () => void;
  onAddRule: () => void;
  onUpdateRule: (index: number, patch: Partial<OrganizingRule>) => void;
  onRemoveRule: (index: number) => void;
};
export function RulesPage({
  rules,
  rulesDirty,
  loading,
  ruleErrors,
  newRuleName,
  newRuleExtensions,
  onNewRuleNameChange,
  onNewRuleExtensionsChange,
  onDiscard,
  onSave,
  onAddRule,
  onUpdateRule,
  onRemoveRule,
}: RulesPageProps) {
  return (
    <>
<div className="workspace-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> ORGANIZATION</div><h1>Organizing rules</h1><p>Changes stay as drafts until saved. Each extension should belong to one category.</p></div><div className="rule-header-actions">{rulesDirty&&<span className="unsaved-label">Unsaved changes</span>}<button className="button secondary small" onClick={()=>{onDiscard();}} disabled={!rulesDirty}>Discard</button><button className="button primary" onClick={onSave} disabled={loading||!rulesDirty||ruleErrors.length>0}><Check size={14}/> Save rules</button></div></div>
          <section className="panel rules-panel">
            <div className="panel-heading"><div><h2>Destination categories</h2><p>Priority controls category ordering. Duplicate extension assignments are rejected.</p></div><span className="count-badge">{rules.length} categories</span></div>
            {rules.map((rule,index)=>{
              const Icon = rule.name.toLowerCase().includes("image") ? Image : rule.name.toLowerCase().includes("video") ? Video : rule.name.toLowerCase().includes("audio") ? Music2 : rule.name.toLowerCase().includes("archive") ? FileArchive : rule.name.toLowerCase().includes("document") ? FileText : Folder;
              return <div className="editable-rule" key={index}>
                <div className="rule-icon"><Icon size={18}/></div>
                <div className="rule-fields">
                  <label>Folder name<input value={rule.name} onChange={event=>onUpdateRule(index,{name:event.target.value})}/></label>
                  <label>Extensions<input value={rule.extensions.join(", ")} onChange={event=>onUpdateRule(index,{extensions:event.target.value.split(",").map(value=>value.trim()).filter(Boolean)})}/></label>
                  <details className="priority-details"><summary>Priority: {rule.priority}</summary><label>Priority<input type="number" min="0" max="1000" value={rule.priority} onChange={event=>onUpdateRule(index,{priority:Number(event.target.value)})}/></label></details>
                </div>
                <button className="remove-rule" aria-label={`Remove ${rule.name}`} title={`Remove ${rule.name}`} onClick={()=>onRemoveRule(index)}><X size={15}/></button>
              </div>;
            })}
            {ruleErrors.length>0&&<div className="rule-errors"><strong>Fix these before saving</strong><ul>{ruleErrors.map(error=><li key={error}>{error}</li>)}</ul></div>}
            <div className="add-rule">
              <h3>Add a category</h3>
              <div className="rule-fields add-rule-fields">
                <label>Folder name<input placeholder="e.g. School" value={newRuleName} onChange={event=>onNewRuleNameChange(event.target.value)}/></label>
                <label>Extensions<input placeholder="pdf, docx, txt" value={newRuleExtensions} onChange={event=>onNewRuleExtensionsChange(event.target.value)}/></label>
              </div>
              <button className="button secondary small" onClick={onAddRule}><Folder size={14}/> Add category</button>
              <p className="rule-help">Use letters, numbers, spaces, hyphens, or underscores in folder names. Windows reserved device names are not allowed. The special “Other” category is left untouched.</p>
            </div>
          </section>
          <div className="hint-card"><ShieldCheck size={18}/><div><strong>Preview before applying.</strong><p>Saving a rule never moves existing files. Scan your folder again, select the files you want, then review the proposed destinations.</p></div></div>
        
    </>
  );
}
