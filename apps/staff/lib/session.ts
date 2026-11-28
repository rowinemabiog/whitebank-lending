import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { api, authed, SESSION_COOKIE } from './api';
import { findRoute, landingFor } from './nav';

export const getMe = cache(async () => {
  const { data, response } = await (await authed()).GET('/v1/me');
  if (response.status === 401) redirect('/sign-in');
  if (!data) throw new Error(`GET /v1/me failed with ${response.status}`);
  return data;
});

export async function requireRoute(route: string) {
  const item = findRoute(route);
  if (!item) notFound();
  const { roles } = await getMe();
  if (!item.roles.some((r) => roles.includes(r))) redirect(`/${landingFor(roles)}`);
  return item;
}

export async function signIn(formData: FormData) {
  'use server';
  const { data, response } = await api.POST('/v1/auth/sessions', {
    body: { username: String(formData.get('username')) },
  });
  if (!data) redirect(`/sign-in?error=${response.status}`);
  (await cookies()).set(SESSION_COOKIE, data.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: new Date(data.expiresAt),
  });
  redirect(`/${landingFor(data.roles)}`);
}

export async function signOut() {
  'use server';
  await (await authed()).DELETE('/v1/auth/sessions/current').catch(() => undefined);
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/sign-in');
}
