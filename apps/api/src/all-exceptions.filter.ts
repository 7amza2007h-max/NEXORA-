import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';

/** Turns known database errors into client errors and never leaks internals on 500s. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private log = new Logger('Errors');
  catch(error: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    if (error instanceof HttpException) {
      const body = error.getResponse();
      return res.status(error.getStatus()).json(typeof body === 'string' ? { statusCode: error.getStatus(), message: body } : body);
    }
    const known: Record<string, [number, string]> = {
      P2002: [409, 'That value is already in use'],
      P2003: [400, 'A referenced item does not exist'],
      P2025: [404, 'Item not found'],
      P2034: [409, 'Please try again']
    };
    const hit = known[error?.code];
    // body-parser and multer errors carry their own 4xx status
    const status = hit?.[0] ?? (error?.status >= 400 && error?.status < 500 ? error.status : 500);
    if (status === 500) {
      const req = ctx.getRequest();
      this.log.error(`${req.method} ${req.path}: ${error?.message}`, error?.stack);
    }
    return res.status(status).json({ statusCode: status, message: hit?.[1] ?? (status === 500 ? 'Internal server error' : error.message) });
  }
}
