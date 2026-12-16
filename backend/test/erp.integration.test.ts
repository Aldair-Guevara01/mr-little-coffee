import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { test } from 'node:test';
import { DateTime } from 'luxon';
import supertest from 'supertest';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createApplication } from '../src/app';
import { createDataSource } from '../src/database/data-source';
import { InitialSchema1730000000000 } from '../src/database/migrations/1730000000000-InitialSchema';
import { AdminRole1730000001000 } from '../src/database/migrations/1730000001000-AdminRole';
import { seedDatabase } from '../src/database/seed';

const testUrl = process.env.TEST_DATABASE_URL;
const origin = 'http://localhost:3000';
const password = 'Erp-test-password-849!';
test('ERP operations against PostgreSQL (isolated schema)', { skip: !testUrl, timeout: 300000 }, async t => {
  assert.ok(testUrl);
  assert.match(new URL(testUrl).pathname, /test/i);
  assert.notEqual(testUrl, process.env.DATABASE_URL);
  const previous = { ...process.env };
  const uploads=await mkdtemp(join(tmpdir(),'.coffee-photo-test-'));
  const schema = `erp_${randomUUID().replaceAll('-', '')}`;
  const control = createDataSource(testUrl, 'public');
  // Keep the cleanup connection alive while the HTTP application is restarted.
  control.setOptions({extra:{...control.options.extra,idleTimeoutMillis:0,connectionTimeoutMillis:30000}});
  await control.initialize(); await control.query(`CREATE SCHEMA "${schema}"`);
  Object.assign(process.env, { DATABASE_URL: testUrl, DATABASE_SCHEMA: schema, NODE_ENV: 'test', JWT_SECRET: 'erp-test-jwt-'.repeat(4), CSRF_SECRET: 'erp-test-csrf-'.repeat(4), CORS_ORIGINS: origin, COOKIE_SAME_SITE: 'lax', DEMO_ACCOUNTS_ENABLED: 'false', BUSINESS_TIMEZONE: 'America/El_Salvador' });
  process.env.UPLOAD_ROOT=uploads;
  for (const key of ['OPENING_HOUR','CLOSING_HOUR','SLOT_MINUTES','SLOT_CAPACITY','MIN_PEOPLE','MAX_PEOPLE','MIN_NOTICE_MINUTES','MAX_ADVANCE_DAYS']) delete process.env[key];
  let app: INestApplication | undefined;
  let migrationDb: DataSource | undefined;
  try {
    migrationDb = createDataSource(testUrl, schema);
    migrationDb.setOptions({ migrations: [InitialSchema1730000000000, AdminRole1730000001000] });
    await migrationDb.initialize(); await migrationDb.runMigrations({ transaction: 'all' }); await seedDatabase(migrationDb,true);
    const existingId = randomUUID();
    await migrationDb.query("INSERT INTO contact_messages(id,name,email,message) VALUES($1,'Previo','previo@example.test','Mensaje anterior a la migración ERP')", [existingId]);
    const retiredId = randomUUID();
    await migrationDb.query("INSERT INTO users(id,name,email,password_hash,role) VALUES($1,'Cuenta anterior','admin@demo.mrlittlecoffee.invalid','retired-hash','admin')",[retiredId]);
    await migrationDb.query("INSERT INTO sessions(user_id,expires_at) VALUES($1,now()+interval '1 day')",[retiredId]);
    await migrationDb.query("INSERT INTO events(seed_key,title,description,starts_at,published) VALUES('jazz-2026','Agenda anterior','Referencia archivada','2026-08-08T19:30:00-06:00',true)");
    await migrationDb.destroy();
    migrationDb = createDataSource(testUrl, schema); await migrationDb.initialize(); await migrationDb.runMigrations({ transaction: 'all' }); await migrationDb.destroy();
    app = await createApplication(true);
    const db = app.get<DataSource>(DataSource);
    const guest = supertest.agent(app.getHttpServer()), admin = supertest.agent(app.getHttpServer()), customer = supertest.agent(app.getHttpServer());
    const csrf = async (agent: typeof guest) => (await agent.get('/api/csrf').expect(200)).body.csrfToken as string;
    const adminCsrf = await csrf(admin), customerCsrf = await csrf(customer), guestCsrf = await csrf(guest);
    const send = (agent: typeof guest, token: string, path: string, body: object = {}, method: 'post' | 'patch' = 'post') => agent[method]('/api' + path).set('Origin', origin).set('X-CSRF-Token', token).send(body);
    const adminEmail = `admin-${randomUUID()}@example.test`, customerEmail = `customer-${randomUUID()}@example.test`;
    const registered = await send(admin, adminCsrf, '/auth/register', {name:'Operador ERP',email:adminEmail,password}).expect(201);
    const adminId = registered.body.user.id as string;
    await db.query("UPDATE users SET role='admin' WHERE id=$1", [adminId]);
    const client = await send(customer, customerCsrf, '/auth/register', {name:'Cliente ERP',email:customerEmail,password}).expect(201);
    const customerId = client.body.user.id as string;
    await t.test('malformed and oversized JSON return safe client errors', async () => {
      const malformed = await guest.post('/api/contact').set('Content-Type','application/json').send('{"private":"never echo this",').expect(400);
      assert.equal(malformed.body.statusCode,400);
      assert.doesNotMatch(JSON.stringify(malformed.body),/never echo|stack|SyntaxError/);
      const oversized = await guest.post('/api/contact').set('Content-Type','application/json').send({message:'x'.repeat(17000)}).expect(413);
      assert.equal(oversized.body.statusCode,413);
      assert.ok(JSON.stringify(oversized.body).length<200);
    });
    await t.test('migration retains existing data and initializes contact workflow', async () => {
      const rows = await db.query('SELECT name,status,internal_note FROM contact_messages WHERE id=$1',[existingId]);
      assert.deepEqual(rows,[{name:'Previo',status:'new',internal_note:''}]);
      assert.equal(Number((await db.query('SELECT count(*) FROM products'))[0].count),12);
      await db.runMigrations();
      assert.equal(Number((await db.query('SELECT count(*) FROM migrations'))[0].count),6);
      assert.ok((await db.query('SELECT disabled_at FROM users WHERE id=$1',[retiredId]))[0].disabled_at);
      assert.ok((await db.query('SELECT revoked_at FROM sessions WHERE user_id=$1',[retiredId]))[0].revoked_at);
      assert.equal((await db.query("SELECT published FROM events WHERE seed_key='jazz-2026'"))[0].published,false);
    });
    await t.test('all administrative reads/writes enforce session, role, CSRF and input whitelist', async () => {
      for (const path of ['overview','products','categories','reservations','users','events','contacts','settings','activity','inventory','inventory/movements','reports?from=2026-12-01&to=2026-12-31',`users/${customerId}`]) {
        await guest.get(`/api/admin/${path}`).expect(401); await customer.get(`/api/admin/${path}`).expect(403); await admin.get(`/api/admin/${path}`).expect(200);
      }
      for (const [path,method] of [['products','post'],['products/'+randomUUID(),'patch'],['categories','post'],['categories/'+randomUUID(),'patch'],['categories/'+randomUUID()+'/remove','post'],['events','post'],['events/'+randomUUID(),'patch'],['contacts/'+existingId,'patch'],['reservations/'+randomUUID()+'/cancel','post']] as const) {
        await send(guest,guestCsrf,'/admin/'+path,{},method).expect(401); await send(customer,customerCsrf,'/admin/'+path,{},method).expect(403);
      }
      await admin.post('/api/admin/products').set('Origin',origin).send({}).expect(403);
      await send(admin,adminCsrf,'/admin/categories',{name:'Sin privilegios',slug:'segura',role:'admin'}).expect(400);
    });
    const category = (await send(admin,adminCsrf,'/admin/categories',{name:'Especiales ERP',slug:'especiales-erp'}).expect(201)).body;
    const product = {name:'Producto ERP',slug:'producto-erp',description:'Descripción del nuevo producto',categoryId:category.id,image:'latte',label:null,priceCents:null,active:true,featured:false,displayOrder:50};
    await t.test('photo uploads verify permissions, actual image content, size and atomic product persistence',async()=>{
      const photo=await sharp({create:{width:1900,height:1000,channels:3,background:'#865b32'}}).png().toBuffer();
      const upload=(agent:ReturnType<typeof supertest.agent>,token:string,body:object,buffer=photo,type='image/png')=>agent.post('/api/admin/products/with-photo').set('Origin',origin).set('X-CSRF-Token',token).field('product',JSON.stringify(body)).attach('photo',buffer,{filename:'photo.png',contentType:type});
      const body={...product,name:'Producto con foto',slug:'producto-foto'};
      await upload(guest,guestCsrf,body).expect(401);await upload(customer,customerCsrf,body).expect(403);
      await admin.post('/api/admin/products/with-photo').set('Origin',origin).field('product',JSON.stringify(body)).attach('photo',photo,'photo.png').expect(403);
      await upload(admin,adminCsrf,body,Buffer.from('not a photo')).expect(400);
      await upload(admin,adminCsrf,body,Buffer.from('<svg></svg>'),'image/svg+xml').expect(400);
      await upload(admin,adminCsrf,body,Buffer.alloc(5*1024*1024+1)).expect(413);
      const created=(await upload(admin,adminCsrf,body).expect(201)).body;
      const saved=(await guest.get('/api/products/producto-foto').expect(200)).body;
      assert.ok(created.id);assert.match(saved.image,/^\/images\/uploads\/products\/[a-f0-9-]+\.webp$/);
      const filename=saved.image.split('/').pop();
      const binary=await guest.get('/api/media/products/'+filename).expect(200).expect('Content-Type',/image\/webp/);
      const metadata=await sharp(binary.body).metadata();assert.equal(metadata.format,'webp');assert.equal(metadata.width,1600);
      await admin.post(`/api/admin/products/${created.id}/with-photo`).set('Origin',origin).set('X-CSRF-Token',adminCsrf).field('product',JSON.stringify({...body,priceCents:250})).attach('photo',photo,'replacement.png').expect(200);
      const edited=(await guest.get('/api/products/producto-foto').expect(200)).body;assert.notEqual(edited.image,saved.image);assert.equal(edited.priceCents,250);
      const before=await readdir(join(uploads,'products'));
      await upload(admin,adminCsrf,{...body,slug:'foto-invalida',categoryId:randomUUID()}).expect(404);
      assert.deepEqual(await readdir(join(uploads,'products')),before);
      await admin.post('/api/admin/products/with-photo').set('Origin',origin).set('X-CSRF-Token',adminCsrf).field('product','{broken').attach('photo',photo,'photo.png').expect(400);
      await guest.get('/api/media/products/not-a-real-file.webp').expect(404);
    });
    await t.test('database photos survive a new application and roll back a rejected product',async()=>{
      const previousStorage=process.env.PRODUCT_PHOTO_STORAGE;
      process.env.PRODUCT_PHOTO_STORAGE='database';
      let restarted:INestApplication|undefined;
      let createdId:string|undefined,storedName:string|undefined;
      try{
        const photo=await sharp({create:{width:24,height:24,channels:3,background:'#865b32'}}).png().toBuffer();
        const upload=(body:object)=>admin.post('/api/admin/products/with-photo').set('Origin',origin).set('X-CSRF-Token',adminCsrf).field('product',JSON.stringify(body)).attach('photo',photo,{filename:'photo.png',contentType:'image/png'});
        const body={...product,name:'Foto persistente',slug:'foto-persistente'};
        await upload(body).expect(201);
        const saved=(await guest.get('/api/products/foto-persistente').expect(200)).body;
        const filename=saved.image.split('/').pop();
        createdId=saved.id;storedName=filename;
        assert.equal((await db.query('SELECT count(*) FROM product_photos'))[0].count,'1');
        await upload({...body,slug:'foto-rechazada',categoryId:randomUUID()}).expect(404);
        assert.equal((await db.query('SELECT count(*) FROM product_photos'))[0].count,'1');
        process.env.UPLOAD_ROOT=join(uploads,'new-empty-instance');
        restarted=await createApplication(true);
        const binary=await supertest(restarted.getHttpServer()).get('/api/media/products/'+filename).expect(200).expect('Content-Type',/image\/webp/);
        const rows:{data:Buffer}[]=await db.query('SELECT data FROM product_photos WHERE name=$1',[filename]);
        assert.deepEqual(binary.body,rows[0].data);
        assert.equal((await sharp(binary.body).metadata()).width,24);
      }finally{
        if(restarted)await restarted.close();
        if(createdId)await db.query('DELETE FROM products WHERE id=$1',[createdId]);
        if(storedName)await db.query('DELETE FROM product_photos WHERE name=$1',[storedName]);
        process.env.UPLOAD_ROOT=uploads;
        if(previousStorage===undefined)delete process.env.PRODUCT_PHOTO_STORAGE;else process.env.PRODUCT_PHOTO_STORAGE=previousStorage;
      }
    });
    let productId = '';
    await t.test('catalogue writes appear publicly, preserve null/zero prices and hide inactive products', async () => {
      productId = (await send(admin,adminCsrf,'/admin/products',product).expect(201)).body.id as string;
      const row = (await guest.get('/api/products/producto-erp').expect(200)).body;
      assert.equal(row.priceCents,null); assert.equal(row.category.id,category.id);
      await send(admin,adminCsrf,`/admin/products/${productId}`,{...product,priceCents:0,label:'Nuevo',featured:true,image:'/images/brand/mr-little-coffee-mascot.png'},'patch').expect(200);
      const updated = (await guest.get('/api/products/producto-erp').expect(200)).body;
      assert.equal(updated.priceCents,0); assert.equal(updated.label,'Nuevo');
      assert.ok((await guest.get('/api/products?category=novedades&pageSize=50').expect(200)).body.items.some((item:{id:string})=>item.id===productId));
      await send(admin,adminCsrf,`/admin/products/${productId}`,{...product,active:false},'patch').expect(200);
      await guest.get('/api/products/producto-erp').expect(404);
      assert.ok((await admin.get('/api/admin/products').expect(200)).body.some((item:{id:string;active:boolean})=>item.id===productId&&!item.active));
      await send(admin,adminCsrf,'/admin/products',product).expect(409);
      for (const invalid of [{priceCents:-1},{priceCents:1.5},{featured:'true'},{image:'https://example.com/photo.png'},{image:'/images/../secret.png'},{image:'/images/missing-file.png'},{categoryId:randomUUID()},{displayOrder:-1}]) {
        const expected = 'categoryId' in invalid ? 404 : 400;
        await send(admin,adminCsrf,'/admin/products',{...product,slug:'invalid-'+randomUUID(),...invalid}).expect(expected);
      }
    });
    await t.test('categories with inactive products cannot be removed; empty categories can', async () => {
      await send(admin,adminCsrf,`/admin/categories/${category.id}/remove`).expect(409);
      await send(admin,adminCsrf,`/admin/categories/${category.id}`,{name:'Especiales actualizados',slug:category.slug},'patch').expect(200);
      await send(admin,adminCsrf,'/admin/categories',{name:'Reservada',slug:'novedades'}).expect(400);
      const empty = (await send(admin,adminCsrf,'/admin/categories',{name:'Vacía',slug:'vacia-erp'}).expect(201)).body;
      await send(admin,adminCsrf,`/admin/categories/${empty.id}/remove`).expect(200);
      assert.equal((await db.query('SELECT count(*) FROM categories WHERE id=$1',[empty.id]))[0].count,'0');
    });
    await t.test('events retain the same instant and publication controls public agenda', async () => {
      const body = {title:'Evento ERP',description:'Evento creado desde administración',startsAt:'2030-02-10T19:30:00-06:00',image:null,published:true};
      const id = (await send(admin,adminCsrf,'/admin/events',body).expect(201)).body.id as string;
      const published = (await guest.get('/api/events').expect(200)).body.find((row:{id:string})=>row.id===id);
      assert.equal(published.startsAt,'2030-02-11T01:30:00.000Z');
      await send(admin,adminCsrf,`/admin/events/${id}`,{...body,published:false},'patch').expect(200);
      assert.ok(!(await guest.get('/api/events').expect(200)).body.some((row:{id:string})=>row.id===id));
      for (const startsAt of ['2030-02-30T10:00:00-06:00','2030-02-10T19:30:00']) await send(admin,adminCsrf,'/admin/events',{...body,startsAt}).expect(400);
    });
    await t.test('contacts persist workflow and internal notes without public exposure', async () => {
      await send(admin,adminCsrf,`/admin/contacts/${existingId}`,{status:'in_progress',internalNote:'Nota privada de seguimiento'},'patch').expect(200);
      const row=(await admin.get('/api/admin/contacts').expect(200)).body.find((item:{id:string})=>item.id===existingId);
      assert.equal(row.status,'in_progress'); assert.equal(row.internalNote,'Nota privada de seguimiento');
      await send(admin,adminCsrf,`/admin/contacts/${existingId}`,{status:'invalid',internalNote:''},'patch').expect(400);
      const contact = await send(guest,guestCsrf,'/contact',{name:'Visitante',email:'visitante@example.test',message:'Mensaje del sitio público para guardar.'}).expect(201);
      assert.doesNotMatch(JSON.stringify(contact.body),/internalNote|status|Nota privada/);
      await send(admin,adminCsrf,`/admin/contacts/${existingId}`,{status:'resolved',internalNote:''},'patch').expect(200);
    });
    await t.test('persisted schedules govern public calendars, capacity, conflicts and audited changes', async () => {
      const original=(await admin.get('/api/admin/settings').expect(200)).body.booking;
      const fields=['slotMinutes','capacity','minPeople','maxPeople','minNoticeMinutes','maxAdvanceDays','weeklySchedule','dateOverrides'];
      const draft=(value:Record<string,unknown>)=>Object.fromEntries(fields.map(key=>[key,value[key]]));
      const target=DateTime.fromISO(original.minDate,{zone:original.timezone}).plus({days:3});
      const targetDate=target.toISODate()!,closedDate=target.plus({days:1}).toISODate()!;
      const input={...draft(original),revision:original.revision,capacity:4,maxPeople:4,
        weeklySchedule:Array.from({length:7},(_,i)=>({weekday:i+1,periods:[{start:'09:00',end:'12:00'},{start:'15:00',end:'17:00'}]})),
        dateOverrides:[{date:targetDate,periods:[{start:'10:00',end:'11:00'}]},{date:closedDate,periods:[]}]};
      await send(guest,guestCsrf,'/admin/settings/booking',input,'patch').expect(401);
      await send(customer,customerCsrf,'/admin/settings/booking',input,'patch').expect(403);
      await admin.patch('/api/admin/settings/booking').set('Origin',origin).send(input).expect(403);
      for(const patch of [{weeklySchedule:input.weeklySchedule.slice(1)},{capacity:0},{dateOverrides:[{date:'2026-02-30',periods:[]}]},{weeklySchedule:input.weeklySchedule.map(day=>({...day,periods:[{start:'09:00',end:'12:30'}]}))}])await send(admin,adminCsrf,'/admin/settings/booking',{...input,...patch},'patch').expect(400);
      const saved=(await send(admin,adminCsrf,'/admin/settings/booking',input,'patch').expect(200)).body;
      assert.equal(saved.revision,original.revision+1);
      assert.deepEqual((await guest.get('/api/reservations/config').expect(200)).body.weeklySchedule,saved.weeklySchedule);
      await send(admin,adminCsrf,'/admin/settings/booking',input,'patch').expect(409);
      const calendar=(await guest.get('/api/reservations/calendar?people=4').expect(200)).body;
      assert.equal(calendar.days.length,original.maxAdvanceDays+1);
      assert.deepEqual(calendar.days.find((day:{date:string})=>day.date===closedDate),{date:closedDate,open:false,available:false,availableSlots:0});
      const slots=(await guest.get(`/api/reservations/availability?date=${targetDate}&people=4`).expect(200)).body.slots;
      assert.deepEqual(slots.map((slot:{time:string})=>slot.time),['10:00']);
      assert.equal((await guest.get(`/api/reservations/availability?date=${closedDate}&people=4`).expect(200)).body.slots.length,0);
      for(const date of ['0077-12-10','2026-02-30','9999-01-01'])await guest.get(`/api/reservations/availability?date=${date}&people=2`).expect(400);
      const reserve=(startsAt:string)=>customer.post('/api/reservations').set('Origin',origin).set('X-CSRF-Token',customerCsrf).set('Idempotency-Key',randomUUID()).send({startsAt,people:4});
      await reserve(target.set({hour:9}).toUTC().toISO()!).expect(400);
      const row=(await reserve(slots[0].startsAt).expect(201)).body;
      const unavailable=(await guest.get(`/api/reservations/availability?date=${targetDate}&people=1`).expect(200)).body.slots[0];
      assert.equal(unavailable.available,false);assert.equal(unavailable.remaining,0);
      await send(admin,adminCsrf,'/admin/settings/booking',{...draft(saved),revision:saved.revision,capacity:3,maxPeople:3},'patch').expect(409);
      await send(admin,adminCsrf,'/admin/settings/booking',{...draft(saved),revision:saved.revision,slotMinutes:30},'patch').expect(409);
      await send(admin,adminCsrf,'/admin/settings/booking',{...draft(saved),revision:saved.revision,dateOverrides:[{date:targetDate,periods:[]}]},'patch').expect(409);
      await send(customer,customerCsrf,`/reservations/${row.id}/cancel`).expect(200);
      const increased=(await send(admin,adminCsrf,'/admin/settings/booking',{...draft(saved),revision:saved.revision,capacity:8},'patch').expect(200)).body;
      assert.equal((await guest.get(`/api/reservations/availability?date=${targetDate}&people=4`).expect(200)).body.slots[0].remaining,8);
      await db.query("ALTER TABLE admin_activity ADD CONSTRAINT booking_test_audit_failure CHECK(action <> 'booking.updated') NOT VALID");
      try{await send(admin,adminCsrf,'/admin/settings/booking',{...draft(increased),revision:increased.revision,capacity:9},'patch').expect(500);}
      finally{await db.query('ALTER TABLE admin_activity DROP CONSTRAINT booking_test_audit_failure');}
      assert.equal((await guest.get('/api/reservations/config').expect(200)).body.revision,increased.revision);
      assert.equal((await db.query('SELECT capacity FROM reservation_slots WHERE starts_at=$1',[slots[0].startsAt]))[0].capacity,8);
      await send(admin,adminCsrf,'/admin/settings/booking',{...draft(original),revision:increased.revision},'patch').expect(200);
      assert.ok((await admin.get('/api/admin/activity').expect(200)).body.some((item:{action:string})=>item.action==='booking.updated'));
    });
    const future = DateTime.now().setZone('America/El_Salvador').startOf('day').plus({days:2,hours:12}).toUTC().toISO()!;
    const reserve = async (startsAt:string) => customer.post('/api/reservations').set('Origin',origin).set('X-CSRF-Token',customerCsrf).set('Idempotency-Key',randomUUID()).send({startsAt,people:2}).expect(201);
    await t.test('concurrent admin cancellation releases capacity once, preserves history and records one action', async () => {
      const booking=(await reserve(future)).body;
      await send(admin,adminCsrf,`/admin/reservations/${booking.id}/cancel`,{reason:'    '}).expect(400);
      const results=await Promise.all([send(admin,adminCsrf,`/admin/reservations/${booking.id}/cancel`,{reason:'Solicitud del cliente'}),send(admin,adminCsrf,`/admin/reservations/${booking.id}/cancel`,{reason:'Solicitud del cliente'})]);
      assert.deepEqual(results.map(row=>row.status),[200,200]);
      assert.equal((await db.query('SELECT booked FROM reservation_slots WHERE starts_at=$1',[future]))[0].booked,0);
      assert.equal((await db.query("SELECT count(*) FROM admin_activity WHERE entity_id=$1 AND action='reservation.cancelled'",[booking.id]))[0].count,'1');
      assert.equal((await customer.get(`/api/reservations/${booking.id}`).expect(200)).body.status,'cancelled');
      const second=(await reserve(future)).body;
      const race=await Promise.all([send(admin,adminCsrf,`/admin/reservations/${second.id}/cancel`,{reason:'Cancelación de prueba'}),send(customer,customerCsrf,`/reservations/${second.id}/cancel`)]);
      assert.deepEqual(race.map(row=>row.status),[200,200]);
      assert.equal((await db.query('SELECT booked FROM reservation_slots WHERE starts_at=$1',[future]))[0].booked,0);
    });
    await t.test('audit insertion failures roll back catalogue and capacity mutations', async () => {
      await db.query("ALTER TABLE admin_activity ADD CONSTRAINT erp_test_audit_failure CHECK(action <> 'product.created') NOT VALID");
      try { await send(admin,adminCsrf,'/admin/products',{...product,slug:'rollback-probe',name:'rollback-probe'}).expect(500); }
      finally { await db.query('ALTER TABLE admin_activity DROP CONSTRAINT erp_test_audit_failure'); }
      assert.equal((await db.query("SELECT count(*) FROM products WHERE slug='rollback-probe'"))[0].count,'0');
      const booking=(await reserve(future)).body;
      await db.query("ALTER TABLE admin_activity ADD CONSTRAINT erp_test_audit_failure CHECK(action <> 'reservation.cancelled') NOT VALID");
      try { await send(admin,adminCsrf,`/admin/reservations/${booking.id}/cancel`,{reason:'Debe revertirse por completo'}).expect(500); }
      finally { await db.query('ALTER TABLE admin_activity DROP CONSTRAINT erp_test_audit_failure'); }
      assert.equal((await db.query('SELECT booked FROM reservation_slots WHERE starts_at=$1',[future]))[0].booked,2);
      assert.equal((await customer.get(`/api/reservations/${booking.id}`).expect(200)).body.status,'confirmed');
      await send(admin,adminCsrf,`/admin/reservations/${booking.id}/cancel`,{reason:'Cancelación definitiva de prueba'}).expect(200);
    });
    await t.test('reports use inclusive local dates and distinguish scheduled and created reservations', async () => {
      const fixtures=[['2031-01-15T06:00:00Z','confirmed','2030-01-01T00:00:00Z'],['2031-01-16T05:59:59Z','confirmed','2030-01-01T00:00:00Z'],['2031-01-15T12:00:00Z','cancelled','2030-01-01T00:00:00Z'],['2031-01-16T06:00:00Z','confirmed','2031-01-15T12:00:00Z'],['2031-01-15T05:59:59Z','confirmed','2030-01-01T00:00:00Z']];
      for(const [start,status,created] of fixtures){await db.query('INSERT INTO reservation_slots(starts_at,capacity,booked) VALUES($1,20,$2)',[start,status==='confirmed'?2:0]);await db.query('INSERT INTO reservations(id,user_id,starts_at,people,status,idempotency_key,created_at,cancelled_at) VALUES($1,$2,$3,2,$4,$5,$6,$7)',[randomUUID(),customerId,start,status,randomUUID(),created,status==='cancelled'?'2030-01-02T00:00:00Z':null]);}
      for(const created of ['2031-01-15T06:00:00Z','2031-01-16T05:59:59Z','2031-01-16T06:00:00Z'])await db.query("INSERT INTO contact_messages(name,email,message,created_at) VALUES('Límite','limite@example.test','Mensaje para verificar límites',$1)",[created]);
      const report=(await admin.get('/api/admin/reports?from=2031-01-15&to=2031-01-15').expect(200)).body;
      assert.deepEqual(report.reservations,{total:3,confirmed:2,cancelled:1,confirmedPeople:4,created:1});
      assert.equal(report.contacts.total,2);assert.deepEqual(report.days,[{date:'2031-01-15',confirmed:2,cancelled:1,confirmedPeople:4}]);
      assert.equal(report.catalog.total,14);
      for(const range of ['from=2031-02-30&to=2031-03-01','from=2031-01-02&to=2031-01-01','from=2031-01-01&to=2032-01-02'])await admin.get('/api/admin/reports?'+range).expect(400);
      assert.equal((await admin.get('/api/admin/reports?from=2024-01-01&to=2024-12-31').expect(200)).body.days.length,366);
    });
    await t.test('inventory records idempotent movements, enforces nonnegative stock and keeps audit atomic', async () => {
      const route=`/admin/inventory/${productId}/movements`;
      const entry={quantity:10,reason:'Conteo inicial de prueba',idempotencyKey:randomUUID()};
      await send(customer,customerCsrf,route,entry).expect(403);
      await admin.post('/api'+route).set('Origin',origin).send(entry).expect(403);
      const initial=(await admin.get('/api/admin/inventory').expect(200)).body.find((row:{id:string})=>row.id===productId);
      assert.equal(initial.stockOnHand,0);
      const replies=await Promise.all([send(admin,adminCsrf,route,entry),send(admin,adminCsrf,route,entry)]);
      assert.ok(replies.every(row=>row.status===201));assert.equal(replies[0].body.id,replies[1].body.id);
      await send(admin,adminCsrf,route,{...entry,quantity:9}).expect(409);
      const outgoing=await Promise.all([send(admin,adminCsrf,route,{quantity:-7,reason:'Salida concurrente uno',idempotencyKey:randomUUID()}),send(admin,adminCsrf,route,{quantity:-7,reason:'Salida concurrente dos',idempotencyKey:randomUUID()})]);
      assert.deepEqual(outgoing.map(row=>row.status).sort(),[201,409]);
      assert.equal((await db.query('SELECT stock_on_hand FROM inventory_balances WHERE product_id=$1',[productId]))[0].stock_on_hand,3);
      for(const quantity of [0,1.5,1000001])await send(admin,adminCsrf,route,{...entry,quantity,idempotencyKey:randomUUID()}).expect(400);
      await send(admin,adminCsrf,`/admin/inventory/${productId}`,{reorderLevel:5},'patch').expect(200);
      await db.query("ALTER TABLE admin_activity ADD CONSTRAINT inventory_audit_fail CHECK(action <> 'inventory.moved') NOT VALID");
      try{await send(admin,adminCsrf,route,{quantity:4,reason:'Debe revertir movimiento',idempotencyKey:randomUUID()}).expect(500);}finally{await db.query('ALTER TABLE admin_activity DROP CONSTRAINT inventory_audit_fail');}
      assert.equal((await db.query('SELECT stock_on_hand FROM inventory_balances WHERE product_id=$1',[productId]))[0].stock_on_hand,3);
      const history=(await admin.get(`/api/admin/inventory/movements?productId=${productId}&pageSize=1`).expect(200)).body;
      assert.equal(history.total,2);assert.equal(history.items.length,1);assert.equal(history.items[0].balanceAfter,3);
      assert.doesNotMatch(JSON.stringify(history),/password|idempotency/i);
      await admin.get('/api/admin/inventory/movements?page=0').expect(400);
      await assert.rejects(db.query('UPDATE inventory_balances SET stock_on_hand=-1 WHERE product_id=$1',[productId]));
    });
    await t.test('password changes require current password and revoke existing sessions atomically', async () => {
      const other=supertest.agent(app!.getHttpServer());const token=await csrf(other);
      await send(other,token,'/auth/login',{email:customerEmail,password}).expect(200);
      await send(customer,customerCsrf,'/auth/change-password',{currentPassword:'incorrect',newPassword:'A-new-strong-secret-2026!'}).expect(400);
      await other.get('/api/auth/me').expect(200);
      await send(customer,customerCsrf,'/auth/change-password',{currentPassword:password,newPassword:'short7!'}).expect(400);
      await send(customer,customerCsrf,'/auth/change-password',{currentPassword:password,newPassword:'Cafete8!'}).expect(200);
      await other.get('/api/auth/me').expect(401);
      await customer.get('/api/auth/me').expect(200);
      await send(other,token,'/auth/login',{email:customerEmail,password}).expect(401);
      await send(other,token,'/auth/login',{email:customerEmail,password:'Cafete8!'}).expect(200);
    });
    await t.test('customer detail, effective settings, activity and restart retain persisted data safely', async () => {
      const detail=(await admin.get(`/api/admin/users/${customerId}`).expect(200)).body;
      assert.ok(detail.reservations.length>0);assert.doesNotMatch(JSON.stringify(detail),/password|hash|idempotency|session/i);
      const settings=(await admin.get('/api/admin/settings').expect(200)).body;
      const publicSettings=(await guest.get('/api/reservations/config').expect(200)).body;
      const {serverNow:adminNow,...adminBooking}=settings.booking;
      const {serverNow:publicNow,...publicBooking}=publicSettings;
      assert.ok(Date.parse(adminNow));assert.ok(Date.parse(publicNow));
      assert.deepEqual(adminBooking,publicBooking);assert.doesNotMatch(JSON.stringify(settings),/secret|DATABASE_URL|postgresql:/i);
      const activity=(await admin.get('/api/admin/activity').expect(200)).body;
      assert.ok(activity.some((row:{action:string})=>row.action==='product.created'));assert.doesNotMatch(JSON.stringify(activity),/Nota privada|passwordHash|idempotency/i);
      const login=await send(admin,adminCsrf,'/auth/login',{email:adminEmail,password}).expect(200);
      const cookie=(login.headers['set-cookie'] as unknown as string[]).find(row=>row.startsWith('mlc_session='))!.split(';')[0];
      await app!.close();app=await createApplication(true);
      const after=await supertest(app.getHttpServer()).get('/api/admin/products').set('Cookie',cookie).expect(200);
      assert.ok(after.body.some((row:{id:string})=>row.id===productId));
      const docs=(await supertest(app.getHttpServer()).get('/api/docs-json').expect(200)).body;
      assert.ok(docs.paths['/api/admin/reports']);assert.ok(docs.paths['/api/admin/products'].post.security[0].csrf);
    });
  } finally {
    if(migrationDb?.isInitialized)await migrationDb.destroy();
    if(app)await app.close();
    await control.query(`DROP SCHEMA "${schema}" CASCADE`);await control.destroy();
    await rm(uploads,{recursive:true,force:true});
    for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];Object.assign(process.env,previous);
  }
});
