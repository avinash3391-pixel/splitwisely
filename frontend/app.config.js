// Keep the existing app identifier until the owner confirms a store identifier.
module.exports = ({config}) => {
  const raw = process.env.EXPO_PUBLIC_APP_URL || '';
  let host;
  try { const url = new URL(raw); if (url.protocol === 'https:') host = url.hostname; } catch {}
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const release = process.env.EAS_BUILD_PROFILE === 'production';
  if(release && (!process.env.EXPO_PUBLIC_BACKEND_URL?.startsWith('https://') || !host || !projectId)){
    throw new Error('Production needs HTTPS backend/app URLs and an EAS project ID');
  }
  return {...config,
    ios:{...config.ios,...(host?{associatedDomains:['applinks:'+host]}:{})},
    android:{...config.android,...(host?{intentFilters:[...(config.android?.intentFilters||[]),{action:'VIEW',autoVerify:true,data:[{scheme:'https',host,pathPrefix:'/join'}],category:['BROWSABLE','DEFAULT']}]}:{})},
    extra:{...config.extra,...(projectId?{eas:{...config.extra?.eas,projectId}}:{})}
  };
};
