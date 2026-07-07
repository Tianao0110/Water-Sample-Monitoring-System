// Shared UI toolkit split out of App.tsx in Phase 3.4: the app context
// (dark mode / active tab / focus), the inline SVG icons, and the
// destructive-op confirmation dialog.
import { createContext, useContext, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cx } from "@/shared/theme";

export interface Ctx{dark:boolean;toggle:()=>void;tab:string;setTab:(v:string)=>void;focusSample:string;setFocusSample:(v:string)=>void;focusCoc:string;setFocusCoc:(v:string)=>void}
export const Tc=createContext<Ctx>({dark:false,toggle:()=>{},tab:"dash",setTab:()=>{},focusSample:"",setFocusSample:()=>{},focusCoc:"",setFocusCoc:()=>{}});
export const useCtx=()=>useContext(Tc);

export function SunI(){return<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>}
export function MnI(){return<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>}
export function BellI(){return<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>}
export function MegaI(){return<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>}

export function useConfirmDelete(){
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

export function ConfirmDeleteDialog({state,close,setInput,confirm,dark}:{state:{open:boolean;code:string;input:string;title:string;message:string};close:()=>void;setInput:(v:string)=>void;confirm:()=>void;dark:boolean}){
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
