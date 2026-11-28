import { redirect } from 'next/navigation';
import { landingFor } from '@/lib/nav';
import { getMe } from '@/lib/session';

export default async function Home() {
  redirect(`/${landingFor((await getMe()).roles)}`);
}
