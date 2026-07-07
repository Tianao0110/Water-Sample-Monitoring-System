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

export function UserPg({users,me,onRole,onEditUser,onDeactivate,onInvite,onSendPasswordReset,onResetSystem}:{users:User[];me:User;onRole:(uid:string,or:string,nr:string)=>void;onEditUser:(uid:string,upd:Partial<User>)=>void;onDeactivate:(uid:string)=>void;onInvite:(email:string,password:string,first:string,last:string,role:string)=>Promise<boolean>;onSendPasswordReset:(email:string)=>Promise<void>;onResetSystem:()=>void}){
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
