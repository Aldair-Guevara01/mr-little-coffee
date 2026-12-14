const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),base=process.env.VERIFY_API_URL||'http://localhost:4000/api',origin=process.env.VERIFY_SITE_URL||'http://localhost:3000';
const checks=[],cookies={};
async function call(route,options={}){
  const response=await fetch(base+route,{...options,headers:{Cookie:Object.entries(cookies).map(([key,value])=>`${key}=${value}`).join('; '),...options.headers},signal:AbortSignal.timeout(20000)});
  for(const cookie of response.headers.getSetCookie()){const [key,...value]=cookie.split(';')[0].split('=');cookies[key]=value.join('=');}
  return {status:response.status,body:await response.json()};
}
function passed(name){checks.push({name,status:'passed'});console.log('OK: '+name);}
async function main(){
  const health=await call('/health');assert.equal(health.status,200);assert.deepEqual(health.body,{status:'ok',database:'ok'});passed('API y PostgreSQL operativos sin modo de demostración');
  const file=path.join(root,'.local/administrator-access.json');
  const initial=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
  const email=process.env.VERIFY_ADMIN_EMAIL||initial.email,password=process.env.VERIFY_ADMIN_PASSWORD||initial.password;
  assert.ok(email&&password,'Define VERIFY_ADMIN_EMAIL y VERIFY_ADMIN_PASSWORD con una cuenta propia.');
  const csrf=(await call('/csrf')).body.csrfToken;
  const headers={Origin:origin,'Content-Type':'application/json','X-CSRF-Token':csrf};
  try{
    const login=await call('/auth/login',{method:'POST',headers,body:JSON.stringify({email,password})});assert.equal(login.status,200);assert.equal(login.body.user.role,'admin');passed('Cuenta administrativa autenticada');
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/El_Salvador',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    for(const route of ['/admin/overview','/admin/categories','/admin/products','/admin/reservations','/admin/users','/admin/events','/admin/contacts','/admin/settings','/admin/activity','/admin/inventory','/admin/inventory/movements',`/admin/reports?from=${today.slice(0,7)}-01&to=${today}`]){assert.equal((await call(route)).status,200,route);passed('Consulta: '+route.split('?')[0]);}
    const settings=(await call('/admin/settings')).body;
    const {serverNow:adminNow,...adminBooking}=settings.booking;
    const {serverNow:publicNow,...publicBooking}=(await call('/reservations/config')).body;
    assert.ok(Date.parse(adminNow));assert.ok(Date.parse(publicNow));assert.deepEqual(adminBooking,publicBooking);passed('Reglas compartidas por ecommerce y ERP');
    const products=(await call('/admin/products')).body;const catalogue=(await call('/products?pageSize=50')).body;assert.equal(products.filter(row=>row.active).length,catalogue.total);passed('Catálogo público consistente');
    const inventory=(await call('/admin/inventory')).body;assert.deepEqual(inventory.map(row=>row.id).sort(),products.map(row=>row.id).sort());assert.ok(inventory.every(row=>row.stockOnHand>=0));passed('Inventario vinculado al mismo catálogo y sin saldos negativos');
    for(const route of ['/','/menu','/eventos','/contacto','/reservas','/login','/registro','/admin','/admin/menu','/admin/inventario','/admin/reservas','/admin/clientes','/admin/eventos','/admin/contactos','/admin/reportes','/admin/configuracion']){const response=await fetch(origin+route,{signal:AbortSignal.timeout(30000)});assert.equal(response.status,200,route);passed('Ruta: '+route);}
    const retired=await call('/auth/login',{method:'POST',headers,body:JSON.stringify({email:'admin',password:'1234'})});assert.equal(retired.status,400);passed('Alias compartido retirado');
  }finally{await call('/auth/logout',{method:'POST',headers,body:'{}'}).catch(()=>{});}
  fs.mkdirSync(path.join(root,'docs/evidence'),{recursive:true});fs.writeFileSync(path.join(root,'docs/evidence/operational-http.json'),JSON.stringify({generatedAt:new Date().toISOString(),checks},null,2)+'\n');
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
