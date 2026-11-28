import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  applyDecorators,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiBearerAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { MoreThan, Repository } from 'typeorm';
import { StaffSession } from './staff-identity.entity';

// `opssup` users also hold `ops` (seed data; nothing enforces it).
export const STAFF_ROLES = [
  'branch',
  'officer',
  'approver',
  'ops',
  'opssup',
  'collections',
  'risk',
  'compliance',
  'admin',
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export interface StaffPrincipal {
  userId: string;
  tenantId: string;
  username: string;
  roles: StaffRole[];
  tokenHash: string;
}

type StaffRequest = Request & { staff?: StaffPrincipal };

const PUBLIC_KEY = 'staff:public';
const ROLES_KEY = 'staff:roles';

/** Open without a token. */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

/** Roles allowed to call the route; compliance may also call any GET (ADR-0006). */
export const Roles = (...roles: StaffRole[]) =>
  applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing, invalid, expired or signed-out token' }),
    ApiForbiddenResponse({ description: 'The signed-in user holds no role this route allows' }),
  );

/** The signed-in staff user; only on routes behind `@Roles()`. */
export const CurrentStaff = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): StaffPrincipal =>
    ctx.switchToHttp().getRequest<StaffRequest>().staff!,
);

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class StaffAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(StaffSession) private readonly sessions: Repository<StaffSession>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest<StaffRequest>();
    const unauthorized = () => {
      ctx.switchToHttp().getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
      return new UnauthorizedException();
    };
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw unauthorized();
    const tokenHash = hashToken(token);
    // ADR-0006 R6: the session, found by token hash, is what supplies the tenant.
    const session = await this.sessions.findOne({
      where: { tokenHash, expiresAt: MoreThan(new Date()) },
      relations: { staffUser: true },
    });
    if (!session?.staffUser) throw unauthorized();
    const user = session.staffUser;
    const roles = user.roles as StaffRole[];
    req.staff = {
      userId: user.id,
      tenantId: session.tenantId,
      username: user.username,
      roles,
      tokenHash,
    };

    const allowed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, targets);
    if (!allowed?.length) throw new ForbiddenException();
    if (roles.some((r) => allowed.includes(r))) return true;
    if (roles.includes('compliance') && req.method === 'GET') return true;
    throw new ForbiddenException();
  }
}
