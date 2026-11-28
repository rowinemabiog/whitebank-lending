import { cookies } from 'next/headers';
import createClient from 'openapi-fetch';
import type { paths } from './api-types';

export const SESSION_COOKIE = 'wb_session';

export const api = createClient<paths>({ baseUrl: process.env.API_URL });

export async function authed() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return createClient<paths>({
    baseUrl: process.env.API_URL,
    headers: { Authorization: `Bearer ${token}` },
  });
}
