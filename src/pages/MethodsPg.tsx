import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import type { User, TestR, AnalyticalMethod, MethodParam } from "@/shared/types";
import { cx } from "@/shared/theme";
import { useCtx, useConfirmDelete, ConfirmDeleteDialog } from "@/shared/ui";
import { gid, now } from "@/shared/helpers";

export function MethodsPg({methods,methodParams,me,tests,onUpdate}:{methods:AnalyticalMethod[];methodParams:MethodParam[];me:User;tests:TestR[];onUpdate:(m:AnalyticalMethod[],mp:MethodParam[],diff:string)=>void}){
  const{dark}=useCtx();const t=cx(dark);
  const isSA=me.role==="SUPER_ADMIN";
  const canEdit=me.role==="SUPER_ADMIN"||me.role==="ADMIN";
  const[editId,setEditId]=useState<string|null>(null);
  const[editParams,setEditParams]=useState<{name:string;unit:string;guidelineValue:string;guidelineOp:string;sortOrder:number}[]>([]);
  const[editName,setEditName]=useState("");
  const[editDesc,setEditDesc]=useState("");
  const del=useConfirmDelete();

  const sorted=[...methods].sort((a,b)=>a.isArchived===b.isArchived?a.name.localeCompare(b.name):(a.isArchived?1:-1));

  const startEdit=(m:AnalyticalMethod)=>{
    const ps=methodParams.filter(p=>p.methodId===m.id&&p.methodVersion===m.version).sort((a,b)=>a.sortOrder-b.sortOrder);
    setEditParams(ps.map(p=>({name:p.name,unit:p.unit,guidelineValue:p.guidelineValue!==undefined?String(p.guidelineValue):"",guidelineOp:p.guidelineOp||"",sortOrder:p.sortOrder})));
    setEditName(m.name);setEditDesc(m.description);setEditId(m.id);
  };

  const saveEdit=()=>{
    if(!editId)return;
    const m=methods.find(x=>x.id===editId);if(!m)return;
    const newVer=m.version+1;
    // Update method
    const updMethods=methods.map(x=>x.id===editId?{...x,name:editName,description:editDesc,version:newVer,updatedAt:now()}:x);
    // Add new version params (old version params stay frozen)
    const newParams:MethodParam[]=editParams.map((p,i)=>({id:gid(),methodId:editId,methodVersion:newVer,name:p.name,unit:p.unit,guidelineValue:p.guidelineValue?parseFloat(p.guidelineValue):undefined,guidelineOp:p.guidelineOp||undefined,sortOrder:i+1}));
    const updMethodParams=[...methodParams,...newParams];
    // Build diff message
    const oldPs=methodParams.filter(p=>p.methodId===editId&&p.methodVersion===m.version);
    const added=editParams.filter(ep=>!oldPs.some(op=>op.name===ep.name));
    const removed=oldPs.filter(op=>!editParams.some(ep=>ep.name===op.name));
    const parts:string[]=[`${editName} v${m.version} → v${newVer}`];
    if(added.length)parts.push(`+${added.map(a=>a.name).join(", ")}`);
    if(removed.length)parts.push(`-${removed.map(r=>r.name).join(", ")}`);
    onUpdate(updMethods,updMethodParams,parts.join(" | "));
    setEditId(null);
  };

  const toggleArchive=(m:AnalyticalMethod)=>{
    const hasTests=tests.some(x=>x.testType===m.name);
    if(!m.isArchived&&hasTests){
      // Soft-delete: set archived flag (PRD: cannot hard-delete if tests exist)
      const upd=methods.map(x=>x.id===m.id?{...x,isArchived:true,updatedAt:now()}:x);
      onUpdate(upd,methodParams,`${m.name} archived (soft-delete)`);
    } else if(!m.isArchived&&!hasTests){
      const upd=methods.map(x=>x.id===m.id?{...x,isArchived:true,updatedAt:now()}:x);
      onUpdate(upd,methodParams,`${m.name} archived`);
    } else {
      // Restore
      const upd=methods.map(x=>x.id===m.id?{...x,isArchived:false,updatedAt:now()}:x);
      onUpdate(upd,methodParams,`${m.name} restored`);
    }
  };

  const addMethod=()=>{
    const nm:AnalyticalMethod={id:gid(),name:"New Method",description:"",version:1,isArchived:false,createdBy:me.id,createdAt:now(),updatedAt:now()};
    const np:MethodParam={id:gid(),methodId:nm.id,methodVersion:1,name:"Parameter 1",unit:"",sortOrder:1};
    onUpdate([...methods,nm],[...methodParams,np],`New method created`);
    startEdit(nm);
  };

  return(<div className="space-y-6">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div><h2 className="text-xl font-semibold">Analytical Methods</h2><p className={`text-sm ${t.sub}`}>{isSA?"Full management — changes create new versions":canEdit?"Edit parameters — changes create new versions":"Read-only view"}</p></div>
      {isSA&&<Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={addMethod}>+ New Method</Button>}
    </div>

    {/* Method list */}
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      {sorted.map(m=>{const ps=methodParams.filter(p=>p.methodId===m.id&&p.methodVersion===m.version);const hasTests=tests.some(x=>x.testType===m.name);return(
        <Card key={m.id} className={`${t.c} ${m.isArchived?"opacity-60":""}`}><CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">{m.name}</CardTitle>
            <div className="flex items-center gap-1">
              <Badge variant="outline" className={`text-xs ${t.bi}`}>v{m.version}</Badge>
              {m.isArchived&&<Badge variant="outline" className="text-xs border-red-400 text-red-500">Archived</Badge>}
            </div>
          </div>
          <CardDescription className="text-xs">{ps.length} parameters | Updated {m.updatedAt}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap gap-1">{ps.slice(0,8).map(p=><span key={p.id} className={`text-xs px-1.5 py-0.5 rounded ${dark?"bg-[#1a2030] text-gray-400":"bg-gray-100 text-gray-600"}`}>{p.name}{p.guidelineValue!==undefined&&<span className={`ml-0.5 ${t.mut}`}>{p.guidelineOp}{p.guidelineValue}</span>}</span>)}{ps.length>8&&<span className={`text-xs ${t.mut}`}>+{ps.length-8} more</span>}</div>
          {canEdit&&<div className="flex gap-1 pt-1">
            <Button variant="outline" size="sm" className="text-xs h-6" onClick={()=>startEdit(m)}>Edit</Button>
            {isSA&&<Button variant="outline" size="sm" className={`text-xs h-6 ${m.isArchived?"":"text-red-500 border-red-300 hover:bg-red-50"}`} onClick={()=>{if(m.isArchived){toggleArchive(m)}else{del.requestDelete("Archive Method",`Archive "${m.name}"? It will no longer appear for new COCs. Existing data is preserved.`,()=>toggleArchive(m))}}}>{m.isArchived?"Restore":"Archive"}</Button>}
          </div>}
        </CardContent></Card>
      )})}
    </div>

    {/* Edit dialog */}
    <Dialog open={!!editId} onOpenChange={o=>!o&&setEditId(null)}>
      <DialogContent className={`max-w-2xl max-h-[85vh] overflow-y-auto ${t.dlg}`}>
        <DialogHeader><DialogTitle className="text-base font-semibold">Edit Method</DialogTitle><DialogDescription className="text-sm text-gray-500">Changes create a new version. Old data stays frozen.</DialogDescription></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Method Name</Label><Input className={`text-sm h-9 ${t.inp}`} value={editName} onChange={e=>setEditName(e.target.value)}/></div>
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Description</Label><Input className={`text-sm h-9 ${t.inp}`} value={editDesc} onChange={e=>setEditDesc(e.target.value)}/></div>
          </div>
          <Separator className={t.sp}/>
          <div>
            <div className="flex items-center justify-between mb-2"><Label className="text-xs font-medium">Parameters</Label><Button variant="outline" size="sm" className="text-xs h-6" onClick={()=>setEditParams(p=>[...p,{name:"",unit:"",guidelineValue:"",guidelineOp:"",sortOrder:p.length+1}])}>+ Add</Button></div>
            <div className="space-y-1">
              <div className="grid grid-cols-[1fr_80px_80px_60px_30px] gap-2"><span className={`text-xs ${t.sub}`}>Name</span><span className={`text-xs ${t.sub}`}>Unit</span><span className={`text-xs ${t.sub}`}>Guideline</span><span className={`text-xs ${t.sub}`}>Op</span><span/></div>
              {editParams.map((p,i)=><div key={i} className="grid grid-cols-[1fr_80px_80px_60px_30px] gap-2">
                <Input className={`text-sm h-8 ${t.inp}`} value={p.name} onChange={e=>{const a=[...editParams];a[i].name=e.target.value;setEditParams(a)}}/>
                <Input className={`text-sm h-8 ${t.inp}`} value={p.unit} onChange={e=>{const a=[...editParams];a[i].unit=e.target.value;setEditParams(a)}}/>
                <Input className={`text-sm h-8 ${t.inp}`} placeholder="value" value={p.guidelineValue} onChange={e=>{const a=[...editParams];a[i].guidelineValue=e.target.value;setEditParams(a)}}/>
                <Select value={p.guidelineOp||"none"} onValueChange={v=>{const a=[...editParams];a[i].guidelineOp=v==="none"?"":v;setEditParams(a)}}><SelectTrigger className={`text-sm h-8 ${t.sel}`}><SelectValue/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="none" className="text-xs">—</SelectItem><SelectItem value="<=" className="text-xs">≤</SelectItem><SelectItem value=">=" className="text-xs">≥</SelectItem></SelectContent></Select>
                <button className="text-red-400 hover:text-red-600 text-xs" onClick={()=>setEditParams(p2=>p2.filter((_,j)=>j!==i))}>✕</button>
              </div>)}
            </div>
          </div>
          <div className={`text-xs p-2 rounded border ${t.wrn}`}>Saving creates v{(methods.find(x=>x.id===editId)?.version||0)+1}. Existing tests and results using older versions remain frozen.</div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>setEditId(null)}>Cancel</Button>
          <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={saveEdit}>Save (New Version)</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <ConfirmDeleteDialog state={del.state} close={del.close} setInput={del.setInput} confirm={del.confirm} dark={dark}/>
  </div>);
}
