/* block-ai-assistant: replacement for TurboWarp's nanolog-based logger (console only). */
const tag = '[高速モード]';
module.exports = {
    debug () {},
    info () {},
    log () {},
    warn: (...args) => console.warn(tag, ...args),
    error: (...args) => console.error(tag, ...args)
};
