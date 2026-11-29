import {
  BadRequestException,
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
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiSecurity,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { MoreThan, Repository } from 'typeorm';
import type { Decimal } from '../common/money';
import { ChannelToken } from './channel-client.entity';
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
  displayName: string;
  roles: StaffRole[];
  approvalAuthority: { limit: Decimal; grades: string[] } | null;
  tokenHash: string;
}

/** A channel app acting for one borrower (ADR-0007). */
export interface ChannelPrincipal {
  tenantId: string;
  clientId: string;
  customerRef: string;
}

type AuthRequest = Request & { staff?: StaffPrincipal; channel?: ChannelPrincipal };

const PUBLIC_KEY = 'staff:public';
const ROLES_KEY = 'staff:roles';
const CHANNEL_KEY = 'channel';
const CUSTOMER_REF = /^[A-Za-z0-9_-]{1,64}$/;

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

/** Only channel tokens may call the route, with the borrower's `X-Customer-Ref` (ADR-0007). */
export const Channel = () =>
  applyDecorators(
    SetMetadata(CHANNEL_KEY, true),
    ApiSecurity('channel'),
    ApiHeader({
      name: 'X-Customer-Ref',
      required: true,
      description: "The borrower's customer reference: 1-64 letters, digits, - or _",
    }),
    ApiBadRequestResponse({ description: 'X-Customer-Ref is missing or malformed' }),
    ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token' }),
    ApiForbiddenResponse({ description: 'The token is a staff token' }),
  );

/** Staff tokens holding one of `roles`, or channel tokens with `X-Customer-Ref` (ADR-0007 R4). */
export const StaffOrChannel = (...roles: StaffRole[]) =>
  applyDecorators(
    Roles(...roles),
    SetMetadata(CHANNEL_KEY, 'shared'),
    ApiSecurity('channel'),
    ApiHeader({
      name: 'X-Customer-Ref',
      required: false,
      description:
        "Required with a channel token: the borrower's customer reference, 1-64 letters, digits, - or _",
    }),
    ApiBadRequestResponse({ description: 'Channel token without a well-formed X-Customer-Ref' }),
  );

/** The signed-in staff user; on a `@StaffOrChannel()` route, undefined for a channel caller. */
export const CurrentStaff = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): StaffPrincipal =>
    ctx.switchToHttp().getRequest<AuthRequest>().staff!,
);

/** The calling channel app and borrower; on a `@StaffOrChannel()` route, undefined for staff. */
export const CurrentChannel = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): ChannelPrincipal =>
    ctx.switchToHttp().getRequest<AuthRequest>().channel!,
);

export const simulatedIdentityEnabled = () =>
  process.env.IDENTITY_MODE === 'simulated' && process.env.NODE_ENV !== 'production';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(StaffSession) private readonly sessions: Repository<StaffSession>,
    @InjectRepository(ChannelToken) private readonly channelTokens: Repository<ChannelToken>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    const unauthorized = () => {
      ctx.switchToHttp().getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
      return new UnauthorizedException();
    };
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw unauthorized();
    const tokenHash = hashToken(token);

    const channelMode = this.reflector.getAllAndOverride<true | 'shared'>(CHANNEL_KEY, targets);
    const channelToken = channelMode && (await this.findChannelToken(tokenHash));
    if (channelMode === true && !channelToken?.channelClient) {
      if (await this.findSession(tokenHash)) throw new ForbiddenException();
      throw unauthorized();
    }
    if (channelToken?.channelClient) {
      const customerRef = req.headers['x-customer-ref'];
      if (typeof customerRef !== 'string' || !CUSTOMER_REF.test(customerRef))
        throw new BadRequestException('X-Customer-Ref header is missing or malformed');
      req.channel = {
        tenantId: channelToken.tenantId,
        clientId: channelToken.channelClient.clientId,
        customerRef,
      };
      return true;
    }

    const session = await this.findSession(tokenHash);
    if (!session?.staffUser) {
      if (!channelMode && (await this.findChannelToken(tokenHash))) throw new ForbiddenException();
      throw unauthorized();
    }
    const user = session.staffUser;
    const roles = user.roles as StaffRole[];
    req.staff = {
      userId: user.id,
      tenantId: session.tenantId,
      username: user.username,
      displayName: user.displayName,
      roles,
      approvalAuthority:
        user.approvalLimit && user.approvalGrades
          ? { limit: user.approvalLimit, grades: user.approvalGrades }
          : null,
      tokenHash,
    };

    const allowed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, targets);
    if (!allowed?.length) throw new ForbiddenException();
    if (roles.some((r) => allowed.includes(r))) return true;
    if (roles.includes('compliance') && req.method === 'GET') return true;
    throw new ForbiddenException();
  }

  // ADR-0006 R6 / ADR-0007: found by token hash, the row is what supplies the tenant.
  private findSession(tokenHash: string) {
    return this.sessions.findOne({
      where: { tokenHash, expiresAt: MoreThan(new Date()) },
      relations: { staffUser: true },
    });
  }

  private findChannelToken(tokenHash: string) {
    return this.channelTokens.findOne({
      where: { tokenHash, expiresAt: MoreThan(new Date()) },
      relations: { channelClient: true },
    });
  }
}
