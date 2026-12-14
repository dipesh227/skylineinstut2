import "server-only";
import { query, execute } from "@/lib/db";

type Filter = { col: string; op: string; val: unknown };
type Result = { data: unknown; error: { message: string; code?: string } | null };

class ServerQueryBuilder implements PromiseLike<Result> {
  private table: string;
  private action: "select" | "insert" | "update" | "delete" = "select";
  private columns = "*";
  private filters: Filter[] = [];
  private orderBy: Array<{ col: string; dir: "asc" | "desc" }> = [];
  private limitN: number | null = null;
  private offsetN: number | null = null;
  private payload: Record<string, unknown> | Record<string, unknown>[] | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(table: string) { this.table = table; }

  select(columns = "*") {
    if (this.action === "select") this.columns = columns;
    return this;
  }
  insert(data: Record<string, unknown> | Record<string, unknown>[]) {
    this.action = "insert";
    this.payload = Array.isArray(data) ? data : [data];
    return this;
  }
  update(data: Record<string, unknown>) { this.action = "update"; this.payload = data; return this; }
  delete() { this.action = "delete"; return this; }

  eq(col: string, val: unknown)  { this.filters.push({ col, op: "=", val }); return this; }
  neq(col: string, val: unknown) { this.filters.push({ col, op: "!=", val }); return this; }
  gt(col: string, val: unknown)  { this.filters.push({ col, op: ">", val }); return this; }
  gte(col: string, val: unknown) { this.filters.push({ col, op: ">=", val }); return this; }
  lt(col: string, val: unknown)  { this.filters.push({ col, op: "<", val }); return this; }
  lte(col: string, val: unknown) { this.filters.push({ col, op: "<=", val }); return this; }
  like(col: string, pattern: string) { this.filters.push({ col, op: "LIKE", val: pattern }); return this; }

  in(col: string, vals: unknown[]) {
    if (vals.length) {
      const marks = vals.map(() => "?").join(",");
      this.filters.push({ col, op: `IN (${marks})`, val: vals });
    } else {
      this.filters.push({ col, op: "IN", val: [] });
    }
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy.push({ col, dir: opts?.ascending === false ? "desc" : "asc" });
    return this;
  }
  limit(n: number) { this.limitN = n; return this; }
  range(from: number, to: number) { this.offsetN = from; this.limitN = to - from + 1; return this; }
  single() { this.singleMode = "single"; return this; }
  maybeSingle() { this.singleMode = "maybeSingle"; return this; }

  private buildWhere(): { sql: string; params: unknown[] } {
    if (!this.filters.length) return { sql: "", params: [] };
    const clauses: string[] = [];
    const params: unknown[] = [];
    for (const f of this.filters) {
      if (f.op.startsWith("IN")) {
        if (Array.isArray(f.val) && f.val.length) {
          const marks = (f.val as unknown[]).map(() => "?").join(",");
          clauses.push(`\`${f.col}\` IN (${marks})`);
          params.push(...(f.val as unknown[]));
        } else {
          clauses.push("1=0"); // empty IN → no matches
        }
      } else {
        clauses.push(`\`${f.col}\` ${f.op} ?`);
        params.push(f.val);
      }
    }
    return { sql: ` WHERE ${clauses.join(" AND ")}`, params };
  }

  private applySingle(rows: unknown[]): Result {
    if (this.singleMode === "single") {
      if (rows.length !== 1) {
        return {
          data: null,
          error: { message: "Multiple (or no) rows returned", code: "PGRST116" },
        };
      }
      return { data: rows[0], error: null };
    }
    if (this.singleMode === "maybeSingle") {
      if (rows.length === 0) return { data: null, error: null };
      if (rows.length > 1) {
        return { data: null, error: { message: "Multiple rows returned", code: "PGRST116" } };
      }
      return { data: rows[0], error: null };
    }
    return { data: rows, error: null };
  }

  private async exec(): Promise<Result> {
    try {
      if (this.action === "select") {
        const { sql: where, params } = this.buildWhere();
        const order = this.orderBy.length
          ? ` ORDER BY ${this.orderBy.map((o) => `\`${o.col}\` ${o.dir.toUpperCase()}`).join(", ")}`
          : "";
        const limit = this.limitN !== null ? ` LIMIT ${this.limitN}` : "";
        const offset = this.offsetN !== null ? ` OFFSET ${this.offsetN}` : "";
        const sql = `SELECT ${this.columns} FROM \`${this.table}\`${where}${order}${limit}${offset}`;
        const rows = await query(sql, params);
        return this.applySingle(rows);
      }

      if (this.action === "insert") {
        const results: Record<string, unknown>[] = [];
        for (const row of this.payload as Record<string, unknown>[]) {
          const cols = Object.keys(row);
          const sql = `INSERT INTO \`${this.table}\` (${cols
            .map((c) => `\`${c}\``)
            .join(",")}) VALUES (${cols.map(() => "?").join(",")})`;
          const r = await execute(sql, cols.map((c) => row[c]));
          results.push({ ...row, id: r.insertId });
        }
        return this.applySingle(results);
      }

      if (this.action === "update") {
        const cols = Object.keys(this.payload as Record<string, unknown>);
        const { sql: where, params } = this.buildWhere();
        const sql = `UPDATE \`${this.table}\` SET ${cols
          .map((c) => `\`${c}\` = ?`)
          .join(", ")}${where}`;
        const allParams = [
          ...cols.map((c) => (this.payload as Record<string, unknown>)[c]),
          ...params,
        ];
        await execute(sql, allParams);
        return { data: null, error: null };
      }

      if (this.action === "delete") {
        const { sql: where, params } = this.buildWhere();
        await execute(`DELETE FROM \`${this.table}\`${where}`, params);
        return { data: null, error: null };
      }

      return { data: null, error: { message: "Unknown action" } };
    } catch (e: unknown) {
      const err = e as { message?: string; code?: string };
      return { data: null, error: { message: err.message ?? "DB error", code: err.code } };
    }
  }

  then<T = Result, U = never>(
    onfulfilled?: ((v: Result) => T | PromiseLike<T>) | null,
    onrejected?: ((r: unknown) => U | PromiseLike<U>) | null
  ): Promise<T | U> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

const noopAuth = {
  getUser: async () => ({ data: { user: null }, error: null }),
  getSession: async () => ({ data: { session: null }, error: null }),
  signInWithPassword: async () => ({
    data: null,
    error: { message: "Use /api/auth/login" },
  }),
  signOut: async () => ({ error: null }),
};

export async function createClient() {
  return {
    from: (table: string) => new ServerQueryBuilder(table),
    auth: noopAuth,
    storage: {
      from: (_bucket: string) => ({
        upload: async () => ({
          data: null,
          error: { message: "Storage removed — use Cloudinary / UploadThing" },
        }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `/uploads/${path}` } }),
      }),
    },
  };
}