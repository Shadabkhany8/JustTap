const util = require('node:util');
const crypto = require('node:crypto');

// Compatibility polyfills for Node 20.11.x when running Expo SDK 58 / Metro 0.88
if (typeof util.styleText !== 'function') {
  util.styleText = (_format, text) => String(text);
}
if (typeof crypto.hash !== 'function') {
  crypto.hash = (algorithm, data, outputEncoding = 'hex') => {
    const h = crypto.createHash(algorithm);
    h.update(data);
    return outputEncoding === 'buffer' ? h.digest() : h.digest(outputEncoding);
  };
}
if (typeof URL.parse !== 'function') {
  URL.parse = (input, base) => {
    try {
      return new URL(input, base);
    } catch {
      return null;
    }
  };
}
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
