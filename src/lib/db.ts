import mysql from "mysql2/promise";

declare global {
  // eslint-disable-next-line no-var
  var _mysqlPool: mysql.Pool | undefined;
}

export function getPool(): mysql.Pool {
  if (!global._mysqlPool) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL missing in .env.local");
    }
    global._mysqlPool = mysql.createPool({
      uri: process.env.DATABASE_URL,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      timezone: "Z",
      charset: "utf8mb4",
      dateStrings: false,
    });
  }
  return global._mysqlPool;
}

export async function query<T = Record<string, unknown>>(
  sql: string,
  params: any[] = []
): Promise<T[]> {
  const [rows] = await getPool().execute(sql, params as any);
  return rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  params: any[] = []
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

export async function execute(
  sql: string,
  params: any[] = []
): Promise<mysql.ResultSetHeader> {
  const [result] = await getPool().execute(sql, params as any);
  return result as mysql.ResultSetHeader;
}