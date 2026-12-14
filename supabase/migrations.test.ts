// Runs the real migration files against an in-memory Postgres (PGlite) and checks that
// row level security behaves as promised: nothing is readable without login, other users
// see nothing, and platform_credentials is unreadable from the browser roles.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, migrationFiles } from "./testing/database";

const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";

let db: PGlite;

async function as<T>(
  role: "anon" | "authenticated",
  user: { id: string; email: string } | null,
  run: () => Promise<T>,
): Promise<T> {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user?.id ?? ""]);
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      user ? JSON.stringify({ sub: user.id, email: user.email }) : "",
    ]);
    await db.exec(`set local role ${role}`);
    return await run();
  } finally {
    await db.exec("rollback");
  }
}

const owner = { id: OWNER, email: "Owner@Example.com" };
const stranger = { id: STRANGER, email: "stranger@example.com" };

async function publicTables(): Promise<string[]> {
  const result = await db.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'game_bibliothek' order by 1",
  );
  return result.rows.map((r) => r.tablename);
}

beforeAll(async () => {
  db = await createTestDatabase();

  await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [
    OWNER,
    "owner@example.com",
    STRANGER,
    stranger.email,
  ]);
  await db.exec(
    `insert into game_bibliothek_private.allowed_emails (email, user_id) values ('owner@example.com', '${OWNER}')`,
  );

  // Seed one row per table as the table owner (bypasses RLS like the secret key does).
  await db.exec(`
    insert into game_bibliothek.games (id, user_id, title, normalized_title)
      values ('aaaaaaaa-0000-0000-0000-000000000001', '${OWNER}', 'Demo', 'demo');
    insert into game_bibliothek.devices (id, user_id, platform, kind, label, external_id, source)
      values ('bbbbbbbb-0000-0000-0000-000000000001', '${OWNER}', 'nintendo', 'switch2', 'Switch 2', 'd1', 'demo');
    insert into game_bibliothek.platform_games (id, user_id, game_id, platform, source, external_id, title)
      values ('cccccccc-0000-0000-0000-000000000001', '${OWNER}', 'aaaaaaaa-0000-0000-0000-000000000001', 'nintendo', 'demo', 'demo:1', 'Demo');
    insert into game_bibliothek.playtime_snapshots (user_id, platform_game_id, total_minutes, source)
      values ('${OWNER}', 'cccccccc-0000-0000-0000-000000000001', 10, 'demo');
    insert into game_bibliothek.daily_playtime (user_id, platform_game_id, device_id, play_date, minutes, source)
      values ('${OWNER}', 'cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', '2026-01-01', 30, 'demo');
    insert into game_bibliothek.achievements (user_id, platform_game_id, external_id, name)
      values ('${OWNER}', 'cccccccc-0000-0000-0000-000000000001', 'a1', 'First');
    insert into game_bibliothek.game_user_data (game_id, user_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '${OWNER}');
    insert into game_bibliothek.platform_connections (user_id, adapter_id, platform) values ('${OWNER}', 'steam', 'steam');
    insert into game_bibliothek.platform_credentials (user_id, adapter_id, kind, ciphertext) values ('${OWNER}', 'psn', 'refresh_token', 'v1:x:y');
    insert into game_bibliothek.sync_runs (user_id, mode, trigger) values ('${OWNER}', 'sync', 'local');
    insert into game_bibliothek.app_settings (user_id) values ('${OWNER}');
  `);
});

describe("migrations", () => {
  it("apply cleanly", async () => {
    expect(migrationFiles().length).toBeGreaterThan(0);
    expect((await publicTables()).length).toBeGreaterThanOrEqual(11);
  });

  it("enable row level security on every table", async () => {
    const result = await db.query<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('game_bibliothek', 'game_bibliothek_private') and c.relkind = 'r' and not c.relrowsecurity`);
    expect(result.rows.map((r) => r.relname)).toEqual([]);
  });

  it("define no policy at all for platform_credentials", async () => {
    const result = await db.query(
      "select 1 from pg_policies where schemaname = 'game_bibliothek' and tablename = 'platform_credentials'",
    );
    expect(result.rows).toHaveLength(0);
  });
});

describe("game journal (0012)", () => {
  it("lets the owner write entries, never empty, and keeps them from anyone else", async () => {
    const written = await as("authenticated", owner, async () =>
      (await db.query<{ body: string }>(
        "insert into game_bibliothek.game_journal (game_id, entry_date, body) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-14', 'Endboss geschafft') returning body",
      )).rows,
    );
    expect(written).toEqual([{ body: "Endboss geschafft" }]);
    await expect(
      as("authenticated", owner, () =>
        db.query("insert into game_bibliothek.game_journal (game_id, entry_date, body) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-14', '   ')"),
      ),
    ).rejects.toThrow(/check constraint/);
    const seen = await as("authenticated", stranger, async () => (await db.query("select 1 from game_bibliothek.game_journal")).rows.length);
    expect(seen).toBe(0);
    await expect(
      as("authenticated", stranger, () =>
        db.query("insert into game_bibliothek.game_journal (game_id, entry_date, body) values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-14', 'fremd')"),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("rating and «Durchgespielt am»", () => {
  it("lets the owner save them, a rating only from 1 to 10", async () => {
    const saved = await as("authenticated", owner, async () =>
      (await db.query<{ rating: number; completed_on: string }>(
        "update game_bibliothek.game_user_data set rating = 4, completed_on = '2026-11-20' returning rating, completed_on::text",
      )).rows,
    );
    expect(saved).toEqual([{ rating: 4, completed_on: "2026-11-20" }]);
    await expect(
      as("authenticated", owner, () => db.query("update game_bibliothek.game_user_data set rating = 11")),
    ).rejects.toThrow(/check constraint/);
    const ten = await as("authenticated", owner, async () =>
      (await db.query<{ rating: number }>("update game_bibliothek.game_user_data set rating = 10 returning rating")).rows,
    );
    expect(ten).toEqual([{ rating: 10 }]);
  });

  it("stores a price and how the game was got (0011), nothing negative or made up", async () => {
    const saved = await as("authenticated", owner, async () =>
      (await db.query<{ price_chf: string; acquired_via: string }>(
        "update game_bibliothek.game_user_data set price_chf = 59.90, acquired_via = 'bought' returning price_chf::text, acquired_via",
      )).rows,
    );
    expect(saved).toEqual([{ price_chf: "59.90", acquired_via: "bought" }]);
    await expect(as("authenticated", owner, () => db.query("update game_bibliothek.game_user_data set price_chf = -1"))).rejects.toThrow(
      /check constraint/,
    );
    await expect(
      as("authenticated", owner, () => db.query("update game_bibliothek.game_user_data set acquired_via = 'stolen'")),
    ).rejects.toThrow(/check constraint/);
  });

  it("knows the status «Post-Game», but no made-up status", async () => {
    const saved = await as("authenticated", owner, async () =>
      (await db.query<{ status: string }>("update game_bibliothek.game_user_data set status = 'postgame' returning status")).rows,
    );
    expect(saved).toEqual([{ status: "postgame" }]);
    await expect(
      as("authenticated", owner, () => db.query("update game_bibliothek.game_user_data set status = 'finished'")),
    ).rejects.toThrow(/check constraint/);
  });

  it("keeps them unreadable for another user", async () => {
    const rows = await as("authenticated", stranger, async () =>
      (await db.query("update game_bibliothek.game_user_data set rating = 1 returning game_id")).rows.length,
    );
    expect(rows).toBe(0);
  });
});

describe("sharing a project with another app", () => {
  it("leaves the other app's tables and rights untouched", async () => {
    const rights = await db.query<{ anon: boolean; authenticated: boolean; rows: number }>(`
      select has_table_privilege('anon', 'public.other_app_table', 'select') as anon,
             has_table_privilege('authenticated', 'public.other_app_table', 'insert') as authenticated,
             (select count(*)::int from public.other_app_table) as rows`);
    expect(rights.rows[0]).toEqual({ anon: true, authenticated: true, rows: 1 });
  });

  it("creates nothing in the public schema", async () => {
    const tables = await db.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public'",
    );
    expect(tables.rows.map((r) => r.tablename)).toEqual(["other_app_table"]);
    const functions = await db.query(
      "select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'",
    );
    expect(functions.rows).toHaveLength(0);
  });

  it("can be removed completely", async () => {
    await db.exec("begin");
    await db.exec("drop schema game_bibliothek cascade; drop schema game_bibliothek_private cascade;");
    const left = await db.query("select 1 from pg_namespace where nspname like 'game_bibliothek%'");
    const other = await db.query("select 1 from public.other_app_table");
    await db.exec("rollback");
    expect(left.rows).toHaveLength(0);
    expect(other.rows).toHaveLength(1);
  });
});

describe("row level security", () => {
  it("shows nothing without login (anon)", async () => {
    for (const table of await publicTables()) {
      const outcome = await as("anon", null, async () => {
        try {
          const r = await db.query(`select * from game_bibliothek.${table}`);
          return r.rows.length;
        } catch {
          return "denied";
        }
      });
      expect(outcome === "denied" || outcome === 0, `anon can read ${table}`).toBe(true);
    }
  });

  it("lets the allowed user read their own rows", async () => {
    const readable = [
      "games",
      "devices",
      "platform_games",
      "playtime_snapshots",
      "daily_playtime",
      "achievements",
      "game_user_data",
      "platform_connections",
      "sync_runs",
      "app_settings",
    ];
    for (const table of readable) {
      const count = await as("authenticated", owner, async () => {
        const r = await db.query(`select * from game_bibliothek.${table}`);
        return r.rows.length;
      });
      expect(count, `owner cannot read ${table}`).toBe(1);
    }
  });

  it("shows nothing to another logged-in user", async () => {
    for (const table of await publicTables()) {
      const outcome = await as("authenticated", stranger, async () => {
        try {
          const r = await db.query(`select * from game_bibliothek.${table}`);
          return r.rows.length;
        } catch {
          return "denied";
        }
      });
      expect(outcome === "denied" || outcome === 0, `stranger can read ${table}`).toBe(true);
    }
  });

  it("counts the account, not the e-mail in the token (0010): the owner keeps access after changing it", async () => {
    const count = await as(
      "authenticated",
      { id: OWNER, email: "someone-else@example.com" },
      async () => (await db.query("select * from game_bibliothek.games")).rows.length,
    );
    expect(count).toBe(1);
  });

  it("keeps platform_credentials unreadable and unwritable, even for the owner", async () => {
    for (const sql of [
      "select * from game_bibliothek.platform_credentials",
      `insert into game_bibliothek.platform_credentials (user_id, adapter_id, kind, ciphertext) values ('${OWNER}', 'x', 'y', 'z')`,
      "update game_bibliothek.platform_credentials set ciphertext = 'hacked'",
      "delete from game_bibliothek.platform_credentials",
    ]) {
      await expect(as("authenticated", owner, () => db.query(sql)), sql).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("does not let the browser write connection status or sync runs", async () => {
    await expect(
      as("authenticated", owner, () =>
        db.query("update game_bibliothek.platform_connections set status = 'ok'"),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as("authenticated", owner, () =>
        db.query(
          `insert into game_bibliothek.sync_runs (user_id, mode, trigger) values ('${OWNER}', 'sync', 'manual')`,
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("does not let a user write rows for someone else", async () => {
    await expect(
      as("authenticated", stranger, () =>
        db.query(
          `insert into game_bibliothek.games (user_id, title, normalized_title) values ('${OWNER}', 'x', 'x')`,
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as("authenticated", stranger, () =>
        db.query(
          `insert into game_bibliothek.games (user_id, title, normalized_title) values ('${STRANGER}', 'x', 'x')`,
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("does not expose the allowed e-mail list", async () => {
    await expect(
      as("authenticated", owner, () => db.query("select * from game_bibliothek_private.allowed_emails")),
    ).rejects.toThrow(/permission denied/);
  });

  it("gives the API roles no use of the private schema, yet the policies still work", async () => {
    const usage = await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(`
      select has_schema_privilege('anon', 'game_bibliothek_private', 'usage') as anon,
             has_schema_privilege('authenticated', 'game_bibliothek_private', 'usage') as authenticated,
             has_schema_privilege('service_role', 'game_bibliothek_private', 'usage') as service`);
    expect(usage.rows[0]).toEqual({ anon: false, authenticated: false, service: true });
    await expect(
      as("authenticated", owner, () => db.query("select game_bibliothek_private.is_allowed_user()")),
    ).rejects.toThrow(/permission denied/);
    // The owner still reads their rows: the policies call is_allowed_user() by its id.
    const rows = await as("authenticated", owner, () => db.query("select 1 from game_bibliothek.games"));
    expect(rows.rows).toHaveLength(1);
  });

  it("lets only the service role ask whether an e-mail is allowed", async () => {
    const asService = async (email: string) => {
      await db.exec("begin");
      try {
        await db.exec("set local role service_role");
        const r = await db.query<{ ok: boolean }>(
          "select game_bibliothek.is_allowed_email($1) as ok",
          [email],
        );
        return r.rows[0]!.ok;
      } finally {
        await db.exec("rollback");
      }
    };
    expect(await asService("OWNER@example.com")).toBe(true);
    expect(await asService("stranger@example.com")).toBe(false);
    for (const role of ["anon", "authenticated"] as const) {
      await expect(
        as(role, role === "anon" ? null : owner, () =>
          db.query("select game_bibliothek.is_allowed_email('owner@example.com')"),
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("binds the allow list to the account, not only to the e-mail (0010)", async () => {
    // A second account that registered the allowed address gets nothing: the entry names the owner's account
    const impostor = { id: "33333333-3333-3333-3333-333333333333", email: "owner@example.com" };
    await db.query("insert into auth.users (id, email) values ($1, $2) on conflict do nothing", [impostor.id, "owner@example.com"]);
    const rows = await as("authenticated", impostor, () => db.query("select 1 from game_bibliothek.games"));
    expect(rows.rows).toHaveLength(0);
    // An entry without an account allows nobody
    await db.exec("insert into game_bibliothek_private.allowed_emails (email) values ('later@example.com')");
    const later = await as("authenticated", { id: STRANGER, email: "later@example.com" }, () =>
      db.query("select 1 from game_bibliothek.games"),
    );
    expect(later.rows).toHaveLength(0);
    await db.exec("delete from game_bibliothek_private.allowed_emails where email = 'later@example.com'");
  });

  it("lets only the service role list the allowed accounts", async () => {
    await db.exec("begin");
    try {
      await db.exec("set local role service_role");
      const ids = await db.query<{ id: string }>("select game_bibliothek.allowed_user_ids() as id");
      expect(ids.rows.map((r) => r.id)).toEqual([OWNER]);
      const ok = await db.query<{ ok: boolean }>("select game_bibliothek.is_allowed_user_id($1) as ok", [OWNER]);
      expect(ok.rows[0]!.ok).toBe(true);
    } finally {
      await db.exec("rollback");
    }
    for (const role of ["anon", "authenticated"] as const) {
      await expect(
        as(role, role === "anon" ? null : owner, () => db.query("select game_bibliothek.allowed_user_ids()")),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("no longer has delete_demo_data() (dropped in 0004)", async () => {
    const found = await db.query("select 1 from pg_proc where proname = 'delete_demo_data'");
    expect(found.rows).toHaveLength(0);
  });
});
