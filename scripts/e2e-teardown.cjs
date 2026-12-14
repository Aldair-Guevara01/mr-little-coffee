const fs=require('node:fs');const path=require('node:path');
module.exports=async()=>{
  const file=path.resolve(__dirname,'../.local/e2e-run.json');if(!fs.existsSync(file))return;
  const {schema,url,uploadRoot}=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!/^e2e_[a-f0-9]{32}$/.test(schema)||!/test/i.test(new URL(url).pathname))throw new Error('Invalid isolated test scope.');
  const {Client}=require('../backend/node_modules/pg');const client=new Client({connectionString:url});await client.connect();
  try{await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);}finally{await client.end();}
  const expected=path.resolve(__dirname,'../.local/e2e-uploads',schema);
  if(uploadRoot&&path.resolve(uploadRoot)===expected)await fs.promises.rm(expected,{recursive:true,force:true});
};
