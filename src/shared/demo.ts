// Public demo deployment settings.
//
// Set VITE_DEMO_MODE=true (in .env.local or the Vercel env) on the public
// portfolio deployment. That shows the demo accounts on the login screen
// and a "synthetic data" banner inside the app. Leave it unset for a real
// lab deployment.
//
// These accounts and this password are PUBLIC on purpose: anyone viewing
// the demo can sign in with them. They must match db/11_demo_data.sql,
// which restores their roles, passwords and the demo dataset every night.
// Never reuse this password for a real account.
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

export const DEMO_PASSWORD = "LimsDemo2026!";

export const DEMO_ACCOUNTS = [
  { email: "demo.admin@example.com", label: "Lab Manager", role: "ADMIN" },
  { email: "demo.staff@example.com", label: "Lab Technician", role: "STAFF" },
] as const;
