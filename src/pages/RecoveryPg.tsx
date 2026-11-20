import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cx } from "@/shared/theme";
import { useCtx, SunI, MnI } from "@/shared/ui";
import { APP_LOGO } from "@/shared/logo";
import { APP_NAME } from "@/shared/brand";
import { supabase } from "@/lib/supabase";

export function RecoveryPg({onDone}:{onDone:()=>void}){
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
        <img src={APP_LOGO} alt={APP_NAME} className="h-20 w-auto mx-auto mb-3"/>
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
