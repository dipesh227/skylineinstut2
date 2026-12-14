import { queryOne, execute } from "@/lib/db";
import { verifyPassword } from "@/lib/password";

export interface SafeUser {
  id: number;
  email: string;
  name: string | null;
  role: "admin" | "student";
  is_active: number;
  last_login: Date | null;
}

interface UserRow extends SafeUser { password_hash: string; }

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  return queryOne<UserRow>("SELECT * FROM users WHERE email = ? LIMIT 1", [email]);
}

export async function authenticateUser(email: string, password: string): Promise<SafeUser | null> {
  const user = await findUserByEmail(email);
  if (!user || !user.is_active) return null;
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) return null;
  return {
    id: user.id, email: user.email, name: user.name, role: user.role,
    is_active: user.is_active, last_login: user.last_login,
  };
}

export async function updateLastLogin(userId: number) {
  await execute("UPDATE users SET last_login = NOW() WHERE id = ?", [userId]);
}