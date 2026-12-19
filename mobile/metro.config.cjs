const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// Anonymous analytics policy and proprietary icon specs are shared with the website, outside mobile/.
config.watchFolders = [
  path.resolve(__dirname, "../lib/domain"),
  path.resolve(__dirname, "../lib/icons"),
];
// Shared modules resolve packages from the native app dependency installation.
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, "node_modules"),
  ...(config.resolver.nodeModulesPaths ?? []),
];
module.exports = config;
