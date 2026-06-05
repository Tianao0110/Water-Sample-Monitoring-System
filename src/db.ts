/**
 * db.ts — Data Access Layer & Future Architecture Roadmap
 * ========================================================
 * 
 * CURRENT STATE (v3.0 Demo)
 * -------------------------
 * All data lives in React state + localStorage.
 * - React state = live working data in memory
 * - localStorage = automatic backup, survives refresh/close/restart
 * - No backend server, no database, no network calls
 * - Single-user per browser tab (no concurrent access)
 * 
 * 
 * PRODUCTION MIGRATION ROADMAP
 * ----------------------------
 * 
 * PHASE 1: Backend API + PostgreSQL
 * - Deploy db/01_schema.sql to PostgreSQL
 * - Build REST API (Node/Express or Java/Spring Boot)
 * - Replace each setState in App.tsx with fetch() calls
 * - Use toSnakeCase()/toCamelCase() below for payload conversion
 * - localStorage becomes a read-through cache, not the source of truth
 * 
 * PHASE 2: Offline-First Architecture
 * - Add a local operation queue (IndexedDB or localStorage)
 * - Every user action writes to local queue FIRST, then syncs to server
 * - UI shows sync status: "Synced ✓" / "Offline · 3 pending"
 * - On reconnect, queue drains automatically in order
 * - Failed syncs retry with exponential backoff
 * 
 * PHASE 3: Conflict Resolution
 * - Problem: User A is offline, enters ICP results for CWQ-001
 *           User B is online, enters ICP results for same CWQ-001
 *           A reconnects — whose data wins?
 * - Solution: NEVER auto-overwrite. Both versions are saved.
 *   1. Server detects: same test_id already has results from different user
 *   2. Both sets are stored with sync_status = 'CONFLICT'
 *   3. Admin sees a "Resolve Conflicts" queue in dashboard
 *   4. Admin reviews both versions side-by-side, picks one (or merges)
 *   5. Resolution itself is logged in audit_trail
 * - Required schema additions:
 *     ALTER TABLE result ADD COLUMN sync_status VARCHAR(20) DEFAULT 'SYNCED';
 *     ALTER TABLE result ADD COLUMN client_id VARCHAR(36);
 *     ALTER TABLE result ADD COLUMN local_created_at TIMESTAMP;
 *     CREATE TABLE conflict_resolution (
 *       id VARCHAR(36) PRIMARY KEY,
 *       result_id_a VARCHAR(36), result_id_b VARCHAR(36),
 *       resolved_by VARCHAR(36), resolution VARCHAR(20),
 *       resolved_at TIMESTAMP
 *     );
 * 
 * PHASE 4: Real-time Collaboration
 * - WebSocket connection for live updates
 * - When User B enters results, User A's screen updates immediately
 * - Reduces conflict window to near-zero
 * - Server-Sent Events (SSE) as simpler alternative
 * 
 * 
 * FIELD MAPPING: React (camelCase) → SQL (snake_case)
 * ---------------------------------------------------
 * User.firstName          → users.first_name
 * User.lastName           → users.last_name
 * User.pwdHash            → users.pwd_hash
 * COC.cocNumber           → coc.coc_number
 * COC.projectName         → coc.project_name
 * COC.reportToName        → coc.report_to_name
 * COC.reportToEmail       → coc.report_to_email
 * COC.cocDate             → coc.coc_date
 * COC.specialInstructions → coc.special_instructions
 * COC.createdBy           → coc.created_by
 * Sample.cocId            → sample.coc_id
 * Sample.sampleId         → sample.sample_id
 * Sample.samplingPoint    → sample.sampling_point
 * Sample.sampledTime      → sample.sampled_time
 * TestR.sampleId          → test.sample_id
 * TestR.testType          → test.method_name_snapshot
 * TestR.methodId          → test.method_id
 * TestR.methodNameSnapshot    → test.method_name_snapshot
 * TestR.methodVersionSnapshot → test.method_version_snapshot
 * Result.testId               → result.test_id
 * Result.paramName            → result.param_name
 * Result.guidelineValueSnapshot → result.guideline_value_snapshot
 * Result.guidelineOpSnapshot   → result.guideline_op_snapshot
 * Result.originalValue         → result.original_value
 * Result.amendedBy             → result.amended_by
 * Result.amendedAt             → result.amended_at
 * AuditLog.userId     → audit_log.user_id
 * AuditLog.tableName  → audit_log.table_name
 * AuditLog.recordId   → audit_log.record_id
 * AuditLog.oldValue   → audit_log.old_value
 * AuditLog.newValue   → audit_log.new_value
 * Notification.recipientId → notification.recipient_id
 * Notification.senderId    → notification.sender_id
 * Notification.isRead      → notification.is_read
 * Notification.linkTo      → notification.link_to
 * AnalyticalMethod.isArchived → analytical_method.is_archived
 * AnalyticalMethod.createdBy  → analytical_method.created_by
 * MethodParam.methodId       → method_parameter.method_id
 * MethodParam.methodVersion  → method_parameter.method_version
 * MethodParam.guidelineValue → method_parameter.guideline_value
 * MethodParam.guidelineOp    → method_parameter.guideline_op
 * MethodParam.sortOrder      → method_parameter.sort_order
 */

// ============================================================
// Snake_case ↔ camelCase converters for API payloads
// ============================================================
export function toSnakeCase(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
    result[snakeKey] = value;
  }
  return result;
}

export function toCamelCase(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    result[camelKey] = value;
  }
  return result;
}

// ============================================================
// API Configuration
// ============================================================
export const API_CONFIG = {
  useBackend: false,       // Set true when connecting real backend
  baseUrl: '/api/v1',
  headers: { 'Content-Type': 'application/json' },
};
