import type { DbLike, entitlements } from './index';

export type AccessKind = 'tier' | 'post' | 'product' | 'course';

/** Ob es dieses Angebot beim Creator gibt und es veröffentlicht ist. */
export async function isOffered(
  tx: DbLike,
  creator_id: string,
  { resource_type, resource_id: id }: { resource_type: AccessKind; resource_id: string },
) {
  const where = { id, creator_id, status: 'published' };
  const found = await {
    tier: () => tx.tiers.count({ where }),
    post: () => tx.posts.count({ where: { ...where, deleted_at: null } }),
    product: () => tx.products.count({ where: { ...where, deleted_at: null } }),
    course: () => tx.courses.count({ where }),
  }[resource_type]();
  return found > 0;
}

/** Gibt Zugang von Hand oder durch eine Automation. Ergibt null, wenn die Person ihn auf diesem Weg schon hat. */
export async function giveAccess(
  tx: DbLike,
  access: {
    creator_id: string;
    user_id: string;
    resource_type: AccessKind;
    resource_id: string;
    ends_at: Date | null;
  },
): Promise<entitlements | null> {
  const { ends_at, ...target } = access;
  const known = await tx.entitlements.count({
    where: {
      ...target,
      source_type: 'manual',
      revoked_at: null,
      OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }],
    },
  });
  if (known) return null;
  return tx.entitlements.create({ data: { ...target, source_type: 'manual', ends_at } });
}
