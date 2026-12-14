import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingSettings1730000004000 implements MigrationInterface {
  name = 'BookingSettings1730000004000';
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`CREATE TABLE booking_settings (
      id uuid PRIMARY KEY CHECK(id='00000000-0000-4000-8000-000000000001'::uuid),
      settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object'),
      revision integer NOT NULL CHECK(revision>=0),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
  }
  async down(queryRunner: QueryRunner) { await queryRunner.query('DROP TABLE booking_settings'); }
}
