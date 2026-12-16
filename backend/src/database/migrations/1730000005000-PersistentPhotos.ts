import { MigrationInterface, QueryRunner } from 'typeorm';

export class PersistentPhotos1730000005000 implements MigrationInterface {
  name = 'PersistentPhotos1730000005000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE product_photos (
      name varchar(41) PRIMARY KEY CHECK (name ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\\.webp$'),
      data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 5242880),
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE product_photos');
  }
}
