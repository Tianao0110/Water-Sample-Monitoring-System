// Domain types used by the API layer. Mirrors the camelCase interfaces
// in App.tsx so that file can switch to importing from here when we wire
// it up in Phase 2.2d. SQL column names are translated in each module's
// fromRow() mapper.

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'STAFF';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  pwdHash: string;
  createdAt: string;
  isActive?: boolean;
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
