import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cx } from "@/shared/theme";
import { useCtx } from "@/shared/ui";
import type { AuditLog, User } from "@/shared/types";

export function AuditPg({logs,users,me}:{logs:AuditLog[];users:User[];me:User}){
  const{dark}=useCtx();const t=cx(dark);
  const[userFilter,setUserFilter]=useState("all");
  const[dateFrom,setDateFrom]=useState("");
  const[dateTo,setDateTo]=useState("");

  const visibleLogs=me.role==="STAFF"?logs.filter(l=>l.userId===me.id):logs;
  const visibleUsers=me.role==="STAFF"?[me]:users.filter(u=>visibleLogs.some(l=>l.userId===u.id));

  const filtered=useMemo(()=>{
    let base=visibleLogs;
    if(userFilter!=="all")base=base.filter(l=>l.userId===userFilter);
    if(dateFrom)base=base.filter(l=>l.createdAt>=dateFrom);
    if(dateTo)base=base.filter(l=>l.createdAt<=dateTo+"T23:59");
    return base.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  },[visibleLogs,userFilter,dateFrom,dateTo]);

  const tblColors:{[k:string]:{bg:string;text:string;border:string}}={
    coc:{bg:dark?"bg-blue-950/30":"bg-blue-50",text:dark?"text-blue-400":"text-blue-700",border:"border-l-blue-400"},
    sample:{bg:dark?"bg-cyan-950/30":"bg-cyan-50",text:dark?"text-cyan-400":"text-cyan-700",border:"border-l-cyan-400"},
    result:{bg:dark?"bg-amber-950/30":"bg-amber-50",text:dark?"text-amber-400":"text-amber-700",border:"border-l-amber-400"},
    test:{bg:dark?"bg-purple-950/30":"bg-purple-50",text:dark?"text-purple-400":"text-purple-700",border:"border-l-purple-400"},
    method:{bg:dark?"bg-violet-950/30":"bg-violet-50",text:dark?"text-violet-400":"text-violet-700",border:"border-l-violet-400"},
    user:{bg:dark?"bg-orange-950/30":"bg-orange-50",text:dark?"text-orange-400":"text-orange-700",border:"border-l-orange-400"},
    notification:{bg:dark?"bg-pink-950/30":"bg-pink-50",text:dark?"text-pink-400":"text-pink-700",border:"border-l-pink-400"},
    system:{bg:dark?"bg-red-950/30":"bg-red-50",text:dark?"text-red-400":"text-red-700",border:"border-l-red-400"},
  };
  const defaultColor={bg:dark?"bg-gray-800":"bg-gray-50",text:dark?"text-gray-400":"text-gray-600",border:"border-l-gray-300"};

  return(<div className="space-y-6">
    <div><h2 className="text-xl font-semibold">Audit Trail</h2><p className={`text-sm ${t.sub}`}>Showing {filtered.length} of {visibleLogs.length} entries</p></div>

    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1">
        <Label className={`text-xs ${t.mut}`}>User</Label>
        <Select value={userFilter} onValueChange={setUserFilter}><SelectTrigger className={`text-sm h-9 w-44 ${t.sel}`}><SelectValue placeholder="All users"/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="all" className="text-xs">All users</SelectItem>{visibleUsers.map(u=><SelectItem key={u.id} value={u.id} className="text-xs">{u.firstName} {u.lastName}</SelectItem>)}</SelectContent></Select>
      </div>
      <div className="space-y-1">
        <Label className={`text-xs ${t.mut}`}>From</Label>
        <Input type="date" className={`text-sm h-9 w-36 ${t.inp}`} value={dateFrom} onChange={e=>setDateFrom(e.target.value)}/>
      </div>
      <div className="space-y-1">
        <Label className={`text-xs ${t.mut}`}>To</Label>
        <Input type="date" className={`text-sm h-9 w-36 ${t.inp}`} value={dateTo} onChange={e=>setDateTo(e.target.value)}/>
      </div>
      {(userFilter!=="all"||dateFrom||dateTo)&&<Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>{setUserFilter("all");setDateFrom("");setDateTo("")}}>Clear</Button>}
    </div>

    <Card className={t.c}><CardContent className="pt-4">
      <Table>
        <TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}>
          <TableHead className={`text-sm ${t.th}`}>Time</TableHead>
          <TableHead className={`text-sm ${t.th}`}>User</TableHead>
          <TableHead className={`text-sm ${t.th}`}>Action</TableHead>
          <TableHead className={`text-sm ${t.th}`}>Category</TableHead>
          <TableHead className={`text-sm ${t.th}`}>Old</TableHead>
          <TableHead className={`text-sm ${t.th}`}>New</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {filtered.map((l,idx)=>{
            const u=users.find(x=>x.id===l.userId);
            const cs=tblColors[l.tableName]||defaultColor;
            return<TableRow key={l.id+"-"+idx} className={`${t.tr} border-l-2 ${cs.border}`}>
              <TableCell className={`text-sm font-mono ${t.sub}`}>{l.createdAt}</TableCell>
              <TableCell className="text-sm">{u?u.firstName+" "+u.lastName:l.userId}</TableCell>
              <TableCell><Badge variant="outline" className={`text-xs ${l.action==="INSERT"?t.bi:l.action==="UPDATE"?t.bu:t.bx}`}>{l.action}</Badge></TableCell>
              <TableCell><span className={`text-xs font-medium px-1.5 py-0.5 rounded ${cs.bg} ${cs.text}`}>{l.tableName}</span></TableCell>
              <TableCell className={`text-sm ${t.ol}`}>{l.oldValue||"—"}</TableCell>
              <TableCell className={`text-sm ${t.nv}`}>{l.newValue}</TableCell>
            </TableRow>
          })}
        </TableBody>
      </Table>
      {filtered.length===0&&<div className={`text-center py-12 ${t.mut}`}><div className="text-3xl mb-3">📝</div><div className="text-sm font-medium mb-1">No audit records{userFilter!=="all"||dateFrom||dateTo?" match your filters":""}</div><div className="text-xs">{visibleLogs.length===0?"Operations will appear here as you use the system.":"Try adjusting the user or date filters above."}</div></div>}
    </CardContent></Card>
  </div>);
}
