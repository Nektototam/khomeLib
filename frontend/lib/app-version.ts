import packageJson from '../package.json';

export function getAppVersion(): string {
  return packageJson.version;
}

export function getAppVersionLabel(): string {
  const version = getAppVersion();

  return version.startsWith('v') ? version : `v${version}`;
}
