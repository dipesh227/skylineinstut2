type Filter = { col: string; op: string; val: unknown };
type Result = { data: any; error: { message: string; code?: string } | null };

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (typeof window === "undefined") {
    const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    return fetch(new URL(path, base).toString(), init);
  }
  return fetch(path, init);
}

class ClientQueryBuilder {
  private table: string;
  private action: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private filters: Filter[] = [];
  private orderBy: Array<{ col: string; dir: "asc" | "desc" }> = [];
  private limitN: number | null = null;
  private payload: any = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(table: string) { this.table = table; }

  select(_c = "*")              { return this; }
  insert(d: any)                { this.action = "insert"; this.payload = d; return this; }
  update(d: any)                { this.action = "update"; this.payload = d; return this; }
  delete()                      { this.action = "delete"; return this; }
  upsert(d: any, _o?: any)      { this.action = "upsert"; this.payload = d; return this; }

  eq(c: string, v: unknown)   { this.filters.push({ col: c, op: "=", val: v }); return this; }
  neq(c: string, v: unknown)  { this.filters.push({ col: c, op: "!=", val: v }); return this; }
  gt(c: string, v: unknown)   { this.filters.push({ col: c, op: ">", val: v }); return this; }
  gte(c: string, v: unknown)  { this.filters.push({ col: c, op: ">=", val: v }); return this; }
  lt(c: string, v: unknown)   { this.filters.push({ col: c, op: "<", val: v }); return this; }
  lte(c: string, v: unknown)  { this.filters.push({ col: c, op: "<=", val: v }); return this; }
  like(c: string, p: string)  { this.filters.push({ col: c, op: "LIKE", val: p }); return this; }
  ilike(c: string, p: string) { this.filters.push({ col: c, op: "LIKE", val: p }); return this; }
  not(c: string, op: string, v: unknown) {
    if (op === "eq") this.filters.push({ col: c, op: "!=", val: v });
    return this;
  }
  is(c: string, v: null | boolean) {
    if (v === null) this.filters.push({ col: c, op: "IS", val: null });
    else this.filters.push({ col: c, op: "=", val: v ? 1 : 0 });
    return this;
  }
  in(c: string, vals: unknown[]) { this.filters.push({ col: c, op: "IN", val: vals }); return this; }
  or(_e: string)                 { return this; }
  filter(c: string, op: string, v: unknown) {
    const map: Record<string, string> = { eq: "=", neq: "!=", gt: ">", gte: ">=", lt: "<", lte: "<=" };
    if (map[op]) this.filters.push({ col: c, op: map[op], val: v });
    return this;
  }

  order(c: string, o?: { ascending?: boolean }) {
    this.orderBy.push({ col: c, dir: o?.ascending === false ? "desc" : "asc" });
    return this;
  }
  limit(n: number)      { this.limitN = n; return this; }
  range(f: number, t: number) { this.limitN = t - f + 1; return this; }
  single()              { this.singleMode = "single"; return this; }
  maybeSingle()         { this.singleMode = "maybeSingle"; return this; }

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
      const base = `/api/db/${this.table}`;

      if (this.action === "select") {
        const p = new URLSearchParams();
        for (const f of this.filters) {
          if (f.op === "=")      p.append(f.col, String(f.val));
          else if (f.op === "LIKE") p.append(f.col, String(f.val));
        }
        if (this.orderBy.length) p.append("_order", `${this.orderBy[0].col}:${this.orderBy[0].dir}`);
        if (this.limitN !== null) p.append("_limit", String(this.limitN));
        const res = await apiFetch(`${base}?${p}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) return { data: null, error: json };
        return this.applySingle(json.data ?? []);
      }

      if (this.action === "insert" || this.action === "upsert") {
        const isUpsert = this.action === "upsert";
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];

        if (isUpsert && rows.length === 0) {
          return { data: [], error: null };
        }

        const payload = isUpsert
          ? { __skylineOperation: "upsert", rows }
          : this.payload;

        const res = await apiFetch(base, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const json = await res.json();
        if (!res.ok) return { data: null, error: json };

        const returnedRows = Array.isArray(json.data)
          ? json.data
          : [json.data ?? rows[0]];

        return this.applySingle(returnedRows);
      }
      if (this.action === "update") {
        const idF = this.filters.find(f => (f.col === "id" || f.col === "key") && f.op === "=");
        if (!idF) return { data: null, error: { message: "Update needs .eq('id', ...)" } };
        const res = await apiFetch(`${base}/${idF.val}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(this.payload),
        });
        const json = await res.json();
        if (!res.ok) return { data: null, error: json };
        return { data: null, error: null };
      }

      if (this.action === "delete") {
        const idF = this.filters.find(f => f.col === "id" && f.op === "=");
        if (!idF) return { data: null, error: { message: "Delete needs .eq('id', ...)" } };
        const res = await apiFetch(`${base}/${idF.val}`, { method: "DELETE" });
        const json = await res.json();
        if (!res.ok) return { data: null, error: json };
        return { data: null, error: null };
      }

      return { data: null, error: { message: "Unknown action" } };
    } catch (e: any) {
      return { data: null, error: { message: e.message ?? "Network error" } };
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

export function createClient() {
  return {
    from: (t: string) => new ClientQueryBuilder(t),
    auth: noopAuth,
    storage: {
      from: (_b: string) => ({
        upload: async () => ({ data: null, error: { message: "Storage removed" } }),
        getPublicUrl: (p: string) => ({ data: { publicUrl: `/uploads/${p}` } }),
      }),
    },
  };
}
