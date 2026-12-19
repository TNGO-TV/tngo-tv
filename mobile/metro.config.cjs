const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// Anonymous analytics policy and proprietary icon specs are shared with the website, outside mobile/.
config.watchFolders = [
  path.resolve(__dirname, "../lib/domain"),
  path.resolve(__dirname, "../lib/icons"),
];
module.exports = config;
