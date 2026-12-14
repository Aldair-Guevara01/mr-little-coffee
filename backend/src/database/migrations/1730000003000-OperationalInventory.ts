import { MigrationInterface, QueryRunner } from 'typeorm';

export class OperationalInventory1730000003000 implements MigrationInterface {
  name = 'OperationalInventory1730000003000';
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE users ADD COLUMN disabled_at timestamptz');
    // Retain historical records, permanently retire the two known shared identities.
    await queryRunner.query("UPDATE users SET disabled_at=now() WHERE email IN ('admin@demo.mrlittlecoffee.invalid','cliente@demo.mrlittlecoffee.invalid')");
    await queryRunner.query('UPDATE sessions SET revoked_at=now() WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE disabled_at IS NOT NULL)');
    await queryRunner.query("UPDATE events SET published=false WHERE seed_key IN ('jazz-2026','cata-2026','barismo-2026','arte-2026','acustica-2026')");
    await queryRunner.query(`CREATE TABLE inventory_balances (
      product_id uuid PRIMARY KEY REFERENCES products(id),
      stock_on_hand integer NOT NULL DEFAULT 0 CHECK(stock_on_hand BETWEEN 0 AND 1000000000),
      reorder_level integer NOT NULL DEFAULT 0 CHECK(reorder_level BETWEEN 0 AND 1000000),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await queryRunner.query(`CREATE TABLE inventory_movements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES products(id),
      actor_id uuid NOT NULL REFERENCES users(id), quantity integer NOT NULL CHECK(quantity <> 0 AND quantity BETWEEN -1000000 AND 1000000),
      balance_after integer NOT NULL CHECK(balance_after BETWEEN 0 AND 1000000000),
      reason varchar(500) NOT NULL CHECK(length(trim(reason)) >= 5), idempotency_key uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(actor_id,idempotency_key)
    )`);
    await queryRunner.query('CREATE INDEX inventory_movements_product_date_idx ON inventory_movements(product_id, created_at DESC, id)');
    await queryRunner.query('CREATE INDEX inventory_movements_date_idx ON inventory_movements(created_at DESC, id)');
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE inventory_movements');
    await queryRunner.query('DROP TABLE inventory_balances');
    // Never reactivate retired credentials on rollback. Authentication independently blocks them.
    await queryRunner.query('ALTER TABLE users DROP COLUMN disabled_at');
  }
}
