import packageJson from '../package.json';

export function getAppVersion(): string {
  return packageJson.version;
}

export function getAppBuildId(): string | null {
  const raw = process.env.KHOMELIB_BUILD_ID?.trim();
  return raw ? raw : null;
}

export function getAppVersionLabel(): string {
  const version = getAppVersion();
  const base = version.startsWith('v') ? version : `v${version}`;
  const buildId = getAppBuildId();

  return buildId ? `${base}+${buildId}` : base;
}
