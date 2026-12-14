const fs = require('node:fs');
const path = require('node:path');
const {Client} = require('../backend/node_modules/pg');
async function testDatabase(explicit) {
  if (explicit) {
    if (!/test/i.test(new URL(explicit).pathname)) throw new Error('Las pruebas requieren una base exclusiva cuyo nombre contenga test.');
    return explicit;
  }
  const file=path.resolve(__dirname,'../.local/pg-password');
  if(!fs.existsSync(file)) throw new Error('Inicia primero el entorno local o configura TEST_DATABASE_URL.');
  const password=fs.readFileSync(file,'utf8').trim();
  const pg=new Client({host:'127.0.0.1',port:55432,user:'coffee_test',password,database:'postgres'});
  await pg.connect();
  try {if(!(await pg.query("SELECT 1 FROM pg_database WHERE datname='coffee_sprints_test'")).rowCount) await pg.query('CREATE DATABASE coffee_sprints_test OWNER coffee_test');}
  finally {await pg.end();}
  return `postgresql://coffee_test:${encodeURIComponent(password)}@127.0.0.1:55432/coffee_sprints_test`;
}
module.exports={testDatabase};
