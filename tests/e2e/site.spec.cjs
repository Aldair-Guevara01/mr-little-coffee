const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const fs = require('node:fs');
const sharp = require('../../backend/node_modules/sharp');
test.beforeEach(async ({context})=>{
  // The production browser bundle targets 4000. Redirect only its API transport to
  // our real isolated API on 4100. SSR uses API_INTERNAL_URL on the test server.
  await context.route('http://localhost:4000/api/**',async route=>{
    try{
      const response=await route.fetch({url:route.request().url().replace('localhost:4000','localhost:4100'),maxRetries:['GET','HEAD'].includes(route.request().method())?2:0});
      await route.fulfill({response});
    }catch(error){
      // Navigation legitimately aborts the previous page's resource requests.
      if(/ABORTED|NS_BINDING_ABORTED/.test(route.request().failure()?.errorText||''))return;
      throw error;
    }
  });
});
async function login(page){await page.goto('/login');await page.getByLabel('Correo electrónico').fill('qa-admin@example.test');await page.getByLabel('Contraseña',{exact:true}).fill('Qa-isolated-only-9827!');await page.getByRole('button',{name:/Iniciar sesión/}).click();await expect(page).toHaveURL(/\/admin$/);await expect(page.getByRole('heading',{name:'Resumen del negocio'})).toBeVisible();}
async function overflow(page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();}
async function shot(page,name,project){fs.mkdirSync('docs/evidence/screenshots',{recursive:true});await page.screenshot({path:`docs/evidence/screenshots/${name}-${project}.png`,fullPage:true});}

test('ERP: catálogo, inventario, agenda, reportes, configuración y accesibilidad',async({page},info)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await login(page);await overflow(page);await shot(page,'erp-resumen',info.project.name);
  await page.goto('/admin/configuracion');await expect(page.getByRole('heading',{name:'Disponibilidad de reservas'})).toBeVisible();await expect(page.getByText('Cuentas de demostración')).toHaveCount(0);await overflow(page);
  const style=await page.locator('.erpBookingDetails').evaluate(element=>({padding:parseFloat(getComputedStyle(element).paddingLeft),font:parseFloat(getComputedStyle(element.querySelector('dd')).fontSize)}));expect(style.padding).toBeGreaterThanOrEqual(20);expect(style.font).toBeGreaterThanOrEqual(15);
  const a11y=await new AxeBuilder({page}).include('.adminShell').analyze();expect(a11y.violations.filter(item=>['serious','critical'].includes(item.impact)).map(item=>({id:item.id,nodes:item.nodes.map(node=>node.target)}))).toEqual([]);
  await shot(page,'erp-configuracion',info.project.name);
  if(info.project.name==='mobile'){await page.getByRole('button',{name:'Abrir menú administrativo'}).click();await expect(page.getByRole('dialog',{name:'Menú de administración'})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();}
  await page.goto('/admin/inventario');await expect(page.getByRole('heading',{name:'Inventario de productos'})).toBeVisible();await page.getByLabel('Buscar producto en inventario').fill(info.project.name==='mobile'?'Cold Brew Special':'Latte Signature');
  await page.getByRole('button',{name:/^Registrar movimiento de /}).click();const dialog=page.getByRole('dialog',{name:'Registrar movimiento'});await dialog.getByLabel('Cantidad de unidades').fill('12');await dialog.getByLabel('Motivo').fill('Conteo físico de verificación aislada');await dialog.getByRole('button',{name:'Registrar movimiento',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Movimiento registrado'})).toBeVisible();await expect(page.locator('tbody tr').first()).toContainText('12 ud.');
  await page.getByRole('button',{name:/^Definir stock mínimo de /}).click();await page.getByRole('dialog').getByLabel('Stock mínimo',{exact:true}).fill('15');await page.getByRole('button',{name:'Guardar mínimo'}).click();await expect(page.locator('tbody tr').first()).toContainText('Reponer');await overflow(page);await shot(page,'erp-inventario',info.project.name);
  await page.goto('/admin/menu');await expect(page.getByRole('heading',{name:/Menú|catálogo/i}).first()).toBeVisible();await overflow(page);await shot(page,'erp-menu',info.project.name);
  for(const route of ['reservas','clientes','eventos','contactos','reportes']){await page.goto('/admin/'+route);await expect(page.getByRole('heading',{level:1})).toBeVisible();await expect(page.locator('.erpError')).toHaveCount(0);await overflow(page);}
  await page.goto('/admin/reportes');await expect(page.getByRole('button',{name:/CSV/})).toBeEnabled();const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:/CSV/}).click();const download=await downloadPromise;expect(download.suggestedFilename()).toMatch(/\.csv$/);await shot(page,'erp-reportes',info.project.name);
  expect(errors).toEqual([]);
});

test('ecommerce: registro, reserva, cancelación, perfil y contacto persistido',async({page},info)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');await expect(page.getByRole('heading',{level:1})).toBeVisible();await expect(page.locator('.featuredGrid .productCard')).toHaveCount(4);await overflow(page);await shot(page,'ecommerce-inicio',info.project.name);
  await page.goto('/registro');await page.getByLabel('Nombre completo').fill('Cliente QA '+info.project.name);await page.getByLabel('Correo electrónico').fill(`qa-${info.project.name}-${Date.now()}@example.test`);await page.getByLabel('Contraseña',{exact:true}).fill('Customer-private-QA-729!');await page.getByLabel(/Confirmar contraseña|Confirmar tu contraseña|Repite/).fill('Customer-private-QA-729!');await page.getByRole('button',{name:/Crear cuenta|Registrarme|Registrarse/}).click();await expect(page).toHaveURL(/\/perfil$/);
  const tomorrow=new Date(Date.now()+2*86400000).toISOString().slice(0,10);await page.goto(`/reservas?date=${tomorrow}&people=2&time=10%3A00`);await expect(page.getByRole('button',{name:/Confirmar reserva/})).toBeEnabled();await page.getByRole('button',{name:/Confirmar reserva/}).click();await expect(page.getByRole('heading',{name:'Tu mesa está reservada'})).toBeVisible();await page.getByRole('link',{name:'Ver mi reserva'}).click();await page.getByRole('button',{name:'Cancelar reserva',exact:true}).click();await page.getByRole('button',{name:'Sí, cancelar reserva'}).click();await expect(page.getByText('La reserva fue cancelada. El cupo quedó disponible de nuevo.')).toBeVisible();await page.reload();await expect(page.locator('dd').filter({hasText:'Cancelada'})).toBeVisible();
  await page.goto('/perfil/configuracion');await page.getByLabel('Nombre completo').fill('Cliente actualizado '+info.project.name);await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();await expect(page.getByText('Tus datos se guardaron correctamente.')).toBeVisible();await overflow(page);
  await page.getByLabel('Contraseña actual',{exact:true}).fill('Customer-private-QA-729!');
  await page.getByLabel('Nueva contraseña',{exact:true}).fill('Cafete8!');
  await page.getByLabel('Repite la nueva contraseña',{exact:true}).fill('Cafete8!');
  await page.getByRole('button',{name:'Mostrar nueva contraseña',exact:true}).click();
  await expect(page.getByLabel('Nueva contraseña',{exact:true})).toHaveAttribute('type','text');
  await expect(page.getByLabel('Nueva contraseña',{exact:true})).toHaveValue('Cafete8!');
  await page.getByRole('button',{name:'Ocultar nueva contraseña',exact:true}).click();
  await expect(page.getByLabel('Nueva contraseña',{exact:true})).toHaveAttribute('type','password');
  await shot(page,'perfil-cambiar-contrasena',info.project.name);
  await page.getByRole('button',{name:'Actualizar contraseña',exact:true}).click();
  // CSRF and the password write each have their own 15-second request deadline.
  await expect(page.getByRole('status').filter({hasText:'Contraseña actualizada'})).toBeVisible({timeout:35000});
  await page.goto('/contacto');await page.getByLabel(/Nombre/).fill('Visitante QA');await page.getByLabel('Correo',{exact:true}).fill('contact-qa@example.test');await page.getByLabel('Mensaje').fill('Consulta de integración real contra PostgreSQL aislado.');await page.getByRole('button',{name:/Enviar mensaje/}).click();await expect(page.getByRole('status').filter({hasText:/recibimos|recibido|enviado|guardado/i})).toBeVisible();await overflow(page);expect(errors).toEqual([]);
});

test('ERP publica productos y eventos, retira visibilidad y atiende contactos reales',async({page},info)=>{
  const product='Producto QA '+info.project.name;
  const slug='producto-qa-'+info.project.name;
  const event='Evento QA '+info.project.name;
  const sender='Contacto QA '+info.project.name;
  await page.goto('/contacto');
  await page.getByLabel('Nombre',{exact:true}).fill(sender);
  await page.getByLabel('Correo',{exact:true}).fill('workflow-'+info.project.name+'@example.test');
  await page.getByLabel('Mensaje',{exact:true}).fill('Mensaje real para verificar seguimiento y persistencia en el panel.');
  await page.getByRole('button',{name:'Enviar mensaje'}).click();
  await expect(page.getByRole('status').filter({hasText:'Recibimos tu mensaje'})).toBeVisible();
  await login(page);
  await page.goto('/admin/menu');
  await page.getByRole('button',{name:'+ Nuevo producto',exact:true}).click();
  let dialog=page.getByRole('dialog',{name:'Nuevo producto'});
  await dialog.getByLabel('Nombre',{exact:true}).fill(product);
  await dialog.getByLabel(/^Precio en USD/).fill('2.75');
  await dialog.getByLabel('Descripción',{exact:true}).fill('Producto creado únicamente en el esquema de pruebas del navegador.');
  const photo=await sharp({create:{width:600,height:400,channels:3,background:'#8b5d32'}}).jpeg().toBuffer();
  await dialog.getByLabel('Foto del producto',{exact:true}).setInputFiles({name:'producto.jpg',mimeType:'image/jpeg',buffer:photo});
  await expect(dialog.getByRole('img',{name:'Vista previa de '+product,exact:true})).toBeVisible();
  await shot(page,'erp-editor-producto',info.project.name);
  await dialog.getByRole('button',{name:'Crear producto',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await page.goto('/menu/'+slug);
  await expect(page.getByRole('heading',{name:product,exact:true})).toBeVisible();
  await expect(page.getByText(/\$2\.75/)).toBeVisible();
  const publicPhoto=page.getByRole('img',{name:product,exact:true});
  await expect(publicPhoto).toBeVisible();
  await expect.poll(()=>publicPhoto.evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
  await page.goto('/admin/menu');
  await page.getByLabel('Buscar producto',{exact:true}).fill(product);
  await page.getByRole('button',{name:'Editar '+product,exact:true}).click();
  dialog=page.getByRole('dialog',{name:'Editar producto'});
  await dialog.getByLabel('Visible en el menú',{exact:true}).uncheck();
  await dialog.getByRole('button',{name:'Guardar producto',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await page.goto('/menu/'+slug);
  await expect(page.getByRole('heading',{name:'Esta selección no está disponible'})).toBeVisible();
  await page.goto('/admin/eventos');
  await page.getByRole('button',{name:'+ Nuevo evento',exact:true}).click();
  dialog=page.getByRole('dialog',{name:'Nuevo evento'});
  await dialog.getByLabel('Título',{exact:true}).fill(event);
  const future=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  await dialog.getByLabel('Fecha y hora · El Salvador',{exact:true}).fill(future+'T18:30');
  await dialog.getByLabel('Descripción',{exact:true}).fill('Agenda de prueba aislada para comprobar publicación y zona horaria.');
  await dialog.getByLabel('Publicar en la agenda del sitio',{exact:true}).check();
  await dialog.getByRole('button',{name:'Crear evento',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await page.goto('/eventos');
  await expect(page.getByRole('heading',{name:event,exact:true})).toBeVisible();
  await page.goto('/admin/contactos');
  await page.getByLabel('Buscar mensaje',{exact:true}).fill(sender);
  await page.getByRole('button',{name:'Atender mensaje de '+sender,exact:true}).click();
  dialog=page.getByRole('dialog',{name:'Atender mensaje'});
  await dialog.getByRole('combobox',{name:'Estado',exact:true}).selectOption('resolved');
  await dialog.getByLabel(/^Nota interna/).fill('Atención verificada en prueba aislada.');
  await dialog.getByRole('button',{name:'Guardar cambios',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await page.getByLabel('Buscar mensaje',{exact:true}).fill(sender);
  await expect(page.locator('tbody tr').filter({hasText:sender})).toContainText('Resuelto');
  await overflow(page);
});
