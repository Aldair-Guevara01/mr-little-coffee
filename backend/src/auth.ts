import { BadRequestException, Body, CanActivate, ConflictException, Controller, ExecutionContext, Get, Global, HttpCode, Inject, Injectable, Module, Patch, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, ValidateBy, ValidateIf } from 'class-validator';
import { Request, Response } from 'express';
import { compare, hash, hashSync } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { sign, verify } from 'jsonwebtoken';
import { DataSource, EntityManager, IsNull, MoreThan } from 'typeorm';
import { AppConfig, CONFIG } from './config';
import { normalizeEmail, trim } from './catalog';
import { Session, User } from './database/entities';
import { isRetiredIdentity } from './retired-identities';
import { cookieOptions, Limit, RateService, requestCookie, SESSION_COOKIE } from './security';

export class RegisterDto {
  @ApiProperty({ minLength: 2, maxLength: 100 }) @Transform(trim) @IsString() @Length(2, 100) name!: string;
  @ApiProperty({ maxLength: 254 }) @Transform(normalizeEmail) @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ minLength: 8, maxLength: 72, description: 'Máximo 72 bytes UTF-8 (bcrypt).' }) @IsString() @Length(8, 72)
  @ValidateBy({ name: 'passwordBytes', validator: { validate: (value: unknown) => typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 72, defaultMessage: () => 'La contraseña no debe superar 72 bytes UTF-8.' } }) password!: string;
}
export class LoginDto {
  @ApiProperty({ description: 'Correo electrónico de la cuenta.' }) @Transform(normalizeEmail) @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @IsString() @Length(1, 72)
  @ValidateBy({ name: 'passwordBytes', validator: { validate: (value: unknown) => typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 72 } }) password!: string;
}
export class ProfileDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 100 }) @ValidateIf((_object, value) => value !== undefined) @Transform(trim) @IsString() @Length(2, 100) name?: string;
  @ApiPropertyOptional({ nullable: true, minLength: 7, maxLength: 25 }) @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() || null : value)
  @IsString() @Length(7, 25) @Matches(/^[+0-9 ()-]+$/) phone?: string | null;
}
export class ChangePasswordDto {
  @ApiProperty({ maxLength: 72, description: 'Máximo 72 bytes UTF-8 (bcrypt).' }) @IsString() @Length(1,72)
  @ValidateBy({ name: 'passwordBytes', validator: { validate: (value: unknown) => typeof value === 'string' && Buffer.byteLength(value,'utf8') <= 72, defaultMessage: () => 'La contraseña no debe superar 72 bytes UTF-8.' } }) currentPassword!: string;
  @ApiProperty({ minLength: 8, maxLength: 72 }) @IsString() @Length(8,72, { message: 'La nueva contraseña debe tener entre 8 y 72 caracteres.' })
  @ValidateBy({ name: 'passwordBytes', validator: { validate: (value: unknown) => typeof value === 'string' && Buffer.byteLength(value,'utf8') <= 72, defaultMessage: () => 'La contraseña no debe superar 72 bytes UTF-8.' } }) newPassword!: string;
}
export type PublicUser = Pick<User, 'id' | 'name' | 'email' | 'phone' | 'role'>;
export function publicUser(user: User): PublicUser {
  return { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role };
}
export interface AuthRequest extends Request { principal?: { user: User; session: Session } }
export function authenticated(request: AuthRequest) {
  if (!request.principal) throw new UnauthorizedException('Inicia sesión para continuar.');
  return request.principal;
}
function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'driverError' in error && typeof error.driverError === 'object' && error.driverError !== null && 'code' in error.driverError && error.driverError.code === '23505';
}
@Injectable()
export class AuthService {
  private readonly dummyHash = hashSync('dummy-password-never-accepted', 12);
  constructor(@Inject(DataSource) private readonly db: DataSource, @Inject(CONFIG) private readonly config: AppConfig, private readonly rates: RateService) {}
  private async session(manager: EntityManager, user: User) {
    const session = manager.getRepository(Session).create({ id: randomUUID(), userId: user.id, expiresAt: new Date(Date.now() + this.config.sessionMinutes * 60000), revokedAt: null });
    await manager.getRepository(Session).save(session);
    const token = sign({ sid: session.id }, this.config.jwtSecret, { algorithm: 'HS256', subject: user.id, issuer: 'mr-little-coffee', audience: 'mr-little-coffee-web', expiresIn: this.config.sessionMinutes * 60 });
    return { user, token };
  }
  async register(dto: RegisterDto) {
    if (isRetiredIdentity(dto.email)) throw new BadRequestException('Utiliza un correo electrónico propio.');
    const passwordHash = await hash(dto.password, 12);
    try {
      return await this.db.transaction(async manager => {
        const user = await manager.getRepository(User).save(manager.getRepository(User).create({ name: dto.name, email: dto.email, passwordHash, role: 'customer', phone: null }));
        return this.session(manager, user);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Ya existe una cuenta con ese correo.');
      throw error;
    }
  }
  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    await this.rates.consume('login-email', email, 10, 900);
    const user = isRetiredIdentity(email) ? null : await this.db.getRepository(User).createQueryBuilder('user').addSelect('user.passwordHash').where('user.email = :email', { email }).andWhere('user.disabledAt IS NULL').getOne();
    const matches = await compare(dto.password, user?.passwordHash ?? this.dummyHash);
    if (!user || !matches) throw new UnauthorizedException('Correo o contraseña incorrectos.');
    return this.db.transaction(async manager => {
      const current = await manager.getRepository(User).createQueryBuilder('user').addSelect('user.passwordHash').where('user.id = :id', { id: user.id }).setLock('pessimistic_read').getOne();
      if (!current || current.disabledAt || current.passwordHash !== user.passwordHash) throw new UnauthorizedException('Correo o contraseña incorrectos.');
      return this.session(manager, current);
    });
  }
  async authenticate(token: string | undefined) {
    if (!token) throw new UnauthorizedException('Inicia sesión para continuar.');
    let userId: string; let sessionId: string;
    try {
      const claims = verify(token, this.config.jwtSecret, { algorithms: ['HS256'], issuer: 'mr-little-coffee', audience: 'mr-little-coffee-web' });
      if (typeof claims === 'string' || typeof claims.sub !== 'string' || typeof claims.sid !== 'string' || !/^[0-9a-f-]{36}$/i.test(claims.sub) || !/^[0-9a-f-]{36}$/i.test(claims.sid)) throw new Error();
      userId = claims.sub; sessionId = claims.sid;
    } catch { throw new UnauthorizedException('Tu sesión venció. Inicia sesión nuevamente.'); }
    const session = await this.db.getRepository(Session).findOne({ where: { id: sessionId, userId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) }, relations: { user: true } });
    if (!session) throw new UnauthorizedException('Tu sesión venció o fue cerrada.');
    if (session.user.disabledAt || isRetiredIdentity(session.user.email)) throw new UnauthorizedException('La cuenta no está habilitada.');
    return { session, user: session.user };
  }
  async logout(request: Request) {
    try {
      const { session } = await this.authenticate(requestCookie(request, SESSION_COOKIE));
      await this.db.getRepository(Session).update({ id: session.id, revokedAt: IsNull() }, { revokedAt: new Date() });
    } catch (error) { if (!(error instanceof UnauthorizedException)) throw error; }
  }
  async changePassword(userId: string, dto: ChangePasswordDto) {
    await this.rates.consume('password-change',userId,5,900);
    if (dto.currentPassword === dto.newPassword) throw new BadRequestException('Elige una contraseña diferente de la actual.');
    const user=await this.db.getRepository(User).createQueryBuilder('user').addSelect('user.passwordHash').where('user.id = :id',{id:userId}).getOneOrFail();
    if(!await compare(dto.currentPassword,user.passwordHash)) throw new BadRequestException('La contraseña actual no es correcta.');
    const passwordHash=await hash(dto.newPassword,12);
    return this.db.transaction(async manager=>{
      const current=await manager.getRepository(User).createQueryBuilder('user').addSelect('user.passwordHash').where('user.id = :id',{id:userId}).setLock('pessimistic_write').getOneOrFail();
      if(current.disabledAt || current.passwordHash !== user.passwordHash) throw new ConflictException('La cuenta cambió durante la operación. Inicia sesión nuevamente.');
      await manager.getRepository(User).update({id:userId},{passwordHash});
      await manager.getRepository(Session).update({userId,revokedAt:IsNull()},{revokedAt:new Date()});
      return this.session(manager,current);
    });
  }
  setCookie(response: Response, token: string) { response.cookie(SESSION_COOKIE, token, { ...cookieOptions(this.config), maxAge: this.config.sessionMinutes * 60000 }); }
  clearCookie(response: Response) { response.clearCookie(SESSION_COOKIE, cookieOptions(this.config)); }
}
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    request.principal = await this.auth.authenticate(requestCookie(request, SESSION_COOKIE));
    return true;
  }
}
@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('change-password') @HttpCode(200) @UseGuards(SessionGuard) @ApiCookieAuth()
  async changePassword(@Req() request: AuthRequest,@Body() dto:ChangePasswordDto,@Res({passthrough:true}) response:Response) {
    const result=await this.auth.changePassword(authenticated(request).user.id,dto);this.auth.setCookie(response,result.token);return {message:'Contraseña actualizada. Se cerraron las otras sesiones.'};
  }
  @Post('register') @Limit('register', 10, 3600)
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.register(dto); this.auth.setCookie(response, result.token); return { user: publicUser(result.user) };
  }
  @Post('login') @HttpCode(200) @Limit('login', 20, 900)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(dto); this.auth.setCookie(response, result.token); return { user: publicUser(result.user) };
  }
  @Get('me') @ApiCookieAuth() @UseGuards(SessionGuard)
  me(@Req() request: AuthRequest) { return { user: publicUser(authenticated(request).user) }; }
  @Post('logout') @HttpCode(200)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request); this.auth.clearCookie(response); return { message: 'Sesión cerrada.' };
  }
}
@ApiTags('Perfil') @ApiCookieAuth()
@Controller('profile') @UseGuards(SessionGuard)
export class ProfileController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}
  @Get() profile(@Req() request: AuthRequest) { return { user: publicUser(authenticated(request).user) }; }
  @Patch() @Limit('profile', 30, 3600)
  async update(@Req() request: AuthRequest, @Body() dto: ProfileDto) {
    if (dto.name === undefined && dto.phone === undefined) throw new BadRequestException('Indica el nombre o teléfono que deseas actualizar.');
    const user = authenticated(request).user;
    await this.db.getRepository(User).update({ id: user.id }, { ...(dto.name !== undefined ? { name: dto.name } : {}), ...(dto.phone !== undefined ? { phone: dto.phone } : {}) });
    return { user: publicUser(await this.db.getRepository(User).findOneByOrFail({ id: user.id })) };
  }
}
@Global()
@Module({ controllers: [AuthController], providers: [AuthService, SessionGuard], exports: [AuthService, SessionGuard] })
export class AuthModule {}
@Module({ controllers: [ProfileController] })
export class ProfileModule {}
