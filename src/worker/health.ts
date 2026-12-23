/** Which build is running, once its database has answered too. */
export async function health(db: D1Database) {
  await db.prepare('SELECT 1 FROM lists LIMIT 1').run();
  return { ok: true, version: VERSION };
}
