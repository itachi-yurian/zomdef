import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

const at = (p) => new URL(`../../${p}`, import.meta.url);
const text = (p) => readFileSync(at(p), 'utf8');

describe('the Android app and the website know each other', () => {
  const gradle = text('android/app/build.gradle');
  const links = JSON.parse(text('frontend/public/.well-known/assetlinks.json'));

  it('the website vouches for the package of the app', () => {
    const id = gradle.match(/applicationId = '([^']+)'/)[1];
    expect(links).toHaveLength(1);
    expect(links[0].relation).toEqual(['delegate_permission/common.handle_all_urls']);
    expect(links[0].target.namespace).toBe('android_app');
    expect(links[0].target.package_name).toBe(id);
    for (const f of links[0].target.sha256_cert_fingerprints) expect(f).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it('the app opens the game with the colours and the name of the website', () => {
    const web = JSON.parse(text('frontend/public/manifest.webmanifest'));
    expect(gradle).toContain('/manifest.webmanifest');
    expect(text('android/app/src/main/res/values/colors.xml')).toContain(web.background_color);
    expect(text('android/app/src/main/res/values/strings.xml')).toContain(`>${web.name}<`);
  });

  it('the key that signs the app stays out of the repository', () => {
    expect(text('android/.gitignore')).toMatch(/\*\.keystore[\s\S]*key\.properties/);
    expect(existsSync(at('android/upload.keystore'))).toBe(false);
  });
});
