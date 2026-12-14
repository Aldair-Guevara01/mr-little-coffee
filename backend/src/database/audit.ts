import { EntityManager } from 'typeorm';
import { AdminActivity } from './entities';

/** Called inside the same transaction as the operation; never stores secrets or message bodies. */
export async function audit(manager: EntityManager, actorId: string, action: string, entityType: string, entityId: string, details: Record<string, unknown> = {}) {
  const repo = manager.getRepository(AdminActivity);
  const entry = repo.create();
  Object.assign(entry, { actorId, action, entityType, entityId, details });
  await repo.save(entry);
}
