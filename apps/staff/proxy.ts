import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from './lib/api';

export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE))
    return NextResponse.redirect(new URL('/sign-in', request.url));
}

export const config = { matcher: '/((?!sign-in|_next/|favicon.ico).*)' };
