// Local persistent runtime. No example accounts, sample bookings, or generated events.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('../backend/node_modules/pg');
const root = path.resolve(__dirname, '..');
const local = path.join(root, '.local');
const runtimePath = path.join(local, 'site-runtime.json');
const secret = () => crypto.randomBytes(32).toString('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const save = runtime => fs.writeFileSync(runtimePath, JSON.stringify(runtime, null, 2) + '\n', {mode: 0o600});
async function prepare() {
  fs.mkdirSync(local, {recursive: true});
  const password = fs.readFileSync(path.join(local,'pg-password'), 'utf8').trim();
  const pg = new Client({host:'127.0.0.1',port:55432,user:'coffee_test',password,database:'postgres'});
  await pg.connect();
  try {
    let runtime;
    if (fs.existsSync(runtimePath)) runtime = read(runtimePath);
    else {
      const existing = await pg.query("SELECT 1 FROM pg_roles WHERE rolname='coffee_app'");
      if (existing.rowCount) throw new Error('Ya existe coffee_app. Restaura .local/site-runtime.json antes de continuar; no se sustituirán sus credenciales.');
      const appPassword = secret();
      runtime = {databaseUrl:`postgresql://coffee_app:${appPassword}@127.0.0.1:55432/coffee_app`,jwtSecret:secret(),csrfSecret:secret(),initialized:false};
      await pg.query('CREATE ROLE coffee_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ' + require('../backend/node_modules/pg').escapeLiteral(appPassword));
      save(runtime);
    }
    const exists = await pg.query("SELECT 1 FROM pg_database WHERE datname='coffee_app'");
    if (!exists.rowCount) await pg.query('CREATE DATABASE coffee_app OWNER coffee_app');
    const envPath = path.join(root, 'backend/.env');
    let environment = fs.existsSync(envPath) ? fs.readFileSync(envPath,'utf8') : '';
    if (environment && !fs.existsSync(path.join(local,'backend-env-before-operational'))) fs.writeFileSync(path.join(local,'backend-env-before-operational'),environment,{mode:0o600});
    const values = {DATABASE_URL:runtime.databaseUrl,JWT_SECRET:runtime.jwtSecret,CSRF_SECRET:runtime.csrfSecret,CORS_ORIGINS:'http://localhost:3000',PORT:'4000',NODE_ENV:'development'};
    environment = environment.split(/\r?\n/).filter(line=>!/^DEMO_ACCOUNTS_ENABLED=/.test(line)).join('\n');
    for (const [key,value] of Object.entries(values)) {
      const pattern=new RegExp('^'+key+'=.*$','m');
      environment=pattern.test(environment)?environment.replace(pattern,key+'='+value):environment.trimEnd()+'\n'+key+'='+value+'\n';
    }
    fs.writeFileSync(envPath,environment.trimEnd()+'\n',{mode:0o600});
    console.log('Entorno operativo preparado: coffee_app; credenciales privadas en .local.');
  } finally {await pg.end();}
}
async function initializeCatalog() {
  const runtime=read(runtimePath);
  if(runtime.initialized) return console.log('Catálogo existente conservado; no se vuelve a sembrar al iniciar.');
  const pg=new Client({connectionString:runtime.databaseUrl});await pg.connect();
  try {
    // Fresh installations start with categories only; the owner creates real products.
    const {createDataSource}=require('../backend/dist/database/data-source');
    const {seedDatabase}=require('../backend/dist/database/seed');
    const db=createDataSource(runtime.databaseUrl);await db.initialize();try{await seedDatabase(db);}finally{await db.destroy();}
    runtime.initialized=true;save(runtime);
  } finally {await pg.end();}
}
(process.argv[2]==='initialize'?initializeCatalog():prepare()).catch(error=>{console.error(error.message?.replace(/postgres(?:ql)?:\/\/[^\s]+/gi,'[conexión privada]')||'No se pudo preparar el entorno.');process.exitCode=1;});
