// lib/session-types.ts
export type SessionData = {
  uid: string;
  authTime?: number;
  username: string;
  user?: {
    name?: string;
    email?: string;
  };
};
