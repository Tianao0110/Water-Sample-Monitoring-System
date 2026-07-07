import { useState, useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip } from "recharts";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { User, COC, Sample, TestR, Result, AuditLog, Notification, AnalyticalMethod, MethodParam } from "@/shared/types";
import { cx } from "@/shared/theme";
import { useCtx, MegaI, BellI } from "@/shared/ui";
import { checkR, getGL, gid, now, relTime, NICON } from "@/shared/helpers";

export function DashboardPg({cocs,samples,tests,results,users,me,notifs,audit,t,dark,setTab,goSample,goCoc}:{cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];users:User[];me:User;notifs:Notification[];audit:AuditLog[];t:any;dark:boolean;setTab:(v:string)=>void;goSample:(sid:string)=>void;goCoc:(cid:string)=>void}){
  const activeTests=tests.filter(x=>x.status!=="VOIDED");const pend=activeTests.filter(x=>x.status==="PENDING").length;const comp=activeTests.filter(x=>x.status==="COMPLETED").length;const prog=activeTests.length?Math.round(comp/activeTests.length*100):0;
  const fails=results.filter(r=>checkR(r.paramName,r.value,r)==="fail").length;
  const[perPage,setPerPage]=useState(10);
  const[page,setPage]=useState(0);
  const[showAllNotifs,setShowAllNotifs]=useState(false);
  const[showAllActivity,setShowAllActivity]=useState(false);

  const myPendingTests=me.role==="STAFF"?tests.filter(x=>x.status==="PENDING").map(test=>{const s=samples.find(x=>x.id===test.sampleId);const c=s?cocs.find(x=>x.id===s.cocId):null;return{test,sample:s,coc:c}}).filter(x=>x.sample&&x.coc):[];
  const allAuditFiltered=[...audit].filter(l=>me.role!=="STAFF"||l.userId===me.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const recentAudit=allAuditFiltered.slice(0,5);
  const allNotifs=notifs;
  const unreadNotifs=notifs.filter(n=>!n.isRead).slice(0,5);

  // COC progress data
  const cocRows=useMemo(()=>cocs.map(c=>{const cs=samples.filter(s=>s.cocId===c.id);const ct=tests.filter(x=>cs.some(s=>s.id===x.sampleId)&&x.status!=="VOIDED");const dn=ct.filter(x=>x.status==="COMPLETED").length;const pct=ct.length?Math.round(dn/ct.length*100):0;const fl=results.filter(r=>ct.some(x=>x.id===r.testId)&&checkR(r.paramName,r.value,r)==="fail").length;return{coc:c,pct,done:dn,total:ct.length,samples:cs.length,fails:fl}}).sort((a,b)=>b.coc.createdAt.localeCompare(a.coc.createdAt)),[cocs,samples,tests,results]);
  const totalPages=Math.ceil(cocRows.length/perPage);
  const pagedRows=cocRows.slice(page*perPage,(page+1)*perPage);

  // Recharts data
  const barData=cocRows.slice(0,8).map(r=>({name:r.coc.cocNumber.replace(/COC-\d+-/,""),done:r.done,pending:r.total-r.done,exc:r.fails}));

  return(<div className="space-y-4">
    <div><h2 className="text-xl font-semibold">Dashboard</h2><p className={`text-sm ${t.sub}`}>Operational overview</p></div>

    {/* ---- Bento Row 1: COC Completion bar chart + inline stats ---- */}
    <Card className={t.c}><CardContent className="pt-4 pb-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-medium">COC Completion</span>
        <div className={`flex gap-4 text-xs ${t.sub}`}>
          <span><span className={`font-mono font-bold ${t.se}`}>{comp}</span> done</span>
          <span><span className={`font-mono font-bold ${t.sa2}`}>{pend}</span> pending</span>
          <span><span className={`font-mono font-bold ${dark?"text-gray-300":"text-gray-700"}`}>{comp+pend}</span> total</span>
          {fails>0&&<span><span className="font-mono font-bold text-red-500">{fails}</span> exc.</span>}
        </div>
      </div>
      <div className={`flex gap-4 mb-2 text-xs ${t.mut}`}>
        <span className="flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded-sm inline-block ${dark?"bg-emerald-400":"bg-emerald-600"}`}/> Completed</span>
        <span className="flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded-sm inline-block ${dark?"bg-amber-400":"bg-amber-500"}`}/> Pending</span>
      </div>
      {barData.length>0?<div className="w-full overflow-x-auto">
        <BarChart width={Math.max(barData.length*90,400)} height={160} data={barData} margin={{top:5,right:10,bottom:5,left:10}}>
          <XAxis dataKey="name" tick={{fontSize:10,fill:dark?"#9ca3af":"#6b7280"}} axisLine={false} tickLine={false}/>
          <YAxis tick={{fontSize:9,fill:dark?"#6b7280":"#9ca3af"}} axisLine={false} tickLine={false} width={25}/>
          <Tooltip contentStyle={{fontSize:11,borderRadius:8,border:"none",boxShadow:"0 4px 12px rgba(0,0,0,0.15)",background:dark?"#1a2230":"#fff"}} itemStyle={{color:dark?"#e5e7eb":"#374151"}}/>
          <Bar dataKey="done" stackId="a" fill={dark?"#34d399":"#059669"} radius={[0,0,0,0]} name="Completed"/>
          <Bar dataKey="pending" stackId="a" fill={dark?"#fbbf24":"#d97706"} radius={[3,3,0,0]} name="Pending"/>
        </BarChart>
      </div>:<div className={`text-xs py-8 text-center ${t.mut}`}>No data yet</div>}
    </CardContent></Card>

    {/* ---- Bento Row 2: Testing Progress Table ---- */}
    <Card className={t.c}><CardContent className="pt-4 pb-3">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium">Testing Progress</span>
        <div className="flex items-center gap-2">
          <span className={`text-xs ${t.mut}`}>Show:</span>
          {[10,20,30,50].map(n=><button key={n} onClick={()=>{setPerPage(n);setPage(0)}} className={`text-xs px-2 py-0.5 rounded transition ${perPage===n?(dark?"bg-teal-900/60 text-teal-300":"bg-teal-100 text-teal-700"):(dark?"hover:bg-[#1e2836] text-gray-500":"hover:bg-gray-100 text-gray-500")}`}>{n}</button>)}
        </div>
      </div>
      <Table><TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}>
        <TableHead className={`text-sm ${t.th} w-8`}></TableHead>
        <TableHead className={`text-sm ${t.th}`}>COC</TableHead>
        <TableHead className={`text-sm ${t.th}`}>Project</TableHead>
        <TableHead className={`text-sm ${t.th} text-center`}>Samples</TableHead>
        <TableHead className={`text-sm ${t.th} text-center`}>Tests</TableHead>
        <TableHead className={`text-sm ${t.th} text-center`}>Exceedances</TableHead>
        <TableHead className={`text-sm ${t.th} text-right`}>Progress</TableHead>
      </TableRow></TableHeader>
      <TableBody>{pagedRows.map(({coc,pct,done,total,samples:sc,fails:fl})=>{
        const dotColor=pct>=80?(dark?"bg-emerald-400":"bg-emerald-500"):pct>=50?(dark?"bg-amber-400":"bg-amber-500"):(dark?"bg-red-400":"bg-red-500");
        return<TableRow key={coc.id} className={`${t.tr} cursor-pointer ${dark?"hover:bg-[#1a2230]":"hover:bg-[#f0f2f5]"}`} onClick={()=>goCoc(coc.id)}>
          <TableCell><div className={`w-2.5 h-2.5 rounded-full ${dotColor}`}/></TableCell>
          <TableCell className={`text-sm font-mono font-medium ${t.mn}`}>{coc.cocNumber}</TableCell>
          <TableCell className={`text-sm truncate max-w-[200px] ${t.sub}`}>{coc.projectName}</TableCell>
          <TableCell className="text-sm text-center font-mono">{sc}</TableCell>
          <TableCell className="text-sm text-center font-mono">{done}<span className={t.mut}>/{total}</span></TableCell>
          <TableCell className="text-sm text-center">{fl>0?<span className="text-red-500 font-medium">{fl}</span>:<span className={t.mut}>—</span>}</TableCell>
          <TableCell className="text-right">
            <div className="flex items-center justify-end gap-2">
              <div className={`w-16 h-1.5 rounded-full overflow-hidden ${dark?"bg-[#212936]":"bg-[#ebeef3]"}`}>
                <div className={`h-full rounded-full transition-all ${pct>=80?"bg-emerald-500":pct>=50?"bg-amber-500":"bg-red-500"}`} style={{width:`${pct}%`}}/>
              </div>
              <span className="text-xs font-mono font-bold w-8 text-right">{pct}%</span>
            </div>
          </TableCell>
        </TableRow>})}</TableBody></Table>
      {cocRows.length===0&&<div className={`text-center py-8 ${t.mut}`}><div className="text-2xl mb-2">📋</div><div className="text-sm font-medium mb-1">No COC records yet</div><div className="text-xs">Go to the <button className={`underline ${t.lnk}`} onClick={()=>setTab("coc")}>COC tab</button> and click <span className="font-medium">+ New COC</span> to create your first Chain of Custody.</div></div>}
      {totalPages>1&&<div className="flex items-center justify-between mt-3">
        <span className={`text-xs ${t.mut}`}>Page {page+1} of {totalPages}</span>
        <div className="flex gap-1">
          <Button variant="outline" size="sm" className="text-xs h-6" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Prev</Button>
          <Button variant="outline" size="sm" className="text-xs h-6" disabled={page>=totalPages-1} onClick={()=>setPage(p=>p+1)}>Next</Button>
        </div>
      </div>}
    </CardContent></Card>

    {/* ---- Bento Row 3: Pending Tasks / Notifications + Activity ---- */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {me.role==="STAFF"&&myPendingTests.length>0?
        <Card className={t.c}><CardHeader className="pb-2"><CardTitle className="text-xs font-medium">My Pending Tasks</CardTitle><CardDescription className={`text-xs ${t.mut}`}>{myPendingTests.length} test(s) need results</CardDescription></CardHeader>
          <CardContent><Table><TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}><TableHead className={`text-sm ${t.th}`}>COC</TableHead><TableHead className={`text-sm ${t.th}`}>Sample</TableHead><TableHead className={`text-sm ${t.th}`}>Method</TableHead><TableHead className={`text-sm ${t.th}`}></TableHead></TableRow></TableHeader>
            <TableBody>{myPendingTests.slice(0,8).map(({test,sample,coc})=><TableRow key={test.id} className={t.tr}><TableCell className="text-sm font-mono">{coc!.cocNumber}</TableCell><TableCell className="text-sm font-mono">{sample!.sampleId}</TableCell><TableCell className="text-sm">{test.testType}</TableCell><TableCell><button className={`text-xs ${t.lnk}`} onClick={()=>goSample(sample!.id)}>Input</button></TableCell></TableRow>)}</TableBody>
          </Table>{myPendingTests.length>8&&<div className={`text-xs mt-2 ${t.mut}`}>+{myPendingTests.length-8} more</div>}
        </CardContent></Card>
      :
        <Card className={t.c}><CardHeader className="pb-2"><div className="flex items-center justify-between"><CardTitle className="text-xs font-medium">Notifications</CardTitle><button className={`text-xs ${t.lnk}`} onClick={()=>setShowAllNotifs(true)}>View all ({allNotifs.length})</button></div></CardHeader>
          <CardContent className="space-y-1">
            {unreadNotifs.length===0&&<div className={`text-xs py-4 text-center ${t.mut}`}>All caught up!</div>}
            {unreadNotifs.map(n=>{const ic=NICON[n.type]||NICON.announcement;return(
              <div key={n.id} className={`flex items-start gap-2 p-2 rounded ${t.nit}`}>
                <span className={`text-xs ${ic.color}`}>{ic.icon}</span>
                <div className="min-w-0 flex-1"><div className="text-xs font-medium truncate">{n.title}</div><div className={`text-xs ${t.mut} truncate`}>{n.message}</div></div>
                <span className={`text-xs ${t.mut} shrink-0`}>{relTime(n.createdAt)}</span>
              </div>
            )})}
          </CardContent>
        </Card>
      }

      <Card className={t.c}><CardHeader className="pb-2"><div className="flex items-center justify-between"><CardTitle className="text-xs font-medium">Recent Activity</CardTitle><button className={`text-xs ${t.lnk}`} onClick={()=>setShowAllActivity(true)}>View all ({allAuditFiltered.length})</button></div></CardHeader>
        <CardContent className="space-y-1">
          {recentAudit.length===0&&<div className={`text-xs py-4 text-center ${t.mut}`}>No activity yet.</div>}
          {recentAudit.map(l=>{const u=users.find(x=>x.id===l.userId);return(
            <div key={l.id} className={`flex items-start gap-2 p-2 rounded text-xs ${t.nit}`}>
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${dark?"bg-[#1e2836] text-gray-400":"bg-[#ebeef3] text-gray-500"}`}>{u?u.firstName[0]+u.lastName[0]:"?"}</div>
              <div className="min-w-0 flex-1">
                <span className="font-medium">{u?u.firstName+" "+u.lastName:"Unknown"}</span>{" "}
                <Badge variant="outline" className={`text-xs ${l.action==="INSERT"?t.bi:l.action==="UPDATE"?t.bu:t.bx}`}>{l.action}</Badge>{" "}
                <span className={t.sub}>{l.tableName}</span>
                <div className={`text-xs ${t.mut} truncate`}>{l.newValue}</div>
              </div>
              <span className={`text-xs ${t.mut} shrink-0`}>{relTime(l.createdAt)}</span>
            </div>
          )})}
        </CardContent>
      </Card>
    </div>

    {/* View All Dialogs */}
    <Dialog open={showAllNotifs} onOpenChange={setShowAllNotifs}>
      <DialogContent className={`max-w-lg max-h-[80vh] overflow-y-auto ${t.dlg}`}>
        <DialogHeader><DialogTitle className="text-base font-semibold">All Notifications</DialogTitle><DialogDescription className="text-sm text-gray-500">{allNotifs.length} total</DialogDescription></DialogHeader>
        <div className="space-y-1 py-2">{allNotifs.length===0&&<div className={`text-xs py-4 text-center ${t.mut}`}>No notifications.</div>}
          {allNotifs.map(n=>{const ic=NICON[n.type]||NICON.announcement;const sender=users.find(u=>u.id===n.senderId);return(
            <div key={n.id} className={`flex items-start gap-2 p-2 rounded ${!n.isRead?t.nur:""} ${t.nit}`}>
              <span className={`text-xs ${ic.color}`}>{ic.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2"><span className={`text-xs font-medium ${n.isRead?t.nrd:""}`}>{n.title}</span><span className={`text-xs ${t.mut}`}>{relTime(n.createdAt)}</span></div>
                <div className={`text-xs ${n.isRead?t.mut:t.sub}`}>{n.message}</div>
                {sender&&n.senderId!=="system"&&<div className={`text-xs ${t.mut}`}>from {sender.firstName} {sender.lastName}</div>}
              </div>
              {!n.isRead&&<span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0 mt-1.5"/>}
            </div>
          )})}</div>
      </DialogContent>
    </Dialog>
    <Dialog open={showAllActivity} onOpenChange={setShowAllActivity}>
      <DialogContent className={`max-w-2xl max-h-[80vh] overflow-y-auto ${t.dlg}`}>
        <DialogHeader><DialogTitle className="text-base font-semibold">All Activity</DialogTitle><DialogDescription className="text-sm text-gray-500">{allAuditFiltered.length} entries</DialogDescription></DialogHeader>
        <div className="space-y-1 py-2">{allAuditFiltered.length===0&&<div className={`text-xs py-4 text-center ${t.mut}`}>No activity.</div>}
          {allAuditFiltered.map(l=>{const u=users.find(x=>x.id===l.userId);return(
            <div key={l.id} className={`flex items-start gap-2 p-2 rounded text-xs ${t.nit}`}>
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${dark?"bg-[#1e2836] text-gray-400":"bg-[#ebeef3] text-gray-500"}`}>{u?u.firstName[0]+u.lastName[0]:"?"}</div>
              <div className="min-w-0 flex-1">
                <span className="font-medium">{u?u.firstName+" "+u.lastName:"Unknown"}</span>{" "}
                <Badge variant="outline" className={`text-xs ${l.action==="INSERT"?t.bi:l.action==="UPDATE"?t.bu:t.bx}`}>{l.action}</Badge>{" "}
                <span className={t.sub}>{l.tableName}</span>
                {l.oldValue&&<div className={`text-xs ${t.ol}`}>Old: {l.oldValue}</div>}
                <div className={`text-xs ${t.nv}`}>New: {l.newValue}</div>
              </div>
              <span className={`text-xs ${t.mut} shrink-0 whitespace-nowrap`}>{relTime(l.createdAt)}</span>
            </div>
          )})}</div>
      </DialogContent>
    </Dialog>
  </div>);
}
