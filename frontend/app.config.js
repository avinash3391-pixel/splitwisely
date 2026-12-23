function httpsOrigin(raw) {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search &&
        !url.hash && url.pathname === '/' && !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(url.hostname)) return url.hostname;
  } catch {}
}

module.exports = ({config}) => {
  const host = httpsOrigin(process.env.EXPO_PUBLIC_APP_URL);
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const release = process.env.EAS_BUILD_PROFILE === 'production';
  const apple = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === 'true';
  const androidId = process.env.ANDROID_PACKAGE;
  const iosId = process.env.IOS_BUNDLE_ID;
  if (release) {
    const validId = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
    const platform = process.env.EAS_BUILD_PLATFORM;
    if (!host || !httpsOrigin(process.env.EXPO_PUBLIC_BACKEND_URL))
      throw new Error('Use HTTPS origins for the API and invitation site');
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(projectId || ''))
      throw new Error('Set EXPO_PUBLIC_EAS_PROJECT_ID');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.EXPO_PUBLIC_SUPPORT_EMAIL || ''))
      throw new Error('Set the support email shown on the privacy page');
    if (platform !== 'ios' && !validId.test(androidId || '')) throw new Error('Confirm ANDROID_PACKAGE');
    if (platform !== 'android' && !/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$/.test(iosId || '')) throw new Error('Confirm IOS_BUNDLE_ID');
  }
  return {...config,
    plugins:[...config.plugins,...(apple?['expo-apple-authentication']:[])],
    ios:{...config.ios,bundleIdentifier:iosId||config.ios.bundleIdentifier,
      ...(apple?{usesAppleSignIn:true}:{}),...(host?{associatedDomains:['applinks:'+host]}:{})},
    android:{...config.android,package:androidId||config.android.package,
      ...(process.env.GOOGLE_SERVICES_JSON?{googleServicesFile:process.env.GOOGLE_SERVICES_JSON}:{}),
      ...(host?{intentFilters:[{action:'VIEW',autoVerify:true,data:[{scheme:'https',host,pathPrefix:'/join'}],category:['BROWSABLE','DEFAULT']}]}:{})},
    extra:{...config.extra,...(projectId?{eas:{...config.extra?.eas,projectId}}:{})}
  };
};
