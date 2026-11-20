// Pure helpers + localStorage persistence, split from App.tsx in Phase 3.4.
import type { ReactNode } from "react";
import { TableRow, TableCell } from "@/components/ui/table";
import type { Result, User, AnalyticalMethod, MethodParam, COC, Sample, TestR, AuditLog, Notification } from "@/shared/types";
import { TEST_TYPES } from "@/shared/seed";

/** Check result status - uses snapshot guidelines on result if available, falls back to TEST_TYPES */
export function checkR(param:string,value:string,result?:Result):"pass"|"fail"|"unknown"{
  const n=parseFloat(value); if(isNaN(n))return"unknown";
  // Use snapshot if available on result
  if(result?.guidelineValueSnapshot!==undefined&&result?.guidelineOpSnapshot){
    if(param==="pH")return(n>=6.5&&n<=result.guidelineValueSnapshot)?"pass":"fail";
    if(result.guidelineOpSnapshot==="<="&&n>result.guidelineValueSnapshot)return"fail";
    return"pass";
  }
  // Legacy fallback
  if(param==="pH")return(n>=6.5&&n<=8.5)?"pass":"fail";
  for(const tt of Object.values(TEST_TYPES)){const p=tt.params.find(x=>x.name===param);
    if(p?.guideline!==undefined){if(p.guidelineOp==="<="&&n>p.guideline)return"fail";return"pass";}}
  return"unknown";
}
/** Get guideline display - uses snapshot on result if available */
export function getGL(param:string,result?:Result):string{
  if(result?.guidelineValueSnapshot!==undefined&&result?.guidelineOpSnapshot){
    if(param==="pH")return`6.5-${result.guidelineValueSnapshot}`;
    return`${result.guidelineOpSnapshot} ${result.guidelineValueSnapshot}`;
  }
  if(param==="pH")return"6.5-8.5";
  for(const tt of Object.values(TEST_TYPES)){const p=tt.params.find(x=>x.name===param);if(p?.guideline!==undefined)return`${p.guidelineOp} ${p.guideline}`;}
  return"-";
}
/** The non-login system profile seeded by db/06 (owns the seeded methods). Excluded by activeUsersWithRole. */
export const SYSTEM_USER_ID="u1";
/** Active accounts holding one of `roles`, minus the system profile and `exceptId` (usually yourself). */
export function activeUsersWithRole(users:User[],roles:User["role"][],exceptId?:string):User[]{
  return users.filter(u=>u.id!==SYSTEM_USER_ID&&u.id!==exceptId&&(u.accountStatus??"ACTIVE")==="ACTIVE"&&roles.includes(u.role));
}
/** One result as it reads in an exceedance notice, e.g. "Fe TM = 420 ppb (guideline <= 300)". */
export function exceedanceLine(r:Result):string{
  return`${r.paramName} = ${r.value}${r.unit?" "+r.unit:""} (guideline ${getGL(r.paramName,r)})`;
}
/** The results that fail their guideline, summarised for an exceedance
 *  notification (first three, then "+N more"). null when nothing exceeds.
 *  db/12_demo_data.sql writes its notifications in this same format. */
export function exceedanceSummary(rs:Result[]):{count:number;text:string}|null{
  const bad=rs.filter(r=>checkR(r.paramName,r.value,r)==="fail");
  if(!bad.length)return null;
  const text=bad.slice(0,3).map(exceedanceLine).join("; ")+(bad.length>3?`; +${bad.length-3} more`:"");
  return{count:bad.length,text};
}
/** Get current method params for a method name (latest non-archived version) */
export function getCurrentParams(methods:AnalyticalMethod[],methodParams:MethodParam[],methodName:string):MethodParam[]{
  const m=methods.find(x=>x.name===methodName&&!x.isArchived);
  if(!m)return[];
  return methodParams.filter(p=>p.methodId===m.id&&p.methodVersion===m.version).sort((a,b)=>a.sortOrder-b.sortOrder);
}

export const gid=()=>`g${Date.now().toString(36)}${Math.random().toString(36).slice(2,7)}`;export const now=()=>new Date().toISOString().slice(0,16).replace("T"," ");

/* ================================================================
   CSV EXPORT UTILITY
   ================================================================ */
export function exportCSV(filename:string, headers:string[], rows:string[][]) {
  const esc=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
  const lines = [headers.map(esc).join(","), ...rows.map(r=>r.map(esc).join(","))];
  const blob = new Blob([lines.join("\n")], {type:"text/csv"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

/* ================================================================
   REPORT ROW RENDERER (extracted for bundler)
   ================================================================ */
export function renderReportRows(tr:Result[], sid:string, t:any, users:User[]): ReactNode[] {
  const rows: ReactNode[] = [];
  for (const r of tr) {
    const st = checkR(r.paramName, r.value, r);
    if (r.originalValue) {
      const ost = checkR(r.paramName, r.originalValue, r);
      rows.push(
        <TableRow key={r.id+"-o"} className={`${t.tr} ${ost==="fail"?t.fb:""}`}>
          <TableCell className="text-sm font-mono">{sid}</TableCell>
          <TableCell className={`text-sm ${ost==="fail"?t.fl:""}`}>{r.paramName}</TableCell>
          <TableCell className={`text-sm font-mono line-through opacity-50 ${ost==="fail"?t.fl:""}`}>{r.originalValue}</TableCell>
          <TableCell className={`text-sm ${t.mut}`}>{r.unit}</TableCell>
          <TableCell className={`text-sm ${t.mut}`}>{getGL(r.paramName,r)}</TableCell>
          <TableCell>{ost==="pass"?<span className={t.ps}>&#10003;</span>:ost==="fail"?<span className="text-red-500 font-bold">&#10007;</span>:<span className={t.mut}>-</span>}</TableCell>
        </TableRow>
      );
      const am = users.find(u=>u.id===r.amendedBy);
      rows.push(
        <TableRow key={r.id+"-a"} className={`${t.amend} border`}>
          <TableCell className={`text-sm font-mono ${t.at}`}>{sid} (Amended)</TableCell>
          <TableCell className={`text-sm ${t.at}`}>{r.paramName}</TableCell>
          <TableCell className={`text-sm font-mono font-bold ${st==="fail"?t.fl:t.at}`}>{r.value}</TableCell>
          <TableCell className={`text-sm ${t.mut}`}>{r.unit}</TableCell>
          <TableCell className={`text-sm ${t.mut}`}>{getGL(r.paramName,r)}</TableCell>
          <TableCell><div className="flex flex-col gap-0.5"><div className="flex items-center gap-1">{st==="pass"?<span className={t.ps}>&#10003;</span>:st==="fail"?<span className="text-red-500 font-bold">&#10007;</span>:<span className={t.mut}>-</span>}<span className={`text-xs ${t.at}`}>by {am?.firstName||"?"} {r.amendedAt}</span></div>{r.amendmentReason&&<div className={`text-xs italic ${t.mut}`}>Reason: {r.amendmentReason}</div>}</div></TableCell>
        </TableRow>
      );
    } else {
      rows.push(
        <TableRow key={r.id} className={`${t.tr} ${st==="fail"?t.fb:""}`}>
          <TableCell className="text-sm font-mono">{sid}</TableCell>
          <TableCell className={`text-sm ${st==="fail"?t.fl+" font-medium":""}`}>{r.paramName}</TableCell>
          <TableCell className={`text-sm font-mono ${st==="fail"?t.fl+" font-bold":""}`}>{r.value}</TableCell>
          <TableCell className={`text-sm ${t.mut}`}>{r.unit}</TableCell>
          <TableCell className={`text-sm ${t.mut}`}>{getGL(r.paramName,r)}</TableCell>
          <TableCell>{st==="pass"?<span className={t.ps}>&#10003;</span>:st==="fail"?<span className="text-red-500 font-bold">&#10007;</span>:<span className={t.mut}>-</span>}</TableCell>
        </TableRow>
      );
    }
  }
  return rows;
}

/* ================================================================
   LOCAL STORAGE PERSISTENCE
   Data survives page refresh, browser close, and computer restart.
   Only lost if user manually clears browser data.
   ================================================================ */
export const LS_KEY="lims_v3_data";
// Bumped to 2 in Phase 2.3.g: the persisted User shape changed
// (is_active boolean → accountStatus). Old v1 caches are discarded on
// load so a stale isActive-shaped user can't briefly mis-render before
// Supabase rehydrates. No data loss — Supabase is the source of truth.
export const LS_VERSION=2;
export interface PersistedData{v:number;users:User[];cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];audit:AuditLog[];notifs:Notification[];methods:AnalyticalMethod[];methodParams:MethodParam[];dark:boolean}
export function loadLS():PersistedData|null{try{const s=localStorage.getItem(LS_KEY);if(!s)return null;const d=JSON.parse(s);if(d.v!==LS_VERSION)return null;return d}catch{return null}}
export function saveLS(d:Omit<PersistedData,"v">){try{localStorage.setItem(LS_KEY,JSON.stringify({v:LS_VERSION,...d}))}catch(e){console.error("localStorage save failed:",e);try{document.title="⚠ SAVE FAILED — "+document.title.replace(/^⚠ SAVE FAILED — /,"")}catch{}}}

export function relTime(ts:string):string{

  const d=new Date(ts.replace(" ","T"));const n=Date.now();const s=Math.floor((n-d.getTime())/1000);

  if(s<60)return"just now";if(s<3600)return Math.floor(s/60)+"m ago";if(s<86400)return Math.floor(s/3600)+"h ago";

  return Math.floor(s/86400)+"d ago";

}

export const NICON:{[k:string]:{color:string;icon:string}}={
  framework:{color:"text-purple-500",icon:"\u2699"},
  announcement:{color:"text-blue-500",icon:"\u{1F4E2}"},
  exceedance:{color:"text-red-500",icon:"\u26A0"},
  completed:{color:"text-emerald-500",icon:"\u2714"},
  role:{color:"text-amber-500",icon:"\u{1F464}"},
};
