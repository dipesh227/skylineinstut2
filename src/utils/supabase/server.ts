import "server-only";
import { query, execute } from "@/lib/db";

type Filter = { col: string; op: string; val: unknown };
type Result = { data: any; error: { message: string; code?: string } | null };

class ServerQueryBuilder {
  private table: string;
  private action: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private columns = "*";
  private filters: Filter[] = [];
  private rawWhere: string[] = [];
  private rawWhereParams: unknown[] = [];
  private orderBy: Array<{ col: string; dir: "asc" | "desc" }> = [];
  private limitN: number | null = null;
  private offsetN: number | null = null;
  private payload: any = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";
  private returning: string | null = null;

  constructor(table: string) { this.table = table; }

  select(columns = "*") {
    if (this.action === "select") this.columns = columns;
    else this.returning = columns;
    return this;
  }
  insert(data: any) { this.action = "insert"; this.payload = data; return this; }
  update(data: any) { this.action = "update"; this.payload = data; return this; }
  delete() { this.action = "delete"; return this; }
  upsert(data: any, _options?: any) { this.action = "upsert"; this.payload = data; return this; }

  eq(col: string, val: unknown)  { this.filters.push({ col, op: "=", val }); return this; }
  neq(col: string, val: unknown) { this.filters.push({ col, op: "!=", val }); return this; }
  gt(col: string, val: unknown)  { this.filters.push({ col, op: ">", val }); return this; }
  gte(col: string, val: unknown) { this.filters.push({ col, op: ">=", val }); return this; }
  lt(col: string, val: unknown)  { this.filters.push({ col, op: "<", val }); return this; }
  lte(col: string, val: unknown) { this.filters.push({ col, op: "<=", val }); return this; }
  like(col: string, pattern: string)   { this.filters.push({ col, op: "LIKE", val: pattern }); return this; }
  ilike(col: string, pattern: string)  { this.filters.push({ col, op: "LIKE", val: pattern }); return this; }
  not(col: string, op: string, val: unknown) {
    if (op === "eq") this.filters.push({ col, op: "!=", val });
    else if (op === "is") this.filters.push({ col, op: "IS NOT", val });
    return this;
  }
  is(col: string, val: null | boolean) {
    if (val === null) this.filters.push({ col, op: "IS", val: null });
    else this.filters.push({ col, op: "=", val: val ? 1 : 0 });
    return this;
  }
  in(col: string, vals: unknown[]) {
    if (vals.length) {
      const marks = vals.map(() => "?").join(",");
      this.filters.push({ col, op: `IN (${marks})`, val: vals });
    } else {
      this.filters.push({ col, op: "IN", val: [] });
    }
    return this;
  }
  or(expr: string) {
    // Simplistic: "col1.eq.val,col2.eq.val" → (col1=? OR col2=?)
    const parts = expr.split(",").map((p) => p.trim());
    const clauses: string[] = [];
    for (const p of parts) {
      const m = p.match(/^([a-z_]+)\.(eq|neq|like)\.(.*)$/i);
      if (m) {
        const [, col, op, val] = m;
        const sqlOp = op === "eq" ? "=" : op === "neq" ? "!=" : "LIKE";
        clauses.push(`\`${col}\` ${sqlOp} ?`);
        this.rawWhereParams.push(op === "like" ? `%${val}%` : val);
      }
    }
    if (clauses.length) this.rawWhere.push(`(${clauses.join(" OR ")})`);
    return this;
  }
  filter(col: string, op: string, val: unknown) {
    const map: Record<string, string> = { eq: "=", neq: "!=", gt: ">", gte: ">=", lt: "<", lte: "<=" };
    if (map[op]) this.filters.push({ col, op: map[op], val });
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

  private buildWhere(): { sql: string; params: any[] } {
    const all: string[] = [...this.rawWhere];
    const params: any[] = [...this.rawWhereParams];

    for (const f of this.filters) {
      if (f.op.startsWith("IN")) {
        if (Array.isArray(f.val) && f.val.length) {
          const marks = (f.val as unknown[]).map(() => "?").join(",");
          all.push(`\`${f.col}\` IN (${marks})`);
          params.push(...(f.val as unknown[]));
        } else {
          all.push("1=0");
        }
      } else if (f.op === "IS") {
        all.push(`\`${f.col}\` IS NULL`);
      } else if (f.op === "IS NOT") {
        all.push(`\`${f.col}\` IS NOT NULL`);
      } else {
        all.push(`\`${f.col}\` ${f.op} ?`);
        params.push(typeof f.val === "boolean" ? (f.val ? 1 : 0) : f.val);
      }
    }
    return { sql: all.length ? ` WHERE ${all.join(" AND ")}` : "", params };
  }

  private applySingle(rows: any[]): Result {
    if (this.singleMode === "single") {
      if (rows.length !== 1) return { data: null, error: { message: "No single row", code: "PGRST116" } };
      return { data: rows[0], error: null };
    }
    if (this.singleMode === "maybeSingle") {
      if (rows.length === 0) return { data: null, error: null };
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
        const rows = await query<any>(sql, params);
        return this.applySingle(rows);
      }

      if (this.action === "insert" || this.action === "upsert") {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        const results: any[] = [];
        for (const row of rows) {
          const cols = Object.keys(row);
          const placeholders = cols.map(() => "?").join(",");
          const colList = cols.map((c) => `\`${c}\``).join(",");
          const updateList = cols.map((c) => `\`${c}\` = VALUES(\`${c}\`)`).join(",");
          const sql = this.action === "upsert"
            ? `INSERT INTO \`${this.table}\` (${colList}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updateList}`
            : `INSERT INTO \`${this.table}\` (${colList}) VALUES (${placeholders})`;
          const r = await execute(sql, cols.map((c) => {
            const v = row[c];
            return typeof v === "boolean" ? (v ? 1 : 0) : v;
          }));
          results.push({ ...row, id: row.id ?? r.insertId });
        }
        return this.applySingle(results);
      }

      if (this.action === "update") {
        const cols = Object.keys(this.payload);
        const { sql: where, params } = this.buildWhere();
        const sql = `UPDATE \`${this.table}\` SET ${cols.map((c) => `\`${c}\` = ?`).join(", ")}${where}`;
        const allParams = cols.map((c) => {
          const v = this.payload[c];
          return typeof v === "boolean" ? (v ? 1 : 0) : v;
        }).concat(params);
        await execute(sql, allParams);
        return { data: null, error: null };
      }

      if (this.action === "delete") {
        const { sql: where, params } = this.buildWhere();
        await execute(`DELETE FROM \`${this.table}\`${where}`, params);
        return { data: null, error: null };
      }

      return { data: null, error: { message: "Unknown action" } };
    } catch (e: any) {
      return { data: null, error: { message: e.message ?? "DB error", code: e.code } };
    }
  }

  then(onfulfilled?: any, onrejected?: any): Promise<any> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

const noopAuth = {
  getUser: async () => ({ data: { user: null }, error: null }),
  getSession: async () => ({ data: { session: null }, error: null }),
  signInWithPassword: async () => ({ data: null, error: { message: "Use /api/auth/login" } }),
  signOut: async () => ({ error: null }),
};

export async function createClient() {
  return {
    from: (table: string) => new ServerQueryBuilder(table),
    auth: noopAuth,
    storage: {
      from: (_bucket: string) => ({
        upload: async () => ({ data: null, error: { message: "Storage removed" } }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `/uploads/${path}` } }),
      }),
    },
  };
}