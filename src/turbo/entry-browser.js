// 高速モード：ブラウザ用（window.BaiTurbo）
const turbo = require('./adapter');
if (typeof window !== 'undefined') window.BaiTurbo = turbo;
