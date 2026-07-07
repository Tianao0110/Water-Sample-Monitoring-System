import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { User, Conflict } from "@/shared/types";
import { cx } from "@/shared/theme";
import { useCtx, useConfirmDelete, ConfirmDeleteDialog } from "@/shared/ui";

/* ================================================================
   PENDING REVIEWS — Phase 2.3.g (account approvals)
   Shared "review queue" tab. Step 1: accounts awaiting approval.
   Phase 3.3 adds a conflict-resolution section to the same page.
   Tab is ADMIN+; approve/reject is SUPER_ADMIN-only.
   ================================================================ */
export function ReviewPg({users,me,conflicts,onApprove,onReject,onRefresh,onResolveConflict}:{users:User[];me:User;conflicts:Conflict[];onApprove:(uid:string)=>void;onReject:(uid:string)=>void;onRefresh:()=>void;onResolveConflict:(id:string,resolution:"KEEP_MINE"|"KEEP_SERVER"|"NEW_VALUE",newValue?:string,reason?:string)=>void}){
  const{dark}=useCtx();const t=cx(dark);
  const del=useConfirmDelete();
  const isSuper=me.role==="SUPER_ADMIN";
  const pending=users.filter(u=>u.accountStatus==="PENDING");
  const openConflicts=conflicts.filter(c=>c.status==="OPEN");
  const uname=(id?:string)=>{const u=users.find(x=>x.id===id);return u?(`${u.firstName} ${u.lastName}`.trim()||u.email):"someone";};
  // Inline "new value" editor: which conflict's editor is open + its value.
  const[nvFor,setNvFor]=useState<string|null>(null);const[nvVal,setNvVal]=useState("");
  return(<div className="space-y-6">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div><h2 className="text-xl font-semibold">Pending Reviews</h2><p className={`text-sm ${t.sub}`}>Approve new accounts before they can sign in</p></div>
      <Button size="sm" variant="outline" className="text-xs h-8" onClick={onRefresh}>↻ Refresh</Button>
    </div>

    {!isSuper&&<div className={`text-xs p-2 rounded border ${t.wrn}`}>Only a SUPER_ADMIN can approve or reject accounts. You can review the list below.</div>}

    <Card className={t.c}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Accounts awaiting approval{pending.length>0&&<span className={`ml-2 text-xs font-normal ${t.mut}`}>({pending.length})</span>}</CardTitle>
        <CardDescription className="text-xs">Someone created an account and is waiting to be let in. Approve to allow sign-in, or reject to block it.</CardDescription>
      </CardHeader>
      <CardContent className="pt-2">
        {pending.length===0
          ?<div className={`text-sm ${t.mut} py-6 text-center`}>No accounts are waiting for approval.</div>
          :<Table>
            <TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}><TableHead className={`text-sm ${t.th}`}>Name</TableHead><TableHead className={`text-sm ${t.th}`}>Email</TableHead><TableHead className={`text-sm ${t.th}`}>Signed up</TableHead>{isSuper&&<TableHead className={`text-sm ${t.th}`}>Action</TableHead>}</TableRow></TableHeader>
            <TableBody>{pending.map(u=>{const nm=`${u.firstName} ${u.lastName}`.trim();return<TableRow key={u.id} className={t.tr}>
              <TableCell className="text-sm">{nm||<span className={t.mut}>(no name)</span>}</TableCell>
              <TableCell className="text-sm font-mono">{u.email}</TableCell>
              <TableCell className={`text-sm ${t.mut}`}>{u.createdAt}</TableCell>
              {isSuper&&<TableCell><div className="flex gap-1">
                <button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-emerald-900 hover:bg-emerald-950/40 text-emerald-400":"border-emerald-200 hover:bg-emerald-50 text-emerald-600"}`} onClick={()=>onApprove(u.id)}>Approve</button>
                <button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-red-900 hover:bg-red-950/40 text-red-400":"border-red-200 hover:bg-red-50 text-red-500"}`} onClick={()=>del.requestDelete("Reject account",`Reject ${nm||u.email}? They will be blocked from signing in.`,()=>onReject(u.id))}>Reject</button>
              </div></TableCell>}
            </TableRow>})}</TableBody>
          </Table>}
      </CardContent>
    </Card>

    <Card className={t.c}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Data conflicts{openConflicts.length>0&&<span className={`ml-2 text-xs font-normal ${t.mut}`}>({openConflicts.length})</span>}</CardTitle>
        <CardDescription className="text-xs">Two people changed the same result and one edit lost the race. Pick which value to keep — the choice is saved as a normal amendment, so both values stay in the audit trail.</CardDescription>
      </CardHeader>
      <CardContent className="pt-2 space-y-3">
        {openConflicts.length===0
          ?<div className={`text-sm ${t.mut} py-6 text-center`}>No conflicts to resolve.</div>
          :openConflicts.map(c=><div key={c.id} className={`rounded-lg border p-3 space-y-2 ${dark?"border-[#2a3346]":"border-gray-200"}`}>
            <div className="text-sm font-medium">{c.paramName||"Result"} <span className={`text-xs font-normal ${t.mut}`}>· needs a decision</span></div>
            <div className="grid sm:grid-cols-2 gap-2">
              <div className={`p-2 rounded border ${dark?"border-amber-900 bg-amber-950/20":"border-amber-200 bg-amber-50"}`}>
                <div className={`text-[11px] uppercase tracking-wide ${t.mut}`}>Submitted · {uname(c.attemptedBy)}</div>
                <div className="text-sm font-mono break-all">{c.attemptedValue}</div>
                {c.attemptedReason&&<div className={`text-[11px] italic ${t.mut}`}>"{c.attemptedReason}"</div>}
              </div>
              <div className={`p-2 rounded border ${dark?"border-[#2a3346] bg-[#0e1219]":"border-gray-200 bg-gray-50"}`}>
                <div className={`text-[11px] uppercase tracking-wide ${t.mut}`}>Current in system{c.serverAmendedBy?` · ${uname(c.serverAmendedBy)}`:""}</div>
                <div className="text-sm font-mono break-all">{c.serverValue}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-amber-900 hover:bg-amber-950/40 text-amber-400":"border-amber-200 hover:bg-amber-50 text-amber-700"}`} onClick={()=>onResolveConflict(c.id,"KEEP_MINE")}>Keep submitted</button>
              <button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-[#2a3346] hover:bg-[#1e2836] text-gray-300":"border-gray-200 hover:bg-gray-50 text-gray-600"}`} onClick={()=>onResolveConflict(c.id,"KEEP_SERVER")}>Keep current</button>
              {nvFor===c.id
                ?<span className="flex items-center gap-1">
                  <Input className={`text-xs h-7 w-28 ${t.inp}`} placeholder="new value" value={nvVal} onChange={e=>setNvVal(e.target.value)} autoFocus/>
                  <button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-teal-800 hover:bg-teal-950/40 text-teal-400":"border-teal-200 hover:bg-teal-50 text-teal-700"}`} onClick={()=>{onResolveConflict(c.id,"NEW_VALUE",nvVal);setNvFor(null);setNvVal("")}}>Apply</button>
                  <button className={`text-xs px-2 py-1 rounded ${t.mut}`} onClick={()=>{setNvFor(null);setNvVal("")}}>Cancel</button>
                </span>
                :<button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-[#2a3346] hover:bg-[#1e2836] text-blue-400":"border-gray-200 hover:bg-gray-50 text-blue-600"}`} onClick={()=>{setNvFor(c.id);setNvVal("")}}>New value…</button>}
            </div>
          </div>)}
      </CardContent>
    </Card>

    <ConfirmDeleteDialog state={del.state} close={del.close} setInput={del.setInput} confirm={del.confirm} dark={dark}/>
  </div>);
}
