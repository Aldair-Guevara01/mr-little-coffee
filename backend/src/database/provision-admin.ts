import 'reflect-metadata';
import 'dotenv/config';
import { hash } from 'bcryptjs';
import { isEmail } from 'class-validator';
import { DataSource } from 'typeorm';
import { Session, User } from './entities';
import { createDataSource } from './data-source';
import { isRetiredIdentity } from '../retired-identities';

export function adminInput(env: NodeJS.ProcessEnv = process.env) {
  const name = env.ADMIN_NAME?.trim() ?? '';
  const email = env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
  const password = env.ADMIN_PASSWORD ?? '';
  if (name.length < 2 || name.length > 100) throw new Error('ADMIN_NAME debe tener entre 2 y 100 caracteres.');
  if (!isEmail(email) || email.length > 254 || isRetiredIdentity(email) || email.endsWith('.invalid')) throw new Error('ADMIN_EMAIL debe ser un correo propio válido.');
  if (password.length < 14 || Buffer.byteLength(password,'utf8') > 72 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^a-zA-Z0-9\s]/.test(password) || /1234|password|contrase[nñ]a|admin|demostraci[oó]n/i.test(password)) throw new Error('ADMIN_PASSWORD requiere 14 caracteres, mayúscula, minúscula, número y símbolo; no admite claves previsibles y el máximo es 72 bytes.');
  if (env.ADMIN_REPLACE !== undefined && !['true','false'].includes(env.ADMIN_REPLACE)) throw new Error('ADMIN_REPLACE solo acepta true o false.');
  return {name,email,password,replace:env.ADMIN_REPLACE === 'true'};
}
export async function provisionAdmin(db: DataSource, input: ReturnType<typeof adminInput>) {
  const passwordHash = await hash(input.password,12);
  return db.transaction(async manager => {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`provision-admin:${input.email}`]);
    const repo = manager.getRepository(User);
    const existing = await repo.findOneBy({email:input.email});
    if (existing && !input.replace) throw new Error('La cuenta ya existe. Usa ADMIN_REPLACE=true únicamente para cambiar su acceso de forma intencional.');
    const user = await repo.save(Object.assign(existing ?? repo.create({phone:null}),{name:input.name,email:input.email,passwordHash,role:'admin' as const,disabledAt:null}));
    if (existing) await manager.getRepository(Session).update({userId:user.id},{revokedAt:new Date()});
    return {id:user.id,email:user.email};
  });
}
async function main() {
  const input = adminInput();
  if (!process.env.DATABASE_URL) throw new Error('Define DATABASE_URL antes de crear la cuenta.');
  const db = createDataSource(process.env.DATABASE_URL);
  await db.initialize();
  try { const user=await provisionAdmin(db,input); console.log(`Cuenta administrativa preparada: ${user.email} (${user.id}).`); }
  finally { await db.destroy(); }
}
if (require.main === module) main().catch(error=>{ console.error(error instanceof Error && error.message.startsWith('ADMIN_') || error instanceof Error && /^(La cuenta|Define DATABASE_URL)/.test(error.message) ? (error as Error).message : 'No se pudo preparar la cuenta. Verifica la conexión y las migraciones.'); process.exitCode=1; });
