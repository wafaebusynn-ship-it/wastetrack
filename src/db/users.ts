import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

const INITIAL_ADMIN_EMAIL = 'wafaemounchid@gmail.com';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({
          email,
          displayName: displayName ?? existing[0].displayName,
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const countResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);
    const isFirstUser = (countResult[0]?.count ?? 0) === 0;
    const role =
      email.toLowerCase() === INITIAL_ADMIN_EMAIL || isFirstUser
        ? 'Administrator'
        : 'Standard User';

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? email.split('@')[0],
        role,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getAllUsers() {
  try {
    return await db.select().from(users);
  } catch (error) {
    console.error('Failed to query users:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function updateUserRole(userId: number, role: 'Administrator' | 'Standard User') {
  try {
    const updated = await db
      .update(users)
      .set({ role })
      .where(eq(users.id, userId))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    console.error('Failed to update user role:', error);
    throw new Error('Failed to update user role.', { cause: error });
  }
}
