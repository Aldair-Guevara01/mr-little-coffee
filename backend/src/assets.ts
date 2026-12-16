import { BadRequestException } from '@nestjs/common';
import { realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { PHOTO_PREFIX, productPhotoPath } from './product-photos';
import { DataSource } from 'typeorm';

/** Catalog editors can reference deployed assets, never arbitrary missing paths. */
export async function requirePublicImage(image: string | null, db?: DataSource) {
  if (!image?.startsWith('/')) return;
  if(image.startsWith(PHOTO_PREFIX)) {
    if(process.env.PRODUCT_PHOTO_STORAGE==='database'){
      const rows=await db?.query('SELECT 1 FROM product_photos WHERE name=$1',[image.slice(PHOTO_PREFIX.length)]);
      if(rows?.length)return;
      throw new BadRequestException('No se encontró la foto del producto. Vuelve a seleccionarla.');
    }
    try{await productPhotoPath(image.slice(PHOTO_PREFIX.length));return;}
    catch{throw new BadRequestException('No se encontró la foto del producto. Vuelve a seleccionarla.');}
  }
  try {
    const root = await realpath(process.env.PUBLIC_ASSET_ROOT || resolve(__dirname, '../../frontend/public'));
    const file = await realpath(resolve(root, '.' + image));
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error('Invalid asset');
  } catch { throw new BadRequestException('No se encontró ese archivo de imagen. Selecciona una ilustración o utiliza un archivo existente del sitio.'); }
}
