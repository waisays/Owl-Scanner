// metro.config.js - Expo's default Metro config plus what the web preview needs:
//   - .wasm files as assets (expo-sqlite runs SQLite as WebAssembly in the browser)
//   - COOP/COEP headers on the dev server, required for SharedArrayBuffer, which
//     expo-sqlite's web worker uses. Native (Android/iOS) bundling is unaffected.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push('wasm');

config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

module.exports = config;
