// Metro config for the npm-workspaces monorepo.
// Expo's default config already detects workspaces (watchFolders + node_modules
// lookup in the repo root), so @lyrix/shared is consumed straight from its
// TypeScript sources in packages/shared.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = Array.from(new Set([...(config.watchFolders ?? []), workspaceRoot]));
config.resolver.nodeModulesPaths = Array.from(
  new Set([
    path.resolve(projectRoot, 'node_modules'),
    path.resolve(workspaceRoot, 'node_modules'),
    ...(config.resolver.nodeModulesPaths ?? []),
  ]),
);
// @lyrix/shared exposes subpaths ("./react", "./fixtures") via package exports.
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
