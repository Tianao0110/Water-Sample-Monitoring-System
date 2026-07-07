/**
 * LIMS v3.1 — Laboratory Information Management System
 * =====================================================
 * All TypeScript interfaces are aligned with db/01_schema.sql.
 * See src/db.ts for the migration adapter and field mapping guide.
 * Schema file: /db/01_schema.sql (in project root)
 */
import { useState, useEffect, useMemo, createContext, useContext, type ReactNode } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip } from "recharts";
const APP_LOGO="data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 64 64%22 role=%22img%22 aria-label=%22LIMS%22%3E%3Crect width=%2264%22 height=%2264%22 rx=%2214%22 fill=%22%230D9B5C%22/%3E%3Cpath d=%22M25 13h14%22 fill=%22none%22 stroke=%22%23fff%22 stroke-width=%223.6%22 stroke-linecap=%22round%22/%3E%3Cpath d=%22M28 14v12.5L16.6 45.4A4.4 4.4 0 0 0 20.4 52h23.2a4.4 4.4 0 0 0 3.8-6.6L36 26.5V14%22 fill=%22none%22 stroke=%22%23fff%22 stroke-width=%223.6%22 stroke-linejoin=%22round%22/%3E%3Cpath d=%22M21.7 38.5h20.6l5.1 7.1a3.6 3.6 0 0 1-2.9 5.7H19.5a3.6 3.6 0 0 1-2.9-5.7z%22 fill=%22%23fff%22/%3E%3Ccircle cx=%2229.6%22 cy=%2233.6%22 r=%221.8%22 fill=%22%23fff%22/%3E%3Ccircle cx=%2232.6%22 cy=%2229.4%22 r=%221.2%22 fill=%22%23fff%22/%3E%3C/svg%3E
";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  listUsers, listMethods, listMethodParams, syncMethods, syncMethodParams, updateUser, inviteUser, sendPasswordReset, getResetCooldownRemaining, markResetSent, findUserByEmail,
  listCocs, createCoc, updateCoc,
  listSamples, insertSamples, updateSampleAmount,
  listTests, insertTests, updateTest, deleteTest,
  claimTest, refreshClaim, releaseClaim, forceReleaseClaim, parseClaimTimestamp, CLAIM_TTL_SECONDS, CLAIM_HEARTBEAT_MS,
  listResults, insertResults, amendResult, getResultById,
  listAuditLogs, insertAuditLog,
  listNotifications, insertNotification, markNotificationRead, markAllNotificationsRead,
  listConflicts, insertConflict, resolveConflict,
  isFriendlyError, StaleWriteError,
} from "@/api";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

/* ================================================================
   TYPES — aligned with db/01_schema.sql for future DB migration
   camelCase maps to snake_case: firstName → first_name, etc.
   ================================================================ */
interface User{id:string;email:string;firstName:string;lastName:string;role:"SUPER_ADMIN"|"ADMIN"|"STAFF";createdAt:string;accountStatus?:"PENDING"|"ACTIVE"|"SUSPENDED"}
interface COC{id:string;cocNumber:string;projectName:string;reportToName:string;reportToEmail:string;cocDate:string;specialInstructions:string;createdBy:string;createdAt:string;cocStatus:"IN_PROGRESS"|"UNDER_REVIEW"|"FINAL"}
interface Sample{id:string;cocId:string;sampleId:string;samplingPoint:string;matrix:string;sampledTime:string;initialAmount?:number;amountUnit?:string}
interface TestR{id:string;sampleId:string;testType:string;status:"PENDING"|"COMPLETED"|"VOIDED";methodId?:string;methodNameSnapshot?:string;methodVersionSnapshot?:number;createdAt?:string;voidedBy?:string;voidedAt?:string;voidReason?:string;amountUsed?:number;claimedBy?:string;claimedAt?:string;recordVersion?:number}
interface Result{id:string;testId:string;paramName:string;value:string;unit:string;originalValue?:string;amendedAt?:string;amendedBy?:string;amendmentReason?:string;guidelineValueSnapshot?:number;guidelineOpSnapshot?:string;createdAt?:string;recordVersion?:number}
interface AuditLog{id:string;userId:string;action:string;tableName:string;recordId:string;oldValue:string;newValue:string;createdAt:string}
interface Notification{id:string;type:"framework"|"announcement"|"exceedance"|"completed"|"role";title:string;message:string;recipientId:string|null;senderId:string;isRead:boolean;createdAt:string;linkTo?:string}
interface Conflict{id:string;tableName:string;recordId:string;paramName?:string;attemptedValue:string;attemptedReason?:string;baseVersion:number;attemptedBy:string;attemptedAt:string;serverValue:string;serverVersion:number;serverAmendedBy?:string;status:"OPEN"|"RESOLVED";resolution?:"KEEP_MINE"|"KEEP_SERVER"|"NEW_VALUE";resolvedValue?:string;resolvedBy?:string;resolvedReason?:string;resolvedAt?:string;createdAt?:string}
interface AnalyticalMethod{id:string;name:string;description:string;version:number;isArchived:boolean;createdBy:string;createdAt:string;updatedAt:string}
type Param={name:string;unit:string;guideline?:number;guidelineOp?:string;sortOrder:number};
interface MethodParam{id:string;methodId:string;methodVersion:number;name:string;unit:string;guidelineValue?:number;guidelineOp?:string;sortOrder:number}

/* ================================================================
   INITIAL ANALYTICAL METHODS (matching Excel sheets) — now versioned
   ================================================================ */
const INIT_PARAMS:Record<string,Param[]> = {
  "ICP":[
    // DM (Dissolved Metals) first — unit: ppb
    {name:"Li DM",unit:"ppb",sortOrder:1},{name:"Be DM",unit:"ppb",sortOrder:2},{name:"Mg DM",unit:"ppb",sortOrder:3},
    {name:"Al DM",unit:"ppb",guideline:200,guidelineOp:"<=",sortOrder:4},{name:"P DM",unit:"ppb",sortOrder:5},
    {name:"Ca DM",unit:"ppb",sortOrder:6},{name:"Ti DM",unit:"ppb",sortOrder:7},{name:"V DM",unit:"ppb",sortOrder:8},
    {name:"Cr DM",unit:"ppb",guideline:50,guidelineOp:"<=",sortOrder:9},{name:"Mn DM",unit:"ppb",guideline:120,guidelineOp:"<=",sortOrder:10},
    {name:"Fe DM",unit:"ppb",guideline:300,guidelineOp:"<=",sortOrder:11},{name:"Co DM",unit:"ppb",sortOrder:12},
    {name:"Ni DM",unit:"ppb",sortOrder:13},{name:"Cu DM",unit:"ppb",guideline:2000,guidelineOp:"<=",sortOrder:14},
    {name:"Zn DM",unit:"ppb",guideline:5000,guidelineOp:"<=",sortOrder:15},{name:"As DM",unit:"ppb",guideline:10,guidelineOp:"<=",sortOrder:16},
    {name:"Se DM",unit:"ppb",guideline:50,guidelineOp:"<=",sortOrder:17},{name:"Sr DM",unit:"ppb",sortOrder:18},
    {name:"Mo DM",unit:"ppb",sortOrder:19},{name:"Cd DM",unit:"ppb",guideline:5,guidelineOp:"<=",sortOrder:20},
    {name:"Sb DM",unit:"ppb",guideline:6,guidelineOp:"<=",sortOrder:21},{name:"Ba DM",unit:"ppb",guideline:2000,guidelineOp:"<=",sortOrder:22},
    {name:"Tl DM",unit:"ppb",sortOrder:23},{name:"Pb DM",unit:"ppb",guideline:10,guidelineOp:"<=",sortOrder:24},
    {name:"U DM",unit:"ppb",guideline:20,guidelineOp:"<=",sortOrder:25},{name:"Ag DM",unit:"ppb",sortOrder:26},
    // TM (Total Metals) — unit: ppb
    {name:"Li TM",unit:"ppb",sortOrder:27},{name:"Be TM",unit:"ppb",sortOrder:28},{name:"Mg TM",unit:"ppb",sortOrder:29},
    {name:"Al TM",unit:"ppb",guideline:200,guidelineOp:"<=",sortOrder:30},{name:"P TM",unit:"ppb",sortOrder:31},
    {name:"Ca TM",unit:"ppb",sortOrder:32},{name:"Ti TM",unit:"ppb",sortOrder:33},{name:"V TM",unit:"ppb",sortOrder:34},
    {name:"Cr TM",unit:"ppb",guideline:50,guidelineOp:"<=",sortOrder:35},{name:"Mn TM",unit:"ppb",guideline:120,guidelineOp:"<=",sortOrder:36},
    {name:"Fe TM",unit:"ppb",guideline:300,guidelineOp:"<=",sortOrder:37},{name:"Co TM",unit:"ppb",sortOrder:38},
    {name:"Ni TM",unit:"ppb",sortOrder:39},{name:"Cu TM",unit:"ppb",guideline:2000,guidelineOp:"<=",sortOrder:40},
    {name:"Zn TM",unit:"ppb",guideline:5000,guidelineOp:"<=",sortOrder:41},{name:"As TM",unit:"ppb",guideline:10,guidelineOp:"<=",sortOrder:42},
    {name:"Se TM",unit:"ppb",guideline:50,guidelineOp:"<=",sortOrder:43},{name:"Sr TM",unit:"ppb",sortOrder:44},
    {name:"Mo TM",unit:"ppb",sortOrder:45},{name:"Cd TM",unit:"ppb",guideline:5,guidelineOp:"<=",sortOrder:46},
    {name:"Sb TM",unit:"ppb",guideline:6,guidelineOp:"<=",sortOrder:47},{name:"Ba TM",unit:"ppb",guideline:2000,guidelineOp:"<=",sortOrder:48},
    {name:"Tl TM",unit:"ppb",sortOrder:49},{name:"Pb TM",unit:"ppb",guideline:10,guidelineOp:"<=",sortOrder:50},
    {name:"U TM",unit:"ppb",guideline:20,guidelineOp:"<=",sortOrder:51},{name:"Ag TM",unit:"ppb",sortOrder:52},
    // DM ppm group
    {name:"B DM",unit:"ppm",guideline:5,guidelineOp:"<=",sortOrder:53},{name:"Na DM",unit:"ppm",sortOrder:54},
    {name:"Si DM",unit:"ppm",sortOrder:55},{name:"S DM",unit:"ppm",sortOrder:56},{name:"K DM",unit:"ppm",sortOrder:57},
    // TM ppm group
    {name:"B TM",unit:"ppm",guideline:5,guidelineOp:"<=",sortOrder:58},{name:"Na TM",unit:"ppm",sortOrder:59},
    {name:"Si TM",unit:"ppm",sortOrder:60},{name:"S TM",unit:"ppm",sortOrder:61},{name:"K TM",unit:"ppm",sortOrder:62},
  ],
  "IC":[
    {name:"F",unit:"ppm",guideline:1.5,guidelineOp:"<=",sortOrder:1},{name:"Cl",unit:"ppm",guideline:250,guidelineOp:"<=",sortOrder:2},
    {name:"NO2",unit:"ppm",guideline:1,guidelineOp:"<=",sortOrder:3},{name:"Br",unit:"ppm",sortOrder:4},
    {name:"NO3",unit:"ppm",guideline:45,guidelineOp:"<=",sortOrder:5},{name:"SO4",unit:"ppm",guideline:500,guidelineOp:"<=",sortOrder:6},
    {name:"PO4",unit:"ppm",sortOrder:7},
  ],
  "HPIC":[
    {name:"F",unit:"ppm",guideline:1.5,guidelineOp:"<=",sortOrder:1},{name:"Cl",unit:"ppm",guideline:250,guidelineOp:"<=",sortOrder:2},
    {name:"NO2",unit:"ppm",guideline:1,guidelineOp:"<=",sortOrder:3},{name:"Br",unit:"ppm",sortOrder:4},
    {name:"NO3",unit:"ppm",guideline:45,guidelineOp:"<=",sortOrder:5},{name:"SO4",unit:"ppm",guideline:500,guidelineOp:"<=",sortOrder:6},
    {name:"SO3",unit:"ppm",sortOrder:7},{name:"PO4",unit:"ppm",sortOrder:8},
    {name:"Acetate-N",unit:"ppm",sortOrder:9},{name:"Propionate-N",unit:"ppm",sortOrder:10},
    {name:"Formate-N",unit:"ppm",sortOrder:11},{name:"Butyrate-N",unit:"ppm",sortOrder:12},{name:"Oxalate-N",unit:"ppm",sortOrder:13},
  ],
  "ICP Spike Results":[
    // DM Spike
    {name:"Li DM Spike",unit:"ppb",sortOrder:1},{name:"Be DM Spike",unit:"ppb",sortOrder:2},{name:"Mg DM Spike",unit:"ppb",sortOrder:3},
    {name:"Al DM Spike",unit:"ppb",sortOrder:4},{name:"P DM Spike",unit:"ppb",sortOrder:5},{name:"Ca DM Spike",unit:"ppb",sortOrder:6},
    {name:"Ti DM Spike",unit:"ppb",sortOrder:7},{name:"V DM Spike",unit:"ppb",sortOrder:8},{name:"Cr DM Spike",unit:"ppb",sortOrder:9},
    {name:"Mn DM Spike",unit:"ppb",sortOrder:10},{name:"Fe DM Spike",unit:"ppb",sortOrder:11},{name:"Co DM Spike",unit:"ppb",sortOrder:12},
    {name:"Ni DM Spike",unit:"ppb",sortOrder:13},{name:"Cu DM Spike",unit:"ppb",sortOrder:14},{name:"Zn DM Spike",unit:"ppb",sortOrder:15},
    {name:"As DM Spike",unit:"ppb",sortOrder:16},{name:"Se DM Spike",unit:"ppb",sortOrder:17},{name:"Sr DM Spike",unit:"ppb",sortOrder:18},
    {name:"Mo DM Spike",unit:"ppb",sortOrder:19},{name:"Cd DM Spike",unit:"ppb",sortOrder:20},{name:"Sb DM Spike",unit:"ppb",sortOrder:21},
    {name:"Ba DM Spike",unit:"ppb",sortOrder:22},{name:"Tl DM Spike",unit:"ppb",sortOrder:23},{name:"Pb DM Spike",unit:"ppb",sortOrder:24},
    {name:"U DM Spike",unit:"ppb",sortOrder:25},{name:"Ag DM Spike",unit:"ppb",sortOrder:26},
    // TM Spike
    {name:"Li TM Spike",unit:"ppb",sortOrder:27},{name:"Be TM Spike",unit:"ppb",sortOrder:28},{name:"Mg TM Spike",unit:"ppb",sortOrder:29},
    {name:"Al TM Spike",unit:"ppb",sortOrder:30},{name:"P TM Spike",unit:"ppb",sortOrder:31},{name:"Ca TM Spike",unit:"ppb",sortOrder:32},
    {name:"Ti TM Spike",unit:"ppb",sortOrder:33},{name:"V TM Spike",unit:"ppb",sortOrder:34},{name:"Cr TM Spike",unit:"ppb",sortOrder:35},
    {name:"Mn TM Spike",unit:"ppb",sortOrder:36},{name:"Fe TM Spike",unit:"ppb",sortOrder:37},{name:"Co TM Spike",unit:"ppb",sortOrder:38},
    {name:"Ni TM Spike",unit:"ppb",sortOrder:39},{name:"Cu TM Spike",unit:"ppb",sortOrder:40},{name:"Zn TM Spike",unit:"ppb",sortOrder:41},
    {name:"As TM Spike",unit:"ppb",sortOrder:42},{name:"Se TM Spike",unit:"ppb",sortOrder:43},{name:"Sr TM Spike",unit:"ppb",sortOrder:44},
    {name:"Mo TM Spike",unit:"ppb",sortOrder:45},{name:"Cd TM Spike",unit:"ppb",sortOrder:46},{name:"Sb TM Spike",unit:"ppb",sortOrder:47},
    {name:"Ba TM Spike",unit:"ppb",sortOrder:48},{name:"Tl TM Spike",unit:"ppb",sortOrder:49},{name:"Pb TM Spike",unit:"ppb",sortOrder:50},
    {name:"U TM Spike",unit:"ppb",sortOrder:51},{name:"Ag TM Spike",unit:"ppb",sortOrder:52},
  ],
  "Alkalinity":[
    {name:"P Alkalinity",unit:"ppm as CaCO3",sortOrder:1},{name:"T Alkalinity",unit:"ppm as CaCO3",sortOrder:2},
    {name:"Hydrate Alkalinity (OH-)",unit:"ppm as CaCO3",sortOrder:3},
    {name:"Carbonate Alkalinity (CO32-)",unit:"ppm as CaCO3",sortOrder:4},
    {name:"Bicarbonate Alkalinity (HCO3-)",unit:"ppm as CaCO3",sortOrder:5},
    {name:"Carbonate Alkalinity as CO2-",unit:"mg/L",sortOrder:6},
    {name:"Bicarbonate Alkalinity as HCO3-",unit:"mg/L",sortOrder:7},
    {name:"Hydroxide Alkalinity as OH-",unit:"mg/L",sortOrder:8},
  ],
  "pH-Conductivity":[
    {name:"pH",unit:"",guideline:8.5,guidelineOp:"<=",sortOrder:1},{name:"Temperature",unit:"\u00B0C",sortOrder:2},{name:"Conductivity",unit:"mS/cm",sortOrder:3},
  ],
  "TICTOC":[
    {name:"TIC result",unit:"ppm IC",sortOrder:1},{name:"TIC final result",unit:"ppm IC",sortOrder:2},{name:"TIC as CaCO3",unit:"mg/L",sortOrder:3},
    {name:"TOC result",unit:"ppm TOC",sortOrder:4},{name:"TOC final result",unit:"ppm TOC",sortOrder:5},{name:"TOC as CaCO3",unit:"mg/L",sortOrder:6},
  ],
  "TSS":[
    {name:"TSS",unit:"mg/L TSS",sortOrder:1},
  ],
};

// Build seed AnalyticalMethod and MethodParam arrays
const SEED_METHODS:AnalyticalMethod[]=Object.keys(INIT_PARAMS).map((name,i)=>{
  const descs:Record<string,string>={"ICP":"Inductively Coupled Plasma — metals analysis (DM/TM)","IC":"Ion Chromatography — anions","HPIC":"High Performance Ion Chromatography — anions and organic acids","ICP Spike Results":"ICP spike recovery (DM/TM)","Alkalinity":"Alkalinity analysis — carbonate/bicarbonate/hydroxide","pH-Conductivity":"pH, temperature, and conductivity","TICTOC":"Total Inorganic/Organic Carbon","TSS":"Total Suspended Solids"};
  return{id:`m${i+1}`,name,description:descs[name]||`${name} analysis`,version:1,isArchived:false,createdBy:"u1",createdAt:"2026-03-01 00:00",updatedAt:"2026-03-01 00:00"};
});
let _mp=0;
const SEED_METHOD_PARAMS:MethodParam[]=Object.entries(INIT_PARAMS).flatMap(([name,params])=>{const m=SEED_METHODS.find(x=>x.name===name)!;return params.map(p=>({id:`mp${++_mp}`,methodId:m.id,methodVersion:1,name:p.name,unit:p.unit,guidelineValue:p.guideline,guidelineOp:p.guidelineOp,sortOrder:p.sortOrder}))});

// Legacy compat: TEST_TYPES lookup for checkR/getGL (backed by initial data, used as fallback for old results without snapshots)
const TEST_TYPES:Record<string,{params:Param[]}> = {};
for(const[name,params] of Object.entries(INIT_PARAMS)){TEST_TYPES[name]={params};}

/** Check result status - uses snapshot guidelines on result if available, falls back to TEST_TYPES */
function checkR(param:string,value:string,result?:Result):"pass"|"fail"|"unknown"{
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
function getGL(param:string,result?:Result):string{
  if(result?.guidelineValueSnapshot!==undefined&&result?.guidelineOpSnapshot){
    if(param==="pH")return`6.5-${result.guidelineValueSnapshot}`;
    return`${result.guidelineOpSnapshot} ${result.guidelineValueSnapshot}`;
  }
  if(param==="pH")return"6.5-8.5";
  for(const tt of Object.values(TEST_TYPES)){const p=tt.params.find(x=>x.name===param);if(p?.guideline!==undefined)return`${p.guidelineOp} ${p.guideline}`;}
  return"-";
}
/** Get current method params for a method name (latest non-archived version) */
function getCurrentParams(methods:AnalyticalMethod[],methodParams:MethodParam[],methodName:string):MethodParam[]{
  const m=methods.find(x=>x.name===methodName&&!x.isArchived);
  if(!m)return[];
  return methodParams.filter(p=>p.methodId===m.id&&p.methodVersion===m.version).sort((a,b)=>a.sortOrder-b.sortOrder);
}

/* ================================================================
   THEME
   ================================================================ */
interface Ctx{dark:boolean;toggle:()=>void;tab:string;setTab:(v:string)=>void;focusSample:string;setFocusSample:(v:string)=>void;focusCoc:string;setFocusCoc:(v:string)=>void}
const Tc=createContext<Ctx>({dark:false,toggle:()=>{},tab:"dash",setTab:()=>{},focusSample:"",setFocusSample:()=>{},focusCoc:"",setFocusCoc:()=>{}});
const useCtx=()=>useContext(Tc);

const cx=(d:boolean)=>({
  pg:d?"bg-[#0e1219] text-gray-200":"bg-[#f5f7fa] text-gray-800",
  nav:d?"bg-[#0e1219]/85 border-[#212936]":"bg-[#fcfcfd]/85 border-[#dde1e8]",
  c:d?"bg-[#141a24] border-[#212936] lims-card":"bg-[#fcfcfd] border-[#dde1e8] lims-card",
  inp:d?"bg-[#0e1219] border-[#2a3346] text-gray-100 placeholder:text-gray-600":"bg-white border-[#d1d5db] text-gray-800 placeholder:text-gray-400",
  sel:d?"bg-[#0e1219] border-[#2a3346]":"bg-white border-[#d1d5db]",
  dlg:d?"bg-[#141a24] border-[#2a3346]":"bg-[#fcfcfd] border-[#dde1e8]",
  sc:d?"bg-[#1a2230] border-[#2a3346]":"bg-white border-[#dde1e8]",
  tl:d?"bg-[#111820] border-[#212936]":"bg-[#ebeef3] border-[#dde1e8]",
  ta:d?"data-[state=active]:bg-[#1e2836] data-[state=active]:text-white":"data-[state=active]:bg-white data-[state=active]:text-gray-800 data-[state=active]:shadow-sm",
  tr:d?"border-[#212936]":"border-[#ebeef3]",th:d?"text-gray-500":"text-gray-400",
  sub:d?"text-gray-400":"text-gray-500",mut:d?"text-gray-600":"text-gray-400",
  lnk:d?"text-teal-400 hover:text-teal-300":"text-teal-600 hover:text-teal-500",
  mn:d?"text-teal-400":"text-teal-700",sp:d?"bg-[#212936]":"bg-[#dde1e8]",
  ps:d?"text-emerald-400":"text-emerald-600",fl:d?"text-red-400":"text-red-600",
  fb:d?"bg-red-950/20 border border-red-900/30":"bg-red-50/60 border border-red-200",
  ol:d?"text-gray-500 italic":"text-gray-400 italic",
  nv:d?"text-gray-300":"text-gray-600",
  tok:d?"border-emerald-700 bg-emerald-950 text-emerald-300":"border-emerald-300 bg-emerald-50 text-emerald-800",
  ter:d?"border-red-700 bg-red-950 text-red-300":"border-red-300 bg-red-50 text-red-800",
  wrn:d?"text-amber-400 bg-amber-950/30 border-amber-800":"text-amber-700 bg-amber-50 border-amber-200",
  lc:d?"bg-[#141a24] border-[#212936]":"bg-[#fcfcfd] border-[#dde1e8] shadow-lg",
  amend:d?"bg-amber-950/15 border-amber-900/20":"bg-amber-50/50 border-amber-200",
  at:d?"text-amber-400":"text-amber-700",
  bd:d?"border-emerald-700 text-emerald-400 bg-emerald-950/30":"border-emerald-200 text-emerald-700 bg-emerald-50",
  bp:d?"border-amber-700 text-amber-400 bg-amber-950/30":"border-amber-200 text-amber-700 bg-amber-50",
  bi:d?"border-emerald-700 text-emerald-400":"border-emerald-200 text-emerald-700",
  bu:d?"border-amber-700 text-amber-400":"border-amber-200 text-amber-700",
  bx:d?"border-red-700 text-red-400":"border-red-200 text-red-700",
  bsa:d?"border-purple-700 text-purple-400":"border-purple-200 text-purple-700",
  bad:d?"border-teal-700 text-teal-400":"border-teal-200 text-teal-700",
  bst:d?"border-gray-600 text-gray-400":"border-gray-300 text-gray-500",
  sb:d?"text-teal-400":"text-teal-700",st2:d?"text-cyan-400":"text-cyan-700",sa2:d?"text-amber-400":"text-amber-600",se:d?"text-emerald-400":"text-emerald-600",spk:d?"text-pink-400":"text-pink-600",
  sl:d?"text-teal-400 hover:text-teal-300 cursor-pointer underline decoration-dotted underline-offset-2":"text-teal-700 hover:text-teal-600 cursor-pointer underline decoration-dotted underline-offset-2",
  ndp:d?"bg-[#141a24] border-[#2a3346]":"bg-[#fcfcfd] border-[#dde1e8] shadow-xl",
  nit:d?"hover:bg-[#1a2230]":"hover:bg-[#f0f2f5]",
  nur:d?"bg-teal-500/10":"bg-teal-50",
  nrd:d?"text-gray-500":"text-gray-400",
});
function SunI(){return<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>}
function MnI(){return<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>}
function BellI(){return<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>}
function MegaI(){return<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>}

/* ================================================================
   CONFIRM DELETE DIALOG — random 4-digit code verification
   ================================================================ */
function useConfirmDelete(){
  const[state,setState]=useState<{open:boolean;code:string;input:string;title:string;message:string;onConfirm:()=>void}>({open:false,code:"",input:"",title:"",message:"",onConfirm:()=>{}});
  const requestDelete=(title:string,message:string,onConfirm:()=>void)=>{
    const code=String(Math.floor(1000+Math.random()*9000));
    setState({open:true,code,input:"",title,message,onConfirm});
  };
  const close=()=>setState(p=>({...p,open:false}));
  const setInput=(v:string)=>setState(p=>({...p,input:v}));
  const confirm=()=>{if(state.input===state.code){state.onConfirm();close()}};
  return{state,requestDelete,close,setInput,confirm};
}

function ConfirmDeleteDialog({state,close,setInput,confirm,dark}:{state:{open:boolean;code:string;input:string;title:string;message:string};close:()=>void;setInput:(v:string)=>void;confirm:()=>void;dark:boolean}){
  const t=cx(dark);
  if(!state.open)return null;
  const match=state.input===state.code;
  return(
    <Dialog open onOpenChange={o=>!o&&close()}>
      <DialogContent className={`max-w-sm ${t.dlg}`}>
        <DialogHeader>
          <DialogTitle className="text-sm text-red-500">{state.title}</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">{state.message}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className={`text-center py-3 rounded border ${dark?"bg-red-950/20 border-red-900/40":"bg-red-50 border-red-200"}`}>
            <div className={`text-xs ${t.mut} mb-1`}>Type this code to confirm</div>
            <div className="text-2xl font-mono font-bold tracking-[0.3em] text-red-500">{state.code}</div>
          </div>
          <Input className={`text-center text-lg font-mono tracking-[0.2em] h-10 ${t.inp}`} placeholder="0000" maxLength={4} value={state.input} onChange={e=>setInput(e.target.value.replace(/\D/g,""))} onKeyDown={e=>e.key==="Enter"&&match&&confirm()} autoFocus/>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={close}>Cancel</Button>
          <Button size="sm" className="bg-red-500 hover:bg-red-600 text-white text-sm h-9" disabled={!match} onClick={confirm}>Confirm Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ================================================================
   SEED DATA
   ================================================================ */
// pwdHash dropped from the User shape — passwords are managed by
// Supabase Auth (auth.users.encrypted_password); the public.users.pwd_hash
// column is dropped by the seed migration. SU is the "fresh install with
// no Supabase" fallback for the localStorage demo path, and includes u2/u3
// as profile stubs only so the seeded COC/audit/result rows below (which
// reference u3.createdBy, u2.userId, etc.) still render real names instead
// of blanks. These stubs grant no login access — real authentication
// always goes through Supabase Auth, which only knows about admin@lims.com.
const SU:User[]=[
  {id:"u1",email:"admin@lims.com",firstName:"Sarah",lastName:"Chen",role:"SUPER_ADMIN",createdAt:"2026-03-01 00:00",accountStatus:"ACTIVE"},
  {id:"u2",email:"lab@lims.com",firstName:"James",lastName:"Wilson",role:"STAFF",createdAt:"2026-03-01 00:00",accountStatus:"ACTIVE"},
  {id:"u3",email:"manager@lims.com",firstName:"Maria",lastName:"Garcia",role:"ADMIN",createdAt:"2026-03-01 00:00",accountStatus:"ACTIVE"},
];
const SC:COC[]=[{id:"c1",cocNumber:"COC-2026-001",projectName:"Calgary Water Quality",reportToName:"City of Calgary",reportToEmail:"water@calgary.ca",cocDate:"2026-03-10",specialInstructions:"Rush - priority",createdBy:"u1",createdAt:"2026-03-10 09:00",cocStatus:"IN_PROGRESS"},{id:"c2",cocNumber:"COC-2026-002",projectName:"Bow River Study",reportToName:"Alberta Environment",reportToEmail:"env@alberta.ca",cocDate:"2026-03-11",specialInstructions:"",createdBy:"u3",createdAt:"2026-03-11 14:30",cocStatus:"IN_PROGRESS"},{id:"c3",cocNumber:"COC-2026-003",projectName:"Fish Creek Park Monitoring",reportToName:"Parks Canada",reportToEmail:"parks@canada.ca",cocDate:"2026-03-13",specialInstructions:"Monthly routine",createdBy:"u1",createdAt:"2026-03-13 08:00",cocStatus:"IN_PROGRESS"}];
const SS:Sample[]=[{id:"s1",cocId:"c1",sampleId:"CWQ-001",samplingPoint:"Glenmore Reservoir Inlet",matrix:"Water",sampledTime:"2026-03-09 08:00",initialAmount:500,amountUnit:"mL"},{id:"s2",cocId:"c1",sampleId:"CWQ-002",samplingPoint:"Bearspaw Dam",matrix:"Water",sampledTime:"2026-03-09 10:30",initialAmount:500,amountUnit:"mL"},{id:"s3",cocId:"c2",sampleId:"BRS-001",samplingPoint:"Bow River km 45",matrix:"Water",sampledTime:"2026-03-10 07:00",initialAmount:1000,amountUnit:"mL"},{id:"s4",cocId:"c3",sampleId:"FCP-001",samplingPoint:"Fish Creek Bridge",matrix:"Water",sampledTime:"2026-03-12 09:00",initialAmount:500,amountUnit:"mL"}];
const STT:TestR[]=[{id:"t1",sampleId:"s1",testType:"ICP",status:"COMPLETED"},{id:"t2",sampleId:"s1",testType:"IC",status:"COMPLETED"},{id:"t3",sampleId:"s1",testType:"pH-Conductivity",status:"COMPLETED"},{id:"t4",sampleId:"s1",testType:"Alkalinity",status:"PENDING"},{id:"t5",sampleId:"s2",testType:"ICP",status:"PENDING"},{id:"t6",sampleId:"s3",testType:"ICP",status:"COMPLETED"},{id:"t7",sampleId:"s3",testType:"IC",status:"PENDING"},{id:"t8",sampleId:"s4",testType:"pH-Conductivity",status:"PENDING"},{id:"t9",sampleId:"s4",testType:"ICP",status:"PENDING"}];
const SRR:Result[]=[
  {id:"r1",testId:"t1",paramName:"Al TM",value:"185",unit:"ppb"},{id:"r2",testId:"t1",paramName:"Al DM",value:"92",unit:"ppb"},
  {id:"r3",testId:"t1",paramName:"Fe TM",value:"420",unit:"ppb",originalValue:"380",amendedAt:"2026-03-12 11:00",amendedBy:"u2",amendmentReason:"Instrument recalibration correction"},
  {id:"r4",testId:"t1",paramName:"Fe DM",value:"180",unit:"ppb"},{id:"r5",testId:"t1",paramName:"Mn TM",value:"55",unit:"ppb"},
  {id:"r6",testId:"t1",paramName:"As TM",value:"3.2",unit:"ppb"},{id:"r7",testId:"t1",paramName:"Pb TM",value:"12.5",unit:"ppb"},
  {id:"r8",testId:"t1",paramName:"Pb DM",value:"8.3",unit:"ppb"},{id:"r9",testId:"t1",paramName:"Cu TM",value:"85",unit:"ppb"},
  {id:"r10",testId:"t2",paramName:"F",value:"0.82",unit:"ppm"},{id:"r11",testId:"t2",paramName:"Cl",value:"38.5",unit:"ppm"},
  {id:"r12",testId:"t2",paramName:"NO3",value:"12.3",unit:"ppm"},{id:"r13",testId:"t2",paramName:"SO4",value:"142",unit:"ppm"},
  {id:"r14",testId:"t3",paramName:"pH",value:"7.4",unit:""},{id:"r15",testId:"t3",paramName:"Temperature",value:"12.5",unit:"\u00B0C"},
  {id:"r16",testId:"t3",paramName:"Conductivity",value:"0.48",unit:"mS/cm"},
  {id:"r17",testId:"t6",paramName:"Al TM",value:"310",unit:"ppb"},{id:"r18",testId:"t6",paramName:"Al DM",value:"220",unit:"ppb",originalValue:"250",amendedAt:"2026-03-13 09:00",amendedBy:"u2",amendmentReason:"Dilution factor error corrected"},
  {id:"r19",testId:"t6",paramName:"Fe TM",value:"180",unit:"ppb"},{id:"r20",testId:"t6",paramName:"Pb TM",value:"4.1",unit:"ppb"},
];
const SAU:AuditLog[]=[{id:"a1",userId:"u1",action:"INSERT",tableName:"coc",recordId:"c1",oldValue:"",newValue:"COC-2026-001 created",createdAt:"2026-03-10 09:00"},{id:"a2",userId:"u2",action:"UPDATE",tableName:"result",recordId:"r3",oldValue:"Fe TM = 380",newValue:"Fe TM = 420",createdAt:"2026-03-12 11:00"},{id:"a3",userId:"u2",action:"UPDATE",tableName:"result",recordId:"r18",oldValue:"Al DM = 250",newValue:"Al DM = 220",createdAt:"2026-03-13 09:00"}];
const SN:Notification[]=[
  {id:"n1",type:"framework",title:"ICP Method Updated",message:"ICP v1 → v2: Added Hg DM parameter, updated Fe TM guideline from 300 to 250 ppb",recipientId:null,senderId:"u1",isRead:false,createdAt:"2026-03-13 09:00",linkTo:"methods"},
  {id:"n2",type:"announcement",title:"System Maintenance",message:"Scheduled maintenance window: March 15, 2026 10:00-12:00 MST. Please save your work.",recipientId:null,senderId:"u1",isRead:false,createdAt:"2026-03-13 08:30"},
];

const gid=()=>`g${Date.now().toString(36)}${Math.random().toString(36).slice(2,7)}`;const now=()=>new Date().toISOString().slice(0,16).replace("T"," ");

/* ================================================================
   CSV EXPORT UTILITY
   ================================================================ */
function exportCSV(filename:string, headers:string[], rows:string[][]) {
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
function renderReportRows(tr:Result[], sid:string, t:any, users:User[]): ReactNode[] {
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
const LS_KEY="lims_v3_data";
// Bumped to 2 in Phase 2.3.g: the persisted User shape changed
// (is_active boolean → accountStatus). Old v1 caches are discarded on
// load so a stale isActive-shaped user can't briefly mis-render before
// Supabase rehydrates. No data loss — Supabase is the source of truth.
const LS_VERSION=2;
interface PersistedData{v:number;users:User[];cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];audit:AuditLog[];notifs:Notification[];methods:AnalyticalMethod[];methodParams:MethodParam[];dark:boolean}
function loadLS():PersistedData|null{try{const s=localStorage.getItem(LS_KEY);if(!s)return null;const d=JSON.parse(s);if(d.v!==LS_VERSION)return null;return d}catch{return null}}
function saveLS(d:Omit<PersistedData,"v">){try{localStorage.setItem(LS_KEY,JSON.stringify({v:LS_VERSION,...d}))}catch(e){console.error("localStorage save failed:",e);try{document.title="⚠ SAVE FAILED — "+document.title.replace(/^⚠ SAVE FAILED — /,"")}catch{}}}

/* ================================================================
   APP
   ================================================================ */
export default function App(){
  const saved=loadLS();
  const[dark,setDark]=useState(saved?.dark??false);
  const[user,setUser]=useState<User|null>(null);
  // True until the Supabase auth subscription has decided the initial state
  // (either: there's a live session → look up the profile and set `user`;
  //  or: no session → the LoginPg is shown). Without this gate the app
  //  would flicker the LoginPg for one render on every page load that had
  //  a valid refresh token.
  const[authLoading,setAuthLoading]=useState(isSupabaseConfigured);
  // Phase 2.3.f — true while the user is in a recovery session (clicked
  // a reset email link). RecoveryPg renders the "set new password" form
  // and clears this flag after a successful update. The recovery session
  // is otherwise indistinguishable from a normal SIGNED_IN session, so
  // without this gate the user would land on the main app and never see
  // the form.
  const[recoveryMode,setRecoveryMode]=useState(false);
  // Phase 2.3.g — a message shown on LoginPg when resolveProfile bounces a
  // sign-in (PENDING awaiting approval / SUSPENDED). signInWithPassword
  // itself succeeds, so without this the user would just be silently
  // returned to the login form with no idea why.
  const[authNotice,setAuthNotice]=useState("");
  const[users,setUsers]=useState(saved?.users??SU);const[cocs,setCocs]=useState(saved?.cocs??SC);const[samples,setSamples]=useState(saved?.samples??SS);
  const[tests,setTests]=useState(saved?.tests??STT);const[results,setResults]=useState(saved?.results??SRR);const[audit,setAudit]=useState(saved?.audit??SAU);
  const[notifs,setNotifs]=useState(saved?.notifs??SN);
  const[methods,setMethods]=useState(saved?.methods??SEED_METHODS);
  const[methodParams,setMethodParams]=useState(saved?.methodParams??SEED_METHOD_PARAMS);
  // Phase 3.3 — conflict queue. Supabase-only (not in the localStorage
  // cache): it's a low-volume admin workflow surface, always rehydrated
  // from the cloud on mount, so it starts empty offline.
  const[conflicts,setConflicts]=useState<Conflict[]>([]);
  // Auto-save to localStorage — debounced 300ms
  useEffect(()=>{
    const timer=setTimeout(()=>saveLS({users,cocs,samples,tests,results,audit,notifs,methods,methodParams,dark}),300);
    return()=>clearTimeout(timer);
  },[users,cocs,samples,tests,results,audit,notifs,methods,methodParams,dark]);
  // Hydrate from Supabase on mount.
  //
  // Uses Promise.allSettled so a single table being temporarily unavailable
  // (network blip, RLS misconfig, etc.) still lets the rest hydrate —
  // partial Supabase data is better than total fallback to seed.
  //
  // Two override policies:
  //   1. Foundational tables (users, methods, method_parameters): only
  //      override local state when Supabase returned non-empty rows. An
  //      unconfigured or empty backend therefore leaves the in-file SEED_*
  //      arrays / localStorage cache intact, so the app still demos.
  //   2. Business tables (coc, sample, test, result, audit, notification):
  //      Supabase is the source of truth — override unconditionally on
  //      success even when empty. This wipes the SC/SS/STT localStorage-
  //      era seed COCs that aren't real Supabase rows; any subsequent
  //      edit attempt against them would silently 0-row UPDATE the cloud
  //      anyway.
  //
  // (Phase 2.2 close-out: all 9 tables are now Supabase-backed.)
  useEffect(()=>{
    if(!isSupabaseConfigured){console.warn("[lims] Supabase not configured — running in localStorage-only mode");return;}
    // Wait for an authenticated session before hydrating. The RLS SELECT
    // policies grant only `authenticated`, so a fetch fired before login
    // comes back empty and (for the unconditionally-overridden business
    // tables) wipes the localStorage paint — which showed up as "no data
    // until I refresh once after logging in". Keying this effect on
    // user?.id re-runs it the instant login resolves (and the supabase
    // client already carries the session token by then).
    if(!user)return;
    (async()=>{
      const[uRes,mRes,mpRes,cRes,sRes,tRes,rRes,aRes,nRes,cfRes]=await Promise.allSettled([
        listUsers(),listMethods(),listMethodParams(),
        listCocs(),listSamples(),listTests(),listResults(),
        listAuditLogs(),listNotifications(),listConflicts(),
      ]);
      if(uRes.status==="fulfilled"&&uRes.value.length)setUsers(uRes.value);
      if(mRes.status==="fulfilled"&&mRes.value.length)setMethods(mRes.value);
      if(mpRes.status==="fulfilled"&&mpRes.value.length)setMethodParams(mpRes.value);
      if(cRes.status==="fulfilled")setCocs(cRes.value);
      if(sRes.status==="fulfilled")setSamples(sRes.value);
      if(tRes.status==="fulfilled")setTests(tRes.value);
      if(rRes.status==="fulfilled")setResults(rRes.value);
      if(aRes.status==="fulfilled")setAudit(aRes.value);
      if(nRes.status==="fulfilled")setNotifs(nRes.value);
      if(cfRes.status==="fulfilled")setConflicts(cfRes.value);
      const failed=[uRes,mRes,mpRes,cRes,sRes,tRes,rRes,aRes,nRes,cfRes].filter(r=>r.status==="rejected") as PromiseRejectedResult[];
      if(failed.length)console.error("[lims] partial Supabase hydration — some queries failed:",failed.map(f=>f.reason));
      const fmt=(r:PromiseSettledResult<unknown[]>)=>r.status==="fulfilled"?String(r.value.length):"ERR";
      console.info(`[lims] hydrated from Supabase: ${fmt(uRes)} users, ${fmt(mRes)} methods, ${fmt(mpRes)} params, ${fmt(cRes)} cocs, ${fmt(sRes)} samples, ${fmt(tRes)} tests, ${fmt(rRes)} results, ${fmt(aRes)} audit, ${fmt(nRes)} notifs, ${fmt(cfRes)} conflicts`);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[user?.id]);

  // Phase 3.2 — Realtime. Subscribe to the tables whose changes other
  // sessions must see live: test (claim lock), users (pending-approval
  // queue), conflict_queue (conflict queue). Any change fires a debounced
  // full refetch of that table — the 400ms debounce coalesces the 30s
  // claim-heartbeat bursts so a room full of editors doesn't refetch
  // constantly. Deliberately NOT `result`: auto-refreshing result values
  // would keep record_version fresh on every client and suppress the
  // Phase 3.3 stale-write conflicts we intentionally capture. Realtime
  // honours RLS, so conflict_queue events only reach admins / the filer;
  // the Pending Reviews "Refresh" button stays as a manual fallback.
  useEffect(()=>{
    if(!isSupabaseConfigured||!user)return;
    let tT:ReturnType<typeof setTimeout>|undefined,uT:ReturnType<typeof setTimeout>|undefined,cT:ReturnType<typeof setTimeout>|undefined;
    const ch=supabase.channel("lims-realtime")
      .on("postgres_changes",{event:"*",schema:"public",table:"test"},()=>{if(tT)clearTimeout(tT);tT=setTimeout(()=>{listTests().then(setTests).catch(e=>console.error("[lims] realtime test refetch failed:",e));},400);})
      .on("postgres_changes",{event:"*",schema:"public",table:"users"},()=>{if(uT)clearTimeout(uT);uT=setTimeout(()=>{listUsers().then(setUsers).catch(e=>console.error("[lims] realtime users refetch failed:",e));},400);})
      .on("postgres_changes",{event:"*",schema:"public",table:"conflict_queue"},()=>{if(cT)clearTimeout(cT);cT=setTimeout(()=>{listConflicts().then(setConflicts).catch(e=>console.error("[lims] realtime conflicts refetch failed:",e));},400);})
      .subscribe();
    return ()=>{if(tT)clearTimeout(tT);if(uT)clearTimeout(uT);if(cT)clearTimeout(cT);supabase.removeChannel(ch);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[user?.id]);

  // Supabase Auth subscription. On mount: pull the existing session (if a
  // refresh token cookie survived the last visit) and turn it into a
  // public.users profile via findUserByEmail. After mount: re-run that
  // bridge whenever Supabase fires SIGNED_IN, and clear `user` on
  // SIGNED_OUT. The component never calls setUser() directly from the
  // login form anymore — the form just hands credentials to Supabase
  // and lets this subscription drive the state machine.
  //
  // Defensive: if findUserByEmail returns null (an auth.users row with no
  // matching public.users — should not happen because of the trigger
  // installed in Phase 2.3.a, but possible if the trigger was dropped or
  // a row was manually deleted), we sign the session right back out so
  // the user lands on the LoginPg with a clear error rather than a
  // half-broken app.
  useEffect(()=>{
    if(!isSupabaseConfigured)return;
    let cancelled=false;
    const resolveProfile=async(email:string|undefined|null)=>{
      if(!email){if(!cancelled)setUser(null);return;}
      try{
        const profile=await findUserByEmail(email);
        if(cancelled)return;
        if(!profile){
          console.error("[lims] auth session has no matching public.users row for",email,"— signing out");
          await supabase.auth.signOut().catch(()=>{});
          if(cancelled)return;
          setUser(null);
          return;
        }
        // Phase 2.3.g — only ACTIVE accounts may sign in. PENDING (a
        // self-signup awaiting SUPER_ADMIN approval) and SUSPENDED
        // (deactivated by an admin) are both bounced with a clear notice
        // that survives the signOut and renders on LoginPg.
        if(profile.accountStatus!=="ACTIVE"){
          const reason=profile.accountStatus==="PENDING"
            ?"Your account is awaiting administrator approval. You'll be able to sign in once it's approved."
            :"Your account has been deactivated. Please contact an administrator.";
          console.warn("[lims] account",email,"not active (",profile.accountStatus,") — signing out");
          setAuthNotice(reason);
          await supabase.auth.signOut().catch(()=>{});
          if(cancelled)return;
          setUser(null);
          return;
        }
        setUser(profile);
      }catch(err){
        console.error("[lims] profile lookup failed:",err);
        if(!cancelled)setUser(null);
      }
    };
    // Initial session check on mount.
    supabase.auth.getSession().then(async({data:{session}})=>{
      await resolveProfile(session?.user?.email);
      if(!cancelled)setAuthLoading(false);
    }).catch(err=>{
      console.error("[lims] getSession failed:",err);
      if(!cancelled)setAuthLoading(false);
    });
    // Live updates: SIGNED_IN after a successful LoginPg submit; SIGNED_OUT
    // after the Sign Out button or session expiry; TOKEN_REFRESHED on the
    // hourly auto-refresh (no UI change needed there).
    const{data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_IN")resolveProfile(session?.user?.email);
      else if(event==="SIGNED_OUT"){setUser(null);setRecoveryMode(false);}
      else if(event==="PASSWORD_RECOVERY")setRecoveryMode(true);
    });
    return()=>{cancelled=true;subscription.unsubscribe();};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  const[bellOpen,setBellOpen]=useState(false);
  const[sendDlg,setSendDlg]=useState(false);
  const[toast,setToast]=useState<{m:string;t:"ok"|"err"}|null>(null);
  const[tab,setTab]=useState("dash");const[focusSample,setFocusSample]=useState("");const[focusCoc,setFocusCoc]=useState("");
  const notify=(m:string,tp:"ok"|"err"="ok")=>{setToast({m,t:tp});setTimeout(()=>setToast(null),3000)};
  // Run a Supabase write op pessimistically: if it throws, log + toast the
  // user and return false so the caller skips its setState. When Supabase
  // isn't configured this is a no-op that returns true (falls back to the
  // localStorage-only path). Keeps every Supabase-wired handler readable.
  // Phase 3.1 — recognised friendly errors (StaleWriteError /
  // FinalizedCocError / DuplicateResultError) carry their own user-facing
  // message; surface it verbatim so the user knows whether to refresh,
  // wait, or de-finalize the COC, rather than the generic fallback.
  const tryWrite=async(op:()=>Promise<void>,label:string):Promise<boolean>=>{
    if(!isSupabaseConfigured)return true;
    try{await op();return true;}
    catch(err){
      console.error(`[lims] ${label} failed:`,err);
      if(isFriendlyError(err))notify(err.message,"err");
      else notify(`Cloud save failed — ${label}`,"err");
      return false;
    }
  };
  // Lenient cloud audit: failure here is logged but never blocks the
  // primary handler that called us. A transient audit-table outage
  // must not undo lab work — see Phase 2.2f.B4 design note in
  // DATA_INTEGRITY.md (audit is append-only, missing rows surface
  // via the failed Supabase row vs the in-memory `audit` array).
  const log=(a:string,tb:string,ri:string,ov:string,nv:string)=>{
    const entry={id:gid(),userId:user!.id,action:a,tableName:tb,recordId:ri,oldValue:ov,newValue:nv,createdAt:now()};
    setAudit(p=>[...p,entry]);
    if(isSupabaseConfigured)insertAuditLog(entry).catch(err=>console.error("[lims] audit log write failed:",err));
  };
  // Fire-and-forget notification insert. Missing a "test completed"
  // toast on the cloud copy is purely an informational loss; we do
  // not slow down the originating action waiting for it.
  const addNotif=(type:Notification["type"],title:string,message:string,recipientId:string|null=null,linkTo?:string)=>{
    const entry={id:gid(),type,title,message,recipientId,senderId:user?.id||"system",isRead:false,createdAt:now(),linkTo};
    setNotifs(p=>[entry,...p]);
    if(isSupabaseConfigured)insertNotification(entry).catch(err=>console.error("[lims] notification write failed:",err));
  };

  /* ---- Data Export / Import ---- */
  const exportData=()=>{
    const payload:PersistedData={v:LS_VERSION,users,cocs,samples,tests,results,audit,notifs,methods,methodParams,dark};
    const json=JSON.stringify(payload,null,2);
    const blob=new Blob([json],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download=`LIMS_Backup_${now().replace(/[: ]/g,"_")}.json`;a.click();
    URL.revokeObjectURL(url);
    notify("Data exported successfully");
    if(user)log("EXPORT","system",gid(),"","Full data export by "+(user.firstName+" "+user.lastName));
  };
  const[importDlgOpen,setImportDlgOpen]=useState(false);
  const[importPreview,setImportPreview]=useState<PersistedData|null>(null);
  const[importError,setImportError]=useState("");
  const handleImportFile=(e:React.ChangeEvent<HTMLInputElement>)=>{
    const file=e.target.files?.[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=(ev)=>{
      try{
        const raw=JSON.parse(ev.target?.result as string);
        if(raw.v!==LS_VERSION){setImportError("Version mismatch: file v"+raw.v+" ≠ app v"+LS_VERSION);setImportPreview(null);return}
        if(!raw.users||!raw.cocs||!raw.samples){setImportError("Invalid backup file: missing required data fields");setImportPreview(null);return}
        setImportPreview(raw as PersistedData);setImportError("");
      }catch{setImportError("Invalid JSON file");setImportPreview(null)}
    };
    reader.readAsText(file);
    e.target.value="";
  };
  const confirmImport=()=>{
    if(!importPreview)return;
    setUsers(importPreview.users);setCocs(importPreview.cocs);setSamples(importPreview.samples);
    setTests(importPreview.tests);setResults(importPreview.results);setAudit(importPreview.audit);
    setNotifs(importPreview.notifs);setMethods(importPreview.methods);setMethodParams(importPreview.methodParams);
    setDark(importPreview.dark);
    setImportPreview(null);setImportDlgOpen(false);
    notify("Data imported successfully");
  };
  const t=cx(dark);
  useEffect(()=>{document.body.style.background=dark?"#0c0f17":"#f9fafb";document.body.style.transition="background 0.3s";document.documentElement.classList.toggle("dark",dark)},[dark]);
  // Close bell dropdown on outside click
  useEffect(()=>{if(!bellOpen)return;const h=(e:MouseEvent)=>{const el=document.getElementById("notif-panel");if(el&&!el.contains(e.target as Node))setBellOpen(false)};setTimeout(()=>document.addEventListener("click",h),0);return()=>document.removeEventListener("click",h)},[bellOpen]);

  const ctxVal:Ctx={dark,toggle:()=>setDark(d=>!d),tab,setTab,focusSample,setFocusSample,focusCoc,setFocusCoc};

  const{pend:navPend,comp:navComp,fails:navFails}=useMemo(()=>{
    const at=tests.filter(x=>x.status!=="VOIDED");
    return{pend:at.filter(x=>x.status==="PENDING").length,comp:at.filter(x=>x.status==="COMPLETED").length,fails:results.filter(r=>checkR(r.paramName,r.value,r)==="fail").length};
  },[tests,results]);

  const goSample=(sid:string)=>{const s=samples.find(x=>x.id===sid);setFocusSample(sid);setFocusCoc(s?.cocId||"");setTab("test")};

  if(authLoading)return<Tc.Provider value={ctxVal}><div className={`min-h-screen flex items-center justify-center ${cx(dark).pg}`}><div className={`text-sm ${cx(dark).sub}`}>Loading…</div></div></Tc.Provider>;
  if(recoveryMode)return<Tc.Provider value={ctxVal}><RecoveryPg onDone={()=>{setRecoveryMode(false);notify("Password updated — you're signed in.");}}/></Tc.Provider>;
  if(!user)return<Tc.Provider value={ctxVal}><LoginPg notice={authNotice} onClearNotice={()=>setAuthNotice("")}/></Tc.Provider>;

  // Notifications visible to current user
  const myNotifs=notifs.filter(n=>n.recipientId===null||n.recipientId===user.id);
  const bellNotifs=myNotifs.slice(0,3);
  const unreadCount=myNotifs.filter(n=>!n.isRead).length;
  // Count of open items in the Pending Reviews tab (ADMIN+): accounts
  // awaiting approval (Phase 2.3.g) + open data conflicts (Phase 3.3).
  const pendingCount=user.role!=="STAFF"?(users.filter(u=>u.accountStatus==="PENDING").length+conflicts.filter(c=>c.status==="OPEN").length):0;
  // Mark-read is optimistic: flip local state immediately, push to
  // cloud in the background. Worst case on failure: the unread dot
  // reappears after next hydration, which is harmless.
  const markRead=(nid:string)=>{
    setNotifs(p=>p.map(n=>n.id===nid?{...n,isRead:true}:n));
    if(isSupabaseConfigured)markNotificationRead(nid).catch(err=>console.error("[lims] markRead failed:",err));
  };
  const markAllRead=()=>{
    setNotifs(p=>p.map(n=>(n.recipientId===null||n.recipientId===user.id)?{...n,isRead:true}:n));
    if(isSupabaseConfigured)markAllNotificationsRead(user.id).catch(err=>console.error("[lims] markAllRead failed:",err));
  };

  return(
  <Tc.Provider value={ctxVal}>
  <div className={`min-h-screen transition-colors duration-300 ${t.pg}`}>
    <nav className={`border-b sticky top-0 z-50 transition-colors lims-nav ${t.nav}`}><div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
      <div className="flex items-center gap-2"><img src={APP_LOGO} alt="LIMS" className="h-8 w-auto"/><span className="font-semibold text-sm">LIMS</span><Badge variant="outline" className={`text-xs hidden sm:inline-flex ${dark?"border-[#2a3346] text-gray-500":"border-gray-300 text-gray-400"}`}>v3.1</Badge></div>
      <div className="flex items-center gap-2 sm:gap-4">
        {/* Bell icon with notification dropdown */}
        <div className="relative" id="notif-panel">
          <button onClick={()=>setBellOpen(p=>!p)} className={`p-2 rounded-lg transition relative ${dark?"hover:bg-[#1e2836] text-gray-400":"hover:bg-gray-100 text-gray-500"}`}>
            <BellI/>
            {unreadCount>0&&<span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 flex items-center justify-center text-xs font-bold text-white bg-red-500 rounded-full px-1">{unreadCount>9?"9+":unreadCount}</span>}
          </button>
          {bellOpen&&<NotifPanel notifs={bellNotifs} users={users} t={t} dark={dark} me={user} onRead={nid=>{markRead(nid);const n=myNotifs.find(x=>x.id===nid);if(n?.linkTo){setTab(n.linkTo);setBellOpen(false)}}} onMarkAll={markAllRead} onSend={()=>{setSendDlg(true);setBellOpen(false)}}/>}
        </div>
        <button onClick={()=>setDark(d=>!d)} className={`p-2 rounded-lg transition ${dark?"hover:bg-[#1e2836] text-gray-400":"hover:bg-gray-100 text-gray-500"}`}>{dark?<SunI/>:<MnI/>}</button><Separator orientation="vertical" className={`h-6 ${t.sp}`}/><div className="text-right hidden sm:block"><div className="text-xs font-medium">{user.firstName} {user.lastName}</div><div className={`text-xs ${t.sub}`}>{user.role}</div></div><Button variant="ghost" size="sm" className={`text-xs ${t.sub}`} onClick={async()=>{await supabase.auth.signOut().catch(err=>console.error("[lims] signOut failed:",err));}}>Sign Out</Button></div>
    </div></nav>

    {/* Send Notification Dialog (ADMIN/SUPER_ADMIN) */}
    {sendDlg&&<SendNotifDialog dark={dark} t={t} users={users} me={user} onClose={()=>setSendDlg(false)} onSend={(title,msg,recip)=>{addNotif("announcement",title,msg,recip);log("INSERT","notification",gid(),"","Announcement: "+title);notify("Notification sent");setSendDlg(false)}}/>}

    {toast&&<div className="fixed top-16 right-4 z-50 animate-in slide-in-from-right"><Alert className={toast.t==="ok"?t.tok:t.ter}><AlertDescription className="text-sm">{toast.m}</AlertDescription></Alert></div>}

    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
    <Tabs value={tab} onValueChange={v=>{setTab(v);if(v!=="test"){setFocusSample("");setFocusCoc("")}}} className="space-y-6">
      <TabsList className={`border ${t.tl}`}>
        <TabsTrigger value="dash" className={`text-xs ${t.ta}`}>Dashboard</TabsTrigger>
        <TabsTrigger value="coc" className={`text-xs ${t.ta}`}>COC</TabsTrigger>
        <TabsTrigger value="test" className={`text-xs ${t.ta}`}>Results</TabsTrigger>
        <TabsTrigger value="report" className={`text-xs ${t.ta}`}>Reports</TabsTrigger>
        {user.role!=="STAFF"&&<TabsTrigger value="methods" className={`text-xs ${t.ta}`}>Methods</TabsTrigger>}
        {user.role!=="STAFF"&&<TabsTrigger value="user" className={`text-xs ${t.ta}`}>Users</TabsTrigger>}
        {user.role!=="STAFF"&&<TabsTrigger value="review" className={`text-xs ${t.ta}`}>Pending Reviews{pendingCount>0&&<span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-amber-500 text-white text-[10px] font-semibold leading-none min-w-4 px-1 py-0.5">{pendingCount}</span>}</TabsTrigger>}
        <TabsTrigger value="audit" className={`text-xs ${t.ta}`}>Audit</TabsTrigger>
      </TabsList>

      {/* Dashboard — Enhanced per PRD Section 5 */}
      <TabsContent className="lims-fadein" value="dash"><DashboardPg cocs={cocs} samples={samples} tests={tests} results={results} users={users} me={user} notifs={myNotifs} audit={audit} t={t} dark={dark} setTab={setTab} goSample={goSample} goCoc={(cid:string)=>{setFocusCoc(cid);setFocusSample("");setTab("test")}}/></TabsContent>

      {/* COC — sorted newest first, searchable */}
      <TabsContent className="lims-fadein" value="coc"><CocPg cocs={cocs} samples={samples} tests={tests} users={users} me={user} goSample={goSample} methods={methods}
        onCreate={async(c,ss,tt)=>{
          // TODO(phase 3.1): coc/samples/tests writes are sequential, not atomic. If samples
          // or tests fail after the coc INSERT, the cloud is left with an orphan coc row.
          // A Postgres RPC wrapper alongside the optimistic-concurrency work is the proper fix.
          if(!(await tryWrite(async()=>{await createCoc(c);await insertSamples(ss);await insertTests(tt);},"create COC")))return;
          setCocs(p=>[...p,c]);setSamples(p=>[...p,...ss]);setTests(p=>[...p,...tt]);
          log("INSERT","coc",c.id,"",c.cocNumber);notify(c.cocNumber+" created");
        }}
        onEdit={async(cid,upd)=>{
          const old=cocs.find(x=>x.id===cid);
          if(!(await tryWrite(()=>updateCoc(cid,upd),"edit COC")))return;
          setCocs(p=>p.map(c=>c.id===cid?{...c,...upd}:c));
          log("UPDATE","coc",cid,old?old.projectName+" | "+old.specialInstructions:"",upd.projectName+(upd.specialInstructions?" | "+upd.specialInstructions:""));notify("COC updated");
        }}
        onAddSamples={async(cid,ss,tt)=>{
          if(!(await tryWrite(async()=>{if(ss.length)await insertSamples(ss);if(tt.length)await insertTests(tt);},"add samples")))return;
          setSamples(p=>[...p,...ss]);setTests(p=>[...p,...tt]);
          ss.forEach(s=>log("INSERT","sample",s.id,"",s.sampleId));notify(ss.length+" sample(s) added");
        }}
        onStatusChange={async(cid,os,ns)=>{
          if(!(await tryWrite(()=>updateCoc(cid,{cocStatus:ns}),"change COC status")))return;
          setCocs(p=>p.map(c=>c.id===cid?{...c,cocStatus:ns}:c));
          log("UPDATE","coc",cid,"status="+os,"status="+ns);notify("COC status → "+ns);
        }}
      /></TabsContent>

      {/* Results — focused or grouped */}
      <TabsContent className="lims-fadein" value="test"><TestPg cocs={cocs} samples={samples} tests={tests} results={results} users={users} currentUser={user} methods={methods} methodParams={methodParams} notify={notify}
        onInput={async(tid,rs,amtUsed)=>{
          // TODO(phase 3.1++): insertResults + updateTest are not atomic; even with
          // optimistic concurrency landed below, a transient failure between them
          // can leave the test PENDING with partial results. Wrapping both in a
          // single Postgres RPC is the proper fix; out of scope for 3.1.
          const cur=tests.find(x=>x.id===tid);
          const expectedVersion=cur?.recordVersion??1;
          if(!(await tryWrite(async()=>{
            await insertResults(rs);
            await updateTest(tid,{status:"COMPLETED",...(amtUsed?{amountUsed:amtUsed}:{})},expectedVersion);
          },"submit results")))return;
          setResults(p=>[...p,...rs]);
          setTests(p=>p.map(x=>x.id===tid?{...x,status:"COMPLETED" as const,amountUsed:amtUsed||x.amountUsed,recordVersion:(x.recordVersion??1)+1}:x));
          rs.forEach(r=>log("INSERT","result",r.id,"",r.paramName+" = "+r.value+" "+r.unit));
          if(amtUsed)log("UPDATE","test",tid,"","Amount used: "+amtUsed);
          notify(rs.length+" results recorded");
        }}
        onUpdate={async(rid,ov,nv,pn,uid,reason)=>{
          // First-amend semantics: original_value stays whatever the value was
          // BEFORE the very first amendment. On subsequent amends we keep
          // sending the same original_value, which is a no-op write.
          const existing=results.find(r=>r.id===rid);
          const originalValue=existing?.originalValue||existing?.value||ov;
          const amendedAt=now();
          const expectedVersion=existing?.recordVersion??1;
          const applyLocal=()=>{
            setResults(p=>p.map(r=>r.id===rid?{...r,value:nv,originalValue:r.originalValue||r.value,amendedAt,amendedBy:uid,amendmentReason:reason,recordVersion:(r.recordVersion??1)+1}:r));
            log("UPDATE","result",rid,pn+" = "+ov,pn+" = "+nv+" | Reason: "+reason);notify(pn+": "+ov+" -> "+nv);
          };
          if(!isSupabaseConfigured){applyLocal();return;}
          try{
            await amendResult(rid,{value:nv,originalValue,amendedBy:uid,amendedAt,amendmentReason:reason},expectedVersion);
          }catch(err){
            if(err instanceof StaleWriteError){
              // Phase 3.3 — another session amended this result first. Don't
              // drop the edit: snapshot the current server value and file a
              // conflict for an admin to resolve (Keep Mine / Keep Server /
              // New Value). Also refresh the stale local row to the server
              // value so this user immediately sees what beat them.
              try{
                const server=await getResultById(rid);
                if(!server){notify("This result was changed and can no longer be found — refresh.","err");return;}
                const cf:Conflict={id:gid(),tableName:"result",recordId:rid,paramName:pn,attemptedValue:nv,attemptedReason:reason,baseVersion:expectedVersion,attemptedBy:uid,attemptedAt:amendedAt,serverValue:server.value,serverVersion:server.recordVersion??1,serverAmendedBy:server.amendedBy,status:"OPEN",createdAt:now()};
                await insertConflict(cf);
                setConflicts(p=>[cf,...p]);
                setResults(p=>p.map(r=>r.id===rid?server:r));
                log("INSERT","conflict",cf.id,"",`${pn}: mine="${nv}" vs current="${server.value}"`);
                notify("Someone changed this value first — your edit was sent to an admin for review.","err");
              }catch(err2){
                console.error("[lims] filing conflict failed:",err2);
                notify("Amend conflict — refresh and try again.","err");
              }
              return;
            }
            console.error("[lims] amend result failed:",err);
            notify(isFriendlyError(err)?err.message:"Cloud save failed — amend result","err");
            return;
          }
          applyLocal();
        }}
        onDeleteTest={async(tid)=>{
          const test2=tests.find(x=>x.id===tid);
          if(!(await tryWrite(()=>deleteTest(tid),"delete test")))return;
          setTests(p=>p.filter(x=>x.id!==tid));
          log("DELETE","test",tid,"",`${test2?.testType||"?"} removed`);notify("Test removed");
        }}
        onAddTest={async(sampleId,newTests)=>{
          if(!(await tryWrite(()=>insertTests(newTests),"add test(s)")))return;
          setTests(p=>[...p,...newTests]);
          newTests.forEach(nt=>log("INSERT","test",nt.id,"",`${nt.testType} added`));notify(newTests.length+" method(s) added");
        }}
        onUpdateSampleAmount={async(sid,ia,au)=>{
          const old=samples.find(s=>s.id===sid);
          if(!(await tryWrite(()=>updateSampleAmount(sid,ia,au),"update sample amount")))return;
          setSamples(p=>p.map(s=>s.id===sid?{...s,initialAmount:ia,amountUnit:au}:s));
          log("UPDATE","sample",sid,`${old?.initialAmount||0} ${old?.amountUnit||"mL"}`,`${ia} ${au}`);notify("Sample amount updated");
        }}
        onUpdateTestAmount={async(tid,amt)=>{
          const old=tests.find(x=>x.id===tid);
          const expectedVersion=old?.recordVersion??1;
          if(!(await tryWrite(()=>updateTest(tid,{amountUsed:amt},expectedVersion),"update test amount")))return;
          setTests(p=>p.map(x=>x.id===tid?{...x,amountUsed:amt,recordVersion:(x.recordVersion??1)+1}:x));
          log("UPDATE","test",tid,`used: ${old?.amountUsed||0}`,`used: ${amt}`);notify("Amount used updated");
        }}
        onVoidTest={async(tid,reason)=>{
          const test2=tests.find(x=>x.id===tid);if(!test2)return;
          // Mint the replacement PENDING test up front so we can write both
          // operations in the same Supabase call sequence. methodId is set
          // from the currently-active method version (which may have been
          // bumped since the voided test was created) so the new test points
          // at the FK row; the snapshot fields stay anchored to the old
          // test's snapshot so the readable name/version don't drift.
          const newTid=gid();
          const activeMeth=methods.find(m=>m.name===test2.testType&&!m.isArchived);
          const voidedAt=now();
          const newTest:TestR={
            id:newTid,sampleId:test2.sampleId,testType:test2.testType,status:"PENDING",
            methodId:activeMeth?.id||test2.methodId,
            methodNameSnapshot:test2.testType,
            methodVersionSnapshot:activeMeth?.version||test2.methodVersionSnapshot||1,
          };
          // TODO(phase 3.1++): void-then-insert is not atomic. If the insert fails after
          // the update succeeds, the cloud has a voided test with no replacement
          // (the UI also won't show one until next refresh). Wrapping both in a
          // single Postgres RPC is the proper fix; out of scope for 3.1.
          const expectedVersion=test2.recordVersion??1;
          if(!(await tryWrite(async()=>{
            await updateTest(tid,{status:"VOIDED",voidedBy:user.id,voidedAt,voidReason:reason},expectedVersion);
            await insertTests([newTest]);
          },"void test")))return;
          setTests(p=>[...p.map(x=>x.id===tid?{...x,status:"VOIDED" as const,voidedBy:user.id,voidedAt,voidReason:reason,recordVersion:(x.recordVersion??1)+1}:x),newTest]);
          log("UPDATE","test",tid,"status=COMPLETED","status=VOIDED | Reason: "+reason);
          log("INSERT","test",newTid,"",`${test2.testType} re-created after void`);
          notify(`${test2.testType} voided — new test created for re-entry`);
          addNotif("completed","Test Voided & Re-created",`${test2.testType} voided (${reason}). New blank test created.`,null,"test");
        }}
        onForceReleaseClaim={async(tid)=>{
          // Phase 3.0 — SUPER_ADMIN escape valve. The RPC verifies the role
          // server-side; we surface the prior owner's name in the audit row
          // so the override is reviewable after the fact. The previous owner
          // id comes from the RPC's return value (authoritative, fresh from
          // the DB row) — the local `tests` state is never updated by claim
          // mutations and would report stale / undefined otherwise.
          let prevOwnerId:string|null=null;
          if(!(await tryWrite(async()=>{prevOwnerId=(await forceReleaseClaim(tid)).previousOwner;},"force release claim")))return false;
          const prevOwner=users.find(u=>u.id===prevOwnerId);
          const prevName=prevOwner?`${prevOwner.firstName} ${prevOwner.lastName}`:(prevOwnerId||"unknown");
          setTests(p=>p.map(x=>x.id===tid?{...x,claimedBy:undefined,claimedAt:undefined}:x));
          log("UPDATE","test",tid,`lock held by ${prevName}`,`force-released by ${user.firstName} ${user.lastName} (SUPER_ADMIN)`);
          notify(`Lock released (was ${prevName})`);
          return true;
        }}
      /></TabsContent>

      {/* Reports — all COCs or single, exportable */}
      <TabsContent className="lims-fadein" value="report"><ReportPg cocs={cocs} samples={samples} tests={tests} results={results} users={users}/></TabsContent>

      {/* Methods — SUPER_ADMIN: full CRUD, ADMIN: read-only */}
      {user.role!=="STAFF"&&<TabsContent className="lims-fadein" value="methods"><MethodsPg methods={methods} methodParams={methodParams} me={user} tests={tests}
        onUpdate={async(updMethods,updParams,diffMsg)=>{
          // Pessimistic write: try Supabase first; if it fails, leave local state untouched
          // so the user sees an error instead of a silent rollback on next refresh.
          // Pass current state so syncMethods/syncMethodParams can diff new-vs-existing
          // and avoid (a) re-sending immutable columns on existing rows and (b) bulk
          // upserting unchanged rows — see PR review #4 / #5.
          // TODO(phase 3.1): These two awaits are not atomic — if syncMethodParams fails
          // after syncMethods succeeded, the DB has a bumped method.version with no
          // params for it. Acceptable for the single-admin demo; a Postgres RPC wrapper
          // is the proper fix and lands with the optimistic-concurrency work.
          if(isSupabaseConfigured){
            try{await syncMethods(updMethods,methods);await syncMethodParams(updParams,methodParams);}
            catch(err){console.error("[lims] method sync failed:",err);notify("Cloud save failed — changes not applied","err");return;}
          }
          setMethods(updMethods);setMethodParams(updParams);
          log("UPDATE","method",gid(),"",diffMsg);
          addNotif("framework","Method Updated",diffMsg,null,"methods");
          notify("Method updated");
        }}/></TabsContent>}

      {user.role!=="STAFF"&&<TabsContent className="lims-fadein" value="user"><UserPg users={users} me={user}
        onRole={async(uid,or,nr)=>{
          if(isSupabaseConfigured){try{await updateUser(uid,{role:nr as User["role"]});}catch(err){console.error("[lims] updateUser(role) failed:",err);notify("Cloud save failed — role not changed","err");return;}}
          setUsers(p=>p.map(u=>u.id===uid?{...u,role:nr as User["role"]}:u));log("UPDATE","user",uid,"role="+or,"role="+nr);notify("Role updated");
        }}
        onEditUser={async(uid,upd)=>{
          const old=users.find(u=>u.id===uid);
          if(isSupabaseConfigured){try{await updateUser(uid,upd);}catch(err){console.error("[lims] updateUser failed:",err);notify("Cloud save failed — user not updated","err");return;}}
          setUsers(p=>p.map(u=>u.id===uid?{...u,...upd}:u));log("UPDATE","user",uid,`${old?.firstName} ${old?.lastName} <${old?.email}>`,`${upd.firstName||old?.firstName} ${upd.lastName||old?.lastName} <${upd.email||old?.email}>`);notify("User updated");
        }}
        onDeactivate={async(uid)=>{
          const old=users.find(u=>u.id===uid);
          if(isSupabaseConfigured){try{await updateUser(uid,{accountStatus:"SUSPENDED"});}catch(err){console.error("[lims] updateUser(deactivate) failed:",err);notify("Cloud save failed — user not deactivated","err");return;}}
          setUsers(p=>p.map(u=>u.id===uid?{...u,accountStatus:"SUSPENDED" as const}:u));log("UPDATE","user",uid,old?.accountStatus||"ACTIVE","SUSPENDED");notify(`${old?.firstName} ${old?.lastName} deactivated`);
        }}
        onSendPasswordReset={async(email)=>{
          // Phase 2.3.f — admin-triggered reset for any user. Supabase
          // sends the email; user clicks the link → lands on RecoveryPg.
          // Audit-logged so it shows up in the admin's activity feed.
          // The cooldown check runs before the network call so a rapid
          // double-click doesn't waste an email quota slot — same lock
          // also gates the LoginPg Forgot dialog so admin-spam and
          // self-spam can't team up on a target.
          if(!isSupabaseConfigured){notify("Supabase not configured","err");return;}
          const wait=getResetCooldownRemaining(email);
          if(wait>0){notify(`Wait ${wait}s before resending to ${email}`,"err");return;}
          try{await sendPasswordReset(email);}
          catch(err){console.error("[lims] sendPasswordReset failed:",err);notify(`Reset failed — ${(err as Error).message||"unknown"}`,"err");return;}
          markResetSent(email);
          log("UPDATE","user",gid(),"",`Password reset email sent to ${email}`);
          notify(`Reset link sent to ${email}`);
        }}
        onInvite={async(email,password,first,last,role)=>{
          // Phase 2.3.c2 — admin direct create. inviteUser handles signUp
          // (throwaway client, admin session untouched) and the optional
          // role promotion. Refetch users on success so the new row shows
          // up immediately; audit-log captures who invited whom + role.
          if(!isSupabaseConfigured){notify("Supabase not configured — cannot invite","err");return false;}
          let newId:string;
          try{newId=await inviteUser(email,password,first,last,role as User["role"]);}
          catch(err){console.error("[lims] inviteUser failed:",err);notify(`Invite failed — ${(err as Error).message||"unknown"}`,"err");return false;}
          try{const fresh=await listUsers();setUsers(fresh);}
          catch(err){console.error("[lims] post-invite refetch failed:",err);}
          log("INSERT","user",newId,"",`${first} ${last} <${email}> invited as ${role}`);
          notify(`Account created for ${first} ${last}`);
          return true;
        }}
        onResetSystem={()=>{
          const me2={...user,accountStatus:"ACTIVE" as const};
          setUsers([me2]);setCocs([]);setSamples([]);setTests([]);setResults([]);setAudit([]);setNotifs([]);setMethods(SEED_METHODS);setMethodParams(SEED_METHOD_PARAMS);
          log("DELETE","system",gid(),"","Full system reset by "+user.firstName+" "+user.lastName);
          notify("System reset complete");
        }}
      /></TabsContent>}

      {user.role!=="STAFF"&&<TabsContent className="lims-fadein" value="review"><ReviewPg users={users} me={user} conflicts={conflicts}
        onApprove={async(uid)=>{
          const u=users.find(x=>x.id===uid);
          if(!(await tryWrite(()=>updateUser(uid,{accountStatus:"ACTIVE"}),"approve account")))return;
          setUsers(p=>p.map(x=>x.id===uid?{...x,accountStatus:"ACTIVE" as const}:x));
          log("UPDATE","user",uid,"PENDING","ACTIVE (approved)");
          addNotif("role","Account approved","Your account has been approved — you can now sign in.",uid);
          notify(`${u?.firstName} ${u?.lastName} approved`);
        }}
        onReject={async(uid)=>{
          const u=users.find(x=>x.id===uid);
          if(!(await tryWrite(()=>updateUser(uid,{accountStatus:"SUSPENDED"}),"reject account")))return;
          setUsers(p=>p.map(x=>x.id===uid?{...x,accountStatus:"SUSPENDED" as const}:x));
          log("UPDATE","user",uid,"PENDING","SUSPENDED (rejected)");
          notify(`${u?.firstName} ${u?.lastName} rejected`);
        }}
        onRefresh={async()=>{
          if(!isSupabaseConfigured){notify("Supabase not configured","err");return;}
          try{const[fu,fc]=await Promise.all([listUsers(),listConflicts()]);setUsers(fu);setConflicts(fc);notify("Refreshed");}
          catch(err){console.error("[lims] refresh reviews failed:",err);notify("Refresh failed","err");}
        }}
        onResolveConflict={async(conflictId,resolution,newValue,resolveReason)=>{
          const cf=conflicts.find(c=>c.id===conflictId);
          if(!cf)return;
          const resolvedAt=now();
          const reason=(resolveReason&&resolveReason.trim())||`Conflict resolved: ${resolution==="KEEP_MINE"?"kept the submitted value":resolution==="KEEP_SERVER"?"kept the existing value":"entered a new value"}`;
          // KEEP_SERVER — no data change; just close the conflict.
          if(resolution==="KEEP_SERVER"){
            if(!(await tryWrite(()=>resolveConflict(conflictId,{resolution,resolvedBy:user.id,resolvedReason:reason,resolvedAt}),"resolve conflict")))return;
            setConflicts(p=>p.map(c=>c.id===conflictId?{...c,status:"RESOLVED" as const,resolution,resolvedBy:user.id,resolvedReason:reason,resolvedAt}:c));
            log("UPDATE","conflict",conflictId,"OPEN","RESOLVED (kept existing)");
            addNotif("framework","Conflict reviewed",`Your change to ${cf.paramName||"a result"} was reviewed — the existing value was kept.`,cf.attemptedBy);
            notify("Kept existing value");return;
          }
          // KEEP_MINE / NEW_VALUE — apply the chosen value as a fresh
          // amendment on the CURRENT version (which may have moved again).
          const value=resolution==="KEEP_MINE"?cf.attemptedValue:(newValue??"").trim();
          if(!value){notify("Enter a value first","err");return;}
          const cur=results.find(r=>r.id===cf.recordId);
          const expectedVersion=cur?.recordVersion??cf.serverVersion;
          const originalValue=cur?.originalValue||cur?.value||cf.serverValue;
          const amendedAt=now();
          if(!(await tryWrite(async()=>{
            await amendResult(cf.recordId,{value,originalValue,amendedBy:user.id,amendedAt,amendmentReason:reason},expectedVersion);
            await resolveConflict(conflictId,{resolution,resolvedValue:value,resolvedBy:user.id,resolvedReason:reason,resolvedAt});
          },"resolve conflict")))return;
          setResults(p=>p.map(r=>r.id===cf.recordId?{...r,value,originalValue:r.originalValue||r.value,amendedAt,amendedBy:user.id,amendmentReason:reason,recordVersion:(r.recordVersion??1)+1}:r));
          setConflicts(p=>p.map(c=>c.id===conflictId?{...c,status:"RESOLVED" as const,resolution,resolvedValue:value,resolvedBy:user.id,resolvedReason:reason,resolvedAt}:c));
          log("UPDATE","result",cf.recordId,`${cf.paramName||"result"} (conflict)`,`${cf.paramName||"result"} = ${value} | ${reason}`);
          addNotif("framework","Conflict resolved",`Your change to ${cf.paramName||"a result"} was reviewed. Final value: ${value}.`,cf.attemptedBy);
          notify("Conflict resolved");
        }}
      /></TabsContent>}

      <TabsContent className="lims-fadein" value="audit"><AuditPg logs={audit} users={users} me={user}/></TabsContent>
    </Tabs></div>

    {/* Import Data Dialog */}
    <Dialog open={importDlgOpen} onOpenChange={o=>{if(!o){setImportPreview(null);setImportError("")}setImportDlgOpen(o)}}>
      <DialogContent className={`max-w-md ${t.dlg}`}><DialogHeader><DialogTitle className="text-base font-semibold">Import Data</DialogTitle><DialogDescription className="text-sm text-gray-500">Restore from a previously exported JSON backup file.</DialogDescription></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Select backup file (.json)</Label><Input type="file" accept=".json" className={`text-sm h-9 ${t.inp}`} onChange={handleImportFile}/></div>
          {importError&&<Alert variant="destructive"><AlertDescription className="text-xs">{importError}</AlertDescription></Alert>}
          {importPreview&&<div className={`space-y-2 rounded-lg p-3 text-xs ${dark?"bg-[#0e1219] border border-[#1e2433]":"bg-gray-50 border"}`}>
            <div className="font-medium mb-1">Backup contents:</div>
            <div>{importPreview.users.length} users · {importPreview.cocs.length} COCs · {importPreview.samples.length} samples</div>
            <div>{importPreview.tests.length} tests · {importPreview.results.length} results · {importPreview.audit.length} audit entries</div>
            <div>{importPreview.methods.length} methods · {importPreview.notifs.length} notifications</div>
            <Alert><AlertDescription className="text-xs font-medium text-amber-600">⚠ This will replace ALL current data. Make sure to export your current data first if needed.</AlertDescription></Alert>
          </div>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>{setImportDlgOpen(false);setImportPreview(null);setImportError("")}}>Cancel</Button>
          <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" disabled={!importPreview} onClick={confirmImport}>Confirm Import</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Sync Status Bar */}
    <div className={`fixed bottom-0 left-0 right-0 z-40 border-t px-4 py-1.5 flex items-center justify-between text-xs lims-status-bar ${dark?"bg-[#0e1219]/90 border-[#1e2433] text-gray-500":"bg-white/90 border-gray-200 text-gray-400"}`}>
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"/>
        <span>All data saved locally</span>
        <span className={t.mut}>·</span>
        <span>{cocs.length} COCs · {samples.length} samples · {results.length} results · {audit.length} audit entries</span>
      </div>
      <div className="flex items-center gap-3">
        <button onClick={exportData} className={`flex items-center gap-1 px-2 py-0.5 rounded transition ${dark?"hover:bg-[#1e2836] text-teal-400":"hover:bg-gray-100 text-teal-600"}`} title="Export all data as JSON">↓ Export</button>
        <button onClick={()=>setImportDlgOpen(true)} className={`flex items-center gap-1 px-2 py-0.5 rounded transition ${dark?"hover:bg-[#1e2836] text-blue-400":"hover:bg-gray-100 text-blue-600"}`} title="Import data from JSON backup">↑ Import</button>
        <span className={t.mut}>·</span>
        <span className={t.mut}>localStorage</span>
        <span className={t.mut}>·</span>
        <span>LIMS v3.1</span>
      </div>
    </div>
    <div className="h-7"/>

  </div>
  </Tc.Provider>);
}

/* ================================================================
   LOGIN
   ================================================================ */
function LoginPg({notice,onClearNotice}:{notice?:string;onClearNotice?:()=>void}){
  const{dark,toggle}=useCtx();const t=cx(dark);const[e,sE]=useState("");const[p,sP]=useState("");const[err,sErr]=useState("");const[busy,sBusy]=useState(false);
  // Phase 2.3.f forgot-password is LoginPg-local: no other component
  // cares about the input email or the in-flight state, and the actual
  // PASSWORD_RECOVERY landing is handled by App's RecoveryPg branch.
  const[forgotOpen,setForgotOpen]=useState(false);
  const[forgotEmail,setForgotEmail]=useState("");
  const[forgotBusy,setForgotBusy]=useState(false);
  const[forgotMsg,setForgotMsg]=useState<{ok:boolean;text:string}|null>(null);
  // Hand the credentials to Supabase Auth. Success drives App.tsx's
  // onAuthStateChange listener, which fetches the public.users profile
  // and flips the `user` state — this component just unblocks.
  // The "Account deactivated" check that used to live in the old
  // local-array lookup now happens in resolveProfile() upstream.
  const go=async()=>{
    if(!isSupabaseConfigured){sErr("Supabase not configured — set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");return;}
    // Trim before validating so a whitespace-only email is caught by the
    // empty-input guard rather than landing on Supabase as an empty string.
    const email=e.trim();
    if(!email||!p){sErr("Email and password required");return;}
    sBusy(true);sErr("");onClearNotice?.();
    const{error}=await supabase.auth.signInWithPassword({email,password:p});
    sBusy(false);
    if(error)sErr(error.message);
  };
  const sendForgot=async()=>{
    const email=forgotEmail.trim();
    if(!email){setForgotMsg({ok:false,text:"Email required"});return;}
    if(!isSupabaseConfigured){setForgotMsg({ok:false,text:"Supabase not configured"});return;}
    const wait=getResetCooldownRemaining(email);
    if(wait>0){setForgotMsg({ok:false,text:`Please wait ${wait}s before requesting another reset for this email.`});return;}
    setForgotBusy(true);setForgotMsg(null);
    try{
      await sendPasswordReset(email);
      markResetSent(email);
      // Deliberately phrased as success regardless of whether the email
      // actually maps to an account — Supabase returns success in both
      // cases to prevent email enumeration. The user gets the same
      // message whether their email exists or not.
      setForgotMsg({ok:true,text:"If that email is registered, a reset link is on its way (check spam too)."});
    }catch(err){
      setForgotMsg({ok:false,text:(err as Error).message||"Failed to send"});
    }finally{setForgotBusy(false);}
  };
  const closeForgot=()=>{if(forgotBusy)return;setForgotOpen(false);setForgotMsg(null);setForgotEmail("");};
  return(<>
    <div className={`min-h-screen flex items-center justify-center p-4 ${t.pg}`}><Card className={`w-full max-w-sm ${t.lc}`}><CardHeader className="text-center pb-2"><div className="flex justify-end -mt-2 -mr-2"><button onClick={toggle} className={`p-2 rounded-lg ${dark?"hover:bg-[#1e2836] text-gray-400":"hover:bg-gray-100 text-gray-500"}`}>{dark?<SunI/>:<MnI/>}</button></div><img src={APP_LOGO} alt="LIMS" className="h-20 w-auto mx-auto mb-3"/><CardDescription className={`text-xs ${t.sub}`}>Laboratory Information Management System</CardDescription></CardHeader>
    <CardContent className="space-y-4 pt-2">
      {err&&<Alert className={dark?"border-red-800 bg-red-950":"border-red-200 bg-red-50"}><AlertDescription className={`text-xs ${dark?"text-red-300":"text-red-600"}`}>{err}</AlertDescription></Alert>}
      {!err&&notice&&<Alert className={dark?"border-amber-800 bg-amber-950/40":"border-amber-200 bg-amber-50"}><AlertDescription className={`text-xs ${dark?"text-amber-300":"text-amber-700"}`}>{notice}</AlertDescription></Alert>}
      <div className="space-y-1.5"><Label className={`text-xs ${t.sub}`}>Email</Label><Input className={`text-sm h-9 ${t.inp}`} placeholder="admin@lims.com" value={e} onChange={x=>{sE(x.target.value);sErr("")}} disabled={busy}/></div>
      <div className="space-y-1.5"><Label className={`text-xs ${t.sub}`}>Password</Label><Input className={`text-sm h-9 ${t.inp}`} type="password" placeholder="admin123" value={p} onChange={x=>{sP(x.target.value);sErr("")}} onKeyDown={x=>x.key==="Enter"&&!busy&&go()} disabled={busy}/></div>
      <Button className="w-full bg-teal-600 hover:bg-teal-700 text-white lims-btn-press h-10" onClick={go} disabled={busy}>{busy?"Signing in…":"Sign In"}</Button>
      <button type="button" onClick={()=>{setForgotEmail(e);setForgotOpen(true)}} className={`text-xs ${t.lnk} underline self-start`}>Forgot password?</button>
      <Separator className={t.sp}/><div className={`text-xs space-y-0.5 ${t.mut}`}><div className={`font-medium mb-1 ${t.sub}`}>Demo:</div><div>admin@lims.com / admin123</div><div className="opacity-70">(other accounts created via admin invite)</div></div>
    </CardContent></Card></div>
    <Dialog open={forgotOpen} onOpenChange={o=>{if(!o)closeForgot()}}>
      <DialogContent className={`max-w-sm ${cx(dark).dlg}`}>
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">Reset your password</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">Enter your email and we'll send a reset link.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Email</Label><Input className={`text-sm h-9 ${t.inp}`} type="email" placeholder="you@example.com" value={forgotEmail} onChange={x=>{setForgotEmail(x.target.value);setForgotMsg(null)}} onKeyDown={x=>x.key==="Enter"&&!forgotBusy&&sendForgot()} disabled={forgotBusy} autoFocus/></div>
          {forgotMsg&&<div className={`text-xs p-2 rounded border ${forgotMsg.ok?(dark?"border-emerald-800 bg-emerald-950/40 text-emerald-300":"border-emerald-200 bg-emerald-50 text-emerald-700"):t.wrn}`}>{forgotMsg.text}</div>}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={closeForgot} disabled={forgotBusy}>Close</Button>
          <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={sendForgot} disabled={forgotBusy||!forgotEmail.trim()}>{forgotBusy?"Sending…":"Send reset link"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>);
}

/* ================================================================
   PASSWORD RECOVERY — landing page after the reset email link
   ================================================================ */
function RecoveryPg({onDone}:{onDone:()=>void}){
  const{dark,toggle}=useCtx();const t=cx(dark);
  const[p,sP]=useState("");const[p2,sP2]=useState("");const[err,sErr]=useState("");const[busy,sBusy]=useState(false);
  const go=async()=>{
    if(p.length<6){sErr("Password must be at least 6 characters");return;}
    if(p!==p2){sErr("Passwords don't match");return;}
    sBusy(true);sErr("");
    const{error}=await supabase.auth.updateUser({password:p});
    sBusy(false);
    if(error){sErr(error.message);return;}
    onDone();
  };
  const signOut=async()=>{await supabase.auth.signOut().catch(()=>{})};
  return(<div className={`min-h-screen flex items-center justify-center p-4 ${t.pg}`}>
    <Card className={`w-full max-w-sm ${t.lc}`}>
      <CardHeader className="text-center pb-2">
        <div className="flex justify-end -mt-2 -mr-2"><button onClick={toggle} className={`p-2 rounded-lg ${dark?"hover:bg-[#1e2836] text-gray-400":"hover:bg-gray-100 text-gray-500"}`}>{dark?<SunI/>:<MnI/>}</button></div>
        <img src={APP_LOGO} alt="LIMS" className="h-20 w-auto mx-auto mb-3"/>
        <CardDescription className={`text-xs ${t.sub}`}>Set a new password</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-2">
        {err&&<Alert className={dark?"border-red-800 bg-red-950":"border-red-200 bg-red-50"}><AlertDescription className={`text-xs ${dark?"text-red-300":"text-red-600"}`}>{err}</AlertDescription></Alert>}
        <div className="space-y-1.5"><Label className={`text-xs ${t.sub}`}>New password (min 6 chars)</Label><Input className={`text-sm h-9 ${t.inp}`} type="password" value={p} onChange={x=>{sP(x.target.value);sErr("")}} disabled={busy} autoFocus/></div>
        <div className="space-y-1.5"><Label className={`text-xs ${t.sub}`}>Confirm new password</Label><Input className={`text-sm h-9 ${t.inp}`} type="password" value={p2} onChange={x=>{sP2(x.target.value);sErr("")}} onKeyDown={x=>x.key==="Enter"&&!busy&&go()} disabled={busy}/></div>
        <Button className="w-full bg-teal-600 hover:bg-teal-700 text-white lims-btn-press h-10" onClick={go} disabled={busy||!p||!p2}>{busy?"Updating…":"Update password"}</Button>
        <button type="button" onClick={signOut} className={`text-xs ${t.lnk} underline self-start`}>Cancel and sign out</button>
      </CardContent>
    </Card>
  </div>);
}

/* ================================================================
/* ================================================================
   DASHBOARD — Bento Box Layout + Recharts
   ================================================================ */
function DashboardPg({cocs,samples,tests,results,users,me,notifs,audit,t,dark,setTab,goSample,goCoc}:{cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];users:User[];me:User;notifs:Notification[];audit:AuditLog[];t:any;dark:boolean;setTab:(v:string)=>void;goSample:(sid:string)=>void;goCoc:(cid:string)=>void}){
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
function CocPg({cocs,samples,tests,users,me,goSample,onCreate,onEdit,onAddSamples,onStatusChange,methods}:{cocs:COC[];samples:Sample[];tests:TestR[];users:User[];me:User;goSample:(sid:string)=>void;onCreate:(c:COC,s:Sample[],t:TestR[])=>void;onEdit:(cid:string,upd:Partial<COC>)=>void;onAddSamples:(cid:string,s:Sample[],t:TestR[])=>void;onStatusChange:(cid:string,os:string,ns:COC["cocStatus"])=>void;methods:AnalyticalMethod[]}){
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

  const sorted=[...cocs].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const q=search.toLowerCase();
  const filtered=sorted.filter(c=>!q||c.cocNumber.toLowerCase().includes(q)||c.projectName.toLowerCase().includes(q)||c.cocDate.includes(q));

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

/* ================================================================
   TEST RESULTS — focused sample or grouped by COC
   ================================================================ */
function TestPg({cocs,samples,tests,results,users,currentUser,onInput,onUpdate,onDeleteTest,onAddTest,onVoidTest,onUpdateSampleAmount,onUpdateTestAmount,onForceReleaseClaim,notify,methods,methodParams}:{cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];users:User[];currentUser:User;onInput:(tid:string,rs:Result[],amtUsed?:number)=>void;onUpdate:(rid:string,ov:string,nv:string,pn:string,uid:string,reason:string)=>void;onDeleteTest:(tid:string)=>void;onAddTest:(sid:string,t:TestR[])=>void;onVoidTest:(tid:string,reason:string)=>void;onUpdateSampleAmount:(sid:string,ia:number,au:string)=>void;onUpdateTestAmount:(tid:string,amt:number)=>void;onForceReleaseClaim:(tid:string)=>Promise<boolean>;notify:(m:string,t?:"ok"|"err")=>void;methods:AnalyticalMethod[];methodParams:MethodParam[]}){
  const{dark,focusSample,setFocusSample,focusCoc,setFocusCoc}=useCtx();const t=cx(dark);
  const isAdmin=currentUser.role==="ADMIN"||currentUser.role==="SUPER_ADMIN";
  const activeMethods=methods.filter(m=>!m.isArchived);
  const[iid,sIid]=useState<string|null>(null);const[iType,sIType]=useState("");
  const[lockedInfo,setLockedInfo]=useState<{testId:string;testType:string;ownerName:string;expiresAt:string}|null>(null);
  const[nr,sNr]=useState<{p:string;v:string;u:string;gv?:number;go?:string}[]>([]);
  const[allAvailParams,setAllAvailParams]=useState<{p:string;u:string;gv?:number;go?:string}[]>([]);
  const[paramSelectMode,setParamSelectMode]=useState(false);
  const[selectedParams,setSelectedParams]=useState<Set<string>>(new Set());
  const[er,sEr]=useState<Result|null>(null);const[ev,sEv]=useState("");const[eReason,sEReason]=useState("");
  const[cocFilter,setCocFilter]=useState(focusCoc||"all");
  // Add method to sample
  const[addMethodSample,setAddMethodSample]=useState<string|null>(null);
  const[addMethodSel,setAddMethodSel]=useState<string[]>([]);
  const del=useConfirmDelete();
  const[voidTid,setVoidTid]=useState<string|null>(null);
  const[voidReason,setVoidReason]=useState("");
  const[showVoidedSet,setShowVoidedSet]=useState<Set<string>>(new Set());
  const[amtEdit,setAmtEdit]=useState<{type:"sample"|"test";id:string;label:string;unit:string;value:string}|null>(null);
  const[pasteMsg,setPasteMsg]=useState("");
  const[amountUsed,setAmountUsed]=useState("");
  const[bulkMode,setBulkMode]=useState(false);
  const[bulkVals,setBulkVals]=useState<Record<string,string>>({});
  const[bulkText,setBulkText]=useState("");
  const[bulkGrid,setBulkGrid]=useState<string[][]>([]);
  const[sampleMismatch,setSampleMismatch]=useState("");

  // Current sample context for paste validation
  const currentTestObj=iid?tests.find(x=>x.id===iid):null;
  const currentSampleObj=currentTestObj?samples.find(s=>s.id===currentTestObj.sampleId):null;
  const currentSampleId=currentSampleObj?.sampleId||"";
  const isSampleCol=(h:string)=>/^sample[\s_-]*(name|id)?$/i.test(h.trim())||h.trim().toLowerCase()==="sample";

  // Sync cocFilter when focusCoc changes
  useEffect(()=>{if(focusCoc)setCocFilter(focusCoc)},[focusCoc]);

  // Phase 3.0 — keep the input claim alive while the dialog is open, and
  // drop it on close / page unload / unmount. The atomic claim already
  // happened in openInput; this effect only refreshes and releases.
  // beforeunload is best-effort: most browsers honour an in-flight fetch
  // here, and TTL (3 min) cleans up if the browser kills it.
  useEffect(()=>{
    if(!iid)return;
    const tid=iid;
    const beat=setInterval(()=>{refreshClaim(tid).catch(err=>console.error("[lims] claim heartbeat failed:",err))},CLAIM_HEARTBEAT_MS);
    const onUnload=()=>{releaseClaim(tid).catch(()=>{})};
    window.addEventListener("beforeunload",onUnload);
    return()=>{
      clearInterval(beat);
      window.removeEventListener("beforeunload",onUnload);
      releaseClaim(tid).catch(err=>console.error("[lims] claim release failed:",err));
    };
  },[iid]);

  // Pre-built lookup maps for the per-test card render. Without these,
  // each row in {sTests.map(...)} re-ran `methods.find` (O(M)) +
  // `methodParams.filter(...).sort(...)` (O(P log P)) + `results.filter`
  // (O(R)) on every render, which visibly stalled COCs with many tests
  // (the seed alone is 165 method_params). useMemo collapses each to a
  // single pass over the source array on hydration / mutation.
  const methodByName=useMemo(()=>{
    // First-match-wins to preserve the original `methods.find(x => x.name === ...)`
    // semantics; methods with the same name but different versions both
    // land here, and the per-test method_version_snapshot still selects
    // the right param set via paramsByMethodVersion below.
    const m=new Map<string,AnalyticalMethod>();
    for(const meth of methods)if(!m.has(meth.name))m.set(meth.name,meth);
    return m;
  },[methods]);
  const paramsByMethodVersion=useMemo(()=>{
    const map=new Map<string,MethodParam[]>();
    for(const p of methodParams){
      const key=p.methodId+':'+p.methodVersion;
      let arr=map.get(key);
      if(!arr){arr=[];map.set(key,arr);}
      arr.push(p);
    }
    for(const arr of map.values())arr.sort((a,b)=>a.sortOrder-b.sortOrder);
    return map;
  },[methodParams]);
  const resultsByTestId=useMemo(()=>{
    const map=new Map<string,Result[]>();
    for(const r of results){
      let arr=map.get(r.testId);
      if(!arr){arr=[];map.set(r.testId,arr);}
      arr.push(r);
    }
    return map;
  },[results]);

  const openInput=async(tid:string,tt2:string)=>{
    // Claim the test row before opening the dialog. On collision, surface
    // the "Locked by X" modal instead. Self re-acquire is silent (RPC
    // matches the claimed_by = me path). RPC errors land in `claimErr`
    // and surface via toast — never silently fail, which would otherwise
    // look like a frozen button.
    let claimErr:string|null=null;
    const claim=await claimTest(tid).catch(err=>{
      console.error("[lims] claimTest failed:",err);
      claimErr=(err as Error)?.message||"unknown error";
      return null;
    });
    if(!claim){
      notify(`Lock check failed — ${claimErr||"see console"}. Try again.`,"err");
      return;
    }
    console.info("[lims] claim",tid,"→",claim.ok?"granted":`locked by ${claim.claimedBy} until ${claim.claimedAt}`);
    if(!claim.ok){
      const owner=users.find(u=>u.id===claim.claimedBy);
      const ownerName=owner?`${owner.firstName} ${owner.lastName}`:(claim.claimedBy||"another user");
      const claimedDate=parseClaimTimestamp(claim.claimedAt);
      const expiresAt=claimedDate
        ?new Date(claimedDate.getTime()+CLAIM_TTL_SECONDS*1000).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})
        :"soon";
      setLockedInfo({testId:tid,testType:tt2,ownerName,expiresAt});
      return;
    }
    const test=tests.find(x=>x.id===tid);
    const mVer=test?.methodVersionSnapshot;
    const m=methodByName.get(tt2);
    let params:MethodParam[]=[];
    if(m&&mVer){params=paramsByMethodVersion.get(m.id+':'+mVer)??[];}
    if(!params.length){params=getCurrentParams(methods,methodParams,tt2);}
    const existingParams=(resultsByTestId.get(tid)??[]).map(r=>r.paramName);
    let available:{p:string;u:string;gv?:number;go?:string}[]=[];
    if(params.length){available=params.filter(p=>!existingParams.includes(p.name)).map(p=>({p:p.name,u:p.unit,gv:p.guidelineValue,go:p.guidelineOp}));}
    else{const def=TEST_TYPES[tt2];available=def?def.params.filter(p=>!existingParams.includes(p.name)).map(p=>({p:p.name,u:p.unit,gv:p.guideline,go:p.guidelineOp})):[];}
    sIType(tt2);sIid(tid);setSampleMismatch("");
    // If >15 available params, show selection step first
    if(available.length>15){
      setAllAvailParams(available);setParamSelectMode(true);
      // Restore last selection from localStorage
      try{const saved=localStorage.getItem(`lims_param_sel_${tt2}`);if(saved){const prev=JSON.parse(saved) as string[];const validPrev=prev.filter(n=>available.some(a=>a.p===n));if(validPrev.length>0){setSelectedParams(new Set(validPrev));sNr([]);return}}}catch{}
      setSelectedParams(new Set());sNr([]);
    }else{
      setParamSelectMode(false);setAllAvailParams([]);sNr(available.map(p=>({...p,v:""})));
    }
  };
  const confirmParamSelection=()=>{
    // Save selection to localStorage for next time
    try{localStorage.setItem(`lims_param_sel_${iType}`,JSON.stringify([...selectedParams]))}catch{}
    sNr(allAvailParams.filter(p=>selectedParams.has(p.p)).map(p=>({...p,v:""})));setParamSelectMode(false)
  };
  const toggleParam=(name:string)=>setSelectedParams(prev=>{const s=new Set(prev);if(s.has(name))s.delete(name);else s.add(name);return s});
  const selectAllDM=()=>setSelectedParams(new Set(allAvailParams.filter(p=>p.p.includes(" DM")).map(p=>p.p)));
  const selectAllTM=()=>setSelectedParams(new Set(allAvailParams.filter(p=>p.p.includes(" TM")).map(p=>p.p)));
  const selectAll=()=>setSelectedParams(new Set(allAvailParams.map(p=>p.p)));

  // Smart paste parser — handles all Excel copy formats
  // RULE: If parameter names are detected, ALWAYS match by name, never by position
  const stripBrackets=(s:string)=>s.replace(/\s*\(.*?\)\s*/g,"").trim();
  const isLabCode=(v:string)=>/^[<>]?\s*[A-Z]{0,2}[Dd][Ll]$|^[Nn][\/]?[AaDd]$|^[Nn][Dd]$/i.test(v.trim());
  const isValidEntry=(v:string)=>{const c=v.replace(/,/g,"").trim();return c!==""&&(isLabCode(c)||!isNaN(parseFloat(c)))};
  const isUnitCell=(v:string)=>/conc\.|ppb|ppm|mg\/l|ms\/cm|µg\/l/i.test(v);

  const doPaste=(text:string)=>{
    if(!text.trim()){setPasteMsg("Clipboard is empty");return}
    const updated=[...nr];
    let matched=0;
    const lines=text.trim().split("\n").map(l=>l.trim()).filter(Boolean);

    const findParam=(name:string):number=>{
      const n=name.trim();if(!n)return -1;
      const nl=n.toLowerCase();const ns=stripBrackets(n).toLowerCase();
      let i=updated.findIndex(r=>r.p===n);if(i>=0)return i;
      i=updated.findIndex(r=>r.p.toLowerCase()===nl);if(i>=0)return i;
      i=updated.findIndex(r=>stripBrackets(r.p).toLowerCase()===ns);if(i>=0)return i;
      i=updated.findIndex(r=>r.p.toLowerCase().startsWith(ns));if(i>=0)return i;
      i=updated.findIndex(r=>ns.includes(r.p.toLowerCase()));return i;
    };
    const cleanVal=(v:string)=>v.replace(/,/g,"").trim();

    if(lines.length===1&&lines[0].includes("\t")){
      const cells=lines[0].split("\t").map(s=>s.trim());
      const paramCells=cells.filter(c=>findParam(c)>=0);
      if(paramCells.length>=2){
        // Row of param names only — cannot fill without values
      } else if(paramCells.length===0){
        // Pure values — fill in order
        let idx=0;
        cells.forEach(cell=>{const cv=cleanVal(cell);if(isValidEntry(cell)&&idx<updated.length){updated[idx]={...updated[idx],v:cv};matched++;idx++}});
      } else {
        // Mixed: try interleaved [name, value, name, value...]
        for(let i=0;i<cells.length-1;i++){
          const pi=findParam(cells[i]);
          if(pi>=0){const cv=cleanVal(cells[i+1]);if(isValidEntry(cells[i+1])){updated[pi]={...updated[pi],v:cv};matched++}i++}
        }
      }
    } else if(lines.length>1){
      const firstCells=lines[0].split("\t").map(s=>s.trim());
      const headerMatchCount=firstCells.filter(c=>findParam(c)>=0).length;

      if(headerMatchCount>=2){
        // HEADER ROW DETECTED — strict name matching only
        const sampleColIdx2=firstCells.findIndex(h=>isSampleCol(h));

        // Collect data rows (skip unit rows)
        const dataRows2:number[]=[];
        for(let r=1;r<lines.length;r++){
          const rc=lines[r].split("\t").map(s=>s.trim());
          if(rc.every(c=>isUnitCell(c)||c===""))continue;
          if(!rc.every(c=>isUnitCell(c)||c===""))dataRows2.push(r);
        }

        // Find target row based on sample matching
        let targetIdx=dataRows2[0]||1;
        if(sampleColIdx2>=0&&dataRows2.length>1&&currentSampleId){
          const matchRow=dataRows2.find(ri=>{
            const cells2=lines[ri].split("\t").map(s=>s.trim());
            const sv=cells2[sampleColIdx2]||"";
            return sv.toLowerCase()===currentSampleId.toLowerCase()||currentSampleId.toLowerCase().includes(sv.toLowerCase())||sv.toLowerCase().includes(currentSampleId.toLowerCase());
          });
          if(matchRow!==undefined)targetIdx=matchRow;
          else setSampleMismatch(`Multiple samples in pasted data. Current: ${currentSampleId}. Using first row.`);
        } else if(sampleColIdx2>=0&&dataRows2.length===1&&currentSampleId){
          const cells2=lines[dataRows2[0]].split("\t").map(s=>s.trim());
          const sv=cells2[sampleColIdx2]||"";
          if(sv&&sv.toLowerCase()!==currentSampleId.toLowerCase()&&!currentSampleId.toLowerCase().includes(sv.toLowerCase())&&!sv.toLowerCase().includes(currentSampleId.toLowerCase())){
            setSampleMismatch(`Pasted: "${sv}" ≠ Current: "${currentSampleId}"`);
          }
        }

        const rawData=lines[targetIdx]?.split("\t")||[];
        while(rawData.length<firstCells.length)rawData.push("");
        const dataCells=rawData.map(s=>s.trim());
        firstCells.forEach((header,ci)=>{
          if(isSampleCol(header))return;
          const pi=findParam(header);
          if(pi>=0&&ci<dataCells.length){
            const cv=cleanVal(dataCells[ci]);
            if(cv&&isValidEntry(dataCells[ci])){updated[pi]={...updated[pi],v:cv};matched++}
          }
        });
      } else if(lines[0].includes("\t")){
        // No header — try param\tvalue pairs
        lines.forEach(line=>{
          const parts=line.split("\t").map(s=>s.trim());
          if(parts.length>=2){
            const pi=findParam(parts[0]);const val=parts[parts.length-1];
            if(pi>=0&&isValidEntry(val)){updated[pi]={...updated[pi],v:cleanVal(val)};matched++}
          }
        });
      } else {
        // Plain values, one per line
        let idx=0;
        lines.forEach(line=>{const cv=cleanVal(line);if(isValidEntry(line)&&idx<updated.length){updated[idx]={...updated[idx],v:cv};matched++;idx++}});
      }
    }

    sNr(updated);
    setPasteMsg(matched>0?`✓ ${matched} value(s) pasted`:"No matching data found — try copying just the value cells");
    setTimeout(()=>setPasteMsg(""),4000);
  };


  const applyBulk=()=>{
    const updated=[...nr];let matched=0;
    Object.entries(bulkVals).forEach(([p,v])=>{
      if(!v.trim())return;
      const i=updated.findIndex(x=>x.p===p);
      if(i>=0){updated[i]={...updated[i],v:v.trim()};matched++}
    });
    sNr(updated);setBulkMode(false);setBulkVals({});
    setPasteMsg(`✓ ${matched} value(s) applied`);setTimeout(()=>setPasteMsg(""),3000);
  };

  // Parse bulk text into bulkVals map
  const parseBulkToVals=(text:string)=>{
    if(!text.trim()){setBulkVals({});return}
    const lines=text.trim().split("\n").map(l=>l.trim()).filter(Boolean);
    const newVals:Record<string,string>={};
    const stripB2=(s:string)=>s.replace(/\s*\(.*?\)\s*/g,"").trim().toLowerCase();
    const matchH=(h:string)=>{const hl=stripB2(h);if(!hl)return null;return nr.find(r=>r.p.toLowerCase()===hl||stripB2(r.p)===hl||r.p.toLowerCase().startsWith(hl)||hl.includes(r.p.toLowerCase()))||null};

    const hasTabs=lines[0]?.includes("\t");
    if(hasTabs){
      const firstCells=lines[0].split("\t").map(s=>s.trim());
      const headerHits=firstCells.filter(c=>matchH(c)).length;
      if(headerHits>=2){
        let dataIdx=1;
        for(let ri=1;ri<lines.length;ri++){
          const rc=lines[ri].split("\t").map(s=>s.trim());
          const isUnit=rc.filter(c=>/conc\.|ppb|ppm|mg\/l|ms\/cm|µg\/l/i.test(c)).length>rc.length*0.3;
          if(!isUnit){dataIdx=ri;break}
        }
        const rawData=lines[dataIdx]?.split("\t")||[];
        while(rawData.length<firstCells.length)rawData.push("");
        firstCells.forEach((h,ci)=>{
          const m=matchH(h);
          if(m&&ci<rawData.length){const cv=rawData[ci].trim();if(cv)newVals[m.p]=cv}
        });
      } else {
        // No headers — position fill
        const vals=firstCells;
        let idx=0;
        vals.forEach(c=>{const cv=c.trim();if(cv&&(isValidEntry(cv)||isLabCode(cv))&&idx<nr.length){newVals[nr[idx].p]=cv;idx++}});
      }
    } else {
      // One value per line
      let idx=0;
      lines.forEach(line=>{const cv=line.trim();if(cv&&(isValidEntry(cv)||isLabCode(cv))&&idx<nr.length){newVals[nr[idx].p]=cv;idx++}});
    }
    setBulkVals(newVals);
  };

  // Parse grid data into bulkVals
  const parseBulkGrid=(g:string[][])=>{
    if(g.length===0){setBulkVals({});setSampleMismatch("");return}
    const newVals:Record<string,string>={};
    const stripB2=(s:string)=>s.replace(/\s*\(.*?\)\s*/g,"").trim().toLowerCase();
    const matchH=(h:string)=>{const hl=stripB2(h);if(!hl)return null;return nr.find(r=>r.p.toLowerCase()===hl||stripB2(r.p)===hl||r.p.toLowerCase().startsWith(hl)||hl.includes(r.p.toLowerCase()))||null};

    // Find header row (row with most param matches)
    let bestRow=-1;let bestHits=0;
    g.forEach((row,ri)=>{const hits=row.filter(c=>matchH(c)||isSampleCol(c)).length;if(hits>bestHits){bestHits=hits;bestRow=ri}});

    if(bestHits>=2&&bestRow>=0){
      const headers=g[bestRow];
      // Find sample name column index
      const sampleColIdx=headers.findIndex(h=>isSampleCol(h));

      // Collect data rows (skip unit rows)
      const dataRows:number[]=[];
      for(let ri=bestRow+1;ri<g.length;ri++){
        const row=g[ri];
        if(row.every(c=>!c.trim()))continue;
        const isUnit=row.filter(c=>/conc\.|ppb|ppm|mg\/l|ms\/cm|µg\/l/i.test(c)).length>row.length*0.3;
        if(!isUnit)dataRows.push(ri);
      }

      // If sample column exists and multiple data rows, find matching row
      let targetRow=-1;
      if(sampleColIdx>=0&&dataRows.length>1&&currentSampleId){
        // Try to find row matching current sample
        for(const ri of dataRows){
          const cellVal=g[ri][sampleColIdx]?.trim()||"";
          if(cellVal.toLowerCase()===currentSampleId.toLowerCase()||
             currentSampleId.toLowerCase().includes(cellVal.toLowerCase())||
             cellVal.toLowerCase().includes(currentSampleId.toLowerCase())){
            targetRow=ri;break;
          }
        }
        if(targetRow<0){
          // No match — warn user, use first data row
          const pastedNames=dataRows.map(ri=>g[ri][sampleColIdx]?.trim()).filter(Boolean);
          setSampleMismatch(`Pasted data contains: ${pastedNames.join(", ")}. Current sample: ${currentSampleId}. Using first data row.`);
          targetRow=dataRows[0];
        } else {
          setSampleMismatch("");
        }
      } else if(sampleColIdx>=0&&dataRows.length===1&&currentSampleId){
        // Single data row — check if sample matches
        targetRow=dataRows[0];
        const cellVal=g[targetRow][sampleColIdx]?.trim()||"";
        if(cellVal&&cellVal.toLowerCase()!==currentSampleId.toLowerCase()&&
           !currentSampleId.toLowerCase().includes(cellVal.toLowerCase())&&
           !cellVal.toLowerCase().includes(currentSampleId.toLowerCase())){
          setSampleMismatch(`Pasted sample "${cellVal}" ≠ current sample "${currentSampleId}". Please verify.`);
        } else {
          setSampleMismatch("");
        }
      } else {
        targetRow=dataRows[0]||(bestRow+1);
        setSampleMismatch("");
      }

      if(targetRow>=0&&targetRow<g.length){
        headers.forEach((h,ci)=>{
          if(isSampleCol(h))return;// skip sample name column
          const m=matchH(h);
          if(m&&ci<g[targetRow].length){const cv=g[targetRow][ci].trim();if(cv)newVals[m.p]=cv}
        });
      }
    } else {
      setSampleMismatch("");
    }
    setBulkVals(newVals);
  };
  const submit=()=>{if(!iid)return;const vr=nr.filter(r=>r.v.trim());if(!vr.length)return;
    const currentTest=tests.find(x=>x.id===iid);
    const amt=parseFloat(amountUsed)||undefined;
    onInput(iid,vr.map(r=>({id:gid(),testId:iid,paramName:r.p,value:r.v,unit:r.u,guidelineValueSnapshot:r.gv,guidelineOpSnapshot:r.go})),amt);sIid(null);setAmountUsed("");
    // UX: Auto-advance to next pending test in same sample
    if(currentTest){
      const siblingTests=tests.filter(x=>x.sampleId===currentTest.sampleId&&x.id!==iid&&x.status==="PENDING");
      if(siblingTests.length>0){
        setTimeout(()=>openInput(siblingTests[0].id,siblingTests[0].testType),300);
      }
    }
  };

  // UX: Warn before closing dialog if data has been entered
  const hasUnsavedInput=nr.some(r=>r.v.trim()!=="");
  const handleInputDialogClose=(open:boolean)=>{
    if(!open){
      if(hasUnsavedInput&&!paramSelectMode){
        if(!window.confirm("You have unsaved values. Close without saving?"))return;
      }
      sIid(null);setParamSelectMode(false);
    }
  };

  // If focusSample set, only show that sample. Otherwise group by COC.
  const focusedSample = focusSample ? samples.find(s=>s.id===focusSample) : null;
  const focusedCoc = focusedSample ? cocs.find(c=>c.id===focusedSample.cocId) : null;

  // Build COC groups
  const cocGroups = cocs.filter(c=>cocFilter==="all"||c.id===cocFilter).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(c=>{
    const cs = samples.filter(s=>s.cocId===c.id).filter(s=>!focusSample||s.id===focusSample);
    return {coc:c, samples:cs.map(s=>({sample:s,tests:tests.filter(x=>x.sampleId===s.id)}))};
  }).filter(g=>g.samples.length>0);

  // Scroll to focused sample
  useEffect(()=>{if(focusSample){const el=document.getElementById("s-"+focusSample);if(el)setTimeout(()=>el.scrollIntoView({behavior:"smooth",block:"start"}),100)}},[focusSample]);

  return(<div className="space-y-4">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div>
        <h2 className="text-xl font-semibold">Test Results</h2>
        {focusSample && focusedSample ? (
          <div className="flex items-center gap-2 mt-1">
            <p className={`text-sm ${t.sub}`}>Showing: <span className={`font-mono font-medium ${t.mn}`}>{focusedSample.sampleId}</span> from {focusedCoc?.cocNumber}</p>
            <Button variant="outline" size="sm" className="text-xs h-6" onClick={()=>{setFocusSample("");setFocusCoc("");setCocFilter("all")}}>Show all</Button>
          </div>
        ) : (
          <p className={`text-sm ${t.sub}`}>Grouped by COC. Exceedances in red.</p>
        )}
      </div>
      {!focusSample && (
        <Select value={cocFilter} onValueChange={setCocFilter}>
          <SelectTrigger className={`w-52 text-xs h-8 ${t.sel}`}><SelectValue placeholder="Filter by COC"/></SelectTrigger>
          <SelectContent className={t.sc}>
            <SelectItem value="all" className="text-xs">All COCs</SelectItem>
            {cocs.map(c=><SelectItem key={c.id} value={c.id} className="text-xs">{c.cocNumber}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    </div>

    {/* Input dialog with validation + param selection for large methods */}
    <Dialog open={!!iid} onOpenChange={handleInputDialogClose}>
      <DialogContent className={`max-w-xl max-h-[80vh] overflow-y-auto ${t.dlg}`} onPaste={e=>{
        if(paramSelectMode||(e.target as HTMLElement).tagName==="INPUT")return;
        e.preventDefault();
        doPaste(e.clipboardData.getData("text"));
      }} onKeyDown={e=>{
        if(e.key==="Enter"&&!paramSelectMode&&(e.target as HTMLElement).tagName!=="TEXTAREA"){
          e.preventDefault();
          const hasInvalid=nr.some(r=>{const v=r.v.trim();return v!==""&&!/^[<>]?\s*[A-Z]{0,2}[Dd][Ll]$|^[Nn][\/]?[AaDd]$/i.test(v)&&isNaN(parseFloat(v))});
          if(!hasInvalid&&nr.some(r=>r.v.trim()))submit();
        }
      }}>
        <DialogHeader><DialogTitle className="text-base font-semibold">Input: {iType}</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">{paramSelectMode?(selectedParams.size>0?"Previous selection restored. Modify if needed.":"Select which parameters to enter."):"Enter measurement values. Leave blank to skip. Non-numeric values are flagged."}</DialogDescription>
        </DialogHeader>

        {/* Step 1: Parameter selection (for large methods like ICP) */}
        {paramSelectMode&&<div className="space-y-3 py-2">
          <div className="flex flex-wrap gap-1.5 mb-2">
            <Button variant="outline" size="sm" className="text-xs h-6" onClick={selectAll}>Select All ({allAvailParams.length})</Button>
            {allAvailParams.some(p=>p.p.includes(" DM"))&&<Button variant="outline" size="sm" className="text-xs h-6" onClick={selectAllDM}>All DM</Button>}
            {allAvailParams.some(p=>p.p.includes(" TM"))&&<Button variant="outline" size="sm" className="text-xs h-6" onClick={selectAllTM}>All TM</Button>}
            <Button variant="outline" size="sm" className="text-xs h-6" onClick={()=>setSelectedParams(new Set())}>Clear</Button>
            <span className={`text-xs self-center ${t.mut}`}>{selectedParams.size} selected</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
            {allAvailParams.map(p=><label key={p.p} className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded cursor-pointer transition ${selectedParams.has(p.p)?(dark?"bg-emerald-950/40 text-emerald-300":"bg-emerald-50 text-emerald-700"):(dark?"hover:bg-[#1a2030]":"hover:bg-gray-50")} ${t.sub}`}>
              <input type="checkbox" checked={selectedParams.has(p.p)} onChange={()=>toggleParam(p.p)} className="rounded"/>
              <span className="truncate">{p.p}</span>
              <span className={`text-xs ${t.mut}`}>{p.u}</span>
            </label>)}
          </div>
          <DialogFooter><Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" disabled={selectedParams.size===0} onClick={confirmParamSelection}>Continue ({selectedParams.size})</Button></DialogFooter>
        </div>}

        {/* Step 2: Value entry */}
        {!paramSelectMode&&<><div className="space-y-2 py-2">
          {/* Paste from Excel */}
          <div className="flex items-center gap-2 mb-1">
            <Button variant="outline" size="sm" className="text-xs h-7" onClick={()=>{
              setSampleMismatch("");
              navigator.clipboard.readText().then(text=>doPaste(text)).catch(()=>{setPasteMsg("Cannot read clipboard — try Ctrl+V instead");setTimeout(()=>setPasteMsg(""),4000)});
            }}>📋 Quick Paste</Button>
            <Button variant="outline" size="sm" className="text-xs h-7" onClick={()=>{setBulkMode(true);setBulkVals({});setBulkGrid([]);setSampleMismatch("")}}>📊 Bulk Paste</Button>
            <span className={`text-xs ${pasteMsg.startsWith("✓")?(dark?"text-emerald-400":"text-emerald-600"):(dark?"text-amber-400":"text-amber-600")}`}>{pasteMsg}</span>
          </div>
          {currentSampleId&&<div className={`text-xs mb-1 ${t.mut}`}>Current sample: <span className={`font-mono font-medium ${t.mn}`}>{currentSampleId}</span></div>}
          {sampleMismatch&&<div className={`text-xs p-2 mb-2 rounded border ${t.wrn}`}>⚠ {sampleMismatch}</div>}
          <div className={`text-xs ${t.mut} mb-2`}>Quick Paste: Ctrl+V for one row. Bulk Paste: paste entire table with headers for auto-matching.</div>
          <div className="grid grid-cols-[1fr_80px_50px_70px_20px] gap-2"><span className={`text-xs ${t.sub}`}>Parameter</span><span className={`text-xs ${t.sub}`}>Value</span><span className={`text-xs ${t.sub}`}>Unit</span><span className={`text-xs ${t.sub}`}>Guideline</span><span/></div>
          {nr.map((r,i)=>{
            const val=r.v.trim();const num=parseFloat(val);const isLabVal=/^[<>]?\s*[A-Z]{0,2}[Dd][Ll]$|^[Nn][\/]?[AaDd]$/i.test(val);const isNum=val===""||isLabVal||!isNaN(num);
            const exceeds=val!==""&&isNum&&r.gv!==undefined&&r.go==="<="&&num>r.gv;
            const phBad=r.p==="pH"&&val!==""&&isNum&&(num<0||num>14);
            return<div key={i} className="grid grid-cols-[1fr_80px_50px_70px_20px] gap-2 items-center">
              <span className={`text-xs ${t.sub}`}>{r.p}</span>
              <Input className={`text-sm h-8 ${t.inp} ${!isNum?"border-red-400 bg-red-50/50":exceeds||phBad?"border-amber-400 bg-amber-50/30":""}`} placeholder="0.00" value={r.v} onChange={e=>{const a=[...nr];a[i].v=e.target.value;sNr(a)}}/>
              <span className={`text-xs ${t.mut}`}>{r.u}</span>
              <span className={`text-xs ${t.mut}`}>{r.gv!==undefined&&r.go?`${r.go} ${r.gv}`:"—"}</span>
              <span className="text-xs">{!isNum?"⚠️":exceeds?"❌":phBad?"⚠️":val!==""&&isNum?"✓":""}</span>
            </div>})}
          {nr.length===0&&<div className={`text-xs py-4 text-center ${t.mut}`}>All parameters already have results.</div>}
          {nr.some(r=>{const v=r.v.trim();return v!==""&&!/^[<>]?\s*[A-Z]{0,2}[Dd][Ll]$|^[Nn][\/]?[AaDd]$/i.test(v)&&isNaN(parseFloat(v))})&&<div className={`text-xs p-2 rounded border ${t.ter}`}>Some values are not valid numbers or lab codes (e.g. &lt;DL, &gt;DL, ND).</div>}
          {nr.some(r=>{const n=parseFloat(r.v);return r.v.trim()!==""&&!isNaN(n)&&r.gv!==undefined&&r.go==="<="&&n>r.gv})&&<div className={`text-xs p-2 rounded border ${t.wrn}`}>One or more values exceed the guideline.</div>}
        </div>
        {currentSampleObj?.initialAmount&&<div className={`flex items-center gap-3 py-2 border-t ${dark?"border-[#212936]":"border-[#ebeef3]"}`}>
          <span className={`text-xs ${t.sub}`}>Amount used for this test:</span>
          <Input className={`text-sm h-8 w-24 ${t.inp}`} type="number" placeholder="e.g. 50" value={amountUsed} onChange={e=>setAmountUsed(e.target.value)}/>
          <span className={`text-xs ${t.mut}`}>{currentSampleObj.amountUnit||"mL"}</span>
          <span className={`text-xs ${t.mut}`}>({currentSampleObj.initialAmount}{currentSampleObj.amountUnit||"mL"} initial)</span>
        </div>}
        <DialogFooter><Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={submit} disabled={nr.length===0||nr.some(r=>{const v=r.v.trim();return v!==""&&!/^[<>]?\s*[A-Z]{0,2}[Dd][Ll]$|^[Nn][\/]?[AaDd]$/i.test(v)&&isNaN(parseFloat(v))})}>Submit</Button></DialogFooter></>}
      </DialogContent>
    </Dialog>

    {/* Phase 3.0 — input claim collision. The atomic claim attempt in
        openInput() lands here on failure; the dialog only renders the
        owner + countdown. SUPER_ADMIN sees an extra "Force release"
        button that goes through onForceReleaseClaim (audit-logged in
        the parent). The realtime "live" indicator on the test card
        itself is deferred to Phase 3.2. */}
    <Dialog open={!!lockedInfo} onOpenChange={o=>!o&&setLockedInfo(null)}>
      <DialogContent className={`max-w-md ${t.dlg}`}>
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">🔒 In use</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">Another technician is editing this test right now.</DialogDescription>
        </DialogHeader>
        {lockedInfo&&<div className="space-y-3 py-2">
          <div className={`text-sm ${t.sub}`}><span className={`font-medium ${t.mn}`}>{lockedInfo.testType}</span> is locked by <span className="font-medium">{lockedInfo.ownerName}</span>.</div>
          <div className={`text-xs ${t.mut}`}>Lock expires at <span className="font-mono">{lockedInfo.expiresAt}</span>. It refreshes every 30s while their dialog is open.</div>
          <div className={`text-xs p-2 rounded border ${t.wrn}`}>Try again after the lock expires, or ask {lockedInfo.ownerName} to submit / cancel.</div>
        </div>}
        <DialogFooter className="gap-2">
          {currentUser.role==="SUPER_ADMIN"&&lockedInfo&&<Button variant="outline" size="sm" className="text-xs h-8 text-amber-600 border-amber-300 hover:bg-amber-50" onClick={async()=>{
            const li=lockedInfo;
            const ok=await onForceReleaseClaim(li.testId);
            if(ok){setLockedInfo(null);openInput(li.testId,li.testType)}
          }}>Force release (SUPER_ADMIN)</Button>}
          <Button size="sm" variant="outline" className="text-xs h-8" onClick={()=>setLockedInfo(null)}>OK</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Edit dialog */}
    <Dialog open={!!er} onOpenChange={o=>{if(!o){if((ev.trim()&&ev!==er?.value)||eReason.trim()){if(!window.confirm("You have unsaved changes. Close without saving?"))return}sEr(null);sEv("");sEReason("")}}}><DialogContent className={`max-w-md ${t.dlg}`} onKeyDown={e=>{
      if(e.key==="Enter"&&(e.target as HTMLElement).tagName!=="TEXTAREA"&&ev.trim()&&eReason.trim()&&er){
        e.preventDefault();onUpdate(er.id,er.value,ev,er.paramName,currentUser.id,eReason.trim());sEr(null);sEv("");sEReason("");
      }
    }}><DialogHeader><DialogTitle className="text-base font-semibold">Amend: {er?.paramName}</DialogTitle><DialogDescription className="text-sm text-gray-500">Correct the recorded value. A reason is required.</DialogDescription></DialogHeader>
      <div className="space-y-3 py-2">
        <div className={`text-xs ${t.sub}`}>Current: <span className="font-mono font-medium">{er?.value} {er?.unit}</span> | Guideline: {er?getGL(er.paramName,er):""}</div>
        <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>New value *</Label><Input className={`text-sm h-9 ${t.inp}`} value={ev} onChange={e=>sEv(e.target.value)}/></div>
        <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Reason for amendment *</Label><Textarea className={`text-xs min-h-[50px] ${t.inp}`} placeholder="e.g., Instrument recalibration, dilution factor error, transcription correction..." value={eReason} onChange={e=>sEReason(e.target.value)}/></div>
        <div className={`text-xs p-2 rounded border ${t.wrn}`}>Original value preserved. Amendment with reason logged to audit trail.</div>
      </div>
      <DialogFooter><Button size="sm" className="bg-amber-500 hover:bg-amber-600 text-white lims-btn-press text-xs h-8" disabled={!ev.trim()||!eReason.trim()} onClick={()=>{if(er&&ev&&eReason.trim()){onUpdate(er.id,er.value,ev,er.paramName,currentUser.id,eReason.trim());sEr(null);sEv("");sEReason("")}}}>Amend</Button></DialogFooter>
    </DialogContent></Dialog>

    {/* Add Method Dialog */}
    <Dialog open={!!addMethodSample} onOpenChange={o=>!o&&setAddMethodSample(null)}>
      <DialogContent className={`max-w-sm ${t.dlg}`}><DialogHeader><DialogTitle className="text-base font-semibold">Add Method to Sample</DialogTitle><DialogDescription className="text-sm text-gray-500">Select methods to add. Existing methods are excluded.</DialogDescription></DialogHeader>
        <div className="space-y-3 py-2">{(()=>{
          const existingTypes=tests.filter(x=>x.sampleId===addMethodSample).map(x=>x.testType);
          const available=activeMethods.filter(m=>!existingTypes.includes(m.name));
          if(available.length===0)return<div className={`text-xs py-2 text-center ${t.mut}`}>All methods already assigned.</div>;
          return<div className="flex flex-wrap gap-3">{available.map(m=><label key={m.id} className={`flex items-center gap-1.5 text-xs cursor-pointer ${t.sub}`}><input type="checkbox" checked={addMethodSel.includes(m.name)} onChange={e=>e.target.checked?setAddMethodSel(p=>[...p,m.name]):setAddMethodSel(p=>p.filter(x=>x!==m.name))} className="rounded"/>{m.name} <span className={`text-xs ${t.mut}`}>v{m.version}</span></label>)}</div>;
        })()}</div>
        <DialogFooter><Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" disabled={addMethodSel.length===0} onClick={()=>{
          if(!addMethodSample)return;
          const newTests:TestR[]=addMethodSel.map(tp=>{const m=activeMethods.find(x=>x.name===tp);return{id:gid(),sampleId:addMethodSample,testType:tp,status:"PENDING" as const,methodId:m?.id,methodNameSnapshot:tp,methodVersionSnapshot:m?.version||1}});
          onAddTest(addMethodSample,newTests);setAddMethodSample(null);setAddMethodSel([]);
        }}>Add Methods</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Grouped results */}
    {cocGroups.map(({coc,samples:smpls})=>(
      <Card key={coc.id} className={t.c}>
        <CardHeader className="pb-2">
          <div className="flex items-center gap-3">
            <CardTitle className={`text-base font-mono font-medium ${t.mn}`}>{coc.cocNumber}</CardTitle>
            <span className={`text-sm ${t.sub}`}>{coc.projectName}</span>
            {coc.cocStatus&&<Badge variant="outline" className={`text-xs ${(coc.cocStatus||"IN_PROGRESS")==="FINAL"?(dark?"border-emerald-700 text-emerald-400 bg-emerald-950/30":"border-emerald-200 text-emerald-700 bg-emerald-50"):(coc.cocStatus||"IN_PROGRESS")==="UNDER_REVIEW"?(dark?"border-amber-700 text-amber-400 bg-amber-950/30":"border-amber-200 text-amber-700 bg-amber-50"):(dark?"border-teal-700 text-teal-400 bg-teal-950/30":"border-teal-200 text-teal-700 bg-teal-50")}`}>{coc.cocStatus}</Badge>}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
        {smpls.map(({sample,tests:sTests})=>(
          <div key={sample.id} id={"s-"+sample.id} className={`space-y-2 ${focusSample===sample.id?`ring-2 ring-teal-500 rounded-lg p-3 ring-offset-2 ${dark?"ring-offset-[#0e1219]":"ring-offset-[#f5f7fa]"}`:""}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3"><span className={`text-sm font-mono font-semibold ${t.mn}`}>{sample.sampleId}</span><span className={`text-sm ${t.mut}`}>{sample.samplingPoint}</span>{(()=>{const used=sTests.reduce((sum,x)=>sum+(x.amountUsed||0),0);const rem=sample.initialAmount?sample.initialAmount-used:undefined;return sample.initialAmount?<span className={`text-xs font-mono ${t.sub} cursor-pointer underline decoration-dotted`} onClick={()=>setAmtEdit({type:"sample",id:sample.id,label:`${sample.sampleId} — Initial Amount`,unit:sample.amountUnit||"mL",value:String(sample.initialAmount)})}>{rem}/{sample.initialAmount} {sample.amountUnit||"mL"} remaining</span>:<button className={`text-xs ${t.lnk}`} onClick={()=>setAmtEdit({type:"sample",id:sample.id,label:`${sample.sampleId} — Initial Amount`,unit:"mL",value:"500"})}>+ Set amount</button>})()}</div>
              {isAdmin&&<button onClick={()=>{setAddMethodSample(sample.id);setAddMethodSel([])}} className={`text-xs px-2 py-1 rounded border transition ${dark?"border-[#2a3346] hover:bg-[#1e2836] text-gray-400":"border-[#dde1e8] hover:bg-[#f0f2f5] text-gray-500"}`}>+ Add Method</button>}
            </div>
            {sTests.map(test=>{const tr=resultsByTestId.get(test.id)??[];const fl=tr.filter(r=>checkR(r.paramName,r.value,r)==="fail").length;const mVer=test.methodVersionSnapshot?` v${test.methodVersionSnapshot}`:"";
              const existingPs=tr.map(r=>r.paramName);
              const m2=methodByName.get(test.testType);
              const allPs=m2?(paramsByMethodVersion.get(m2.id+':'+(test.methodVersionSnapshot||m2.version))??[]):(TEST_TYPES[test.testType]?.params||[]);
              const totalParams=allPs.length;const filledParams=existingPs.length;
              const missingCount=totalParams-filledParams;
              const isEmpty=tr.length===0;
              const completePct=totalParams?Math.round(filledParams/totalParams*100):0;
              // COC status locking
              const cocObj=cocs.find(c2=>c2.id===coc.id);
              const isFinal=(cocObj?.cocStatus||"IN_PROGRESS")==="FINAL";
              const isReview=(cocObj?.cocStatus||"IN_PROGRESS")==="UNDER_REVIEW";
              const staffLocked2=currentUser.role==="STAFF"&&(isReview||isFinal);
              const locked=isFinal||staffLocked2;
              const isVoided=test.status==="VOIDED";
              // Phase 3.2 — live claim lock. Realtime keeps test.claimedBy
              // fresh across sessions; show whose lock it is (unless it's
              // ours or already past the TTL) and hide the entry button.
              const claimDate=parseClaimTimestamp(test.claimedAt);
              const claimedByOther=!!test.claimedBy&&test.claimedBy!==currentUser.id&&!!claimDate&&(Date.now()-claimDate.getTime()<CLAIM_TTL_SECONDS*1000);
              const claimOwner=claimedByOther?users.find(u2=>u2.id===test.claimedBy):undefined;
              const claimOwnerName=claimOwner?`${claimOwner.firstName} ${claimOwner.lastName}`:"another user";
              const claimExpires=claimedByOther&&claimDate?new Date(claimDate.getTime()+CLAIM_TTL_SECONDS*1000).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"";
              const showVoidedResults=showVoidedSet.has(test.id);
              const setShowVoidedResults=(show:boolean)=>setShowVoidedSet(p=>{const n=new Set(p);if(show)n.add(test.id);else n.delete(test.id);return n});
              return(
              <Card key={test.id} className={`${t.c} ${isVoided?"opacity-50":""}`}><CardHeader className="py-2 px-4"><div className="flex items-center justify-between"><div className="flex items-center gap-2">
                <Badge variant="outline" className={`text-xs ${isVoided?"border-red-400 text-red-500 line-through":test.status==="COMPLETED"?t.bd:t.bp}`}>{test.status}</Badge>
                <span className={`text-xs font-medium ${isVoided?"line-through":""}`}>{test.testType}{mVer&&<span className={`text-xs ${t.mut}`}>{mVer}</span>}</span>
                {!isVoided&&fl>0&&<Badge variant="outline" className="text-xs border-red-400 text-red-500">{fl} exc.</Badge>}
                {!isVoided&&<span className={`text-xs font-mono px-1.5 py-0.5 rounded ${completePct>=100?(dark?"bg-emerald-950/40 text-emerald-400":"bg-emerald-50 text-emerald-700"):completePct>0?(dark?"bg-amber-950/40 text-amber-400":"bg-amber-50 text-amber-700"):(dark?"bg-gray-800 text-gray-500":"bg-gray-100 text-gray-400")}`}>{filledParams}/{totalParams}</span>}
                {isVoided&&tr.length>0&&<button onClick={()=>setShowVoidedResults(!showVoidedResults)} className={`text-xs underline ${dark?"text-gray-500 hover:text-gray-300":"text-gray-400 hover:text-gray-600"}`}>{showVoidedResults?"Hide":"Show"} {tr.length} result{tr.length>1?"s":""}</button>}
              </div>
                <div className="flex items-center gap-1.5">
                  {isVoided&&<span className={`text-xs italic ${t.mut}`}>Voided{test.voidReason?`: ${test.voidReason}`:""}</span>}
                  {!isVoided&&locked&&<span className={`text-xs px-1.5 py-0.5 rounded ${isFinal?(dark?"bg-gray-800 text-gray-500":"bg-gray-100 text-gray-400"):(dark?"bg-amber-950/40 text-amber-400":"bg-amber-50 text-amber-600")}`}>{isFinal?"LOCKED":"REVIEW"}</span>}
                  {!isVoided&&!locked&&claimedByOther&&<span className={`text-xs px-1.5 py-0.5 rounded ${dark?"bg-amber-950/40 text-amber-400":"bg-amber-50 text-amber-600"}`} title={claimExpires?`Lock expires ~${claimExpires}`:undefined}>🔒 In use · {claimOwnerName}{claimExpires?` · ${claimExpires}`:""}</span>}
                  {!isVoided&&!locked&&!claimedByOther&&test.status==="PENDING"&&<Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-7" onClick={()=>openInput(test.id,test.testType)}>Input</Button>}
                  {!isVoided&&!locked&&!claimedByOther&&test.status==="COMPLETED"&&missingCount>0&&<Button size="sm" variant="outline" className="text-xs h-7" onClick={()=>openInput(test.id,test.testType)}>+ Add ({missingCount})</Button>}
                  {!isVoided&&!locked&&isAdmin&&isEmpty&&<Button size="sm" variant="outline" className="text-xs h-7 text-red-500 border-red-300 hover:bg-red-50" onClick={()=>del.requestDelete("Remove Test",`Remove ${test.testType} from this sample? This cannot be undone.`,()=>onDeleteTest(test.id))}>Remove</Button>}
                  {!isVoided&&!locked&&isAdmin&&!isEmpty&&<Button size="sm" variant="outline" className="text-xs h-7 text-amber-600 border-amber-300 hover:bg-amber-50" onClick={()=>{setVoidTid(test.id);setVoidReason("")}}>Void</Button>}
                </div>
              </div></CardHeader>
              {tr.length>0&&(!isVoided||showVoidedResults)&&<CardContent className="pt-0 px-4 pb-3"><Table><TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}><TableHead className={`text-sm ${t.th}`}>Param</TableHead><TableHead className={`text-sm ${t.th}`}>Value</TableHead><TableHead className={`text-sm ${t.th}`}>Unit</TableHead><TableHead className={`text-sm ${t.th}`}>Guideline</TableHead><TableHead className={`text-sm ${t.th}`}>Status</TableHead><TableHead className={`text-sm ${t.th}`}></TableHead></TableRow></TableHeader>
              <TableBody>{tr.map(r=>{const st=checkR(r.paramName,r.value,r);return<TableRow key={r.id} className={`${t.tr} ${st==="fail"?t.fb:""}`}><TableCell className="text-sm"><div className={st==="fail"?t.fl+" font-medium":""}>{r.paramName}</div>{r.originalValue&&<div className={`text-xs ${t.at}`}>(amended{r.amendmentReason?`: ${r.amendmentReason}`:""})</div>}</TableCell><TableCell className={`text-sm font-mono ${st==="fail"?t.fl+" font-bold":""}`}>{r.value}{r.originalValue&&<span className={`ml-1 text-xs line-through opacity-50 ${t.mut}`}>{r.originalValue}</span>}</TableCell><TableCell className={`text-sm ${t.mut}`}>{r.unit}</TableCell><TableCell className={`text-sm ${t.mut}`}>{getGL(r.paramName,r)}</TableCell><TableCell>{st==="pass"?<span className={t.ps}>&#10003;</span>:st==="fail"?<span className="text-red-500 font-bold">&#10007;</span>:<span className={t.mut}>-</span>}</TableCell><TableCell>{!locked?<button className={`text-xs underline ${t.lnk}`} onClick={()=>{sEr(r);sEv(r.value);sEReason("")}}>edit</button>:<span className={`text-xs ${t.mut}`}>{isFinal?"locked":"review"}</span>}</TableCell></TableRow>})}</TableBody></Table>
              {!isVoided&&test.status==="COMPLETED"&&<div className={`mt-2 pt-2 border-t ${dark?"border-[#212936]":"border-[#ebeef3]"} flex items-center gap-2`}>
                <span className={`text-xs ${t.mut}`}>Used:</span>
                <button className={`text-xs font-mono ${t.lnk} underline decoration-dotted`} onClick={()=>{const s2=samples.find(x=>x.id===test.sampleId);setAmtEdit({type:"test",id:test.id,label:`${test.testType} — Amount Used`,unit:s2?.amountUnit||"mL",value:String(test.amountUsed||"")})}}>{test.amountUsed?`${test.amountUsed} ${samples.find(x=>x.id===test.sampleId)?.amountUnit||"mL"}`:"not set — click to set"}</button>
              </div>}
              </CardContent>}
              </Card>
            )})}
          </div>
        ))}
        </CardContent>
      </Card>
    ))}
    {cocGroups.length===0&&<div className={`text-center py-12 ${t.mut}`}><div className="text-3xl mb-3">🔬</div><div className="text-sm font-medium mb-1">No test results to display</div><div className="text-xs">{cocs.length===0?"Create a COC first, then come back here to enter results.":"Select a COC from the dropdown above, or click a Sample ID in the COC tab to jump here."}</div></div>}
    <ConfirmDeleteDialog state={del.state} close={del.close} setInput={del.setInput} confirm={del.confirm} dark={dark}/>

    {/* Void Test Dialog */}
    <Dialog open={!!voidTid} onOpenChange={o=>!o&&setVoidTid(null)}>
      <DialogContent className={`max-w-md ${t.dlg}`}>
        <DialogHeader><DialogTitle className="text-sm text-amber-600">Void Test</DialogTitle><DialogDescription className="text-sm text-gray-500">This will mark the test and all its results as voided. A new blank test will be created for re-entry. Original data is preserved.</DialogDescription></DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Reason for voiding *</Label><Textarea className={`text-xs min-h-[50px] ${t.inp}`} placeholder="e.g., Wrong sample loaded, instrument malfunction, contaminated batch..." value={voidReason} onChange={e=>setVoidReason(e.target.value)}/></div>
          <div className={`text-xs p-2 rounded border ${t.wrn}`}>All original results will be preserved but marked as VOIDED. A new PENDING test of the same method will be created automatically.</div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>setVoidTid(null)}>Cancel</Button>
          <Button size="sm" className="bg-amber-500 hover:bg-amber-600 text-white lims-btn-press text-xs h-8" disabled={!voidReason.trim()} onClick={()=>{if(voidTid&&voidReason.trim()){del.requestDelete("Confirm Void",`Void this test? All results will be marked invalid. This requires verification.`,()=>{onVoidTest(voidTid,voidReason.trim());setVoidTid(null);setVoidReason("")})}}}>Void Test</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Amount Edit Dialog */}
    <Dialog open={!!amtEdit} onOpenChange={o=>{if(!o)setAmtEdit(null)}}>
      <DialogContent className={`max-w-sm ${t.dlg}`}>
        <DialogHeader><DialogTitle className="text-base font-semibold">{amtEdit?.label}</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">{amtEdit?.type==="sample"?"Set the initial sample volume/weight received.":"Set the volume/weight consumed by this test."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="flex items-center gap-3">
            <Input className={`text-sm h-9 flex-1 ${t.inp}`} type="number" placeholder="0" value={amtEdit?.value||""} onChange={e=>setAmtEdit(p=>p?{...p,value:e.target.value}:p)} autoFocus/>
            {amtEdit?.type==="sample"?<Select value={amtEdit?.unit||"mL"} onValueChange={v=>setAmtEdit(p=>p?{...p,unit:v}:p)}><SelectTrigger className={`text-sm h-9 w-20 ${t.sel}`}><SelectValue/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="mL" className="text-xs">mL</SelectItem><SelectItem value="L" className="text-xs">L</SelectItem><SelectItem value="g" className="text-xs">g</SelectItem></SelectContent></Select>
            :<span className={`text-sm ${t.mut}`}>{amtEdit?.unit||"mL"}</span>}
          </div>
        </div>
        <DialogFooter><Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" disabled={!amtEdit?.value||isNaN(parseFloat(amtEdit?.value||""))} onClick={()=>{if(!amtEdit)return;const v=parseFloat(amtEdit.value);if(isNaN(v))return;if(amtEdit.type==="sample")onUpdateSampleAmount(amtEdit.id,v,amtEdit.unit);else onUpdateTestAmount(amtEdit.id,v);setAmtEdit(null)}}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Bulk Paste Dialog — empty grid */}
    <Dialog open={bulkMode} onOpenChange={o=>{if(!o){setBulkMode(false);setBulkVals({});setBulkGrid([])}}}>
      <DialogContent className={`max-w-4xl ${t.dlg}`} style={{maxHeight:"85vh",display:"flex",flexDirection:"column"}} onKeyDown={e=>{
        if(e.key==="Enter"&&e.ctrlKey&&Object.values(bulkVals).filter(v=>v.trim()).length>0){e.preventDefault();applyBulk()}
      }}>
        <DialogHeader className="shrink-0"><DialogTitle className="text-base font-semibold">Bulk Paste: {iType}</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">
            Click any cell and Ctrl+V to paste.
            {currentSampleId&&<span className={t.mut}>{" "}Sample: <span className={`font-mono font-medium ${t.mn}`}>{currentSampleId}</span></span>}
            {Object.values(bulkVals).filter(v=>v.trim()).length>0&&<span className={dark?" text-emerald-400":" text-emerald-600"}>{" "}— Matched {Object.values(bulkVals).filter(v=>v.trim()).length} parameters</span>}
          </DialogDescription>
          {sampleMismatch&&<div className={`text-xs p-2 mt-2 rounded border ${t.wrn}`}>⚠ {sampleMismatch}</div>}
        </DialogHeader>
        <div className={`flex-1 min-h-0 rounded border overflow-auto ${dark?"border-[#212936]":"border-[#dde1e8]"}`}>
          <table className="text-sm border-collapse">
            <tbody>
              {(bulkGrid.length>0?bulkGrid:Array.from({length:8},()=>Array(8).fill(""))).map((row:string[],ri:number)=>(
                <tr key={ri}>
                  {row.map((_:string,ci:number)=>(
                    <td key={ci} className={`border ${dark?"border-[#212936]":"border-[#e5e7eb]"} p-0 min-w-[100px]`}>
                      <input
                        className={`w-full h-7 px-1.5 text-xs font-mono outline-none ${dark?"bg-transparent text-gray-200 focus:bg-[#1a2230]":"bg-transparent text-gray-800 focus:bg-[#eef1f5]"}`}
                        value={bulkGrid[ri]?.[ci]||""}
                        onChange={e=>{
                          const g=bulkGrid.length>0?bulkGrid.map(r=>[...r]):Array.from({length:8},()=>Array(8).fill(""));
                          while(g.length<=ri)g.push(Array(g[0]?.length||8).fill(""));
                          g[ri][ci]=e.target.value;
                          setBulkGrid(g);parseBulkGrid(g);
                        }}
                        onPaste={e=>{
                          const text=e.clipboardData.getData("text");
                          if(!text.includes("\t")&&!text.includes("\n"))return;
                          e.preventDefault();
                          const rows=text.split("\n").map(l=>l.split("\t").map(c=>c.trim()));
                          while(rows.length>0&&rows[rows.length-1].every(c=>!c))rows.pop();
                          if(rows.length===0)return;
                          const maxCols=Math.max(...rows.map(r=>r.length),bulkGrid[0]?.length||8,ci+Math.max(...rows.map(r=>r.length)));
                          const totalRows=Math.max(ri+rows.length,bulkGrid.length,8);
                          const g:string[][]=[];
                          for(let r=0;r<totalRows;r++){
                            const existing=bulkGrid[r]||[];
                            const newRow=Array(maxCols).fill("");
                            for(let c=0;c<maxCols;c++)newRow[c]=existing[c]||"";
                            if(r>=ri&&r<ri+rows.length){
                              const pr=rows[r-ri];
                              for(let c=0;c<pr.length;c++){if(ci+c<maxCols)newRow[ci+c]=pr[c]}
                            }
                            g.push(newRow);
                          }
                          setBulkGrid(g);parseBulkGrid(g);
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter className="shrink-0">
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>{setBulkGrid([]);setBulkVals({})}}>Clear</Button>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>{setBulkMode(false);setBulkVals({});setBulkGrid([])}}>Cancel</Button>
          <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-sm h-9" disabled={Object.values(bulkVals).filter(v=>v.trim()).length===0} onClick={applyBulk}>
            Apply {Object.values(bulkVals).filter(v=>v.trim()).length} Value(s)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>);
}

function ReportTestBlock({test,results,sampleId,t,users}:{test:TestR;results:Result[];sampleId:string;t:any;users:User[]}) {
  const tr = results.filter(r=>r.testId===test.id);
  const{dark}=useCtx();
  const isVoided=test.status==="VOIDED";
  const[showVoided,setShowVoided]=useState(false);

  if(isVoided){
    return(<div className="opacity-50">
      <div className="flex items-baseline gap-2 mb-1">
        <span className="text-base font-semibold line-through">{test.testType}</span>
        <span className="text-xs text-red-500">VOIDED</span>
        {tr.length>0&&<button onClick={()=>setShowVoided(p=>!p)} className={`text-xs ${dark?"text-gray-500 hover:text-gray-300":"text-gray-400 hover:text-gray-600"}`}>{showVoided?"Hide":"Show"} {tr.length} voided result{tr.length>1?"s":""}</button>}
      </div>
      {test.voidReason&&<div className={`text-xs italic mb-1 ${dark?"text-red-400/60":"text-red-500/70"}`}>Void reason: {test.voidReason}</div>}
      {showVoided&&tr.length>0&&<Table>
        <TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}>
          <TableHead className={`text-sm ${t.th}`}>Sample ID</TableHead><TableHead className={`text-sm ${t.th}`}>Parameter</TableHead><TableHead className={`text-sm ${t.th}`}>Result</TableHead><TableHead className={`text-sm ${t.th}`}>Unit</TableHead><TableHead className={`text-sm ${t.th}`}>Guideline</TableHead><TableHead className={`text-sm ${t.th}`}>Status</TableHead>
        </TableRow></TableHeader>
        <TableBody>{tr.map(r=>{const st=checkR(r.paramName,r.value,r);return<TableRow key={r.id} className={`${t.tr} opacity-50`}><TableCell className="text-sm font-mono line-through">{sampleId}</TableCell><TableCell className="text-sm line-through">{r.paramName}</TableCell><TableCell className="text-sm font-mono line-through">{r.value}</TableCell><TableCell className={`text-sm ${t.mut}`}>{r.unit}</TableCell><TableCell className={`text-sm ${t.mut}`}>{getGL(r.paramName,r)}</TableCell><TableCell><span className="text-xs text-red-500">VOIDED</span></TableCell></TableRow>})}</TableBody>
      </Table>}
    </div>);
  }

  return (
    <div>
      <div className="mb-2">
        <span className={`text-base font-semibold inline-block px-2 py-0.5 rounded ${test.status==="COMPLETED"?(dark?"text-emerald-300 bg-emerald-950/40":"text-emerald-700 bg-emerald-50"):(dark?"text-amber-300 bg-amber-950/40":"text-amber-700 bg-amber-50")}`}>{test.testType}</span>
      </div>
      {tr.length > 0 ? (
        <Table>
          <TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}>
            <TableHead className={`text-sm ${t.th}`}>Sample ID</TableHead>
            <TableHead className={`text-sm ${t.th}`}>Parameter</TableHead>
            <TableHead className={`text-sm ${t.th}`}>Result</TableHead>
            <TableHead className={`text-sm ${t.th}`}>Unit</TableHead>
            <TableHead className={`text-sm ${t.th}`}>Guideline</TableHead>
            <TableHead className={`text-sm ${t.th}`}>Status</TableHead>
          </TableRow></TableHeader>
          <TableBody>{renderReportRows(tr, sampleId, t, users)}</TableBody>
        </Table>
      ) : <div className={`text-sm ${t.mut} py-2`}>Awaiting results</div>}
    </div>
  );
}

/* ================================================================
   REPORTS — all or single COC, CSV / Excel / PDF export
   ================================================================ */
function fmtTimeR(ts:string):string{
  if(!ts)return"—";const d=new Date(ts.replace(" ","T"));if(isNaN(d.getTime()))return ts;
  return d.toLocaleDateString("en-US",{month:"short",day:"numeric"})+", "+d.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",hour12:true});
}

function ReportPg({cocs,samples,tests,results,users}:{cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];users:User[]}){
  const{dark}=useCtx();const t=cx(dark);
  const[sel,sSel]=useState("all");
  const[dateFrom,setDateFrom]=useState("");const[dateTo,setDateTo]=useState("");
  const[viewMode,setViewMode]=useState<"sample"|"method">("method");

  const filteredCocs = cocs.filter(c=>{
    if(sel!=="all"&&c.id!==sel)return false;
    if(dateFrom&&c.cocDate<dateFrom)return false;
    if(dateTo&&c.cocDate>dateTo)return false;
    return true;
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));

  // Build flat export rows — By Sample view
  const buildSampleRows=()=>{
    const headers=["COC Number","COC Date","Project","Sample ID","Sampling Point","Sampled","Test Type","Test Status","Parameter","Value","Unit","Guideline","Result","Original Value","Amended","Amendment Reason"];
    const rows:string[][]=[];
    for(const c of filteredCocs){const cs=samples.filter(s=>s.cocId===c.id);for(const s of cs){const st=tests.filter(x=>x.sampleId===s.id);for(const test of st){const isVoided=test.status==="VOIDED";const tr=results.filter(r=>r.testId===test.id);if(tr.length===0){rows.push([c.cocNumber,c.cocDate,c.projectName,s.sampleId,s.samplingPoint,fmtTimeR(s.sampledTime),test.testType,test.status,"","","","",test.status==="PENDING"?"PENDING":"","","",""]);}for(const r of tr){const st2=isVoided?"VOIDED":checkR(r.paramName,r.value,r)==="pass"?"PASS":checkR(r.paramName,r.value,r)==="fail"?"FAIL":"N/A";rows.push([c.cocNumber,c.cocDate,c.projectName,s.sampleId,s.samplingPoint,fmtTimeR(s.sampledTime),test.testType,test.status,r.paramName,isVoided?`[VOIDED] ${r.value}`:r.value,r.unit,getGL(r.paramName,r),st2,r.originalValue||"",r.amendedAt?`Amended by ${users.find(u=>u.id===r.amendedBy)?.firstName||"?"} at ${r.amendedAt}`:"",r.amendmentReason||""])}}}}
    return{headers,rows};
  };

  // Build export — By Method view (horizontal: Sample vs Params)
  const buildMethodSheets=()=>{
    const sheets:{name:string;headers:string[];rows:string[][]}[]=[];
    for(const c of filteredCocs){
      const cs=samples.filter(s=>s.cocId===c.id);
      const ct=tests.filter(x=>cs.some(s=>s.id===x.sampleId)&&x.status!=="VOIDED");
      const methodNames=[...new Set(ct.map(x=>x.testType))];
      for(const methodName of methodNames){
        const methodTests=ct.filter(x=>x.testType===methodName);
        const allParamNames:string[]=[];
        const paramUnits:Record<string,string>={};
        methodTests.forEach(test=>{results.filter(r=>r.testId===test.id).forEach(r=>{if(!allParamNames.includes(r.paramName)){allParamNames.push(r.paramName);paramUnits[r.paramName]=r.unit}})});
        if(allParamNames.length===0)continue;
        const headers=["Sample ID",...allParamNames.map(p=>paramUnits[p]?`${p} (${paramUnits[p]})`:p)];
        const rows:string[][]=[];
        methodTests.forEach(test=>{
          const s=samples.find(x=>x.id===test.sampleId);
          const tr=results.filter(r=>r.testId===test.id);
          const row=[s?.sampleId||"?"];
          allParamNames.forEach(p=>{const r=tr.find(x=>x.paramName===p);row.push(r?r.value+(r.originalValue?" *":""):"—")});
          rows.push(row);
        });
        sheets.push({name:`${c.cocNumber} ${methodName}`.slice(0,31),headers,rows});
      }
    }
    return sheets;
  };

  const buildRows=()=>viewMode==="method"?{headers:buildMethodSheets()[0]?.headers||[],rows:buildMethodSheets().flatMap(s=>s.rows)}:buildSampleRows();
  const fname=(ext:string)=>sel==="all"?`LIMS_Report_All_${now().slice(0,10)}.${ext}`:`LIMS_Report_${filteredCocs[0]?.cocNumber||"export"}.${ext}`;

  // CSV export
  const doCSV=()=>{
    if(viewMode==="method"){
      const sheets=buildMethodSheets();
      const allLines:string[]=[];
      const esc=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
      sheets.forEach(s=>{allLines.push("");allLines.push(esc(s.name));allLines.push(s.headers.map(esc).join(","));s.rows.forEach(r=>allLines.push(r.map(esc).join(",")))});
      const blob=new Blob([allLines.join("\n")],{type:"text/csv"});const u=URL.createObjectURL(blob);const a=document.createElement("a");a.href=u;a.download=fname("csv");a.click();URL.revokeObjectURL(u);
    } else {
      const{headers,rows}=buildSampleRows();const esc=(v:string)=>'"'+v.replace(/"/g,'""')+'"';const lines=[headers.map(esc).join(","),...rows.map(r=>r.map(esc).join(","))];const blob=new Blob([lines.join("\n")],{type:"text/csv"});const u=URL.createObjectURL(blob);const a=document.createElement("a");a.href=u;a.download=fname("csv");a.click();URL.revokeObjectURL(u);
    }
  };

  // Excel export
  const doXLSX=async()=>{
    const XLSX=await import("xlsx");
    const wb=XLSX.utils.book_new();
    if(viewMode==="method"){
      // For each COC, create a Cover sheet + Method sheets
      filteredCocs.forEach(c=>{
        const cs=samples.filter(s=>s.cocId===c.id);
        const ct=tests.filter(x=>cs.some(s=>s.id===x.sampleId)&&x.status!=="VOIDED");
        const creator=users.find(u=>u.id===c.createdBy);
        const methodNames=[...new Set(ct.map(x=>x.testType))];

        // === Sheet 1: COC Cover ===
        const coverData:string[][]=[];
        coverData.push(["Chain of Custody Record"]);
        coverData.push([]);
        coverData.push(["Project:",c.projectName,"","COC #:",c.cocNumber]);
        coverData.push(["Report To:",c.reportToName,"","Email:",c.reportToEmail||""]);
        coverData.push(["Date:",c.cocDate,"","Status:",c.cocStatus]);
        coverData.push(["Created By:",creator?`${creator.firstName} ${creator.lastName}`:"","","Created:",c.createdAt.slice(0,10)]);
        if(c.specialInstructions)coverData.push(["Special Instructions:",c.specialInstructions]);
        coverData.push([]);
        // Sample table header
        const methodCols=methodNames;
        coverData.push(["#","Sample ID","Date","Time","Sampling Point","Matrix",...methodCols]);
        // Sample rows
        cs.forEach((s,si)=>{
          const sTests=ct.filter(x=>x.sampleId===s.id);
          const datePart=s.sampledTime?s.sampledTime.split(" ")[0]||s.sampledTime:"";
          const timePart=s.sampledTime?s.sampledTime.split(" ")[1]||"":"";
          const methodMarks=methodCols.map(m=>sTests.some(x=>x.testType===m)?"x":"");
          coverData.push([String(si+1),s.sampleId,datePart,timePart,s.samplingPoint||"",s.matrix,...methodMarks]);
        });
        coverData.push([]);
        coverData.push(["Total # of Samples:",String(cs.length)]);

        const coverWs=XLSX.utils.aoa_to_sheet(coverData);
        coverWs["!cols"]=[{wch:6},{wch:16},{wch:14},{wch:10},{wch:18},{wch:10},...methodCols.map(()=>({wch:12}))];
        // Limit sheet name to 31 chars
        const coverName=filteredCocs.length>1?`COC (${c.cocNumber.replace("COC-","")})`.slice(0,31):"COC";
        XLSX.utils.book_append_sheet(wb,coverWs,coverName);

        // === Sheet 2+: Method data ===
        methodNames.forEach(methodName=>{
          const methodTests=ct.filter(x=>x.testType===methodName);
          const allParamNames:string[]=[];
          const paramUnits2:Record<string,string>={};
          methodTests.forEach(test=>{results.filter(r=>r.testId===test.id).forEach(r=>{if(!allParamNames.includes(r.paramName)){allParamNames.push(r.paramName);paramUnits2[r.paramName]=r.unit}})});
          if(allParamNames.length===0)return;
          const headers=["Sample ID",...allParamNames.map(p=>paramUnits2[p]?`${p} (${paramUnits2[p]})`:p)];
          const rows:string[][]=[];
          methodTests.forEach(test=>{
            const s=samples.find(x=>x.id===test.sampleId);
            const tr=results.filter(r=>r.testId===test.id);
            const row=[s?.sampleId||"?"];
            allParamNames.forEach(p=>{const r=tr.find(x=>x.paramName===p);row.push(r?r.value+(r.originalValue?" *":""):"—")});
            rows.push(row);
          });
          const ws=XLSX.utils.aoa_to_sheet([headers,...rows]);
          const colW=headers.map((_,i)=>Math.max(headers[i].length,...rows.map(r=>(r[i]||"").length))+2);
          ws["!cols"]=colW.map(w=>({wch:Math.min(w,20)}));
          const sheetName=filteredCocs.length>1?`${methodName} (${c.cocNumber.replace("COC-","")})`.slice(0,31):methodName.slice(0,31);
          XLSX.utils.book_append_sheet(wb,ws,sheetName);
        });
      });
    } else {
      const{headers,rows}=buildSampleRows();
      const ws=XLSX.utils.aoa_to_sheet([headers,...rows]);
      const colW=headers.map((_,i)=>Math.max(headers[i].length,...rows.map(r=>(r[i]||"").length))+2);
      ws["!cols"]=colW.map(w=>({wch:Math.min(w,40)}));
      XLSX.utils.book_append_sheet(wb,ws,"Report");
    }
    XLSX.writeFile(wb,fname("xlsx"));
  };

  // PDF export
  const doPDF=async()=>{
    const{default:jsPDF}=await import("jspdf");
    const autoTable=(await import("jspdf-autotable")).default;
    const doc=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"});

    filteredCocs.forEach((c,ci)=>{
      if(ci>0)doc.addPage();
      const cs=samples.filter(s=>s.cocId===c.id);
      const ct=tests.filter(x=>cs.some(s=>s.id===x.sampleId)&&x.status!=="VOIDED");
      const methodNames=[...new Set(ct.map(x=>x.testType))];

      // Header
      let y=15;
      doc.setFontSize(12);doc.text(`${c.cocNumber} — ${c.projectName}`,14,y);y+=7;
      doc.setFontSize(9);doc.text("Please see the data below for the requested analysis:",14,y);y+=8;

      // Each method as a separate table
      methodNames.forEach(methodName=>{
        const methodTests=ct.filter(x=>x.testType===methodName);
        const allParamNames:string[]=[];
        const paramUnits3:Record<string,string>={};
        methodTests.forEach(test=>{results.filter(r=>r.testId===test.id).forEach(r=>{if(!allParamNames.includes(r.paramName)){allParamNames.push(r.paramName);paramUnits3[r.paramName]=r.unit}})});

        // Method title
        doc.setFontSize(10);doc.setFont("helvetica","bold");doc.text(methodName,14,y);doc.setFont("helvetica","normal");y+=5;

        if(allParamNames.length===0){
          // No results yet — show empty table with sample names
          const headers=["Sample ID","(awaiting results)"];
          const body=cs.map(s=>[s.sampleId,""]);
          autoTable(doc,{head:[headers],body,startY:y,styles:{fontSize:7,cellPadding:2},headStyles:{fillColor:[5,150,105],fontSize:7,fontStyle:"bold"},alternateRowStyles:{fillColor:[248,249,250]},margin:{left:14,right:14}});
          y=(doc as any).lastAutoTable.finalY+6;
        } else {
          // Chunk params (max 18 per table for landscape A4)
          const PDF_CHUNK=18;
          const chunks:string[][]=[];
          for(let i=0;i<allParamNames.length;i+=PDF_CHUNK)chunks.push(allParamNames.slice(i,i+PDF_CHUNK));

          chunks.forEach((chunk,chunkIdx)=>{
            const headers=["Sample ID",...chunk.map(p=>paramUnits3[p]?`${p} (${paramUnits3[p]})`:p)];
            const body=methodTests.map(test=>{
              const s=samples.find(x=>x.id===test.sampleId);
              const tr=results.filter(r=>r.testId===test.id);
              const row=[s?.sampleId||"?"];
              chunk.forEach(p=>{const r=tr.find(x=>x.paramName===p);row.push(r?r.value+(r.originalValue?" *":""):"")});
              return row;
            });

            autoTable(doc,{head:[headers],body,startY:y,styles:{fontSize:6.5,cellPadding:1.5},headStyles:{fillColor:[5,150,105],fontSize:6.5,fontStyle:"bold"},alternateRowStyles:{fillColor:[248,249,250]},margin:{left:14,right:14},columnStyles:{0:{fontStyle:"bold"}}});
            y=(doc as any).lastAutoTable.finalY+4;

            // New page if running out of space
            if(y>180&&chunkIdx<chunks.length-1){doc.addPage();y=15}
          });
          y+=2;
        }

        // New page if next method won't fit
        if(y>170){doc.addPage();y=15}
      });

      // Footer
      doc.setFontSize(7);doc.setTextColor(150);
      doc.text(`Generated: ${now()} | LIMS v3.1`,14,doc.internal.pageSize.height-8);
      doc.setTextColor(0);
    });

    doc.save(fname("pdf"));
  };

  return(<div className="space-y-4">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div><h2 className="text-xl font-semibold">Reports</h2><p className={`text-sm ${t.sub}`}>View all or filter by COC / date. Amended values shown below originals.</p></div>
      <div className="flex items-center gap-1.5">
        <Button size="sm" variant="outline" className="text-xs h-8" onClick={doCSV}>CSV</Button>
        <Button size="sm" variant="outline" className="text-xs h-8" onClick={doXLSX}>Excel</Button>
        <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={doPDF}>PDF</Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Select value={sel} onValueChange={sSel}><SelectTrigger className={`w-56 text-xs h-8 ${t.sel}`}><SelectValue placeholder="Select COC"/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="all" className="text-xs">All COCs</SelectItem>{cocs.map(c=><SelectItem key={c.id} value={c.id} className="text-xs">{c.cocNumber} - {c.projectName}</SelectItem>)}</SelectContent></Select>
      <Input className={`text-sm h-9 w-36 ${t.inp}`} type="date" placeholder="From" value={dateFrom} onChange={e=>setDateFrom(e.target.value)}/>
      <Input className={`text-sm h-9 w-36 ${t.inp}`} type="date" placeholder="To" value={dateTo} onChange={e=>setDateTo(e.target.value)}/>
      {(dateFrom||dateTo)&&<Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>{setDateFrom("");setDateTo("")}}>Clear dates</Button>}
    </div>
    <div className="flex items-center justify-between">
      <div className={`text-xs ${t.sub}`}>{filteredCocs.length} COC(s) displayed</div>
      <div className="flex items-center gap-1">
        <span className={`text-xs ${t.mut}`}>View:</span>
        <button onClick={()=>setViewMode("sample")} className={`text-xs px-2.5 py-1 rounded transition ${viewMode==="sample"?(dark?"bg-teal-900/60 text-teal-300":"bg-teal-100 text-teal-700"):(dark?"text-gray-500 hover:bg-[#1e2836]":"text-gray-400 hover:bg-gray-100")}`}>By Sample</button>
        <button onClick={()=>setViewMode("method")} className={`text-xs px-2.5 py-1 rounded transition ${viewMode==="method"?(dark?"bg-teal-900/60 text-teal-300":"bg-teal-100 text-teal-700"):(dark?"text-gray-500 hover:bg-[#1e2836]":"text-gray-400 hover:bg-gray-100")}`}>By Method</button>
      </div>
    </div>

    {/* ===== Sample View (default) ===== */}
    {viewMode==="sample"&&<>{filteredCocs.map(c=>{const cs=samples.filter(s=>s.cocId===c.id);const ct=tests.filter(x=>cs.some(s=>s.id===x.sampleId));const activeCt=ct.filter(x=>x.status!=="VOIDED");const voidedCt=ct.filter(x=>x.status==="VOIDED").length;const cr2=results.filter(r=>activeCt.some(x=>x.id===r.testId));const fl2=cr2.filter(r=>checkR(r.paramName,r.value,r)==="fail").length;const am=cr2.filter(r=>r.originalValue).length;const allDone=activeCt.length>0&&activeCt.every(x=>x.status==="COMPLETED");const creator=users.find(u=>u.id===c.createdBy);return(
      <Card key={c.id} className={t.c}>
        <CardHeader className="pb-3">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
            <div><span className={t.mut}>COC</span><div className={`font-mono font-semibold ${t.mn}`}>{c.cocNumber}</div></div>
            <div><span className={t.mut}>Project</span><div className="font-medium">{c.projectName}</div></div>
            <div><span className={t.mut}>Date</span><div>{c.cocDate}</div></div>
            <div><span className={t.mut}>Report to</span><div>{c.reportToName}</div></div>
            <div><span className={t.mut}>By</span><div>{creator?.firstName} {creator?.lastName}</div></div>
          </div>
          <div className="flex flex-wrap gap-2 mt-3 text-xs">
            <span className={`px-2 py-0.5 rounded ${allDone?(dark?"bg-emerald-950/40 text-emerald-400":"bg-emerald-50 text-emerald-700"):(dark?"bg-amber-950/40 text-amber-400":"bg-amber-50 text-amber-700")}`}>{activeCt.filter(x=>x.status==="COMPLETED").length}/{activeCt.length} tests</span>
            {fl2>0&&<span className={`px-2 py-0.5 rounded ${dark?"bg-red-950/40 text-red-400":"bg-red-50 text-red-700"}`}>{fl2} exceedance{fl2>1?"s":""}</span>}
            {am>0&&<span className={`px-2 py-0.5 rounded ${dark?"bg-amber-950/40 text-amber-400":"bg-amber-50 text-amber-700"}`}>{am} amended</span>}
            {voidedCt>0&&<span className={`px-2 py-0.5 rounded ${dark?"bg-red-950/20 text-red-400/60":"bg-red-50/50 text-red-400"}`}>{voidedCt} voided</span>}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {cs.map(s=>{const sTests=ct.filter(x=>x.sampleId===s.id);return(
            <div key={s.id} className={`border-t pt-4 ${dark?"border-[#212936]":"border-[#ebeef3]"}`}>
              <div className="mb-1"><span className="text-base font-semibold">Sample: </span><span className={`text-base font-mono font-semibold ${t.mn}`}>{s.sampleId}</span></div>
              <div className={`text-sm ${t.sub}`}>{s.samplingPoint} | {s.matrix} | Sampled: {fmtTimeR(s.sampledTime)}{s.initialAmount&&(()=>{const used=sTests.reduce((sum,x)=>sum+(x.amountUsed||0),0);const rem=s.initialAmount-used;return` | Remaining: ${rem}/${s.initialAmount} ${s.amountUnit||"mL"}`})()}</div>
              <div className={`border-t mt-3 ${dark?"border-[#212936]":"border-[#ebeef3]"}`}/>
              <div className="pt-3">{sTests.map((test,idx)=>
                <div key={test.id}>{idx>0&&<div className={`border-t my-3 ${dark?"border-[#212936]/60":"border-[#ebeef3]"}`}/>}<ReportTestBlock test={test} results={results} sampleId={s.sampleId} t={t} users={users}/></div>
              )}</div>
            </div>
          )})}
        </CardContent>
      </Card>
    )})}
    </>}

    {/* ===== Method View — horizontal params, samples as rows ===== */}
    {viewMode==="method"&&<>{filteredCocs.map(c=>{
      const cs=samples.filter(s=>s.cocId===c.id);
      const ct=tests.filter(x=>cs.some(s=>s.id===x.sampleId)&&x.status!=="VOIDED");
      const creator=users.find(u=>u.id===c.createdBy);
      const methodNames=[...new Set(ct.map(x=>x.testType))];
      if(methodNames.length===0)return null;
      return(
        <Card key={c.id} className={t.c}>
          <CardHeader className="pb-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div><span className={t.mut}>COC</span><div className={`font-mono font-semibold ${t.mn}`}>{c.cocNumber}</div></div>
              <div><span className={t.mut}>Project</span><div className="font-medium">{c.projectName}</div></div>
              <div><span className={t.mut}>Date</span><div>{c.cocDate}</div></div>
              <div><span className={t.mut}>By</span><div>{creator?.firstName} {creator?.lastName}</div></div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {methodNames.map((methodName,mi)=>{
              const methodTests=ct.filter(x=>x.testType===methodName);
              const allCompleted=methodTests.every(x=>x.status==="COMPLETED");
              // Collect all unique param names across all samples for this method
              const allParamNames:string[]=[];
              methodTests.forEach(test=>{
                const tr=results.filter(r=>r.testId===test.id);
                tr.forEach(r=>{if(!allParamNames.includes(r.paramName))allParamNames.push(r.paramName)});
              });
              return(
                <div key={methodName} className={mi>0?`border-t pt-4 ${dark?"border-[#212936]":"border-[#ebeef3]"}`:""}>
                  <div className="mb-3">
                    <span className={`text-base font-semibold inline-block px-2 py-0.5 rounded ${allCompleted?(dark?"text-emerald-300 bg-emerald-950/40":"text-emerald-700 bg-emerald-50"):(dark?"text-amber-300 bg-amber-950/40":"text-amber-700 bg-amber-50")}`}>{methodName}</span>
                    <span className={`text-xs ml-2 ${t.mut}`}>{methodTests.length} sample{methodTests.length>1?"s":""} · {allParamNames.length} params</span>
                    {methodTests.some(test=>results.filter(r=>r.testId===test.id).some(r=>r.originalValue))&&<span className={`text-xs ml-2 ${t.at}`}>* = amended value</span>}
                  </div>
                  {allParamNames.length>0?<div className="overflow-x-auto">
                    <table className="text-sm border-collapse w-max min-w-full">
                      <thead>
                        <tr>
                          <th className={`sticky left-0 z-10 px-3 py-2 text-left text-xs font-medium ${t.th} ${dark?"bg-[#141a24]":"bg-[#fcfcfd]"} border-b ${dark?"border-[#212936]":"border-[#ebeef3]"}`}>Sample</th>
                          {allParamNames.map(p=>{
                            const hasExc=methodTests.some(test=>results.filter(r=>r.testId===test.id&&r.paramName===p).some(r=>checkR(r.paramName,r.value,r)==="fail"));
                            return<th key={p} className={`px-2 py-2 text-center text-xs font-medium whitespace-nowrap border-b ${dark?"border-[#212936]":"border-[#ebeef3]"} ${hasExc?"text-red-500":t.th}`}>{p}</th>
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {methodTests.map(test=>{
                          const s=samples.find(x=>x.id===test.sampleId);
                          const tr=results.filter(r=>r.testId===test.id);
                          return<tr key={test.id} className={`border-b ${dark?"border-[#212936]/50":"border-[#ebeef3]/80"} ${dark?"hover:bg-[#1a2230]":"hover:bg-[#f0f2f5]"}`}>
                            <td className={`sticky left-0 z-10 px-3 py-1.5 font-mono font-medium whitespace-nowrap ${t.mn} ${dark?"bg-[#141a24]":"bg-[#fcfcfd]"}`}>{s?.sampleId||"?"}{s?.initialAmount&&(()=>{const used=tests.filter(x=>x.sampleId===s.id&&x.status!=="VOIDED").reduce((sum,x)=>sum+(x.amountUsed||0),0);return<span className={`ml-2 text-xs font-normal ${t.mut}`}>{s.initialAmount-used}/{s.initialAmount}{s.amountUnit||"mL"}</span>})()}</td>
                            {allParamNames.map(p=>{
                              const r=tr.find(x=>x.paramName===p);
                              if(!r)return<td key={p} className={`px-2 py-1.5 text-center font-mono ${t.mut}`}>—</td>;
                              const st=checkR(r.paramName,r.value,r);
                              return<td key={p} className={`px-2 py-1.5 text-center font-mono whitespace-nowrap ${st==="fail"?`font-bold ${t.fl}`:""}`} title={r.originalValue?`Original: ${r.originalValue}`:undefined}>
                                {r.value}
                                {r.originalValue&&<span className={`ml-0.5 text-xs ${t.at}`}>*</span>}
                              </td>
                            })}
                          </tr>
                        })}
                      </tbody>
                    </table>
                  </div>:<div className={`text-sm py-2 ${t.mut}`}>Awaiting results</div>}
                </div>
              );
            })}
          </CardContent>
        </Card>
      );
    })}</>}

    {filteredCocs.length===0&&<div className={`text-center py-12 ${t.mut}`}><div className="text-3xl mb-3">📄</div><div className="text-sm font-medium mb-1">No reports to show</div><div className="text-xs">{cocs.length===0?"Create a COC and enter test results to generate reports.":"Adjust the COC filter or date range above to find records."}</div></div>}
  </div>);
}

/* ================================================================
   USERS
   ================================================================ */
function UserPg({users,me,onRole,onEditUser,onDeactivate,onInvite,onSendPasswordReset,onResetSystem}:{users:User[];me:User;onRole:(uid:string,or:string,nr:string)=>void;onEditUser:(uid:string,upd:Partial<User>)=>void;onDeactivate:(uid:string)=>void;onInvite:(email:string,password:string,first:string,last:string,role:string)=>Promise<boolean>;onSendPasswordReset:(email:string)=>Promise<void>;onResetSystem:()=>void}){
  const{dark}=useCtx();const t=cx(dark);
  const[editU,setEditU]=useState<User|null>(null);
  const[ef,setEf]=useState({fn:"",ln:"",e:""});
  const del=useConfirmDelete();
  // Phase 2.3.g — PENDING accounts live in the Pending Reviews tab, not
  // here. UserPg shows ACTIVE (manageable) and SUSPENDED (read-only) only.
  const activeUsers=users.filter(u=>(u.accountStatus!=="PENDING"&&u.accountStatus!=="SUSPENDED")&&(me.role==="SUPER_ADMIN"||u.role!=="SUPER_ADMIN"));
  const deactivatedUsers=users.filter(u=>u.accountStatus==="SUSPENDED");
  const[showDeactivated,setShowDeactivated]=useState(false);

  // Phase 2.3.c2 — invite form state. `invDone` switches the dialog from
  // the form view to a "share these credentials" confirmation panel; admin
  // closes that to return to the user list. Resetting on close keeps the
  // next invite clean.
  const[inviteOpen,setInviteOpen]=useState(false);
  const[inv,setInv]=useState({email:"",first:"",last:"",role:"STAFF",password:""});
  const[invBusy,setInvBusy]=useState(false);
  const[invDone,setInvDone]=useState<{email:string;password:string;name:string}|null>(null);
  // Avoid 0/O/l/1/I — easy-to-confuse glyphs in shared credentials.
  const genPassword=()=>{
    const chars="abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const buf=new Uint8Array(12);
    crypto.getRandomValues(buf);
    let s="";for(let i=0;i<buf.length;i++)s+=chars[buf[i]%chars.length];
    setInv(p=>({...p,password:s}));
  };
  const copyText=(v:string)=>{navigator.clipboard.writeText(v).catch(()=>{})};
  const closeInvite=()=>{
    if(invBusy)return;
    setInviteOpen(false);setInvDone(null);
    setInv({email:"",first:"",last:"",role:"STAFF",password:""});
  };
  const submitInvite=async()=>{
    setInvBusy(true);
    const ok=await onInvite(inv.email.trim(),inv.password,inv.first.trim(),inv.last.trim(),inv.role);
    setInvBusy(false);
    if(ok){setInvDone({email:inv.email.trim(),password:inv.password,name:`${inv.first.trim()} ${inv.last.trim()}`.trim()});}
  };
  const emailValid=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inv.email.trim());
  const formReady=emailValid&&inv.first.trim()&&inv.last.trim()&&inv.password.length>=6&&!invBusy;

  return(<div className="space-y-6"><div className="flex items-center justify-between flex-wrap gap-3"><div><h2 className="text-xl font-semibold">Users</h2><p className={`text-sm ${t.sub}`}>Manage accounts</p></div>
    <div className="flex gap-2">
    <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={()=>setInviteOpen(true)}>+ Invite</Button>
    {/* Phase 2.3.c2 — admin direct-create flow. signUp goes through the
        throwaway inviteSupabase client (admin session untouched) and
        triggers public.users via on_auth_user_created. Role promotion (if
        not STAFF) is a follow-up updateUser through the main authenticated
        client. The trigger never reads role from metadata, so the anon-key
        signUp path cannot mint elevated accounts. */}
    <Dialog open={inviteOpen} onOpenChange={o=>{if(!o)closeInvite();else setInviteOpen(true)}}>
      <DialogContent className={`max-w-md ${t.dlg}`}>
        {!invDone?<>
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Invite a user</DialogTitle>
            <DialogDescription className="text-sm text-gray-500">Creates the account immediately. Share the credentials with the user — they can sign in right away.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>First Name *</Label><Input className={`text-sm h-9 ${t.inp}`} value={inv.first} onChange={e=>setInv(p=>({...p,first:e.target.value}))} disabled={invBusy}/></div>
              <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Last Name *</Label><Input className={`text-sm h-9 ${t.inp}`} value={inv.last} onChange={e=>setInv(p=>({...p,last:e.target.value}))} disabled={invBusy}/></div>
            </div>
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Email *</Label><Input className={`text-sm h-9 ${t.inp}`} type="email" placeholder="user@lims.com" value={inv.email} onChange={e=>setInv(p=>({...p,email:e.target.value}))} disabled={invBusy}/>{inv.email&&!emailValid&&<div className="text-xs text-red-500">Invalid email format</div>}</div>
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Role *</Label>
              <Select value={inv.role} onValueChange={v=>setInv(p=>({...p,role:v}))} disabled={invBusy}>
                <SelectTrigger className={`text-sm h-9 ${t.sel}`}><SelectValue/></SelectTrigger>
                <SelectContent className={t.sc}>
                  <SelectItem value="STAFF" className="text-xs">STAFF</SelectItem>
                  <SelectItem value="ADMIN" className="text-xs">ADMIN</SelectItem>
                  {me.role==="SUPER_ADMIN"&&<SelectItem value="SUPER_ADMIN" className="text-xs">SUPER_ADMIN</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Temporary Password * <span className={`${t.mut} font-normal`}>(min 6 chars)</span></Label>
              <div className="flex gap-2">
                <Input className={`text-sm h-9 flex-1 font-mono ${t.inp}`} value={inv.password} onChange={e=>setInv(p=>({...p,password:e.target.value}))} disabled={invBusy}/>
                <Button variant="outline" size="sm" className="text-xs h-9" onClick={genPassword} disabled={invBusy}>Generate</Button>
              </div>
              {inv.password&&inv.password.length<6&&<div className="text-xs text-red-500">Password must be at least 6 characters</div>}
            </div>
            <div className={`text-xs p-2 rounded border ${t.wrn}`}>You'll see the password again after the account is created so you can share it.</div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" className="text-xs h-8" onClick={closeInvite} disabled={invBusy}>Cancel</Button>
            <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={submitInvite} disabled={!formReady}>{invBusy?"Creating…":"Create Account"}</Button>
          </DialogFooter>
        </>:<>
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">✓ Account created</DialogTitle>
            <DialogDescription className="text-sm text-gray-500">Send these credentials to {invDone.name||"the new user"}. They can sign in immediately.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className={`p-3 rounded border ${dark?"bg-[#0e1219] border-[#1e2433]":"bg-gray-50 border-gray-200"} space-y-2`}>
              <div className="flex items-center gap-2"><span className={`text-xs ${t.mut} w-20`}>Email</span><span className="text-sm font-mono flex-1 truncate">{invDone.email}</span><Button variant="outline" size="sm" className="text-xs h-7" onClick={()=>copyText(invDone.email)}>Copy</Button></div>
              <div className="flex items-center gap-2"><span className={`text-xs ${t.mut} w-20`}>Password</span><span className="text-sm font-mono flex-1 truncate">{invDone.password}</span><Button variant="outline" size="sm" className="text-xs h-7" onClick={()=>copyText(invDone.password)}>Copy</Button></div>
            </div>
            <div className={`text-xs p-2 rounded border ${t.wrn}`}>To change this password later, click the "Reset" button on the user's row below — sends a reset email to their inbox.</div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" className="text-xs h-8" onClick={()=>{setInvDone(null);setInv({email:"",first:"",last:"",role:"STAFF",password:""})}}>Invite another</Button>
            <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={closeInvite}>Done</Button>
          </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
    {me.role==="SUPER_ADMIN"&&<Button size="sm" variant="outline" className="text-xs h-8 text-red-500 border-red-300 hover:bg-red-50" onClick={()=>del.requestDelete("Reset System","Remove ALL data and users (except your account). This cannot be undone.",onResetSystem)}>Reset System</Button>}
    </div></div>

    {/* Edit User Dialog */}
    <Dialog open={!!editU} onOpenChange={o=>!o&&setEditU(null)}>
      <DialogContent className={`max-w-sm ${t.dlg}`}><DialogHeader><DialogTitle className="text-base font-semibold">Edit User</DialogTitle><DialogDescription className="text-sm text-gray-500">Edit profile fields here. Password changes are handled separately — see the note below.</DialogDescription></DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label className={`text-xs ${t.sub}`}>First Name</Label><Input className={`text-sm h-9 ${t.inp}`} value={ef.fn} onChange={e=>setEf(p=>({...p,fn:e.target.value}))}/></div><div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Last Name</Label><Input className={`text-sm h-9 ${t.inp}`} value={ef.ln} onChange={e=>setEf(p=>({...p,ln:e.target.value}))}/></div></div>
          <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Email</Label><Input className={`text-sm h-9 ${t.inp}`} value={ef.e} onChange={e=>setEf(p=>({...p,e:e.target.value}))}/></div>
          <div className={`text-xs ${t.mut} leading-relaxed border-t pt-2 ${dark?"border-[#2a3346]":"border-gray-200"}`}>To change this user's password, click the "Reset" button on their row in the user list — they'll get a reset email with a link to set a new password.</div>
        </div>
        <DialogFooter><Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={()=>{if(editU){onEditUser(editU.id,{firstName:ef.fn,lastName:ef.ln,email:ef.e});setEditU(null)}}}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <Card className={t.c}><CardContent className="pt-4"><Table><TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}><TableHead className={`text-sm ${t.th}`}>Name</TableHead><TableHead className={`text-sm ${t.th}`}>Email</TableHead><TableHead className={`text-sm ${t.th}`}>Role</TableHead><TableHead className={`text-sm ${t.th}`}>Change</TableHead>{me.role==="SUPER_ADMIN"&&<TableHead className={`text-sm ${t.th}`}></TableHead>}</TableRow></TableHeader>
      <TableBody>{activeUsers.map(u=>{const canEdit=u.id!==me.id&&(me.role==="SUPER_ADMIN"||(me.role==="ADMIN"&&u.role!=="SUPER_ADMIN"));return<TableRow key={u.id} className={t.tr}>
        <TableCell className="text-sm">{u.firstName} {u.lastName}</TableCell>
        <TableCell className="text-sm font-mono">{u.email}</TableCell>
        <TableCell><Badge variant="outline" className={`text-xs ${u.role==="SUPER_ADMIN"?t.bsa:u.role==="ADMIN"?t.bad:t.bst}`}>{u.role}</Badge></TableCell>
        <TableCell>{canEdit?<Select value={u.role} onValueChange={v=>onRole(u.id,u.role,v)}><SelectTrigger className={`text-sm h-8 w-36 ${t.sel}`}><SelectValue/></SelectTrigger><SelectContent className={t.sc}><SelectItem value="STAFF" className="text-xs">STAFF</SelectItem><SelectItem value="ADMIN" className="text-xs">ADMIN</SelectItem>{me.role==="SUPER_ADMIN"&&<SelectItem value="SUPER_ADMIN" className="text-xs">SUPER_ADMIN</SelectItem>}</SelectContent></Select>:u.id===me.id?<span className={`text-xs ${t.mut}`}>You</span>:<span className={`text-xs ${t.mut}`}>No permission</span>}</TableCell>
        <TableCell>{me.role==="SUPER_ADMIN"&&<div className="flex gap-1">
          <button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-[#2a3346] hover:bg-[#1e2836] text-blue-400":"border-gray-200 hover:bg-gray-50 text-blue-600"}`} onClick={()=>{setEditU(u);setEf({fn:u.firstName,ln:u.lastName,e:u.email})}}>Edit</button>
          <button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-amber-900 hover:bg-amber-950/40 text-amber-400":"border-amber-200 hover:bg-amber-50 text-amber-600"}`} onClick={()=>onSendPasswordReset(u.email)} title="Send password reset email">Reset</button>
          {u.id!==me.id&&<button className={`text-xs px-2 py-1 rounded border transition ${dark?"border-red-900 hover:bg-red-950/40 text-red-400":"border-red-200 hover:bg-red-50 text-red-500"}`} onClick={()=>del.requestDelete("Deactivate User",`Deactivate ${u.firstName} ${u.lastName}? They will no longer be able to log in. All their data and audit records are preserved.`,()=>onDeactivate(u.id))}>Deactivate</button>}
        </div>}</TableCell>
      </TableRow>})}</TableBody></Table></CardContent></Card>

    {deactivatedUsers.length>0&&<div>
      <button className={`text-xs ${t.lnk} mb-2`} onClick={()=>setShowDeactivated(p=>!p)}>{showDeactivated?"Hide":"Show"} {deactivatedUsers.length} deactivated account(s)</button>
      {showDeactivated&&<Card className={`${t.c} opacity-60`}><CardContent className="pt-4"><Table><TableHeader><TableRow className={`${t.tr} hover:bg-transparent`}><TableHead className={`text-sm ${t.th}`}>Name</TableHead><TableHead className={`text-sm ${t.th}`}>Email</TableHead><TableHead className={`text-sm ${t.th}`}>Role</TableHead><TableHead className={`text-sm ${t.th}`}>Status</TableHead></TableRow></TableHeader>
        <TableBody>{deactivatedUsers.map(u=><TableRow key={u.id} className={`${t.tr} opacity-60`}><TableCell className="text-sm line-through">{u.firstName} {u.lastName}</TableCell><TableCell className="text-sm font-mono line-through">{u.email}</TableCell><TableCell><Badge variant="outline" className="text-xs border-gray-400 text-gray-400">{u.role}</Badge></TableCell><TableCell><span className="text-xs text-red-400">Deactivated</span></TableCell></TableRow>)}</TableBody></Table></CardContent></Card>}
    </div>}

    <ConfirmDeleteDialog state={del.state} close={del.close} setInput={del.setInput} confirm={del.confirm} dark={dark}/>
  </div>);
}

/* ================================================================
   PENDING REVIEWS — Phase 2.3.g (account approvals)
   Shared "review queue" tab. Step 1: accounts awaiting approval.
   Phase 3.3 adds a conflict-resolution section to the same page.
   Tab is ADMIN+; approve/reject is SUPER_ADMIN-only.
   ================================================================ */
function ReviewPg({users,me,conflicts,onApprove,onReject,onRefresh,onResolveConflict}:{users:User[];me:User;conflicts:Conflict[];onApprove:(uid:string)=>void;onReject:(uid:string)=>void;onRefresh:()=>void;onResolveConflict:(id:string,resolution:"KEEP_MINE"|"KEEP_SERVER"|"NEW_VALUE",newValue?:string,reason?:string)=>void}){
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

/* ================================================================
   AUDIT
   ================================================================ */
function AuditPg({logs,users,me}:{logs:AuditLog[];users:User[];me:User}){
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

/* ================================================================
   NOTIFICATION PANEL (dropdown from bell)
   ================================================================ */
function relTime(ts:string):string{
  const d=new Date(ts.replace(" ","T"));const n=Date.now();const s=Math.floor((n-d.getTime())/1000);
  if(s<60)return"just now";if(s<3600)return Math.floor(s/60)+"m ago";if(s<86400)return Math.floor(s/3600)+"h ago";
  return Math.floor(s/86400)+"d ago";
}
const NICON:{[k:string]:{color:string;icon:string}}={
  framework:{color:"text-purple-500",icon:"\u2699"},
  announcement:{color:"text-blue-500",icon:"\u{1F4E2}"},
  exceedance:{color:"text-red-500",icon:"\u26A0"},
  completed:{color:"text-emerald-500",icon:"\u2714"},
  role:{color:"text-amber-500",icon:"\u{1F464}"},
};

function NotifPanel({notifs,users,t,dark,me,onRead,onMarkAll,onSend}:{notifs:Notification[];users:User[];t:any;dark:boolean;me:User;onRead:(id:string)=>void;onMarkAll:()=>void;onSend:()=>void}){
  return(
    <div className={`absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-lg border overflow-hidden z-[100] ${t.ndp}`} style={{maxHeight:"28rem"}}>
      <div className={`flex items-center justify-between px-3 py-2 border-b ${dark?"border-[#2a3346]":"border-gray-100"}`}>
        <span className="text-xs font-semibold">Notifications</span>
        <div className="flex items-center gap-2">
          {(me.role==="ADMIN"||me.role==="SUPER_ADMIN")&&<button onClick={onSend} className={`text-xs flex items-center gap-1 px-2 py-0.5 rounded ${dark?"hover:bg-[#1e2836] text-blue-400":"hover:bg-gray-100 text-blue-600"}`}><MegaI/> Send</button>}
          <button onClick={onMarkAll} className={`text-xs ${dark?"text-gray-500 hover:text-gray-300":"text-gray-400 hover:text-gray-600"}`}>Mark all read</button>
        </div>
      </div>
      <div className="overflow-y-auto" style={{maxHeight:"24rem"}}>
        {notifs.length===0&&<div className={`text-center py-8 text-xs ${t.mut}`}>No notifications</div>}
        {notifs.map(n=>{
          const ic=NICON[n.type]||NICON.announcement;
          const sender=users.find(u=>u.id===n.senderId);
          return(
            <button key={n.id} onClick={()=>onRead(n.id)} className={`w-full text-left px-3 py-2.5 border-b transition-colors ${dark?"border-[#1e2433]":"border-gray-50"} ${!n.isRead?t.nur:""} ${t.nit}`}>
              <div className="flex gap-2.5">
                <span className={`text-sm mt-0.5 ${ic.color}`}>{ic.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-medium truncate ${n.isRead?t.nrd:""}`}>{n.title}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!n.isRead&&<span className="w-1.5 h-1.5 rounded-full bg-blue-500"/>}
                      <span className={`text-xs ${t.mut}`}>{relTime(n.createdAt)}</span>
                    </div>
                  </div>
                  <p className={`text-xs mt-0.5 leading-relaxed ${n.isRead?t.mut:t.sub}`}>{n.message}</p>
                  {sender&&n.senderId!=="system"&&<span className={`text-xs ${t.mut}`}>from {sender.firstName} {sender.lastName}</span>}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ================================================================
   METHODS MANAGEMENT (PRD Section 3) — SUPER_ADMIN: full CRUD, ADMIN: read-only
   ================================================================ */
function MethodsPg({methods,methodParams,me,tests,onUpdate}:{methods:AnalyticalMethod[];methodParams:MethodParam[];me:User;tests:TestR[];onUpdate:(m:AnalyticalMethod[],mp:MethodParam[],diff:string)=>void}){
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

/* ================================================================
   SEND NOTIFICATION DIALOG (ADMIN / SUPER_ADMIN)
   ================================================================ */
function SendNotifDialog({dark,t,users,me,onClose,onSend}:{dark:boolean;t:any;users:User[];me:User;onClose:()=>void;onSend:(title:string,msg:string,recipientId:string|null)=>void}){
  const[title,setTitle]=useState("");
  const[msg,setMsg]=useState("");
  const[recip,setRecip]=useState("all");
  return(
    <Dialog open onOpenChange={o=>!o&&onClose()}>
      <DialogContent className={`max-w-md ${t.dlg}`}>
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">Send Notification</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">Broadcast to all users or send to a specific person</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1">
            <Label className={`text-xs ${t.sub}`}>Recipient</Label>
            <Select value={recip} onValueChange={setRecip}>
              <SelectTrigger className={`text-sm h-9 ${t.sel}`}><SelectValue/></SelectTrigger>
              <SelectContent className={t.sc}>
                <SelectItem value="all" className="text-xs">All Users</SelectItem>
                {users.filter(u=>u.id!==me.id).map(u=><SelectItem key={u.id} value={u.id} className="text-xs">{u.firstName} {u.lastName} ({u.role})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className={`text-xs ${t.sub}`}>Title</Label>
            <Input className={`text-sm h-9 ${t.inp}`} placeholder="Notification title" value={title} onChange={e=>setTitle(e.target.value)}/>
          </div>
          <div className="space-y-1">
            <Label className={`text-xs ${t.sub}`}>Message</Label>
            <Textarea className={`text-xs min-h-[60px] ${t.inp}`} placeholder="Type your message..." value={msg} onChange={e=>setMsg(e.target.value)}/>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="text-xs h-8" onClick={onClose}>Cancel</Button>
          <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white lims-btn-press text-xs h-8" onClick={()=>{if(!title.trim()||!msg.trim())return;onSend(title,msg,recip==="all"?null:recip)}}>Send</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
