import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { User } from "@/shared/types";

export function SendNotifDialog({dark,t,users,me,onClose,onSend}:{dark:boolean;t:any;users:User[];me:User;onClose:()=>void;onSend:(title:string,msg:string,recipientId:string|null)=>void}){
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
