import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { randomBytes } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  CurrentStaff,
  Public,
  Roles,
  STAFF_ROLES,
  type StaffPrincipal,
  type StaffRole,
  hashToken,
} from './auth';
import { StaffSession, StaffUser } from './staff-identity.entity';
import { Tenant } from './tenant.entity';

const SESSION_HOURS = 8;

export class SignInDto {
  @ApiProperty({ example: 'ops', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  username!: string;
}

export class SessionDto {
  @ApiProperty({ description: 'Opaque bearer token; send as `Authorization: Bearer <token>`' })
  token!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty({ enum: STAFF_ROLES, isArray: true })
  roles!: StaffRole[];
}

export class SimulatedUserDto {
  @ApiProperty({ example: 'ops' })
  username!: string;

  @ApiProperty({ example: 'Marco Bautista' })
  displayName!: string;

  @ApiProperty({ example: 'Loan operations' })
  title!: string;
}

export class StaffProfileDto extends SimulatedUserDto {
  @ApiProperty({ example: 'Credit administration' })
  unit!: string;

  @ApiProperty({ enum: STAFF_ROLES, isArray: true })
  roles!: StaffRole[];

  @ApiProperty({ example: 'Kalinaw Bank' })
  tenantName!: string;
}

const requireSimulatedIdentity = () => {
  if (process.env.IDENTITY_MODE !== 'simulated' || process.env.NODE_ENV === 'production')
    throw new ForbiddenException('Simulated sign-in is disabled');
};

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @InjectRepository(StaffUser) private readonly users: Repository<StaffUser>,
    @InjectRepository(StaffSession) private readonly sessions: Repository<StaffSession>,
  ) {}

  @Public()
  @Get('simulated-users')
  @ApiOkResponse({ type: [SimulatedUserDto] })
  @ApiForbiddenResponse({ description: 'Simulated sign-in is disabled' })
  async simulatedUsers(): Promise<SimulatedUserDto[]> {
    requireSimulatedIdentity();
    // ADR-0006 R6: lists every tenant's users; only synthetic users exist where this is enabled.
    const users = await this.users.find({ order: { username: 'ASC' } });
    return users.map(({ username, displayName, title }) => ({ username, displayName, title }));
  }

  @Public()
  @Post('sessions')
  @ApiCreatedResponse({ type: SessionDto })
  @ApiBadRequestResponse({ description: 'username is missing or invalid' })
  @ApiUnauthorizedResponse({ description: 'Unknown user' })
  @ApiForbiddenResponse({ description: 'Simulated sign-in is disabled' })
  async signIn(
    @Body() { username }: SignInDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionDto> {
    requireSimulatedIdentity();
    // ADR-0006 R6: the username lookup is how the tenant is found, so it cannot filter by tenant.
    const user = await this.users.findOneBy({ username });
    if (!user) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('Unknown user');
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
    await this.sessions.insert({
      tokenHash: hashToken(token),
      tenantId: user.tenantId,
      staffUserId: user.id,
      expiresAt,
    });
    return { token, expiresAt: expiresAt.toISOString(), roles: user.roles as StaffRole[] };
  }

  @Delete('sessions/current')
  @HttpCode(204)
  @Roles(...STAFF_ROLES)
  @ApiNoContentResponse({ description: 'Signed out; the token no longer works' })
  async signOut(@CurrentStaff() staff: StaffPrincipal): Promise<void> {
    await this.sessions.delete({ tenantId: staff.tenantId, tokenHash: staff.tokenHash });
  }
}

@ApiTags('auth')
@Controller('me')
export class MeController {
  constructor(
    @InjectRepository(StaffUser) private readonly users: Repository<StaffUser>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
  ) {}

  @Get()
  @Roles(...STAFF_ROLES)
  @ApiOkResponse({ type: StaffProfileDto })
  async me(@CurrentStaff() staff: StaffPrincipal): Promise<StaffProfileDto> {
    const { username, displayName, title, unit, roles } = await this.users.findOneByOrFail({
      tenantId: staff.tenantId,
      id: staff.userId,
    });
    const { name } = await this.tenants.findOneByOrFail({ tenantId: staff.tenantId });
    return { username, displayName, title, unit, roles: roles as StaffRole[], tenantName: name };
  }
}
