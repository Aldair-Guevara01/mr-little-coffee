import { MigrationInterface, QueryRunner } from 'typeorm';

export class ErpOperations1730000002000 implements MigrationInterface {
  name = 'ErpOperations1730000002000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE contact_messages
        ADD COLUMN status varchar(20) NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_progress','resolved')),
        ADD COLUMN internal_note varchar(2000) NOT NULL DEFAULT '',
        ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
      CREATE INDEX contact_messages_status_date_idx ON contact_messages(status, created_at DESC);
      CREATE TABLE admin_activity (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_id uuid NOT NULL REFERENCES users(id),
        action varchar(40) NOT NULL,
        entity_type varchar(40) NOT NULL,
        entity_id uuid NOT NULL,
        details jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX admin_activity_date_idx ON admin_activity(created_at DESC, id);
      CREATE INDEX admin_activity_entity_idx ON admin_activity(entity_type, entity_id);
    `);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE admin_activity; ALTER TABLE contact_messages DROP COLUMN updated_at, DROP COLUMN internal_note, DROP COLUMN status');
  }
}
