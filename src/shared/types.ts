// Domain types for the App/UI layer, split out of App.tsx in Phase 3.4.
// These mirror the camelCase shapes in src/api/types.ts (the API layer
// keeps its own copy for the fromRow/toRow mappers); kept structurally
// identical so values flow between them without conversion.

export interface User{id:string;email:string;firstName:string;lastName:string;role:"SUPER_ADMIN"|"ADMIN"|"STAFF";createdAt:string;accountStatus?:"PENDING"|"ACTIVE"|"SUSPENDED"}
export interface COC{id:string;cocNumber:string;projectName:string;reportToName:string;reportToEmail:string;cocDate:string;specialInstructions:string;createdBy:string;createdAt:string;cocStatus:"IN_PROGRESS"|"UNDER_REVIEW"|"FINAL"}
export interface Sample{id:string;cocId:string;sampleId:string;samplingPoint:string;matrix:string;sampledTime:string;initialAmount?:number;amountUnit?:string}
export interface TestR{id:string;sampleId:string;testType:string;status:"PENDING"|"COMPLETED"|"VOIDED";methodId?:string;methodNameSnapshot?:string;methodVersionSnapshot?:number;createdAt?:string;voidedBy?:string;voidedAt?:string;voidReason?:string;amountUsed?:number;claimedBy?:string;claimedAt?:string;recordVersion?:number}
export interface Result{id:string;testId:string;paramName:string;value:string;unit:string;originalValue?:string;amendedAt?:string;amendedBy?:string;amendmentReason?:string;guidelineValueSnapshot?:number;guidelineOpSnapshot?:string;createdAt?:string;recordVersion?:number}
export interface AuditLog{id:string;userId:string;action:string;tableName:string;recordId:string;oldValue:string;newValue:string;createdAt:string}
export interface Notification{id:string;type:"framework"|"announcement"|"exceedance"|"completed"|"role";title:string;message:string;recipientId:string|null;senderId:string;isRead:boolean;createdAt:string;linkTo?:string}
export interface Conflict{id:string;tableName:string;recordId:string;paramName?:string;attemptedValue:string;attemptedReason?:string;baseVersion:number;attemptedBy:string;attemptedAt:string;serverValue:string;serverVersion:number;serverAmendedBy?:string;status:"OPEN"|"RESOLVED";resolution?:"KEEP_MINE"|"KEEP_SERVER"|"NEW_VALUE";resolvedValue?:string;resolvedBy?:string;resolvedReason?:string;resolvedAt?:string;createdAt?:string}
export interface ExceedanceReview{id:string;testId:string;status:"OPEN"|"CLOSED";flaggedParams:string;openedBy:string;openedAt:string;outcome?:"STILL_EXCEEDS"|"BACK_IN_RANGE";reviewNote?:string;reviewedBy?:string;reviewedAt?:string}
export interface AnalyticalMethod{id:string;name:string;description:string;version:number;isArchived:boolean;createdBy:string;createdAt:string;updatedAt:string}
export type Param={name:string;unit:string;guideline?:number;guidelineOp?:string;sortOrder:number};
export interface MethodParam{id:string;methodId:string;methodVersion:number;name:string;unit:string;guidelineValue?:number;guidelineOp?:string;sortOrder:number}
