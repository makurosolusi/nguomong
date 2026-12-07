/**
 * Dev-only mock of `/api/session` and `/api/admin/*` so the admin pages can be built and QA'd without a claimed instance.
 *   MOCK_ROLE=admin|super_admin MOCK_PORT=3200 bun src/client/features/admin/dev/mock-admin.ts   (then open /admin)
 * State lives in memory; the policy is the server's own `canManage`. Nothing here is imported by production code.
 */
import { Elysia } from "elysia";
import { BanBodySchema, CreateUserBodySchema, RejectBodySchema, UserListQuerySchema, type AdminUser } from "../../../../shared/admin.schema";
import { ROLES, type Role } from "../../../../shared/roles";
import { canManage } from "../../../../server/guards/policy";
import { WEB_ROUTES } from "../../../../server/web";

const DAY_MS = 86_400_000;
const SELF_ID = "u-self";
const NAMES = ["Ana Putri", "Budi Santoso", "Citra Lestari", "Dimas Prakoso", "Eka Wijaya", "Fajar Nugroho", "Gita Maharani", "Hadi Kusuma", "Indah Permata", "Joko Widodo", "Kirana Dewi", "Lukman Hakim", "Maya Sari", "Nanda Pratama", "Oka Mahendra", "Putu Ayu", "Rani Anggraini", "Surya Atmaja", "Tika Handayani", "Umar Faruq"];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (status: number, code: string, message: string) => json({ error: { message, type: "invalid_request_error", param: null, code } }, status);

function seed(selfRole: Role): AdminUser[] {
  const now = Date.now();
  const users: AdminUser[] = NAMES.flatMap((name, i) =>
    [0, 1].map((n) => {
      const role: Role = i === 3 && n === 0 ? "admin" : "user";
      return {
        id: `u-${i}-${n}`, name: n ? `${name} Jr` : name, email: `${name.split(" ")[0]?.toLowerCase()}${n || ""}@example.com`, image: null, role, approvalStatus: i % 7 === 3 && n === 1 ? "pending" : "approved", emailVerified: true,
        banned: (i + n) % 9 === 0, banReason: (i + n) % 9 === 0 ? "Spam requests" : null, banExpires: (i + n) % 18 === 0 ? now + 7 * DAY_MS : null, createdAt: now - (i * 2 + n) * DAY_MS,
      };
    }),
  );
  users.unshift({ id: SELF_ID, name: "Demo Admin", email: "demo@example.com", image: null, role: selfRole, approvalStatus: "approved", emailVerified: true, banned: false, banReason: null, banExpires: null, createdAt: now - 90 * DAY_MS });
  users.push({ id: "u-dev", name: "Platform Developer", email: "dev@example.com", image: null, role: "super_admin", approvalStatus: "approved", emailVerified: true, banned: false, banReason: null, banExpires: null, createdAt: now - 120 * DAY_MS });
  return users;
}

export function createMockAdminApp(selfRole: Role = "admin", opts: { failNext?: () => boolean } = {}) {
  let users = seed(selfRole);
  const self = { id: SELF_ID, role: selfRole };
  const find = (id: string) => users.find((u) => u.id === id);
  const forbid = (id: string, action: "ban" | "unban" | "delete" | "approve" | "reject") => {
    const target = find(id);
    if (!target) return fail(404, "user_not_found", "No such user.");
    if (!canManage(self, target, action)) return fail(403, "forbidden", `You may not ${action} this account.`);
    if (opts.failNext?.()) return fail(500, "server_error", "Simulated server failure.");
    return target;
  };

  return new Elysia({ serve: { routes: WEB_ROUTES } })
    .get("/api/session", () =>
      json({ instance: "claimed", impersonatedBy: null, user: { id: SELF_ID, name: "Demo Admin", email: "demo@example.com", role: selfRole, approvalStatus: "approved", locale: null, theme: null } }),
    )
    .get("/api/admin/stats", () => {
      const byRole = Object.fromEntries(ROLES.map((r) => [r, users.filter((u) => u.role === r).length]));
      return json({ users: { total: users.length, byRole, banned: users.filter((u) => u.banned).length }, pendingCount: users.filter((u) => u.approvalStatus === "pending" && !u.banned).length, usage: { today: { requests: 1840, chars: 912_400, audioMs: 5_220_000 }, last7d: { requests: 9120, chars: 6_100_000, audioMs: 41_800_000 } } });
    })
    .get("/api/admin/users", ({ request }) => {
      const q = UserListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
      const needle = q.search?.toLowerCase();
      let rows = users.filter((u) => (!needle || u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)) && (!q.role || u.role === q.role) && (q.banned === undefined || u.banned === q.banned) && (q.approval === undefined || (q.approval === "pending" ? u.approvalStatus === "pending" && !u.banned : u.approvalStatus === q.approval)));
      const dir = q.order === "asc" ? 1 : -1;
      rows = rows.sort((a, b) => (a[q.sort] < b[q.sort] ? -dir : a[q.sort] > b[q.sort] ? dir : 0));
      return json({ items: rows.slice(q.offset, q.offset + q.limit), total: rows.length, limit: q.limit, offset: q.offset });
    })
    .post("/api/admin/users", async ({ request }) => {
      const body = CreateUserBodySchema.parse(await request.json());
      if (body.role !== "user" && selfRole !== "super_admin") return fail(403, "forbidden", "Only a super_admin can create elevated accounts.");
      if (users.some((u) => u.email === body.email)) return fail(409, "email_taken", "An account with this email already exists.");
      const id = crypto.randomUUID();
      users.push({ id, name: body.name, email: body.email, image: null, role: body.role, approvalStatus: "approved", emailVerified: true, banned: false, banReason: null, banExpires: null, createdAt: Date.now() });
      return json({ id, email: body.email, name: body.name, role: body.role }, 201);
    })
    .post("/api/admin/users/:id/ban", async ({ request, params }) => {
      const t = forbid(params.id, "ban");
      if (t instanceof Response) return t;
      const body = BanBodySchema.parse(await request.json());
      Object.assign(t, { banned: true, banReason: body.reason ?? null, banExpires: body.expiresInDays ? Date.now() + body.expiresInDays * DAY_MS : null });
      return json({ ok: true });
    })
    .post("/api/admin/users/:id/approve", ({ params }) => {
      const t = forbid(params.id, "approve");
      if (t instanceof Response) return t;
      t.approvalStatus = "approved";
      return json({ ok: true });
    })
    .post("/api/admin/users/:id/reject", async ({ request, params }) => {
      const t = forbid(params.id, "reject");
      if (t instanceof Response) return t;
      if (t.approvalStatus !== "pending") return fail(409, "not_pending", "Only a pending account can be rejected.");
      const body = RejectBodySchema.parse(await request.json());
      Object.assign(t, { banned: true, banReason: body.reason ?? null, banExpires: null });
      return json({ ok: true });
    })
    .post("/api/admin/users/:id/unban", ({ params }) => {
      const t = forbid(params.id, "unban");
      if (t instanceof Response) return t;
      Object.assign(t, { banned: false, banReason: null, banExpires: null });
      return json({ ok: true });
    })
    .delete("/api/admin/users/:id", ({ params }) => {
      const t = forbid(params.id, "delete");
      if (t instanceof Response) return t;
      users = users.filter((u) => u.id !== t.id);
      return json({ ok: true });
    })
    .get("/api/admin/usage", ({ request }) => {
      const sp = new URL(request.url).searchParams;
      const limit = Number(sp.get("limit") ?? 20);
      const offset = Number(sp.get("offset") ?? 0);
      const scale = { today: 1, "7d": 7, "30d": 30, "90d": 90 }[sp.get("range") ?? "7d"] ?? 7;
      const rows = users.slice(0, 33).map((u, i) => ({ userId: u.id, name: u.name, email: u.email, requests: Math.round((400 - i * 11) * scale), chars: (400 - i * 11) * scale * 520, audioMs: (400 - i * 11) * scale * 3100, errors: i % 4 === 0 ? i : 0 }));
      rows.push({ userId: null as unknown as string, name: null as unknown as string, email: null as unknown as string, requests: 12 * scale, chars: 6000 * scale, audioMs: 30_000 * scale, errors: 0 });
      return json({ items: rows.slice(offset, offset + limit), total: rows.length, limit, offset });
    });
}

if (import.meta.main) {
  const port = Number(process.env.MOCK_PORT ?? 3200);
  const role = process.env.MOCK_ROLE === "super_admin" ? "super_admin" : "admin";
  const app = createMockAdminApp(role).listen(port);
  console.log(`mock admin API on http://localhost:${app.server?.port ?? port}/admin  (role=${role})`);
}
