const fs = require('node:fs');
const path = require('node:path');
const { withAppBuildGradle, withMainApplication } = require('expo/config-plugins');

module.exports = function withGalaxy(config, { mode }) {
  if (!['registration','test','production'].includes(mode)) throw Error('Unknown Galaxy build mode');
  withAppBuildGradle(config, mod => {
    const gradle = mod.modResults;
    if (!gradle.contents.includes('com.samsung.developer:iap:')) {
      gradle.contents += '\ndependencies { implementation "com.samsung.developer:iap:6.6.0" }\n';
    }
    const rules = path.join(mod.modRequest.platformProjectRoot, 'app/proguard-rules.pro');
    if (!fs.readFileSync(rules, 'utf8').includes('com.samsung.android.sdk.iap.')) {
      fs.appendFileSync(rules, '\n-keep class com.samsung.android.sdk.iap.** { *; }\n');
    }
    return mod;
  });
  return withMainApplication(config, mod => {
    const main = mod.modResults;
    const anchor = 'PackageList(this).packages.apply {';
    if (!main.contents.includes(anchor)) throw Error('Check React Native package registration');
    if (!main.contents.includes('add(GalaxyPackage(')) {
      main.contents = main.contents.replace(anchor, anchor + '\n          add(GalaxyPackage("' + mode + '"))');
    }
    const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', ...config.android.package.split('.'));
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'GalaxyPackage.java'), path.join(dir, 'GalaxyPackage.java'));
    return mod;
  });
};
