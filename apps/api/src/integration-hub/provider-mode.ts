export type ProviderMode = 'simulated' | 'sandbox' | 'live';

const MODES: readonly string[] = ['simulated', 'sandbox', 'live'];

export function resolveMode(envVar: string): ProviderMode {
  const production = process.env.NODE_ENV === 'production';
  const mode = process.env[envVar];
  if (!mode && production) throw new Error(`${envVar} must be set in production`);
  if (mode && !MODES.includes(mode))
    throw new Error(`${envVar} must be one of simulated, sandbox, live`);
  if (mode === 'live' && !production)
    throw new Error(`${envVar}: live mode is not allowed outside production`);
  return (mode as ProviderMode | undefined) ?? 'simulated';
}

export const configuredMode = (category: string): ProviderMode =>
  resolveMode(`${category.toUpperCase().replaceAll('-', '_')}_MODE`);

export function timeoutMs(envVar: string): number {
  const value = process.env[envVar];
  if (value === undefined) return 5000;
  // Node fires any setTimeout above 2^31 - 1 ms after 1 ms, so refuse those too.
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 2 ** 31 - 1)
    throw new Error(
      `${envVar} must be a positive whole number of milliseconds, at most ${2 ** 31 - 1}`,
    );
  return Number(value);
}
