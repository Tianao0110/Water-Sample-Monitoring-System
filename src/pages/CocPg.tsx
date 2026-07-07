import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import type { User, COC, Sample, TestR, AnalyticalMethod } from "@/shared/types";
import { cx } from "@/shared/theme";
import { useCtx } from "@/shared/ui";
import { gid, now } from "@/shared/helpers";

export function CocPg({cocs,samples,tests,users,me,goSample,onCreate,onEdit,onAddSamples,onStatusChange,methods}:{cocs:COC[];samples:Sample[];tests:TestR[];users:User[];me:User;goSample:(sid:string)=>void;onCreate:(c:COC,s:Sample[],t:TestR[])=>void;onEdit:(cid:string,upd:Partial<COC>)=>void;onAddSamples:(cid:string,s:Sample[],t:TestR[])=>void;onStatusChange:(cid:string,os:string,ns:COC["cocStatus"])=>void;methods:AnalyticalMethod[]}){
  const{dark}=useCtx();const t=cx(dark);
  const[search,setSearch]=useState("");
  const activeMethods=methods.filter(m=>!m.isArchived);
  const curYear=new Date().getFullYear();
  const nextSeq=(()=>{const yrCocs=cocs.filter(c=>c.cocNumber.startsWith(`COC-${curYear}-`));let mx=0;yrCocs.forEach(c=>{const n=parseInt(c.cocNumber.split("-")[2]);if(n>mx)mx=n});return mx+1})();
  const defaultCocNum=`COC-${curYear}-${String(nextSeq).padStart(3,"0")}`;

  const[f,sF]=useState({pn:"",rn:"",re:"",dr:"",si:"",cocNum:""});
  const[sf,sSf]=useState([{ci:"",pt:"",mx:"Water",st:"",ia:"500",au:"mL"}]);
  const[tt,sTt]=useState(activeMethods.length>=2?[activeMethods[0].name,activeMethods.find(m=>m.name==="pH-Conductivity")?.name||activeMethods[1].name].filter(Boolean):activeMethods.map(m=>m.name));

  // Edit state
  const[editCoc,setEditCoc]=useState<COC|null>(null);
  const[ef,sEf]=useState({pn:"",rn:"",re:"",dr:"",si:""});
  const[newSf,setNewSf]=useState<{ci:string;pt:string;mx:string;st:string;ia:string;au:string}[]>([]);
  const[newTt,setNewTt]=useState<string[]>([]);

  const openEdit=(c:COC)=>{setEditCoc(c);sEf({pn:c.projectName,rn:c.reportToName,re:c.reportToEmail,dr:c.cocDate,si:c.specialInstructions});setNewSf([]);setNewTt(activeMethods.length>=2?[activeMethods[0].name,activeMethods.find(m=>m.name==="pH-Conductivity")?.name||activeMethods[1].name].filter(Boolean):activeMethods.map(m=>m.name))};
  const saveEdit=()=>{
    if(!editCoc)return;
    onEdit(editCoc.id,{projectName:ef.pn,reportToName:ef.rn,reportToEmail:ef.re,cocDate:ef.dr,specialInstructions:ef.si});
    // Add new samples if any
    const validNew=newSf.filter(x=>x.ci.trim());
    if(validNew.length>0){
      const ns:Sample[]=validNew.map(x=>({id:gid(),cocId:editCoc.id,sampleId:x.ci,samplingPoint:x.pt,matrix:x.mx,sampledTime:x.st?x.st.replace("T"," "):now(),initialAmount:parseFloat(x.ia)||undefined,amountUnit:x.au||undefined}));
      const nt:TestR[]=[];ns.forEach(s=>newTt.forEach(tp=>{const m=activeMethods.find(x=>x.name===tp);nt.push({id:gid(),sampleId:s.id,testType:tp,status:"PENDING",methodId:m?.id,methodNameSnapshot:tp,methodVersionSnapshot:m?.version||1})}));
      onAddSamples(editCoc.id,ns,nt);
    }
    setEditCoc(null);
  };

  const q=search.toLowerCase();
  // Phase 3.5 — sort + filter cached so it doesn't re-run on every render
  // (e.g. while typing in a dialog); recomputes only when COCs or the
  // search term change.
  const filtered=useMemo(()=>{
    const sorted=[...cocs].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    return sorted.filter(c=>!q||c.cocNumber.toLowerCase().includes(q)||c.projectName.toLowerCase().includes(q)||c.cocDate.includes(q));
  },[cocs,q]);

  const create=()=>{
    if(!f.pn)return;
    const cid=gid();
    let cocNum=f.cocNum.trim()||defaultCocNum;
    if(cocs.some(c=>c.cocNumber===cocNum)){cocNum=cocNum+"-"+String(Date.now()).slice(-4);}
    const c:COC={id:cid,cocNumber:cocNum,projectName:f.pn,reportToName:f.rn,reportToEmail:f.re,cocDate:f.dr||now().slice(0,10),specialInstructions:f.si,createdBy:me.id,createdAt:now(),cocStatus:"IN_PROGRESS"};
    const ns:Sample[]=sf.filter(x=>x.ci).map(x=>({id:gid(),cocId:cid,sampleId:x.ci,samplingPoint:x.pt,matrix:x.mx,sampledTime:x.st?x.st.replace("T"," "):now(),initialAmount:parseFloat(x.ia)||undefined,amountUnit:x.au||undefined}));
    const nt:TestR[]=[];ns.forEach(s=>tt.forEach(tp=>{const m=activeMethods.find(x=>x.name===tp);nt.push({id:gid(),sampleId:s.id,testType:tp,status:"PENDING",methodId:m?.id,methodNameSnapshot:tp,methodVersionSnapshot:m?.version||1})}));
    onCreate(c,ns,nt);sF({pn:"",rn:"",re:"",dr:"",si:"",cocNum:""});sSf([{ci:"",pt:"",mx:"Water",st:"",ia:"500",au:"mL"}]);
  };

  const fmtTime=(ts:string)=>{
    if(!ts)return"—";const d=new Date(ts.replace(" ","T"));if(isNaN(d.getTime()))return ts;
    return d.toLocaleDateString("en-US",{month:"short",day:"numeric"})+", "+d.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",hour12:true});
  };

  return(<div className="space-y-4">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div><h2 className="text-xl font-semibold">Chain of Custody</h2><p className={`text-sm ${t.sub}`}>Sorted newest first. Click Sample ID to view results.</p></div>
      <div className="flex items-center gap-2">
        <input className={`text-sm h-9 w-48 px-3 rounded-md border ${t.inp}`} placeholder="Search COC / project / date..." value={search} onChange={ev=>setSearch(ev.target.value)}/>
        <Dialog><DialogTrigger asChild><Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8">+ New COC</Button></DialogTrigger>
          <DialogContent className={`max-w-2xl max-h-[85vh] overflow-y-auto ${t.dlg}`}><DialogHeader><DialogTitle className="text-base font-semibold">Create COC</DialogTitle><DialogDescription className="text-sm text-gray-500">Fill in project details and add samples</DialogDescription></DialogHeader>
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>COC Number</Label><Input className={`text-sm h-9 ${t.inp}`} placeholder={defaultCocNum} value={f.cocNum} onChange={e=>sF(p=>({...p,cocNum:e.target.value}))}/><span className={`text-xs ${t.mut}`}>Leave blank for auto: {defaultCocNum}</span></div>
                <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>COC Date</Label><Input className={`text-sm h-9 ${t.inp}`} type="date" value={f.dr} onChange={e=>sF(p=>({...p,dr:e.target.value}))}/></div>
                <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Project *</Label><Input className={`text-sm h-9 ${t.inp}`} value={f.pn} onChange={e=>sF(p=>({...p,pn:e.target.value}))}/></div>
                <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Report to</Label><Input className={`text-sm h-9 ${t.inp}`} value={f.rn} onChange={e=>sF(p=>({...p,rn:e.target.value}))}/></div>
                <div className="col-span-2 space-y-1"><Label className={`text-xs ${t.sub}`}>Email</Label><Input className={`text-sm h-9 ${t.inp}`} value={f.re} onChange={e=>sF(p=>({...p,re:e.target.value}))}/></div>
              </div>
              <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Instructions</Label><Textarea className={`text-xs min-h-[40px] ${t.inp}`} value={f.si} onChange={e=>sF(p=>({...p,si:e.target.value}))}/></div>
              <Separator className={t.sp}/>
              <div><div className="flex items-center justify-between mb-2"><Label className="text-xs font-medium">Samples</Label><Button variant="outline" size="sm" className="text-xs h-6" onClick={()=>sSf(p=>[...p,{ci:"",pt:"",mx:"Water",st:"",ia:"500",au:"mL"}])}>+ Add</Button></div>
                <div className="grid grid-cols-[1fr_1fr_80px_180px_70px_50px] gap-2 mb-1"><span className={`text-xs ${t.mut}`}>Sample ID</span><span className={`text-xs ${t.mut}`}>Sampling Point</span><span className={`text-xs ${t.mut}`}>Matrix</span><span className={`text-xs ${t.mut}`}>Sampled Date &amp; Time</span><span className={`text-xs ${t.mut}`}>Amount</span><span className={`text-xs ${t.mut}`}>Unit</span></div>
                {sf.map((s,i)=><div key={i} className="grid grid-cols-[1fr_1fr_80px_180px_70px_50px] gap-2 mb-2">
                  <Input className={`text-sm h-9 ${t.inp}`} placeholder="e.g. CWQ-001" value={s.ci} onChange={e=>{const a=[...sf];a[i].ci=e.target.value;sSf(a)}}/>
                  <Input className={`text-sm h-9 ${t.inp}`} placeholder="e.g. Reservoir Inlet" value={s.pt} onChange={e=>{const a=[...sf];a[i].pt=e.target.value;sSf(a)}}/>
                  <Select value={s.mx} onValueChange={v=>{const a=[...sf];a[i].mx=v;sSf(a)}}><SelectTrigger className={`text-sm h-9 ${t.sel}`}><SelectValue/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="Water" className="text-xs">Water</SelectItem><SelectItem value="Soil" className="text-xs">Soil</SelectItem><SelectItem value="Air" className="text-xs">Air</SelectItem></SelectContent></Select>
                  <Input className={`text-sm h-9 ${t.inp}`} type="datetime-local" value={s.st} onChange={e=>{const a=[...sf];a[i].st=e.target.value;sSf(a)}}/>
                  <Input className={`text-sm h-9 ${t.inp}`} type="number" placeholder="500" value={s.ia} onChange={e=>{const a=[...sf];a[i].ia=e.target.value;sSf(a)}}/>
                  <Select value={s.au} onValueChange={v=>{const a=[...sf];a[i].au=v;sSf(a)}}><SelectTrigger className={`text-sm h-9 ${t.sel}`}><SelectValue/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="mL" className="text-xs">mL</SelectItem><SelectItem value="L" className="text-xs">L</SelectItem><SelectItem value="g" className="text-xs">g</SelectItem></SelectContent></Select>
                </div>)}
              </div>
              <Separator className={t.sp}/><div><Label className="text-xs font-medium block mb-2">Methods</Label><div className="flex flex-wrap gap-3">{activeMethods.map(m=><label key={m.id} className={`flex items-center gap-1.5 text-xs cursor-pointer ${t.sub}`}><input type="checkbox" checked={tt.includes(m.name)} onChange={e=>e.target.checked?sTt(p=>[...p,m.name]):sTt(p=>p.filter(x=>x!==m.name))} className="rounded"/>{m.name} <span className={`text-xs ${t.mut}`}>v{m.version}</span></label>)}</div></div>
            </div><DialogFooter><DialogClose asChild><Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={create}>Create</Button></DialogClose></DialogFooter>
          </DialogContent></Dialog>
      </div>
    </div>

    {/* Edit COC Dialog */}
    <Dialog open={!!editCoc} onOpenChange={o=>!o&&setEditCoc(null)}>
      <DialogContent className={`max-w-2xl max-h-[85vh] overflow-y-auto ${t.dlg}`}><DialogHeader><DialogTitle className="text-base font-semibold">Edit {editCoc?.cocNumber}</DialogTitle><DialogDescription className="text-sm text-gray-500">Update COC details or add new samples</DialogDescription></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Project</Label><Input className={`text-sm h-9 ${t.inp}`} value={ef.pn} onChange={e=>sEf(p=>({...p,pn:e.target.value}))}/></div>
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>COC Date</Label><Input className={`text-sm h-9 ${t.inp}`} type="date" value={ef.dr} onChange={e=>sEf(p=>({...p,dr:e.target.value}))}/></div>
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Report to</Label><Input className={`text-sm h-9 ${t.inp}`} value={ef.rn} onChange={e=>sEf(p=>({...p,rn:e.target.value}))}/></div>
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Email</Label><Input className={`text-sm h-9 ${t.inp}`} value={ef.re} onChange={e=>sEf(p=>({...p,re:e.target.value}))}/></div>
          </div>
          <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Instructions / Notes</Label><Textarea className={`text-xs min-h-[50px] ${t.inp}`} value={ef.si} onChange={e=>sEf(p=>({...p,si:e.target.value}))}/></div>

          {/* Existing samples (read-only) */}
          {editCoc&&<><Separator className={t.sp}/><div>
            <Label className="text-xs font-medium block mb-2">Existing Samples</Label>
            <div className="space-y-1">{samples.filter(s=>s.cocId===editCoc.id).map(s=>(
              <div key={s.id} className={`flex items-center gap-3 text-xs px-2 py-1.5 rounded ${dark?"bg-[#0e1219]":"bg-gray-50"}`}>
                <span className={`font-mono font-medium ${t.mn}`}>{s.sampleId}</span>
                <span className={t.sub}>{s.samplingPoint}</span>
                <span className={t.mut}>{s.matrix}</span>
                <span className={t.mut}>{fmtTime(s.sampledTime)}</span>
              </div>
            ))}</div>
          </div></>}

          {/* Add new samples */}
          <Separator className={t.sp}/>
          <div>
            <div className="flex items-center justify-between mb-2"><Label className="text-xs font-medium">Add New Samples</Label><Button variant="outline" size="sm" className="text-xs h-6" onClick={()=>setNewSf(p=>[...p,{ci:"",pt:"",mx:"Water",st:"",ia:"500",au:"mL"}])}>+ Add</Button></div>
            {newSf.length===0&&<div className={`text-xs ${t.mut}`}>Click "+ Add" to add more samples to this COC</div>}
            {newSf.map((s,i)=><div key={i} className="grid grid-cols-[1fr_1fr_80px_180px_24px] gap-2 mb-2">
              <Input className={`text-sm h-9 ${t.inp}`} placeholder="Sample ID" value={s.ci} onChange={e=>{const a=[...newSf];a[i].ci=e.target.value;setNewSf(a)}}/>
              <Input className={`text-sm h-9 ${t.inp}`} placeholder="Sampling Point" value={s.pt} onChange={e=>{const a=[...newSf];a[i].pt=e.target.value;setNewSf(a)}}/>
              <Select value={s.mx} onValueChange={v=>{const a=[...newSf];a[i].mx=v;setNewSf(a)}}><SelectTrigger className={`text-sm h-9 ${t.sel}`}><SelectValue/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="Water" className="text-xs">Water</SelectItem><SelectItem value="Soil" className="text-xs">Soil</SelectItem><SelectItem value="Air" className="text-xs">Air</SelectItem></SelectContent></Select>
              <Input className={`text-sm h-9 ${t.inp}`} type="datetime-local" value={s.st} onChange={e=>{const a=[...newSf];a[i].st=e.target.value;setNewSf(a)}}/>
              <button className="text-red-400 hover:text-red-600 text-xs self-center" onClick={()=>setNewSf(p=>p.filter((_,j)=>j!==i))}>✕</button>
            </div>)}
            {newSf.length>0&&<><div className={`text-xs mb-2 ${t.mut}`}>Select methods for new samples:</div><div className="flex flex-wrap gap-3">{activeMethods.map(m=><label key={m.id} className={`flex items-center gap-1.5 text-xs cursor-pointer ${t.sub}`}><input type="checkbox" checked={newTt.includes(m.name)} onChange={e=>e.target.checked?setNewTt(p=>[...p,m.name]):setNewTt(p=>p.filter(x=>x!==m.name))} className="rounded"/>{m.name}</label>)}</div></>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>setEditCoc(null)}>Cancel</Button>
          <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={saveEdit}>Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {filtered.length===0&&<div className={`text-center py-12 ${t.mut}`}><div className="text-3xl mb-3">📦</div><div className="text-sm font-medium mb-1">No COC records{search?" match your search":""}</div><div className="text-xs">{search?"Try a different search term, or ":""}Click <span className="font-medium">+ New COC</span> above to create a Chain of Custody with samples and methods.</div></div>}
    {filtered.map(c=>{const cs=samples.filter(s=>s.cocId===c.id);const ct=tests.filter(x=>cs.some(s=>s.id===x.sampleId));const dn=ct.filter(x=>x.status==="COMPLETED").length;const cr=users.find(u=>u.id===c.createdBy);
      const isFinal=(c.cocStatus||"IN_PROGRESS")==="FINAL";const isReview=(c.cocStatus||"IN_PROGRESS")==="UNDER_REVIEW";
      const isAdm=me.role==="ADMIN"||me.role==="SUPER_ADMIN";const isSA2=me.role==="SUPER_ADMIN";
      const statusColors:{[k:string]:string}={IN_PROGRESS:dark?"border-blue-700 text-blue-400 bg-blue-950/30":"border-blue-300 text-blue-700 bg-blue-50",UNDER_REVIEW:dark?"border-amber-700 text-amber-400 bg-amber-950/30":"border-amber-300 text-amber-700 bg-amber-50",FINAL:dark?"border-emerald-700 text-emerald-400 bg-emerald-950/30":"border-emerald-300 text-emerald-700 bg-emerald-50"};
      // STAFF: no status control. ADMIN: can set IN_PROGRESS/UNDER_REVIEW/FINAL. SUPER_ADMIN: same + can unlock from FINAL
      const availableStatuses:(COC["cocStatus"])[]=isAdm?["IN_PROGRESS","UNDER_REVIEW","FINAL"]:[];
      // STAFF cannot edit when UNDER_REVIEW or FINAL
      const staffLocked=me.role==="STAFF"&&(isReview||isFinal);
      return(
      <Card key={c.id} className={`${t.c} ${isFinal?"opacity-90":""}`}><CardHeader className="pb-2"><div className="flex items-start justify-between"><div>
        <div className="flex items-center gap-2"><CardTitle className={`text-sm font-mono ${t.mn}`}>{c.cocNumber}</CardTitle><Badge variant="outline" className={`text-xs ${statusColors[c.cocStatus||"IN_PROGRESS"]||""}`}>{c.cocStatus||"IN_PROGRESS"}</Badge></div>
        <CardDescription className="text-xs">{c.projectName} | {c.cocDate}</CardDescription>
      </div><div className="flex items-center gap-2">
        {!isFinal&&!staffLocked&&<button onClick={()=>openEdit(c)} className={`text-xs px-2 py-1 rounded border transition ${dark?"border-[#2a3346] hover:bg-[#1e2836] text-gray-400":"border-gray-200 hover:bg-gray-50 text-gray-500"}`}>Edit</button>}
        {isAdm&&(isSA2||!isFinal)&&<Select value={c.cocStatus||"IN_PROGRESS"} onValueChange={v=>onStatusChange(c.id,c.cocStatus||"IN_PROGRESS",v as COC["cocStatus"])}><SelectTrigger className={`text-sm h-8 w-36 ${t.sel}`}><SelectValue/></SelectTrigger><SelectContent className={t.sc}>{availableStatuses.map(s=><SelectItem key={s} value={s} className="text-xs">{s.replace("_"," ")}</SelectItem>)}</SelectContent></Select>}
        <div className={`text-right text-xs ${t.sub}`}><div>{cr?.firstName} {cr?.lastName}</div><div>{dn}/{ct.length} tests</div></div>
      </div></div></CardHeader>
      <CardContent><Table><TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}><TableHead className={`text-sm ${t.th}`}>Sample ID</TableHead><TableHead className={`text-sm ${t.th}`}>Point</TableHead><TableHead className={`text-sm ${t.th}`}>Sampled</TableHead><TableHead className={`text-sm ${t.th}`}>Matrix</TableHead><TableHead className={`text-sm ${t.th}`}>Remaining</TableHead><TableHead className={`text-sm ${t.th}`}>Methods</TableHead></TableRow></TableHeader>
      <TableBody>{cs.map(s=>{const st2=ct.filter(x=>x.sampleId===s.id);const totalUsed=st2.reduce((sum,x)=>sum+(x.amountUsed||0),0);const remaining=s.initialAmount?s.initialAmount-totalUsed:undefined;return<TableRow key={s.id} className={t.tr}><TableCell><button className={`text-sm font-mono font-medium ${t.sl}`} onClick={()=>goSample(s.id)}>{s.sampleId}</button></TableCell><TableCell className="text-sm">{s.samplingPoint}</TableCell><TableCell className={`text-sm ${t.sub}`}>{fmtTime(s.sampledTime)}</TableCell><TableCell className="text-sm">{s.matrix}</TableCell><TableCell>{remaining!==undefined?<span className="text-sm font-mono">{remaining}/{s.initialAmount} {s.amountUnit||"mL"}</span>:<span className={t.mut}>—</span>}</TableCell><TableCell><div className="flex flex-wrap gap-1">{st2.map(x=><Badge key={x.id} variant="outline" className={`text-xs ${x.status==="COMPLETED"?t.bd:t.bp}`}>{x.testType}</Badge>)}</div></TableCell></TableRow>})}</TableBody></Table>
      {c.specialInstructions&&<div className={`mt-2 text-xs italic ${t.sub}`}>Note: {c.specialInstructions}</div>}
      {isFinal&&<div className={`mt-2 text-xs font-medium ${dark?"text-emerald-400":"text-emerald-600"}`}>🔒 Finalized — all data locked.</div>}
      {isReview&&me.role==="STAFF"&&<div className={`mt-2 text-xs font-medium ${dark?"text-amber-400":"text-amber-600"}`}>🔍 Under review — editing disabled.</div>}
      </CardContent></Card>
    )})}
  </div>);
}
