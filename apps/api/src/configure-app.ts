import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ProblemDetailsFilter } from './problem-details.filter';

// Shared by main.ts and the e2e tests so both run the same app (ADR-0004).
export function configureApp<T extends INestApplication>(app: T): T {
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new ProblemDetailsFilter());
  return app;
}

export function buildOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('WhiteBank Lending API')
    .setVersion('1')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'opaque',
      description: 'Token from POST /v1/auth/sessions',
    })
    .addOAuth2(
      {
        type: 'oauth2',
        description: 'Channel apps: client credentials (ADR-0007)',
        flows: { clientCredentials: { tokenUrl: '/v1/oauth/token', scopes: {} } },
      },
      'channel',
    )
    .build();
  return SwaggerModule.createDocument(app, config);
}
