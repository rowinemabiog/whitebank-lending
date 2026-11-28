import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';

// RFC 9457 problem details for every error (ADR-0004 R2).
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const title = STATUS_CODES[status] ?? 'Error';

    const body: Record<string, unknown> = {
      type: 'about:blank',
      title,
      status,
      instance: req.originalUrl.split('?')[0],
    };

    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    } else if (exception instanceof HttpException) {
      const response = exception.getResponse();
      const message =
        typeof response === 'string' ? response : (response as { message?: unknown }).message;
      if (Array.isArray(message)) body.errors = message;
      else if (typeof message === 'string' && message !== title) body.detail = message;
    }

    res.status(status).type('application/problem+json').json(body);
  }
}
