import packageJson from '../../package.json';

import { describe, expect, it } from 'vitest';

import { getAppVersion, getAppVersionLabel } from '@/lib/app-version';

describe('app version helpers', () => {
  it('reads the synced frontend package version', () => {
    expect(getAppVersion()).toBe(packageJson.version);
    expect(getAppVersionLabel()).toBe(`v${packageJson.version}`);
  });

  it('does not duplicate the v prefix when the configured version already has it', () => {
    const originalVersion = packageJson.version;
    packageJson.version = 'v0.3.0-beta.1';

    try {
      expect(getAppVersionLabel()).toBe('v0.3.0-beta.1');
    } finally {
      packageJson.version = originalVersion;
    }
  });
});
