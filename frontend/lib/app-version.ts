import packageJson from '../package.json';

const BUILD_ID_ENV_KEY = 'KHOMELIB_BUILD_ID';

export function getAppVersion(): string {
  return packageJson.version;
}

export function getAppBuildId(): string | null {
  const env = process.env as Record<string, string | undefined>;
  const raw = env[BUILD_ID_ENV_KEY]?.trim();
  return raw ? raw : null;
}

export function getAppVersionLabel(): string {
  const version = getAppVersion();
  const base = version.startsWith('v') ? version : `v${version}`;
  const buildId = getAppBuildId();

  return buildId ? `${base}+${buildId}` : base;
}
