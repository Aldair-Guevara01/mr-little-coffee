const path = require('node:path');
const root = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'production';
process.env.NEXT_TELEMETRY_DISABLED = '1';
process.env.NEXT_LOCAL_BUILD = '';
process.env.NEXT_VERIFY = '';
process.env.PORT ||= '10000';
process.env.API_INTERNAL_URL = `http://127.0.0.1:${process.env.PORT}/api`;
process.env.CORS_ORIGINS ||= process.env.RENDER_EXTERNAL_URL || '';

async function main() {
  const { loadConfig } = require('../backend/dist/config');
  const config = loadConfig();
  if (!config.origins.length || config.origins.some(origin => !origin.startsWith('https://'))) {
    throw new Error('Producción requiere CORS_ORIGINS con el origen HTTPS público del sitio.');
  }
  if (process.env.PRODUCT_PHOTO_STORAGE !== 'database') {
    throw new Error('Este despliegue requiere PRODUCT_PHOTO_STORAGE=database para conservar las fotos.');
  }
  const { createDataSource } = require('../backend/dist/database/data-source');
  const { User } = require('../backend/dist/database/entities');
  const { IsNull } = require('../backend/node_modules/typeorm');
  const { seedDatabase } = require('../backend/dist/database/seed');
  const db = createDataSource(config.databaseUrl);
  await db.initialize();
  try {
    await db.runMigrations({ transaction: 'all' });
    await seedDatabase(db);
    // Provision only a new administrator; redeployments never reset a password.
    if (process.env.ADMIN_EMAIL && !(await db.getRepository(User).findOneBy({ email: process.env.ADMIN_EMAIL.trim().toLowerCase() }))) {
      const { adminInput, provisionAdmin } = require('../backend/dist/database/provision-admin');
      await provisionAdmin(db, { ...adminInput(), replace: false });
    }
    if (!(await db.getRepository(User).countBy({ role: 'admin', disabledAt: IsNull() }))) {
      throw new Error('Prepara una cuenta administrativa antes de publicar el sitio.');
    }
  } finally { await db.destroy(); }

  const next = require('../frontend/node_modules/next');
  const frontend = next({ dev: false, dir: path.join(root, 'frontend'), hostname: '0.0.0.0', port: config.port });
  await frontend.prepare();
  const handle = frontend.getRequestHandler();
  const { createApplication } = require('../backend/dist/app');
  const app = await createApplication(false, (request, response, nextMiddleware) => {
    void handle(request, response).catch(nextMiddleware);
  });
  await app.listen(config.port, '0.0.0.0');
  console.log('Little Coffee listo: sitio y API en un único puerto.');
}
main().catch(error => {
  // Do not expose connection URLs, database queries or server credentials.
  console.error(error instanceof Error && /^(Producción requiere|Este despliegue requiere|Prepara una cuenta|Define |Configuración inválida)/.test(error.message)
    ? error.message : 'No se pudo iniciar Little Coffee. Revisa la configuración y la conexión a PostgreSQL.');
  process.exit(1);
});
