// Generate association files inside an existing web export. No signing keys required.
const fs = require('node:fs');
const path = require('node:path');
const {ANDROID_PACKAGE, ANDROID_SIGNING_SHA256, APPLE_TEAM_ID, IOS_BUNDLE_ID} = process.env;
const dest=path.resolve(process.argv[2] || 'dist', '.well-known');
if (!fs.existsSync(path.join(dest,'..','join.html'))) throw new Error('Export the web app first');
if (!ANDROID_SIGNING_SHA256 && !APPLE_TEAM_ID) throw new Error('Provide an Android signing fingerprint or an Apple team ID');
function output(name,data) {
  fs.mkdirSync(dest,{recursive:true});
  fs.writeFileSync(path.join(dest,name),JSON.stringify(data,null,2)+'\n');
}
if (ANDROID_SIGNING_SHA256) {
  const prints=ANDROID_SIGNING_SHA256.split(',').map(s=>s.trim().toUpperCase());
  if (!ANDROID_PACKAGE || !prints.every(s=>/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s))) throw new Error('Check Android package and certificate fingerprints');
  output('assetlinks.json',[{relation:['delegate_permission/common.handle_all_urls'],target:{
    namespace:'android_app',package_name:ANDROID_PACKAGE,sha256_cert_fingerprints:prints}}]);
}
if (APPLE_TEAM_ID) {
  if (!IOS_BUNDLE_ID || !/^[A-Z0-9]{10}$/.test(APPLE_TEAM_ID)) throw new Error('Check Apple team ID and bundle ID');
  output('apple-app-site-association',{applinks:{details:[{
    appIDs:[APPLE_TEAM_ID+'.'+IOS_BUNDLE_ID], components:[{'/':'/join'}]
  }]}});
}
