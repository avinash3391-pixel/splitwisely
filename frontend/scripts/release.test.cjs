const assert = require('node:assert/strict');
const test = require('node:test');
const config = require('../app.json').expo;
const configure = require('../app.config.js');
const env = {
  EXPO_PUBLIC_APPLE_SIGN_IN: 'true', EAS_BUILD_PROFILE: 'production',
  EXPO_PUBLIC_BACKEND_URL:'https://api.example.org', EXPO_PUBLIC_APP_URL:'https://example.org',
  EXPO_PUBLIC_SUPPORT_EMAIL:'support@example.org', ANDROID_PACKAGE:'org.example.app',
  IOS_BUNDLE_ID:'org.example.ios', EXPO_PUBLIC_EAS_PROJECT_ID:'12345678-1234-4000-aaaa-123456789abc'
};
function production(overrides) {
  const old = process.env;
  try {
    process.env = {...env,...overrides};
    return configure({config});
  } finally { process.env = old; }
}
test('production ties native links and Sign in with Apple to the configured project', () => {
  const result=production();
  assert.equal(result.ios.usesAppleSignIn,true);
  assert.equal(result.ios.bundleIdentifier,env.IOS_BUNDLE_ID);
  assert.equal(result.android.package,env.ANDROID_PACKAGE);
  assert.equal(result.android.intentFilters[0].data[0].host,'example.org');
  assert.deepEqual(result.ios.associatedDomains,['applinks:example.org']);
});
test('production rejects missing configuration and insecure origins', () => {
  for (const key of Object.keys(env).filter(k=>!['EXPO_PUBLIC_APPLE_SIGN_IN','EAS_BUILD_PROFILE'].includes(k))) {
    assert.throws(()=>production({[key]:''}));
  }
  for(const url of ['http://example.org','https://127.0.0.1','https://localhost:8000','https://user:pass@example.org']) {
    assert.throws(()=>production({EXPO_PUBLIC_BACKEND_URL:url}));
  }
});
