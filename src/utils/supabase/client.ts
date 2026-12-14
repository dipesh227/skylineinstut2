type Filter = { col: string; op: string; val: unknown };
type Result = { data: unknown; error: { message: string; code?: string } | null };

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (typeof window === "undefined") {
    const base =
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000";
    return fetch(new URL(path, base).toString(), init);
  }
  return fetch(path, init);
}

class ClientQueryBuilder implements PromiseLike<Result> {
  private table: string;
  private action: "select" | "insert" | "update" | "delete" = "select";
  private filters: Filter[] = [];
  private orderBy: Array<{ col: string; dir: "asc" | "desc" }> = [];
  private limitN: number | null = null;
  private payload: Record<string, unknown> | Record<string, unknown>[] | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(table: string) { this.table = table; }

  select(_columns = "*") { return this; }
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
  in(col: string, vals: unknown[]) { this.filters.push({ col, op: "IN", val: vals }); return this; }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy.push({ col, dir: opts?.ascending === false ? "desc" : "asc" });
    return this;
  }
  limit(n: number) { this.limitN = n; return this; }
  single() { this.singleMode = "single"; return this; }
  maybeSingle() { this.singleMode = "maybeSingle"; return this; }

  private applySingle(rows: unknown[]): Result {
    if (this.singleMode === "single") {
      if (rows.length !== 1) return { data: null, error: { message: "No single row", code: "PGRST116" } };
      return { data: rows[0], error: null };
    }
    if (this.singleMode === "maybeSingle") {
      if (rows.length === 0) return { data: null, error: null };
      if (rows.length > 1) return { data: null, error: { message: "Multiple rows", code: "PGRST116" } };
      return { data: rows[0], error: null };
    }
    return { data: rows, error: null };
  }

  private async exec(): Promise<Result> {
    try {
      const basePath = `/api/db/${this.table}`;

      if (this.action === "select") {
        const params = new URLSearchParams();
        for (const f of this.filters) {
          if (f.op === "=") params.append(f.col, String(f.val));
        }
        if (this.orderBy.length) {
          params.append("_order", `${this.orderBy[0].col}:${this.orderBy[0].dir}`);
        }
        if (this.limitN !== null) params.append("_limit", String(this.limitN));

        const res = await apiFetch(`${basePath}?${params}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) return { data: null, error: json };
        return this.applySingle(json.data ?? []);
      }

      if (this.action === "insert") {
        const row = (this.payload as Record<string, unknown>[])[0];
        const res = await apiFetch(basePath, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(row),
        });
        const json = await res.json();
        if (!res.ok) return { data: null, error: json };
        return this.applySingle([json.data ?? row]);
      }

      if (this.action === "update") {
        const idF = this.filters.find((f) => f.col === "id" && f.op === "=");
        if (!idF) return { data: null, error: { message: "Update requires .eq('id', ...)" } };
        const res = await apiFetch(`${basePath}/${idF.val}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(this.payload),
        });
        const json = await res.json();
        if (!res.ok) return { data: null, error: json };
        return { data: null, error: null };
      }

      if (this.action === "delete") {
        const idF = this.filters.find((f) => f.col === "id" && f.op === "=");
        if (!idF) return { data: null, error: { message: "Delete requires .eq('id', ...)" } };
        const res = await apiFetch(`${basePath}/${idF.val}`, { method: "DELETE" });
        const json = await res.json();
        if (!res.ok) return { data: null, error: json };
        return { data: null, error: null };
      }

      return { data: null, error: { message: "Unknown action" } };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { data: null, error: { message: err.message ?? "Network error" } };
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

export function createClient() {
  return {
    from: (table: string) => new ClientQueryBuilder(table),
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