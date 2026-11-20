import { useState, useEffect, useMemo } from "react";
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
import type { User, COC, Sample, TestR, Result, AnalyticalMethod, MethodParam, ExceedanceReview } from "@/shared/types";
import { cx } from "@/shared/theme";
import { useCtx, useConfirmDelete, ConfirmDeleteDialog } from "@/shared/ui";
import { checkR, getGL, getCurrentParams, gid, now, exceedanceLine } from "@/shared/helpers";
import { TEST_TYPES } from "@/shared/seed";
import { claimTest, refreshClaim, releaseClaim, parseClaimTimestamp, CLAIM_TTL_SECONDS, CLAIM_HEARTBEAT_MS } from "@/api";

export function TestPg({cocs,samples,tests,results,reviews,onCompleteReview,users,currentUser,onInput,onUpdate,onDeleteTest,onAddTest,onVoidTest,onUpdateSampleAmount,onUpdateTestAmount,onForceReleaseClaim,notify,methods,methodParams}:{cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];reviews:ExceedanceReview[];onCompleteReview:(reviewId:string,note:string)=>Promise<void>;users:User[];currentUser:User;onInput:(tid:string,rs:Result[],amtUsed?:number)=>void;onUpdate:(rid:string,ov:string,nv:string,pn:string,uid:string,reason:string)=>void;onDeleteTest:(tid:string)=>void;onAddTest:(sid:string,t:TestR[])=>void;onVoidTest:(tid:string,reason:string)=>void;onUpdateSampleAmount:(sid:string,ia:number,au:string)=>void;onUpdateTestAmount:(tid:string,amt:number)=>void;onForceReleaseClaim:(tid:string)=>Promise<boolean>;notify:(m:string,t?:"ok"|"err")=>void;methods:AnalyticalMethod[];methodParams:MethodParam[]}){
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
  // Phase 3.7 — exceedance review dialog
  const[revId,setRevId]=useState<string|null>(null);const[revNote,setRevNote]=useState("");const[revBusy,setRevBusy]=useState(false);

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
  // Per test: its OPEN review (if any) and its most recent closed one.
  const reviewsByTest=useMemo(()=>{
    const m=new Map<string,{open?:ExceedanceReview;last?:ExceedanceReview}>();
    for(const r of reviews){const e=m.get(r.testId)??{};
      if(r.status==="OPEN")e.open=r;else if(!e.last||(r.reviewedAt??"")>(e.last.reviewedAt??""))e.last=r;
      m.set(r.testId,e);}
    return m;
  },[reviews]);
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
              const openRv=reviewsByTest.get(test.id)?.open;const lastRv=reviewsByTest.get(test.id)?.last;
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
                {!isVoided&&openRv&&<Badge variant="outline" className="text-xs border-amber-400 text-amber-600" title={`Flagged: ${openRv.flaggedParams}`}>Review pending</Badge>}
                {!isVoided&&!openRv&&lastRv&&(()=>{const rvu=users.find(u2=>u2.id===lastRv.reviewedBy);const tip=`Reviewed by ${rvu?`${rvu.firstName} ${rvu.lastName}`:"—"} ${(lastRv.reviewedAt??"").slice(0,16).replace("T"," ")}${lastRv.reviewNote?`: ${lastRv.reviewNote}`:""}`;
                  return lastRv.outcome==="STILL_EXCEEDS"?<Badge variant="outline" className="text-xs border-red-300 text-red-500" title={tip}>Exceedance confirmed</Badge>:<Badge variant="outline" className={`text-xs ${t.bd}`} title={tip}>Exceedance cleared</Badge>})()}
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
                  {!isVoided&&isAdmin&&openRv&&<Button size="sm" variant="outline" className="text-xs h-7 text-amber-600 border-amber-300 hover:bg-amber-50" onClick={()=>{setRevId(openRv.id);setRevNote("")}}>Review</Button>}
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

    {/* Exceedance Review Dialog (Phase 3.7) */}
    {(()=>{const rv=revId?reviews.find(r=>r.id===revId):undefined;if(!rv||rv.status!=="OPEN")return null;
      const rt=tests.find(x=>x.id===rv.testId);const rsm=samples.find(x=>x.id===rt?.sampleId);
      const tr=resultsByTestId.get(rv.testId)??[];
      const failing=tr.filter(r=>checkR(r.paramName,r.value,r)==="fail");
      const corrected=tr.filter(r=>!!r.originalValue&&checkR(r.paramName,r.originalValue,r)==="fail"&&checkR(r.paramName,r.value,r)!=="fail");
      const opener=users.find(u2=>u2.id===rv.openedBy);const openerName=opener?`${opener.firstName} ${opener.lastName}`:"the technician";
      return(
    <Dialog open onOpenChange={o=>{if(!o&&!revBusy)setRevId(null)}}>
      <DialogContent className={`max-w-lg ${t.dlg}`}>
        <DialogHeader><DialogTitle className="text-sm text-amber-600">Exceedance review — {rsm?.sampleId} · {rt?.testType}</DialogTitle>
          <DialogDescription className="text-sm text-gray-500">Flagged {rv.openedAt.slice(0,16).replace("T"," ")} by {openerName}. Re-check the raw data. To correct a value, close this dialog and use “edit” on the result row, then come back and complete the review.</DialogDescription></DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1">
            <div className={`text-xs font-medium ${t.sub}`}>{failing.length?`Over guideline now (${failing.length})`:"No values over guideline now"}</div>
            {failing.map(r=><div key={r.id} className={`text-xs font-mono ${t.fl}`}>{exceedanceLine(r)}</div>)}
            {corrected.map(r=><div key={r.id} className={`text-xs font-mono ${t.ps}`}>✓ {r.paramName}: {r.originalValue} → {r.value}{r.unit?" "+r.unit:""} (corrected)</div>)}
          </div>
          <div className="space-y-1"><Label className={`text-xs ${t.sub}`}>Review note (optional)</Label><Textarea className={`text-xs min-h-[50px] ${t.inp}`} placeholder="e.g., Re-ran the sample; duplicate agrees within 5 %." value={revNote} onChange={e=>setRevNote(e.target.value)}/></div>
          <div className={`text-xs p-2 rounded border ${t.wrn}`}>{failing.length?"Completing the review confirms the exceedance and notifies the SUPER_ADMIN once."
            :rv.openedBy===currentUser.id?"Completing the review closes it.":`Completing the review closes it and tells ${openerName} the values are back within guidelines.`}</div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="text-xs h-8" disabled={revBusy} onClick={()=>setRevId(null)}>Close</Button>
          <Button size="sm" className="bg-amber-500 hover:bg-amber-600 text-white lims-btn-press text-xs h-8" disabled={revBusy} onClick={async()=>{setRevBusy(true);try{await onCompleteReview(rv.id,revNote);setRevId(null);setRevNote("")}finally{setRevBusy(false)}}}>{revBusy?"Saving…":failing.length?"Confirm & report":"Complete review"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>)})()}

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
