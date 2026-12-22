const path = require('node:path');
const root = path.resolve(__dirname, '../..');

// The Galaxy package uses the existing asynchronous storage adapter while the
// Expo SQLite shared-object initialization is incompatible with this runtime.
module.exports = function resolveGalaxyStorage(origin, name, platform) {
  if (platform !== 'android') return null;
  if (name === '@/core/database/sqlite') return path.join(root, 'src/core/database/sqlite.web.ts');
  const relative = path.relative(root, origin).split(path.sep).join('/');
  if (relative === 'src/features/sync/data/cloudSets.ts' && name === './cloudStorage') {
    return path.join(root, 'src/features/sync/data/cloudStorage.web.ts');
  }
  if (relative === 'src/features/auth/data/accountDeletion.ts' && name === './eraseLocalData') {
    return path.join(root, 'src/features/auth/data/eraseLocalData.web.ts');
  }
  return null;
};
