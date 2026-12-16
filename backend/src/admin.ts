import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors, ValidationPipe } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { DataSource, IsNull } from 'typeorm';
import { authenticated, AuthRequest, publicUser, SessionGuard } from './auth';
import { productView } from './catalog';
import { AdminActivity, Category, CoffeeEvent, ContactMessage, Product, Reservation, User } from './database/entities';
import { reservationView, ReservationsModule, ReservationsService } from './reservations';
import { AdminCancellationDto, AdminCategoryDto, AdminContactDto, AdminEventDto, AdminProductDto, AdminReportQuery, productImageKeys } from './admin-dto';
import { AdminOperations } from './admin-operations';
import { AppConfig, CONFIG } from './config';
import { InventoryHistoryQuery, InventoryMovementDto, InventoryService, InventorySettingsDto } from './inventory';
import { newPhotoName, PHOTO_MAX_BYTES, PHOTO_PREFIX, ProductPhotoFile, ProductPhotosController, saveProductPhoto } from './product-photos';
import { BookingSettingsDto } from './booking-settings';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const { user } = authenticated(context.switchToHttp().getRequest<AuthRequest>());
    if (user.role !== 'admin') throw new ForbiddenException('Se requiere una cuenta de administración.');
    return true;
  }
}
const uuid = () => new ParseUUIDPipe({ version: '4' });
const productPhotoBody={schema:{type:'object' as const,required:['product','photo'],properties:{product:{type:'string' as const,description:'JSON con los campos de AdminProductDto. La foto determina el campo image.'},photo:{type:'string' as const,format:'binary',description:'JPG, PNG o WebP, máximo 5 MB.'}}}};
@ApiTags('Administración') @ApiCookieAuth()
@Controller('admin') @UseGuards(SessionGuard, AdminGuard)
export class AdminController {
  constructor(@Inject(DataSource) private readonly db: DataSource, private readonly operations: AdminOperations, private readonly bookings: ReservationsService, @Inject(CONFIG) private readonly config: AppConfig, private readonly inventory: InventoryService) {}
  @Get('overview') async overview() {
    // One PostgreSQL statement gives every metric the same snapshot and avoids
    // thirteen separate counts competing for the connection pool.
    const [overview] = await this.db.query(`SELECT
      (SELECT jsonb_build_object('total',count(*)::int,'active',count(*) FILTER(WHERE active)::int) FROM products) AS products,
      (SELECT jsonb_build_object('total',count(*)::int,'confirmed',count(*) FILTER(WHERE status='confirmed')::int,'cancelled',count(*) FILTER(WHERE status='cancelled')::int,'upcoming',count(*) FILTER(WHERE status='confirmed' AND starts_at>now())::int) FROM reservations) AS reservations,
      (SELECT jsonb_build_object('total',count(*)::int,'customers',count(*) FILTER(WHERE role='customer')::int,'admins',count(*) FILTER(WHERE role='admin')::int) FROM users WHERE disabled_at IS NULL) AS users,
      (SELECT jsonb_build_object('total',count(*)::int,'published',count(*) FILTER(WHERE published)::int) FROM events) AS events,
      (SELECT jsonb_build_object('total',count(*)::int,'pending',count(*) FILTER(WHERE status IN('new','in_progress'))::int) FROM contact_messages) AS contacts`);
    return overview;
  }
  @Get('categories') categories() { return this.db.getRepository(Category).find({ order: { name: 'ASC', id: 'ASC' } }); }
  @Post('categories') createCategory(@Req() request: AuthRequest, @Body() dto: AdminCategoryDto) { return this.operations.category(authenticated(request).user.id, dto); }
  @Patch('categories/:id') editCategory(@Req() request: AuthRequest, @Param('id', uuid()) id: string, @Body() dto: AdminCategoryDto) { return this.operations.category(authenticated(request).user.id, dto, id); }
  @Post('categories/:id/remove') @HttpCode(200) removeCategory(@Req() request: AuthRequest, @Param('id', uuid()) id: string) { return this.operations.removeCategory(authenticated(request).user.id, id); }
  @Get('products') async products() {
    const rows = await this.db.getRepository(Product).find({ relations: { category: true }, order: { displayOrder: 'ASC', id: 'ASC' } });
    return rows.map(row => ({ ...productView(row), active: row.active, displayOrder: row.displayOrder }));
  }
  @Post('products') createProduct(@Req() request: AuthRequest, @Body() dto: AdminProductDto) { return this.operations.product(authenticated(request).user.id, dto); }
  @Patch('products/:id') editProduct(@Req() request: AuthRequest, @Param('id', uuid()) id: string, @Body() dto: AdminProductDto) { return this.operations.product(authenticated(request).user.id, dto, id); }
  @Post('products/with-photo')
  @ApiConsumes('multipart/form-data') @ApiBody(productPhotoBody)
  @UseInterceptors(FileInterceptor('photo',{limits:{fileSize:PHOTO_MAX_BYTES,files:1,fields:1,fieldSize:20000,parts:2}}))
  createProductWithPhoto(@Req() request:AuthRequest,@Body('product') product:unknown,@UploadedFile() photo:ProductPhotoFile|undefined){return this.productWithPhoto(request,product,photo);}
  @Post('products/:id/with-photo') @HttpCode(200)
  @ApiConsumes('multipart/form-data') @ApiBody(productPhotoBody)
  @UseInterceptors(FileInterceptor('photo',{limits:{fileSize:PHOTO_MAX_BYTES,files:1,fields:1,fieldSize:20000,parts:2}}))
  editProductWithPhoto(@Req() request:AuthRequest,@Param('id',uuid()) id:string,@Body('product') product:unknown,@UploadedFile() photo:ProductPhotoFile|undefined){return this.productWithPhoto(request,product,photo,id);}
  private async productWithPhoto(request:AuthRequest,product:unknown,photo:ProductPhotoFile|undefined,id?:string){
    let fields:Record<string,unknown>;
    try{
      const parsed=typeof product==='string'?JSON.parse(product):null;
      if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw new Error('Invalid product');
      fields=parsed;
    }catch{throw new BadRequestException('Los datos del producto no son válidos.');}
    const name=newPhotoName();
    const dto=await new ValidationPipe({transform:true,whitelist:true,forbidNonWhitelisted:true,forbidUnknownValues:true}).transform({...fields,image:PHOTO_PREFIX+name},{type:'body',metatype:AdminProductDto});
    const saved=await saveProductPhoto(photo,name,this.db);
    try{return await this.operations.product(authenticated(request).user.id,dto,id);}
    catch(error){await saved.remove();throw error;}
  }
  @Get('reservations') async reservations() {
    const rows = await this.db.getRepository(Reservation).find({ relations: { user: true }, order: { startsAt: 'DESC', id: 'ASC' } });
    return rows.map(row => ({ ...reservationView(row), cancelledAt: row.cancelledAt, user: { id: row.user.id, name: row.user.name, email: row.user.email } }));
  }
  @Post('reservations/:id/cancel') @HttpCode(200) async cancelReservation(@Req() request: AuthRequest, @Param('id', uuid()) id: string, @Body() dto: AdminCancellationDto) {
    const row = await this.db.getRepository(Reservation).findOneBy({ id });
    if (!row) throw new NotFoundException('Reserva no encontrada.');
    return this.bookings.cancel(row.userId, id, { id: authenticated(request).user.id, reason: dto.reason });
  }
  @Get('users') async users() {
    const rows = await this.db.getRepository(User).find({ where:{disabledAt:IsNull()},order: { createdAt: 'DESC', id: 'ASC' } });
    return rows.map(row => ({ ...publicUser(row), createdAt: row.createdAt }));
  }
  @Get('users/:id') async user(@Param('id', uuid()) id: string) {
    const user = await this.db.getRepository(User).findOneBy({ id,disabledAt:IsNull() });
    if (!user) throw new NotFoundException('Cuenta no encontrada.');
    const rows = await this.db.getRepository(Reservation).find({ where: { userId: id }, order: { startsAt: 'DESC' } });
    return { ...publicUser(user), createdAt: user.createdAt, reservations: rows.map(reservationView) };
  }
  @Get('events') async events() {
    const rows = await this.db.getRepository(CoffeeEvent).find({ order: { startsAt: 'ASC', id: 'ASC' } });
    return rows.map(({ id, title, description, startsAt, image, published }) => ({ id, title, description, startsAt, image, published }));
  }
  @Post('events') createEvent(@Req() request: AuthRequest, @Body() dto: AdminEventDto) { return this.operations.event(authenticated(request).user.id, dto); }
  @Patch('events/:id') editEvent(@Req() request: AuthRequest, @Param('id', uuid()) id: string, @Body() dto: AdminEventDto) { return this.operations.event(authenticated(request).user.id, dto, id); }
  @Get('contacts') async contacts() {
    const rows = await this.db.getRepository(ContactMessage).find({ order: { createdAt: 'DESC', id: 'ASC' } });
    return rows.map(({ id, name, email, subject, message, createdAt, status, internalNote, updatedAt }) => ({ id, name, email, subject, message, createdAt, status, internalNote, updatedAt }));
  }
  @Patch('contacts/:id') editContact(@Req() request: AuthRequest, @Param('id', uuid()) id: string, @Body() dto: AdminContactDto) { return this.operations.contact(authenticated(request).user.id, id, dto); }
  @Get('reports') reports(@Query() query: AdminReportQuery) { return this.operations.report(query); }
  @Get('settings') async settings() { return { booking: await this.bookings.settings.view(), currency: 'USD', productImageKeys }; }
  @Patch('settings/booking') bookingSettings(@Req() request: AuthRequest, @Body() dto: BookingSettingsDto) { return this.bookings.settings.update(authenticated(request).user.id, dto); }
  @Get('inventory') inventoryList() { return this.inventory.list(); }
  @Get('inventory/movements') inventoryHistory(@Query() query: InventoryHistoryQuery) { return this.inventory.history(query); }
  @Post('inventory/:id/movements') inventoryMove(@Req() request: AuthRequest,@Param('id',uuid()) id:string,@Body() dto:InventoryMovementDto) { return this.inventory.move(authenticated(request).user.id,id,dto); }
  @Patch('inventory/:id') inventorySettings(@Req() request: AuthRequest,@Param('id',uuid()) id:string,@Body() dto:InventorySettingsDto) { return this.inventory.configure(authenticated(request).user.id,id,dto); }
  @Get('activity') async activity() {
    const rows = await this.db.getRepository(AdminActivity).find({ relations: { actor: true }, order: { createdAt: 'DESC', id: 'ASC' }, take: 100 });
    return rows.map(({ id, actor, action, entityType, entityId, details, createdAt }) => ({ id, actor: { id: actor.id, name: actor.name }, action, entityType, entityId, details, createdAt }));
  }
}
@Module({ imports: [ReservationsModule], controllers: [AdminController,ProductPhotosController], providers: [AdminGuard, AdminOperations, InventoryService] })
export class AdminModule {}
