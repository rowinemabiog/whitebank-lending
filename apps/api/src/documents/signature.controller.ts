import {
  Controller,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { ProviderMode, SignatureCertificate } from '../integration-hub';
import { Channel, CurrentChannel, type ChannelPrincipal } from '../platform';
import { DocumentsService } from './documents.service';

export const PROVIDER_MODES = [
  'simulated',
  'sandbox',
  'live',
] as const satisfies readonly ProviderMode[];

export class SignedDocumentDto {
  @ApiProperty({ example: 'loan-agreement.html' })
  name!: string;

  @ApiProperty({
    example: 'a3f1…',
    description: 'SHA-256 of the signed content, 64 hex characters',
  })
  sha256!: string;
}

export class SignatureCertificateDto {
  @ApiProperty({ example: 'b6d1c2e0-0000-4000-8000-000000000000' })
  envelopeId!: string;

  @ApiProperty({ example: 'SYN-F1-PRIME' })
  signerRef!: string;

  @ApiProperty({ format: 'date-time' })
  signedAt!: string;

  @ApiProperty({
    enum: PROVIDER_MODES,
    example: 'simulated',
    description: 'E-signature provider mode; anything but live is not a real signature',
  })
  providerMode!: ProviderMode;

  @ApiProperty({ type: [SignedDocumentDto] })
  documents!: SignedDocumentDto[];
}

export const toCertificateDto = (c: SignatureCertificate): SignatureCertificateDto => ({
  envelopeId: c.envelopeId,
  signerRef: c.signerRef,
  signedAt: c.signedAt,
  providerMode: c.providerMode,
  documents: c.documents.map(({ name, sha256 }) => ({ name, sha256 })),
});

@ApiTags('documents')
@Channel()
@Controller('applications')
export class SignatureController {
  constructor(private readonly documents: DocumentsService) {}

  @Post(':id/signature')
  @ApiCreatedResponse({ type: SignatureCertificateDto, description: 'Signed; the certificate' })
  @ApiOkResponse({
    type: SignatureCertificateDto,
    description: 'Already signed; the same certificate',
  })
  @ApiBadRequestResponse({ description: 'X-Customer-Ref missing or malformed' })
  @ApiNotFoundResponse({ description: "Not this tenant's and this borrower's application" })
  @ApiConflictResponse({ description: 'The offer is not accepted yet' })
  @ApiServiceUnavailableResponse({ description: 'Core banking or e-signature is unavailable' })
  async sign(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @CurrentChannel() channel: ChannelPrincipal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignatureCertificateDto> {
    const result = await this.documents.sign(channel.tenantId, channel.customerRef, id);
    if (!result) throw new NotFoundException('Application not found');
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return toCertificateDto(result.certificate);
  }
}
