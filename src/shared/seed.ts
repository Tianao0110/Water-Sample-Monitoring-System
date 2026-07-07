// Seed data split out of App.tsx in Phase 3.4: the initial analytical methods /
// parameters (INIT_PARAMS -> SEED_METHODS / SEED_METHOD_PARAMS / TEST_TYPES) and the
// localStorage-fallback demo dataset (SU/SC/SS/STT/SRR/SAU/SN).
import type { Param, AnalyticalMethod, MethodParam, User, COC, Sample, TestR, Result, AuditLog, Notification } from "@/shared/types";

/* ================================================================
   INITIAL ANALYTICAL METHODS (matching Excel sheets) — now versioned
   ================================================================ */
export const INIT_PARAMS:Record<string,Param[]> = {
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
export const SEED_METHODS:AnalyticalMethod[]=Object.keys(INIT_PARAMS).map((name,i)=>{
  const descs:Record<string,string>={"ICP":"Inductively Coupled Plasma — metals analysis (DM/TM)","IC":"Ion Chromatography — anions","HPIC":"High Performance Ion Chromatography — anions and organic acids","ICP Spike Results":"ICP spike recovery (DM/TM)","Alkalinity":"Alkalinity analysis — carbonate/bicarbonate/hydroxide","pH-Conductivity":"pH, temperature, and conductivity","TICTOC":"Total Inorganic/Organic Carbon","TSS":"Total Suspended Solids"};
  return{id:`m${i+1}`,name,description:descs[name]||`${name} analysis`,version:1,isArchived:false,createdBy:"u1",createdAt:"2026-03-01 00:00",updatedAt:"2026-03-01 00:00"};
});
let _mp=0;
export const SEED_METHOD_PARAMS:MethodParam[]=Object.entries(INIT_PARAMS).flatMap(([name,params])=>{const m=SEED_METHODS.find(x=>x.name===name)!;return params.map(p=>({id:`mp${++_mp}`,methodId:m.id,methodVersion:1,name:p.name,unit:p.unit,guidelineValue:p.guideline,guidelineOp:p.guidelineOp,sortOrder:p.sortOrder}))});

// Legacy compat: TEST_TYPES lookup for checkR/getGL (backed by initial data, used as fallback for old results without snapshots)
export const TEST_TYPES:Record<string,{params:Param[]}> = {};
for(const[name,params] of Object.entries(INIT_PARAMS)){TEST_TYPES[name]={params};}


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
export const SU:User[]=[
  {id:"u1",email:"admin@lims.com",firstName:"Sarah",lastName:"Chen",role:"SUPER_ADMIN",createdAt:"2026-03-01 00:00",accountStatus:"ACTIVE"},
  {id:"u2",email:"lab@lims.com",firstName:"James",lastName:"Wilson",role:"STAFF",createdAt:"2026-03-01 00:00",accountStatus:"ACTIVE"},
  {id:"u3",email:"manager@lims.com",firstName:"Maria",lastName:"Garcia",role:"ADMIN",createdAt:"2026-03-01 00:00",accountStatus:"ACTIVE"},
];
export const SC:COC[]=[{id:"c1",cocNumber:"COC-2026-001",projectName:"Calgary Water Quality",reportToName:"City of Calgary",reportToEmail:"water@calgary.ca",cocDate:"2026-03-10",specialInstructions:"Rush - priority",createdBy:"u1",createdAt:"2026-03-10 09:00",cocStatus:"IN_PROGRESS"},{id:"c2",cocNumber:"COC-2026-002",projectName:"Bow River Study",reportToName:"Alberta Environment",reportToEmail:"env@alberta.ca",cocDate:"2026-03-11",specialInstructions:"",createdBy:"u3",createdAt:"2026-03-11 14:30",cocStatus:"IN_PROGRESS"},{id:"c3",cocNumber:"COC-2026-003",projectName:"Fish Creek Park Monitoring",reportToName:"Parks Canada",reportToEmail:"parks@canada.ca",cocDate:"2026-03-13",specialInstructions:"Monthly routine",createdBy:"u1",createdAt:"2026-03-13 08:00",cocStatus:"IN_PROGRESS"}];
export const SS:Sample[]=[{id:"s1",cocId:"c1",sampleId:"CWQ-001",samplingPoint:"Glenmore Reservoir Inlet",matrix:"Water",sampledTime:"2026-03-09 08:00",initialAmount:500,amountUnit:"mL"},{id:"s2",cocId:"c1",sampleId:"CWQ-002",samplingPoint:"Bearspaw Dam",matrix:"Water",sampledTime:"2026-03-09 10:30",initialAmount:500,amountUnit:"mL"},{id:"s3",cocId:"c2",sampleId:"BRS-001",samplingPoint:"Bow River km 45",matrix:"Water",sampledTime:"2026-03-10 07:00",initialAmount:1000,amountUnit:"mL"},{id:"s4",cocId:"c3",sampleId:"FCP-001",samplingPoint:"Fish Creek Bridge",matrix:"Water",sampledTime:"2026-03-12 09:00",initialAmount:500,amountUnit:"mL"}];
export const STT:TestR[]=[{id:"t1",sampleId:"s1",testType:"ICP",status:"COMPLETED"},{id:"t2",sampleId:"s1",testType:"IC",status:"COMPLETED"},{id:"t3",sampleId:"s1",testType:"pH-Conductivity",status:"COMPLETED"},{id:"t4",sampleId:"s1",testType:"Alkalinity",status:"PENDING"},{id:"t5",sampleId:"s2",testType:"ICP",status:"PENDING"},{id:"t6",sampleId:"s3",testType:"ICP",status:"COMPLETED"},{id:"t7",sampleId:"s3",testType:"IC",status:"PENDING"},{id:"t8",sampleId:"s4",testType:"pH-Conductivity",status:"PENDING"},{id:"t9",sampleId:"s4",testType:"ICP",status:"PENDING"}];
export const SRR:Result[]=[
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
export const SAU:AuditLog[]=[{id:"a1",userId:"u1",action:"INSERT",tableName:"coc",recordId:"c1",oldValue:"",newValue:"COC-2026-001 created",createdAt:"2026-03-10 09:00"},{id:"a2",userId:"u2",action:"UPDATE",tableName:"result",recordId:"r3",oldValue:"Fe TM = 380",newValue:"Fe TM = 420",createdAt:"2026-03-12 11:00"},{id:"a3",userId:"u2",action:"UPDATE",tableName:"result",recordId:"r18",oldValue:"Al DM = 250",newValue:"Al DM = 220",createdAt:"2026-03-13 09:00"}];
export const SN:Notification[]=[
  {id:"n1",type:"framework",title:"ICP Method Updated",message:"ICP v1 → v2: Added Hg DM parameter, updated Fe TM guideline from 300 to 250 ppb",recipientId:null,senderId:"u1",isRead:false,createdAt:"2026-03-13 09:00",linkTo:"methods"},
  {id:"n2",type:"announcement",title:"System Maintenance",message:"Scheduled maintenance window: March 15, 2026 10:00-12:00 MST. Please save your work.",recipientId:null,senderId:"u1",isRead:false,createdAt:"2026-03-13 08:30"},
];

