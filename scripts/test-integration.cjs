const path=require('node:path');
const {spawn}=require('node:child_process');
const {testDatabase}=require('./test-database.cjs');
testDatabase(process.env.TEST_DATABASE_URL).then(url=>{
  const child=spawn(process.execPath,['--require',require.resolve('../backend/node_modules/ts-node/register'),'--test','--test-concurrency=1','test/integration.test.ts','test/erp.integration.test.ts'],{cwd:path.resolve(__dirname,'../backend'),env:{...process.env,TEST_DATABASE_URL:url},stdio:'inherit',windowsHide:true});
  child.on('exit',code=>{process.exitCode=code??1;});
  child.on('error',()=>{console.error('No se pudo iniciar la prueba de integración.');process.exitCode=1;});
}).catch(error=>{console.error(error.message?.replace(/postgres(?:ql)?:\/\/[^\s]+/gi,'[conexión privada]'));process.exitCode=1;});
