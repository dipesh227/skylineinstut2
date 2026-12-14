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
  private rawWhereParams: any[] = [];
  private orderBy: Array<{ col: string; dir: "asc" | "desc" }> = [];
  private limitN: number | null = null;
  private offsetN: number | null = null;
  private payload: any = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(table: string) { this.table = table; }

  select(columns = "*") {
    if (this.action === "select") this.columns = columns;
    return this;
  }
  insert(data: any)         { this.action = "insert"; this.payload = data; return this; }
  update(data: any)         { this.action = "update"; this.payload = data; return this; }
  delete()                  { this.action = "delete"; return this; }
  upsert(data: any, _o?: any) { this.action = "upsert"; this.payload = data; return this; }

  eq(c: string, v: unknown)  { this.filters.push({ col: c, op: "=", val: v }); return this; }
  neq(c: string, v: unknown) { this.filters.push({ col: c, op: "!=", val: v }); return this; }
  gt(c: string, v: unknown)  { this.filters.push({ col: c, op: ">", val: v }); return this; }
  gte(c: string, v: unknown) { this.filters.push({ col: c, op: ">=", val: v }); return this; }
  lt(c: string, v: unknown)  { this.filters.push({ col: c, op: "<", val: v }); return this; }
  lte(c: string, v: unknown) { this.filters.push({ col: c, op: "<=", val: v }); return this; }
  like(c: string, p: string)  { this.filters.push({ col: c, op: "LIKE", val: p }); return this; }
  ilike(c: string, p: string) { this.filters.push({ col: c, op: "LIKE", val: p }); return this; }

  not(c: string, op: string, v: unknown) {
    if (op === "eq") this.filters.push({ col: c, op: "!=", val: v });
    else if (op === "is") this.filters.push({ col: c, op: "IS NOT", val: v });
    return this;
  }
  is(c: string, v: null | boolean) {
    if (v === null) this.filters.push({ col: c, op: "IS", val: null });
    else this.filters.push({ col: c, op: "=", val: v ? 1 : 0 });
    return this;
  }
  in(c: string, vals: unknown[]) {
    if (vals.length) {
      const marks = vals.map(() => "?").join(",");
      this.filters.push({ col: c, op: `IN (${marks})`, val: vals });
    } else this.filters.push({ col: c, op: "IN", val: [] });
    return this;
  }
  or(expr: string) {
    const parts = expr.split(",").map(p => p.trim());
    const clauses: string[] = [];
    for (const p of parts) {
      const m = p.match(/^([a-z_]+)\.(eq|neq|like|ilike)\.(.*)$/i);
      if (m) {
        const [, col, op, val] = m;
        const sqlOp = op === "eq" ? "=" : op === "neq" ? "!=" : "LIKE";
        clauses.push(`\`${col}\` ${sqlOp} ?`);
        this.rawWhereParams.push(op === "like" || op === "ilike" ? `%${val}%` : val);
      }
    }
    if (clauses.length) this.rawWhere.push(`(${clauses.join(" OR ")})`);
    return this;
  }
  filter(c: string, op: string, v: unknown) {
    const map: Record<string, string> = { eq: "=", neq: "!=", gt: ">", gte: ">=", lt: "<", lte: "<=" };
    if (map[op]) this.filters.push({ col: c, op: map[op], val: v });
    return this;
  }

  order(c: string, o?: { ascending?: boolean }) {
    this.orderBy.push({ col: c, dir: o?.ascending === false ? "desc" : "asc" });
    return this;
  }
  limit(n: number) { this.limitN = n; return this; }
  range(f: number, t: number) { this.offsetN = f; this.limitN = t - f + 1; return this; }
  single()      { this.singleMode = "single"; return this; }
  maybeSingle() { this.singleMode = "maybeSingle"; return this; }

  private buildWhere(): { sql: string; params: any[] } {
    const all = [...this.rawWhere];
    const params = [...this.rawWhereParams];
    for (const f of this.filters) {
      if (f.op.startsWith("IN")) {
        if (Array.isArray(f.val) && f.val.length) {
          const marks = (f.val as any[]).map(() => "?").join(",");
          all.push(`\`${f.col}\` IN (${marks})`);
          params.push(...(f.val as any[]));
        } else all.push("1=0");
      } else if (f.op === "IS")      all.push(`\`${f.col}\` IS NULL`);
      else if (f.op === "IS NOT")    all.push(`\`${f.col}\` IS NOT NULL`);
      else {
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
      return { data: rows[0] ?? null, error: null };
    }
    return { data: rows, error: null };
  }

  private async exec(): Promise<Result> {
    try {
      if (this.action === "select") {
        const { sql: w, params } = this.buildWhere();
        const ord = this.orderBy.length
          ? ` ORDER BY ${this.orderBy.map(o => `\`${o.col}\` ${o.dir.toUpperCase()}`).join(", ")}` : "";
        const lim = this.limitN !== null ? ` LIMIT ${this.limitN}` : "";
        const off = this.offsetN !== null ? ` OFFSET ${this.offsetN}` : "";
        const rows = await query<any>(`SELECT ${this.columns} FROM \`${this.table}\`${w}${ord}${lim}${off}`, params);
        return this.applySingle(rows);
      }

      if (this.action === "insert" || this.action === "upsert") {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        const results: any[] = [];
        for (const row of rows) {
          const cols = Object.keys(row);
          const colList = cols.map(c => `\`${c}\``).join(",");
          const marks = cols.map(() => "?").join(",");
          const update = cols.map(c => `\`${c}\` = VALUES(\`${c}\`)`).join(",");
          const sql = this.action === "upsert"
            ? `INSERT INTO \`${this.table}\` (${colList}) VALUES (${marks}) ON DUPLICATE KEY UPDATE ${update}`
            : `INSERT INTO \`${this.table}\` (${colList}) VALUES (${marks})`;
          const r = await execute(sql, cols.map(c => {
            const v = row[c];
            return typeof v === "boolean" ? (v ? 1 : 0) : v;
          }));
          results.push({ ...row, id: row.id ?? r.insertId });
        }
        return this.applySingle(results);
      }

      if (this.action === "update") {
        const cols = Object.keys(this.payload);
        const { sql: w, params } = this.buildWhere();
        const sql = `UPDATE \`${this.table}\` SET ${cols.map(c => `\`${c}\` = ?`).join(", ")}${w}`;
        const all = cols.map(c => {
          const v = this.payload[c];
          return typeof v === "boolean" ? (v ? 1 : 0) : v;
        }).concat(params);
        await execute(sql, all);
        return { data: null, error: null };
      }

      if (this.action === "delete") {
        const { sql: w, params } = this.buildWhere();
        await execute(`DELETE FROM \`${this.table}\`${w}`, params);
        return { data: null, error: null };
      }

      return { data: null, error: { message: "Unknown action" } };
    } catch (e: any) {
      return { data: null, error: { message: e.message ?? "DB error", code: e.code } };
    }
  }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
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
    from: (t: string) => new ServerQueryBuilder(t),
    auth: noopAuth,
    storage: {
      from: (_b: string) => ({
        upload: async () => ({ data: null, error: { message: "Storage removed" } }),
        getPublicUrl: (p: string) => ({ data: { publicUrl: `/uploads/${p}` } }),
      }),
    },
  };
}
