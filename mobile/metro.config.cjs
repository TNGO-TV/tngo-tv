const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// Anonymous analytics policy is shared with the website, outside mobile/.
config.watchFolders = [path.resolve(__dirname, "../lib/domain")];
module.exports = config;
