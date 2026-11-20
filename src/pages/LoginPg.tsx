import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cx } from "@/shared/theme";
import { useCtx, SunI, MnI } from "@/shared/ui";
import { APP_LOGO } from "@/shared/logo";
import { APP_NAME, APP_TAGLINE } from "@/shared/brand";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { sendPasswordReset, getResetCooldownRemaining, markResetSent } from "@/api";
import { DEMO_MODE, DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/shared/demo";

export function LoginPg({notice,onClearNotice}:{notice?:string;onClearNotice?:()=>void}){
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
    <div className={`min-h-screen flex items-center justify-center p-4 ${t.pg}`}><Card className={`w-full max-w-sm ${t.lc}`}><CardHeader className="text-center pb-2"><div className="flex justify-end -mt-2 -mr-2"><button onClick={toggle} className={`p-2 rounded-lg ${dark?"hover:bg-[#1e2836] text-gray-400":"hover:bg-gray-100 text-gray-500"}`}>{dark?<SunI/>:<MnI/>}</button></div><img src={APP_LOGO} alt="" className="h-20 w-auto mx-auto mb-3"/><div className="text-lg font-semibold">{APP_NAME}</div><CardDescription className={`text-xs ${t.sub}`}>{APP_TAGLINE}</CardDescription></CardHeader>
    <CardContent className="space-y-4 pt-2">
      {err&&<Alert className={dark?"border-red-800 bg-red-950":"border-red-200 bg-red-50"}><AlertDescription className={`text-xs ${dark?"text-red-300":"text-red-600"}`}>{err}</AlertDescription></Alert>}
      {!err&&notice&&<Alert className={dark?"border-amber-800 bg-amber-950/40":"border-amber-200 bg-amber-50"}><AlertDescription className={`text-xs ${dark?"text-amber-300":"text-amber-700"}`}>{notice}</AlertDescription></Alert>}
      <div className="space-y-1.5"><Label className={`text-xs ${t.sub}`}>Email</Label><Input className={`text-sm h-9 ${t.inp}`} placeholder="you@example.com" value={e} onChange={x=>{sE(x.target.value);sErr("")}} disabled={busy}/></div>
      <div className="space-y-1.5"><Label className={`text-xs ${t.sub}`}>Password</Label><Input className={`text-sm h-9 ${t.inp}`} type="password" placeholder="••••••••" value={p} onChange={x=>{sP(x.target.value);sErr("")}} onKeyDown={x=>x.key==="Enter"&&!busy&&go()} disabled={busy}/></div>
      <Button className="w-full bg-teal-600 hover:bg-teal-700 text-white lims-btn-press h-10" onClick={go} disabled={busy}>{busy?"Signing in…":"Sign In"}</Button>
      <button type="button" onClick={()=>{setForgotEmail(e);setForgotOpen(true)}} className={`text-xs ${t.lnk} underline self-start`}>Forgot password?</button>
      {DEMO_MODE&&<><Separator className={t.sp}/><div className={`text-xs space-y-1.5 ${t.mut}`}>
        <div className={`font-medium ${t.sub}`}>Demo accounts — click to fill</div>
        {DEMO_ACCOUNTS.map(a=><button key={a.email} type="button" disabled={busy} onClick={()=>{sE(a.email);sP(DEMO_PASSWORD);sErr("");}} className={`w-full text-left px-2 py-1.5 rounded border transition ${dark?"border-[#2a3346] hover:bg-[#1e2836]":"border-gray-200 hover:bg-gray-50"}`}>
          <div className={`font-medium ${t.sub}`}>{a.label} <span className="opacity-60">({a.role})</span></div>
          <div className="font-mono">{a.email}</div>
        </button>)}
        <div>Password: <span className="font-mono">{DEMO_PASSWORD}</span></div>
        <div className="opacity-70">Synthetic data only. The demo resets every night.</div>
      </div></>}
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
