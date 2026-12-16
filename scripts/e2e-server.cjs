const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const report = error => console.error(error.message?.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[test connection]') || 'No se pudo completar el servidor E2E.');
async function main() {
  const url=await require('./test-database.cjs').testDatabase(process.env.E2E_DATABASE_URL);
  if(!/test/i.test(new URL(url).pathname)) throw new Error('E2E_DATABASE_URL debe apuntar a una base exclusiva de pruebas.');
  const schema='e2e_'+randomUUID().replaceAll('-','');
  const uploadRoot=path.join(root,'.local/e2e-uploads',schema);
  Object.assign(process.env,{DATABASE_URL:url,DATABASE_SCHEMA:schema,NODE_ENV:'test',CORS_ORIGINS:'http://localhost:3100',JWT_SECRET:'isolated-e2e-jwt-secret-'.repeat(3),CSRF_SECRET:'isolated-e2e-csrf-secret-'.repeat(3),PORT:'4100',COOKIE_SAME_SITE:'lax'});
  process.env.UPLOAD_ROOT=uploadRoot;
  const shared=process.env.E2E_SHARED_SERVER==='1';
  process.env.PRODUCT_PHOTO_STORAGE=shared?'database':'filesystem';
  const {createDataSource}=require('../backend/dist/database/data-source');
  const {seedDatabase}=require('../backend/dist/database/seed');
  const {provisionAdmin}=require('../backend/dist/database/provision-admin');
  const control=createDataSource(url,'public');
  let db,app,child,frontend,closing;
  let schemaCreated=false;
  function close(){
    if(closing)return closing;
    closing=Promise.resolve().then(async()=>{
      const failures=[];
      const attempt=async operation=>{try{await operation();}catch(error){failures.push(error);}};
      if(child && child.exitCode===null && !child.killed)await attempt(()=>child.kill());
      if(app)await attempt(()=>app.close());
      if(frontend)await attempt(()=>frontend.close());
      if(db?.isInitialized)await attempt(()=>db.destroy());
      if(control.isInitialized){
        if(schemaCreated)await attempt(()=>control.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`));
        await attempt(()=>control.destroy());
      }
      await attempt(()=>fs.promises.rm(uploadRoot,{recursive:true,force:true}));
      if(failures.length)throw failures[0];
    });
    return closing;
  }
  function shutdown(code){process.exitCode=code;void close().catch(error=>{report(error);process.exitCode=1;});}
  try{
  fs.mkdirSync(path.join(root,'.local'),{recursive:true});
  await control.initialize();await control.query(`CREATE SCHEMA "${schema}"`);schemaCreated=true;
  fs.writeFileSync(path.join(root,'.local/e2e-run.json'),JSON.stringify({schema,url,uploadRoot}),{mode:0o600});
  db=createDataSource(url,schema);await db.initialize();await db.runMigrations({transaction:'all'});await seedDatabase(db,true);
  await provisionAdmin(db,{name:'Administración QA',email:'qa-admin@example.test',password:'Qa-isolated-only-9827!',replace:false});await db.destroy();
  const {createApplication}=require('../backend/dist/app');
  if(shared){
    Object.assign(process.env,{NODE_ENV:'production',PORT:'3100',API_INTERNAL_URL:'http://127.0.0.1:3100/api',NEXT_LOCAL_BUILD:'',NEXT_VERIFY:'',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_DEMO_MODE:'1'});
    const next=require('../frontend/node_modules/next');
    frontend=next({dev:false,dir:path.join(root,'frontend'),hostname:'127.0.0.1',port:3100});
    await frontend.prepare();
    const handle=frontend.getRequestHandler();
    app=await createApplication(true,(request,response,nextMiddleware)=>{void handle(request,response).catch(nextMiddleware);});
    await app.listen(3100,'127.0.0.1');
  }else{
    app=await createApplication(true);await app.listen(4100,'127.0.0.1');
    child=spawn(process.execPath,[path.join(root,'frontend/node_modules/next/dist/bin/next'),'start','-p','3100','-H','127.0.0.1'],{cwd:path.join(root,'frontend'),env:{...process.env,NODE_ENV:'production',NEXT_LOCAL_BUILD:'1',NEXT_VERIFY:'',API_INTERNAL_URL:'http://localhost:4100/api',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit',windowsHide:true});
    child.once('error',error=>{report(error);shutdown(1);});
    child.once('exit',code=>{if(!closing)shutdown(code??1);});
  }
  process.once('SIGTERM',()=>shutdown(0));process.once('SIGINT',()=>shutdown(0));
  }catch(error){await close().catch(report);throw error;}
}
main().catch(error=>{report(error);process.exitCode=1;});
