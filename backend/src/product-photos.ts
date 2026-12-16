import { BadRequestException, Controller, Get, Inject, NotFoundException, Param, Res } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, realpath, stat, unlink, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { Response } from 'express';
import sharp from 'sharp';
import { DataSource } from 'typeorm';

export const PHOTO_MAX_BYTES=5*1024*1024;
export const PHOTO_PREFIX='/images/uploads/products/';
const photoName=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.webp$/;
export const photoRoot=()=>resolve(process.env.UPLOAD_ROOT||resolve(__dirname,'../../.local/uploads'),'products');
export type ProductPhotoFile={buffer:Buffer;size:number;mimetype:string};

export function newPhotoName(){return randomUUID()+'.webp';}
export async function productPhotoPath(name:string){
  if(!photoName.test(name))throw new NotFoundException('Imagen no encontrada.');
  try{
    const root=await realpath(photoRoot());const file=await realpath(resolve(root,name));
    if(!file.startsWith(root+sep)||!(await stat(file)).isFile())throw new Error('Invalid photo');
    return file;
  }catch{throw new NotFoundException('Imagen no encontrada.');}
}
export async function saveProductPhoto(file:ProductPhotoFile|undefined,name:string,db?:DataSource){
  if(!photoName.test(name))throw new BadRequestException('Nombre de imagen inválido.');
  if(!file?.buffer?.length)throw new BadRequestException('Selecciona una foto del producto.');
  if(file.size>PHOTO_MAX_BYTES||file.buffer.length>PHOTO_MAX_BYTES)throw new BadRequestException('La foto no debe superar 5 MB.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.mimetype))throw new BadRequestException('Utiliza una foto JPG, PNG o WebP.');
  let output:Buffer;
  try{
    const image=sharp(file.buffer,{limitInputPixels:25000000,failOn:'warning'});
    const metadata=await image.metadata();
    if(!metadata.format||!['jpeg','png','webp'].includes(metadata.format)||(metadata.pages??1)!==1)throw new Error('Unsupported image');
    output=await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();
  }catch{throw new BadRequestException('No se pudo leer la foto. Utiliza una imagen JPG, PNG o WebP válida, sin animación y de hasta 25 megapíxeles.');}
  if(process.env.PRODUCT_PHOTO_STORAGE==='database'){
    if(!db)throw new Error('Se necesita la base de datos para conservar las fotos.');
    await db.query('INSERT INTO product_photos (name, data) VALUES ($1, $2)',[name,output]);
    return {image:PHOTO_PREFIX+name,remove:()=>db.query('DELETE FROM product_photos WHERE name=$1',[name])};
  }
  await mkdir(photoRoot(),{recursive:true});
  const path=resolve(photoRoot(),name);
  await writeFile(path,output,{flag:'wx'});
  return {image:PHOTO_PREFIX+name,remove:()=>unlink(path)};
}

@Controller('media/products')
export class ProductPhotosController{
  constructor(@Inject(DataSource) private readonly db:DataSource){}
  @Get(':name') async get(@Param('name') name:string,@Res() response:Response){
    if(!photoName.test(name))throw new NotFoundException('Imagen no encontrada.');
    if(process.env.PRODUCT_PHOTO_STORAGE==='database'){
      const rows:{data:Buffer}[]=await this.db.query('SELECT data FROM product_photos WHERE name=$1',[name]);
      if(!rows.length)throw new NotFoundException('Imagen no encontrada.');
      response.type('image/webp').setHeader('Cache-Control','public, max-age=31536000, immutable');
      response.send(rows[0].data);
      return;
    }
    const path=await productPhotoPath(name);
    response.type('image/webp').setHeader('Cache-Control','public, max-age=31536000, immutable');
    // The validated upload directory lives under .local; Express otherwise
    // treats that parent folder as hidden and refuses to serve its photos.
    response.sendFile(path,{dotfiles:'allow'});
  }
}
