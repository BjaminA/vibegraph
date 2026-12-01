/** jest: specs anywhere, out/ ignored */
module.exports = {
  testMatch: ["**/*.spec.js"],
  // the release copies land in out/
  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/out/"],
};
