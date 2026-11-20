import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { User, COC, Sample, TestR, Result } from "@/shared/types";
import { cx } from "@/shared/theme";
import { useCtx } from "@/shared/ui";
import { checkR, getGL, renderReportRows, now } from "@/shared/helpers";
import { APP_NAME, APP_SLUG, APP_VERSION } from "@/shared/brand";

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

export function ReportPg({cocs,samples,tests,results,users}:{cocs:COC[];samples:Sample[];tests:TestR[];results:Result[];users:User[]}){
  const{dark}=useCtx();const t=cx(dark);
  const[sel,sSel]=useState("all");
  const[dateFrom,setDateFrom]=useState("");const[dateTo,setDateTo]=useState("");
  const[viewMode,setViewMode]=useState<"sample"|"method">("method");

  // Phase 3.5 — cache the COC filter+sort; recomputes only when the data
  // or the report filters (selection / date range) change, not on every
  // keystroke or unrelated re-render.
  const filteredCocs = useMemo(()=>cocs.filter(c=>{
    if(sel!=="all"&&c.id!==sel)return false;
    if(dateFrom&&c.cocDate<dateFrom)return false;
    if(dateTo&&c.cocDate>dateTo)return false;
    return true;
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),[cocs,sel,dateFrom,dateTo]);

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
  const fname=(ext:string)=>sel==="all"?`${APP_SLUG}_Report_All_${now().slice(0,10)}.${ext}`:`${APP_SLUG}_Report_${filteredCocs[0]?.cocNumber||"export"}.${ext}`;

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
      doc.text(`Generated: ${now()} | ${APP_NAME} ${APP_VERSION}`,14,doc.internal.pageSize.height-8);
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
