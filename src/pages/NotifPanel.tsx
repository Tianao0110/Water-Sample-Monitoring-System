import { MegaI } from "@/shared/ui";
import type { Notification, User } from "@/shared/types";
import { relTime, NICON } from "@/shared/helpers";


export function NotifPanel({notifs,users,t,dark,me,onRead,onMarkAll,onSend}:{notifs:Notification[];users:User[];t:any;dark:boolean;me:User;onRead:(id:string)=>void;onMarkAll:()=>void;onSend:()=>void}){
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
