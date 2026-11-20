/**
 * Water Sample Monitoring System v3.1 — a LIMS for water-quality labs
 * =====================================================
 * All TypeScript interfaces are aligned with db/01_schema.sql.
 * See src/db.ts for the migration adapter and field mapping guide.
 * Schema file: /db/01_schema.sql (in project root)
 */
import { useState, useEffect, useMemo, lazy, Suspense, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  listReviews, insertReview, completeReview,
  isFriendlyError, StaleWriteError,
} from "@/api";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { APP_LOGO } from "@/shared/logo";
import { APP_NAME, APP_SLUG, APP_VERSION } from "@/shared/brand";
import { DEMO_MODE } from "@/shared/demo";
import type { User, COC, Sample, TestR, Result, AuditLog, Notification, Conflict, ExceedanceReview, AnalyticalMethod, Param, MethodParam } from "@/shared/types";
import { cx } from "@/shared/theme";
import { Tc, useCtx, SunI, MnI, BellI, MegaI, useConfirmDelete, ConfirmDeleteDialog, type Ctx } from "@/shared/ui";
import { SEED_METHODS, SEED_METHOD_PARAMS, TEST_TYPES, SU, SC, SS, STT, SRR, SAU, SN } from "@/shared/seed";
import { checkR, gid, now, loadLS, saveLS, LS_VERSION, exceedanceSummary, exceedanceLine, activeUsersWithRole, type PersistedData } from "@/shared/helpers";
import { LoginPg } from "@/pages/LoginPg";
import { RecoveryPg } from "@/pages/RecoveryPg";
import { DashboardPg } from "@/pages/DashboardPg";
import { NotifPanel } from "@/pages/NotifPanel";
import { SendNotifDialog } from "@/pages/SendNotifDialog";
import { CocPg } from "@/pages/CocPg";
import { TestPg } from "@/pages/TestPg";
// Phase 3.5 — secondary tabs are lazy-loaded so their code (and the
// Reports tab's jspdf/xlsx export path) stays out of the initial bundle
// until the user first opens that tab. One Suspense boundary (below)
// covers them.
const AuditPg = lazy(() => import("@/pages/AuditPg").then(m => ({ default: m.AuditPg })));
const UserPg = lazy(() => import("@/pages/UserPg").then(m => ({ default: m.UserPg })));
const ReviewPg = lazy(() => import("@/pages/ReviewPg").then(m => ({ default: m.ReviewPg })));
const MethodsPg = lazy(() => import("@/pages/MethodsPg").then(m => ({ default: m.MethodsPg })));
const ReportPg = lazy(() => import("@/pages/ReportPg").then(m => ({ default: m.ReportPg })));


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
  // Phase 3.7 — exceedance reviews. Supabase-only like conflicts.
  const[reviews,setReviews]=useState<ExceedanceReview[]>([]);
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
      // Phase 3.5 — two-pass hydration. First load the tables the main UI
      // needs (users/methods/params + COC/sample/test/result) and paint;
      // then fetch the non-critical tables (audit log, notifications,
      // conflicts) so a large audit table can't delay the dashboard's
      // first render.
      const[uRes,mRes,mpRes,cRes,sRes,tRes,rRes]=await Promise.allSettled([
        listUsers(),listMethods(),listMethodParams(),
        listCocs(),listSamples(),listTests(),listResults(),
      ]);
      if(uRes.status==="fulfilled"&&uRes.value.length)setUsers(uRes.value);
      if(mRes.status==="fulfilled"&&mRes.value.length)setMethods(mRes.value);
      if(mpRes.status==="fulfilled"&&mpRes.value.length)setMethodParams(mpRes.value);
      if(cRes.status==="fulfilled")setCocs(cRes.value);
      if(sRes.status==="fulfilled")setSamples(sRes.value);
      if(tRes.status==="fulfilled")setTests(tRes.value);
      if(rRes.status==="fulfilled")setResults(rRes.value);
      // Second pass — non-critical tables.
      const[aRes,nRes,cfRes,rvRes]=await Promise.allSettled([
        listAuditLogs(),listNotifications(),listConflicts(),listReviews(),
      ]);
      if(aRes.status==="fulfilled")setAudit(aRes.value);
      if(nRes.status==="fulfilled")setNotifs(nRes.value);
      if(cfRes.status==="fulfilled")setConflicts(cfRes.value);
      if(rvRes.status==="fulfilled")setReviews(rvRes.value);
      const failed=[uRes,mRes,mpRes,cRes,sRes,tRes,rRes,aRes,nRes,cfRes,rvRes].filter(r=>r.status==="rejected") as PromiseRejectedResult[];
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
  // Phase 3.7 — exceedance review. Exceeding results open one review per
  // test and notify the reviewers (every active ADMIN + SUPER_ADMIN). A
  // reviewer completes it once the values are confirmed or corrected:
  // still exceeding → one notice to the SUPER_ADMIN(s); back in range →
  // one notice to whoever entered the data. db/12_demo_data.sql writes
  // these notifications in the same wording.
  const openExceedanceReview=async(testId:string,flagged:string)=>{
    if(!user)return;
    if(reviews.some(r=>r.testId===testId&&r.status==="OPEN"))return; // already open; the review dialog shows live values
    const rv:ExceedanceReview={id:gid(),testId,status:"OPEN",flaggedParams:flagged,openedBy:user.id,openedAt:now()};
    if(isSupabaseConfigured){
      try{await insertReview(rv);}
      catch(err){
        // 23505: another session opened one for this test a moment ago.
        if((err as {code?:string})?.code==="23505"){listReviews().then(setReviews).catch(()=>{});return;}
        console.error("[lims] opening exceedance review failed:",err);
        notify("Results saved, but the exceedance review could not be opened — refresh","err");return;
      }
    }
    setReviews(p=>[...p,rv]);
    log("INSERT","exceedance_review",rv.id,"",flagged);
    const tst=tests.find(x=>x.id===testId);const smp=samples.find(x=>x.id===tst?.sampleId);
    for(const r of activeUsersWithRole(users,["ADMIN","SUPER_ADMIN"],user.id))
      addNotif("exceedance",`Exceedance needs review: ${smp?.sampleId??"sample"} · ${tst?.testType??"test"}`,flagged,r.id,smp?`sample:${smp.id}`:"test");
  };
  const completeExceedanceReview=async(reviewId:string,note:string)=>{
    if(!user)return;
    const rv=reviews.find(r=>r.id===reviewId);if(!rv||rv.status!=="OPEN")return;
    const tst=tests.find(x=>x.id===rv.testId);const smp=samples.find(x=>x.id===tst?.sampleId);
    // The outcome is decided by the values as they stand now, after any
    // corrections. Listed in the method's parameter order, like the entry notice.
    const order=new Map(methodParams.filter(mp=>mp.methodId===tst?.methodId&&mp.methodVersion===tst?.methodVersionSnapshot).map(mp=>[mp.name,mp.sortOrder]));
    const exc=exceedanceSummary(results.filter(r=>r.testId===rv.testId).sort((a,b)=>(order.get(a.paramName)??1e9)-(order.get(b.paramName)??1e9)));
    const outcome=exc?"STILL_EXCEEDS" as const:"BACK_IN_RANGE" as const;
    const reviewedAt=now();const reviewNote=note.trim()||undefined;
    if(isSupabaseConfigured){
      try{
        if(!(await completeReview(reviewId,{outcome,reviewNote,reviewedBy:user.id,reviewedAt}))){
          notify("Another reviewer already completed this review","err");
          listReviews().then(setReviews).catch(()=>{});return;
        }
      }catch(err){console.error("[lims] completing review failed:",err);notify("Could not complete the review — try again","err");return;}
    }
    setReviews(p=>p.map(r=>r.id===reviewId?{...r,status:"CLOSED" as const,outcome,reviewNote,reviewedBy:user.id,reviewedAt}:r));
    log("UPDATE","exceedance_review",reviewId,"OPEN",`CLOSED: ${outcome}${reviewNote?" | "+reviewNote:""}`);
    const label=`${smp?.sampleId??"sample"} · ${tst?.testType??"test"}`;const link=smp?`sample:${smp.id}`:"test";
    const by=`reviewed by ${user.firstName} ${user.lastName}${reviewNote?": "+reviewNote:""}`;
    if(exc){
      const supers=activeUsersWithRole(users,["SUPER_ADMIN"],user.id);
      for(const sa of supers)addNotif("exceedance",`Exceedance confirmed: ${label}`,`${exc.text} — ${by}`,sa.id,link);
      notify(`Review complete — still exceeds${supers.length?`, reported to ${supers.length} SUPER_ADMIN`:""}`);
    }else{
      if(rv.openedBy!==user.id)addNotif("completed",`Exceedance cleared: ${label}`,`Corrected values are back within guidelines — ${by}`,rv.openedBy,link);
      notify("Review complete — values are back within guidelines");
    }
  };

  /* ---- Data Export / Import ---- */
  const exportData=()=>{
    const payload:PersistedData={v:LS_VERSION,users,cocs,samples,tests,results,audit,notifs,methods,methodParams,dark};
    const json=JSON.stringify(payload,null,2);
    const blob=new Blob([json],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download=`${APP_SLUG}_Backup_${now().replace(/[: ]/g,"_")}.json`;a.click();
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
  // Phase 3.5 — fallback shown while a lazy tab chunk loads on first open.
  const lazyFb=<div className={`py-16 text-center text-sm ${t.sub}`}>Loading…</div>;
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
    {DEMO_MODE&&<div className={`text-center text-xs py-1 px-4 ${dark?"bg-amber-950/60 text-amber-300":"bg-amber-50 text-amber-800"}`}>Demo environment · all data is synthetic and resets every night</div>}
    <nav className={`border-b sticky top-0 z-50 transition-colors lims-nav ${t.nav}`}><div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
      <div className="flex items-center gap-2"><img src={APP_LOGO} alt="" className="h-8 w-auto"/><span className="font-semibold text-sm">{APP_NAME}</span><Badge variant="outline" className={`text-xs hidden sm:inline-flex ${dark?"border-[#2a3346] text-gray-500":"border-gray-300 text-gray-400"}`}>v3.1</Badge></div>
      <div className="flex items-center gap-2 sm:gap-4">
        {/* Bell icon with notification dropdown */}
        <div className="relative" id="notif-panel">
          <button onClick={()=>setBellOpen(p=>!p)} className={`p-2 rounded-lg transition relative ${dark?"hover:bg-[#1e2836] text-gray-400":"hover:bg-gray-100 text-gray-500"}`}>
            <BellI/>
            {unreadCount>0&&<span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 flex items-center justify-center text-xs font-bold text-white bg-red-500 rounded-full px-1">{unreadCount>9?"9+":unreadCount}</span>}
          </button>
          {bellOpen&&<NotifPanel notifs={bellNotifs} users={users} t={t} dark={dark} me={user} onRead={nid=>{markRead(nid);const n=myNotifs.find(x=>x.id===nid);if(n?.linkTo){if(n.linkTo.startsWith("sample:"))goSample(n.linkTo.slice(7));else setTab(n.linkTo);setBellOpen(false)}}} onMarkAll={markAllRead} onSend={()=>{setSendDlg(true);setBellOpen(false)}}/>}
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

      <Suspense fallback={lazyFb}>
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
      <TabsContent className="lims-fadein" value="test"><TestPg cocs={cocs} samples={samples} tests={tests} results={results} reviews={reviews} onCompleteReview={completeExceedanceReview} users={users} currentUser={user} methods={methods} methodParams={methodParams} notify={notify}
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
          // Exceedances open a review and notify the reviewers (Phase 3.7).
          const exc=exceedanceSummary(rs);
          if(exc)await openExceedanceReview(tid,exc.text);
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
            // An amendment that pushes a value over its guideline needs review too.
            if(existing&&checkR(pn,nv,existing)==="fail"&&checkR(pn,ov,existing)!=="fail")
              void openExceedanceReview(existing.testId,`${exceedanceLine({...existing,value:nv})} — amended from ${ov}`);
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
      </Suspense>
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
        <span>{APP_NAME} {APP_VERSION}</span>
      </div>
    </div>
    <div className="h-7"/>

  </div>
  </Tc.Provider>);
}
