import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  Injectable,
  OnApplicationBootstrap,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConsumes,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Repository } from 'typeorm';
import { Public, hashToken } from './auth';
import { ChannelClient, ChannelToken } from './channel-client.entity';
import { Tenant } from './tenant.entity';

const TOKEN_SECONDS = 900;
const MIN_SECRET_LENGTH = 32;
const ENV_EXAMPLE_SECRET = 'dev-only-channel-secret-change-me-0000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TokenRequestDto {
  @ApiProperty({ enum: ['client_credentials'] })
  @IsIn(['client_credentials'])
  grant_type!: string;

  @ApiPropertyOptional({ description: 'Instead of HTTP Basic', maxLength: 256 })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  client_id?: string;

  @ApiPropertyOptional({ description: 'Instead of HTTP Basic', maxLength: 256 })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  client_secret?: string;

  @ApiPropertyOptional({
    description: 'Accepted and ignored: there are no scopes yet',
    maxLength: 256,
  })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  scope?: string;
}

export class TokenResponseDto {
  @ApiProperty({ description: 'Opaque bearer token; send as `Authorization: Bearer <token>`' })
  access_token!: string;

  @ApiProperty({ enum: ['Bearer'] })
  token_type!: 'Bearer';

  @ApiProperty({ example: TOKEN_SECONDS, description: 'Seconds until the token expires' })
  expires_in!: number;
}

/** RFC 6749 §2.3.1: id and secret are form-urlencoded before Base64. */
const basicCredentials = (authorization?: string) => {
  const encoded = /^Basic (\S+)$/i.exec(authorization ?? '')?.[1];
  if (!encoded) return undefined;
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  if (colon < 0) return { id: '', secret: '' };
  const formDecode = (v: string) => {
    try {
      return decodeURIComponent(v.replace(/\+/g, ' '));
    } catch {
      return '';
    }
  };
  return { id: formDecode(decoded.slice(0, colon)), secret: formDecode(decoded.slice(colon + 1)) };
};

@ApiTags('oauth')
@Controller('oauth')
export class OAuthController {
  constructor(
    @InjectRepository(ChannelClient) private readonly clients: Repository<ChannelClient>,
    @InjectRepository(ChannelToken) private readonly tokens: Repository<ChannelToken>,
  ) {}

  @Public()
  @Post('token')
  @HttpCode(200)
  @ApiConsumes('application/x-www-form-urlencoded')
  @ApiOkResponse({ type: TokenResponseDto })
  @ApiBadRequestResponse({ description: 'Missing or unsupported grant_type' })
  @ApiUnauthorizedResponse({ description: 'Unknown client or wrong secret' })
  async token(
    @Body() body: TokenRequestDto,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TokenResponseDto> {
    const basic = basicCredentials(authorization);
    const inBody = body.client_secret !== undefined;
    if (basic && inBody) throw new BadRequestException('Use one client authentication method');
    const id = basic ? basic.id : body.client_id;
    const secret = basic?.secret ?? body.client_secret;

    // ADR-0007: the client, found by its globally unique id, is what supplies the tenant.
    const client = id && secret ? await this.clients.findOneBy({ clientId: id }) : null;
    if (
      !client ||
      !timingSafeEqual(Buffer.from(hashToken(secret!)), Buffer.from(client.secretHash))
    ) {
      res.setHeader('WWW-Authenticate', 'Basic');
      throw new UnauthorizedException('Invalid client credentials');
    }

    const accessToken = randomBytes(32).toString('base64url');
    await this.tokens.insert({
      tokenHash: hashToken(accessToken),
      tenantId: client.tenantId,
      channelClientId: client.id,
      expiresAt: new Date(Date.now() + TOKEN_SECONDS * 1000),
    });
    res.setHeader('Cache-Control', 'no-store');
    return { access_token: accessToken, token_type: 'Bearer', expires_in: TOKEN_SECONDS };
  }
}

@Injectable()
export class ChannelClientRegistration implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(ChannelClient) private readonly clients: Repository<ChannelClient>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
  ) {}

  async onApplicationBootstrap() {
    const tenantId = process.env.CHANNEL_CLIENT_TENANT_ID || undefined;
    const clientId = process.env.CHANNEL_CLIENT_ID || undefined;
    const secret = process.env.CHANNEL_CLIENT_SECRET || undefined;
    if (!tenantId && !clientId && !secret) return;
    if (!tenantId || !clientId || !secret)
      throw new Error(
        'CHANNEL_CLIENT_TENANT_ID, CHANNEL_CLIENT_ID and CHANNEL_CLIENT_SECRET must be set together',
      );
    if (process.env.NODE_ENV === 'production' && secret === ENV_EXAMPLE_SECRET)
      throw new Error('CHANNEL_CLIENT_SECRET is the public .env.example placeholder');
    if (secret.length < MIN_SECRET_LENGTH)
      throw new Error(`CHANNEL_CLIENT_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
    if (!UUID.test(tenantId) || !(await this.tenants.existsBy({ tenantId })))
      throw new Error('CHANNEL_CLIENT_TENANT_ID names no tenant');

    // ADR-0007: client ids are unique across tenants, so this lookup cannot filter by tenant.
    const existing = await this.clients.findOneBy({ clientId });
    if (existing && existing.tenantId !== tenantId)
      throw new Error('CHANNEL_CLIENT_ID belongs to another tenant');
    await this.clients
      .createQueryBuilder()
      .insert()
      .values({ tenantId, clientId, secretHash: hashToken(secret) })
      .orUpdate(['secret_hash'], ['client_id'], {
        overwriteCondition: { where: { tenantId } },
      })
      .execute();
  }
}
