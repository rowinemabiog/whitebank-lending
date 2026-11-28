import { Suspense } from 'react';
import { Mark } from '@/components/icon';
import { api } from '@/lib/api';
import { signIn } from '@/lib/session';

const UNAVAILABLE = 'Simulated sign-in is unavailable.';
const ERRORS: Record<string, string> = {
  '401': 'That user is not recognised.',
  '403': UNAVAILABLE,
};

export default function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-md rounded-md border border-border bg-card p-8 shadow-card">
        <div className="mb-6 flex items-center gap-3 text-ink-800">
          <Mark className="h-4 w-7 fill-current" />
          <div>
            <b className="block text-base font-extrabold">Lending Ops</b>
            <small className="block text-xs text-muted">Whitebank Lending</small>
          </div>
        </div>
        <h1 className="font-display text-2xl font-extrabold">Sign in</h1>
        <p className="mt-1 mb-5">Simulated sign-in: choose a persona. Sample data only.</p>
        <Suspense fallback={<p>Loading personas…</p>}>
          <Personas searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Personas({ searchParams }: Pick<PageProps<'/sign-in'>, 'searchParams'>) {
  const { error } = await searchParams;
  const { data, response } = await api.GET('/v1/auth/simulated-users');
  if (!data)
    return (
      <p role="alert" className="font-semibold text-red-700">
        {response.status === 403 ? UNAVAILABLE : 'The personas could not be loaded.'}
      </p>
    );
  return (
    <>
      {error && (
        <p role="alert" className="mb-4 font-semibold text-red-700">
          {ERRORS[String(error)] ?? 'Sign-in failed. Try again.'}
        </p>
      )}
      <form action={signIn}>
        <ul className="flex flex-col gap-2">
          {data.map((u) => (
            <li key={u.username}>
              <button
                type="submit"
                name="username"
                value={u.username}
                className="flex w-full cursor-pointer flex-col rounded-sm border border-border-x bg-paper px-4 py-2.5 text-left hover:bg-slate-050"
              >
                <b className="text-text-strong">{u.displayName}</b>
                <small className="text-muted">{u.title}</small>
              </button>
            </li>
          ))}
        </ul>
      </form>
    </>
  );
}
