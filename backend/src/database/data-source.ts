import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { entities } from './entities';
import { InitialSchema1730000000000 } from './migrations/1730000000000-InitialSchema';
import { AdminRole1730000001000 } from './migrations/1730000001000-AdminRole';
import { ErpOperations1730000002000 } from './migrations/1730000002000-ErpOperations';
import { OperationalInventory1730000003000 } from './migrations/1730000003000-OperationalInventory';
import { BookingSettings1730000004000 } from './migrations/1730000004000-BookingSettings';
import { PersistentPhotos1730000005000 } from './migrations/1730000005000-PersistentPhotos';

export function createDataSource(url: string, schema = process.env.DATABASE_SCHEMA): DataSource {
  if (schema && !/^[a-z][a-z0-9_]{0,62}$/.test(schema)) throw new Error('DATABASE_SCHEMA inválido.');
  return new DataSource({ type: 'postgres', url, schema, entities, migrations: [InitialSchema1730000000000, AdminRole1730000001000, ErpOperations1730000002000, OperationalInventory1730000003000, BookingSettings1730000004000, PersistentPhotos1730000005000], synchronize: false, logging: false, extra: { max: 5, connectionTimeoutMillis: 15000, ...(schema ? { options: `-c search_path=${schema},public` } : {}) } });
}
