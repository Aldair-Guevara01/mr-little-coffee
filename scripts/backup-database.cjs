const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
async function main() {
  const runtimeFile = path.join(root, '.local/site-runtime.json');
  const connection = process.env.DATABASE_URL || (fs.existsSync(runtimeFile) ? JSON.parse(fs.readFileSync(runtimeFile, 'utf8').replace(/^\uFEFF/, '')).databaseUrl : '');
  const url = new URL(connection);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Se requiere PostgreSQL.');
  const installed = path.join(process.env.ProgramFiles || '', 'PostgreSQL');
  const bin = process.env.POSTGRES_BIN || fs.readdirSync(installed).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(version=>path.join(installed,version,'bin')).find(candidate=>fs.existsSync(path.join(candidate,'pg_dump.exe')));
  if (!bin) throw new Error('Define POSTGRES_BIN con la carpeta de PostgreSQL.');
  const directory = path.join(root, '.local/backups', new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(directory, { recursive: true });
  const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGSSLMODE: url.searchParams.get('sslmode') || 'prefer' };
  const output = path.join(directory, 'database.dump');
  const dump = spawnSync(path.join(bin, 'pg_dump.exe'), ['--format=custom', '--no-owner', '--no-acl', '--exclude-table-data=public.sessions', '--exclude-table-data=public.request_limits', '--file', output], { env, encoding: 'utf8', windowsHide: true });
  if (dump.error || dump.status !== 0) throw new Error('No se pudo respaldar la base de datos.');
  const uploads = path.join(root, '.local/uploads');
  if (fs.existsSync(uploads)) await fs.promises.cp(uploads, path.join(directory, 'uploads'), { recursive: true });
  const manifest = { createdAt: new Date().toISOString(), database: 'database.dump', uploads: fs.existsSync(uploads) ? 'uploads' : null, excludes: ['sessions', 'request_limits'] };
  fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('Copia privada guardada en ' + directory);
}
main().catch(error => { console.error(error instanceof Error && error.message.startsWith('Define POSTGRES_BIN') ? error.message : 'No se pudo completar la copia de seguridad. Verifica PostgreSQL y la conexión.'); process.exitCode = 1; });
