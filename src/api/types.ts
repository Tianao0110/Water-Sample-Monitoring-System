// Domain types used by the API layer. Mirrors the camelCase interfaces
// in App.tsx so that file can switch to importing from here when we wire
// it up in Phase 2.2d. SQL column names are translated in each module's
// fromRow() mapper.

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'STAFF';

// Phase 2.3.g — account lifecycle. PENDING accounts (self-signups
// awaiting SUPER_ADMIN approval) and SUSPENDED accounts (deactivated by
// an admin) both fail the login gate; only ACTIVE may sign in. Replaces
// the old is_active boolean so one field carries the full state.
export type AccountStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  createdAt: string;
  accountStatus?: AccountStatus;
}

export interface AnalyticalMethod {
  id: string;
  name: string;
  description: string;
  version: number;
  isArchived: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MethodParam {
  id: string;
  methodId: string;
  methodVersion: number;
  name: string;
  unit: string;
  guidelineValue?: number;
  guidelineOp?: string;
  sortOrder: number;
}

export type CocStatus = 'IN_PROGRESS' | 'UNDER_REVIEW' | 'FINAL';

export interface COC {
  id: string;
  cocNumber: string;
  projectName: string;
  reportToName: string;
  reportToEmail: string;
  cocDate: string;
  specialInstructions: string;
  createdBy: string;
  createdAt: string;
  cocStatus: CocStatus;
}

export interface Sample {
  id: string;
  cocId: string;
  sampleId: string;
  samplingPoint: string;
  matrix: string;
  sampledTime: string;
  initialAmount?: number;
  amountUnit?: string;
}

export type TestStatus = 'PENDING' | 'COMPLETED' | 'VOIDED';

export interface TestR {
  id: string;
  sampleId: string;
  testType: string;
  status: TestStatus;
  methodId?: string;
  methodNameSnapshot?: string;
  methodVersionSnapshot?: number;
  createdAt?: string;
  voidedBy?: string;
  voidedAt?: string;
  voidReason?: string;
  amountUsed?: number;
  // Phase 3.0 — input claim lock. Read-only on the client: only the
  // try_claim_test / force_release_test_claim RPCs mutate these.
  // toRow in api/tests.ts intentionally skips both columns so a stale
  // client cannot clobber a live claim with a plain test UPDATE.
  claimedBy?: string;
  claimedAt?: string;
  // Phase 3.1 — optimistic concurrency counter. Auto-bumped by the
  // bump_test_version trigger on data UPDATEs (skipped on claim-only).
  // Clients send WHERE record_version = <expected> on update; 0-row
  // response means another session preempted, surfaces as StaleWriteError.
  recordVersion?: number;
}

export interface Result {
  id: string;
  testId: string;
  paramName: string;
  value: string;
  unit: string;
  originalValue?: string;
  amendedAt?: string;
  amendedBy?: string;
  amendmentReason?: string;
  guidelineValueSnapshot?: number;
  guidelineOpSnapshot?: string;
  createdAt?: string;
  // Phase 3.1 — optimistic concurrency counter; see TestR.recordVersion.
  recordVersion?: number;
}

export type AuditAction = 'INSERT' | 'UPDATE' | 'DELETE' | 'EXPORT';

export interface AuditLog {
  id: string;
  userId: string;
  action: string; // widened from AuditAction for forward compat; the DB CHECK keeps it bounded
  tableName: string;
  recordId: string;
  oldValue: string;
  newValue: string;
  createdAt: string;
}

export type NotificationType =
  | 'framework'
  | 'announcement'
  | 'exceedance'
  | 'completed'
  | 'role';

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  recipientId: string | null;
  senderId: string;
  isRead: boolean;
  createdAt: string;
  linkTo?: string;
}

// Phase 3.3 — one row per amendment that lost the optimistic-concurrency
// race (StaleWriteError). Captures the value the user tried to write
// ("mine") plus a snapshot of the server value that beat them, so an
// ADMIN can resolve it instead of the edit being dropped.
export type ConflictResolution = 'KEEP_MINE' | 'KEEP_SERVER' | 'NEW_VALUE';

export interface Conflict {
  id: string;
  tableName: string; // 'result' for now
  recordId: string;
  paramName?: string;
  attemptedValue: string;
  attemptedReason?: string;
  baseVersion: number;
  attemptedBy: string;
  attemptedAt: string;
  serverValue: string;
  serverVersion: number;
  serverAmendedBy?: string;
  status: 'OPEN' | 'RESOLVED';
  resolution?: ConflictResolution;
  resolvedValue?: string;
  resolvedBy?: string;
  resolvedReason?: string;
  resolvedAt?: string;
  createdAt?: string;
}

// Phase 3.7 — exceedance review (db/11_exceedance_review.sql). One per
// test with results over their guideline; a reviewer (ADMIN+) closes it.
export type ReviewOutcome = 'STILL_EXCEEDS' | 'BACK_IN_RANGE';

export interface ExceedanceReview {
  id: string;
  testId: string;
  status: 'OPEN' | 'CLOSED';
  flaggedParams: string;
  openedBy: string;
  openedAt: string;
  outcome?: ReviewOutcome;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}
