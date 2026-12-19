/* ブロックAIアシスタント 高速モード（turbo.js）
 * src/turbo/*.js : ブロックAIアシスタント
 * vendor/turbowarp-compiler : TurboWarp scratch-vm のコンパイラー（https://github.com/TurboWarp/scratch-vm）
 *   This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
 *   If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *   ソース：https://block-ai-assistant.pages.dev/bridge/turbo-src.zip（vendor/turbowarp-compiler と src/turbo。くわしくは NOTICE.md）
 *   （元の scratch-vm の部分は BSD 3-Clause：Copyright (c) 2016, Massachusetts Institute of Technology）
 */
(() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // vendor/turbowarp-compiler/src/util/color.js
  var require_color = __commonJS({
    "vendor/turbowarp-compiler/src/util/color.js"(exports, module) {
      var Color = class _Color {
        /**
         * @typedef {object} RGBObject - An object representing a color in RGB format.
         * @property {number} r - the red component, in the range [0, 255].
         * @property {number} g - the green component, in the range [0, 255].
         * @property {number} b - the blue component, in the range [0, 255].
         */
        /**
         * @typedef {object} HSVObject - An object representing a color in HSV format.
         * @property {number} h - hue, in the range [0-359).
         * @property {number} s - saturation, in the range [0,1].
         * @property {number} v - value, in the range [0,1].
         */
        /** @type {RGBObject} */
        static get RGB_BLACK() {
          return { r: 0, g: 0, b: 0 };
        }
        /** @type {RGBObject} */
        static get RGB_WHITE() {
          return { r: 255, g: 255, b: 255 };
        }
        /**
         * Convert a Scratch decimal color to a hex string, #RRGGBB.
         * @param {number} decimal RGB color as a decimal.
         * @return {string} RGB color as #RRGGBB hex string.
         */
        static decimalToHex(decimal) {
          if (decimal < 0) {
            decimal += 16777215 + 1;
          }
          let hex = Number(decimal).toString(16);
          hex = `#${"000000".substr(0, 6 - hex.length)}${hex}`;
          return hex;
        }
        /**
         * Convert a Scratch decimal color to an RGB color object.
         * @param {number} decimal RGB color as decimal.
         * @return {RGBObject} rgb - {r: red [0,255], g: green [0,255], b: blue [0,255]}.
         */
        static decimalToRgb(decimal) {
          const a = decimal >> 24 & 255;
          const r = decimal >> 16 & 255;
          const g = decimal >> 8 & 255;
          const b = decimal & 255;
          return { r, g, b, a: a > 0 ? a : 255 };
        }
        /**
         * Convert a hex color (e.g., F00, #03F, #0033FF) to an RGB color object.
         * @param {!string} hex Hex representation of the color.
         * @return {RGBObject} null on failure, or rgb: {r: red [0,255], g: green [0,255], b: blue [0,255]}.
         */
        static hexToRgb(hex) {
          if (hex.startsWith("#")) {
            hex = hex.substring(1);
          }
          const parsed = parseInt(hex, 16);
          if (isNaN(parsed)) {
            return null;
          }
          if (hex.length === 6) {
            return {
              r: parsed >> 16 & 255,
              g: parsed >> 8 & 255,
              b: parsed & 255
            };
          } else if (hex.length === 3) {
            const r = parsed >> 8 & 15;
            const g = parsed >> 4 & 15;
            const b = parsed & 15;
            return {
              r: r << 4 | r,
              g: g << 4 | g,
              b: b << 4 | b
            };
          }
          return null;
        }
        /**
         * Convert an RGB color object to a hex color.
         * @param {RGBObject} rgb - {r: red [0,255], g: green [0,255], b: blue [0,255]}.
         * @return {!string} Hex representation of the color.
         */
        static rgbToHex(rgb) {
          return _Color.decimalToHex(_Color.rgbToDecimal(rgb));
        }
        /**
         * Convert an RGB color object to a Scratch decimal color.
         * @param {RGBObject} rgb - {r: red [0,255], g: green [0,255], b: blue [0,255]}.
         * @return {!number} Number representing the color.
         */
        static rgbToDecimal(rgb) {
          return (rgb.r << 16) + (rgb.g << 8) + rgb.b;
        }
        /**
        * Convert a hex color (e.g., F00, #03F, #0033FF) to a decimal color number.
        * @param {!string} hex Hex representation of the color.
        * @return {!number} Number representing the color.
        */
        static hexToDecimal(hex) {
          return _Color.rgbToDecimal(_Color.hexToRgb(hex));
        }
        /**
         * Convert an HSV color to RGB format.
         * @param {HSVObject} hsv - {h: hue [0,360), s: saturation [0,1], v: value [0,1]}
         * @return {RGBObject} rgb - {r: red [0,255], g: green [0,255], b: blue [0,255]}.
         */
        static hsvToRgb(hsv) {
          let h = hsv.h;
          if (h < 0 || h >= 360) {
            h %= 360;
            if (h < 0) h += 360;
          }
          const s = Math.max(0, Math.min(hsv.s, 1));
          const v = Math.max(0, Math.min(hsv.v, 1));
          const i = Math.floor(h / 60);
          const f = h / 60 - i;
          const p = v * (1 - s);
          const q = v * (1 - s * f);
          const t = v * (1 - s * (1 - f));
          let r;
          let g;
          let b;
          switch (i) {
            default:
            case 0:
              r = v;
              g = t;
              b = p;
              break;
            case 1:
              r = q;
              g = v;
              b = p;
              break;
            case 2:
              r = p;
              g = v;
              b = t;
              break;
            case 3:
              r = p;
              g = q;
              b = v;
              break;
            case 4:
              r = t;
              g = p;
              b = v;
              break;
            case 5:
              r = v;
              g = p;
              b = q;
              break;
          }
          return {
            r: Math.floor(r * 255),
            g: Math.floor(g * 255),
            b: Math.floor(b * 255)
          };
        }
        /**
         * Convert an RGB color to HSV format.
         * @param {RGBObject} rgb - {r: red [0,255], g: green [0,255], b: blue [0,255]}.
         * @return {HSVObject} hsv - {h: hue [0,360), s: saturation [0,1], v: value [0,1]}
         */
        static rgbToHsv(rgb) {
          const r = rgb.r / 255;
          const g = rgb.g / 255;
          const b = rgb.b / 255;
          const x = Math.min(Math.min(r, g), b);
          const v = Math.max(Math.max(r, g), b);
          let h = 0;
          let s = 0;
          if (x !== v) {
            const f = r === x ? g - b : g === x ? b - r : r - g;
            const i = r === x ? 3 : g === x ? 5 : 1;
            h = (i - f / (v - x)) * 60;
            if (h === 360) h = 0;
            s = (v - x) / v;
          }
          return { h, s, v };
        }
        /**
         * Linear interpolation between rgb0 and rgb1.
         * @param {RGBObject} rgb0 - the color corresponding to fraction1 <= 0.
         * @param {RGBObject} rgb1 - the color corresponding to fraction1 >= 1.
         * @param {number} fraction1 - the interpolation parameter. If this is 0.5, for example, mix the two colors equally.
         * @return {RGBObject} the interpolated color.
         */
        static mixRgb(rgb0, rgb1, fraction1) {
          if (fraction1 <= 0) return rgb0;
          if (fraction1 >= 1) return rgb1;
          const fraction0 = 1 - fraction1;
          return {
            r: fraction0 * rgb0.r + fraction1 * rgb1.r,
            g: fraction0 * rgb0.g + fraction1 * rgb1.g,
            b: fraction0 * rgb0.b + fraction1 * rgb1.b
          };
        }
      };
      module.exports = Color;
    }
  });

  // vendor/turbowarp-compiler/src/util/cast.js
  var require_cast = __commonJS({
    "vendor/turbowarp-compiler/src/util/cast.js"(exports, module) {
      var Color = require_color();
      var isNotActuallyZero = (val) => {
        if (typeof val !== "string") return false;
        for (let i = 0; i < val.length; i++) {
          const code = val.charCodeAt(i);
          if (code >= 48 && code <= 57 || code === 9) {
            return false;
          }
        }
        return true;
      };
      var Cast = class _Cast {
        /**
         * Scratch cast to number.
         * Treats NaN as 0.
         * In Scratch 2.0, this is captured by `interp.numArg.`
         * @param {*} value Value to cast to number.
         * @return {number} The Scratch-casted number value.
         */
        static toNumber(value) {
          if (typeof value === "number") {
            if (Number.isNaN(value)) {
              return 0;
            }
            return value;
          }
          const n = Number(value);
          if (Number.isNaN(n)) {
            return 0;
          }
          return n;
        }
        /**
         * Scratch cast to boolean.
         * In Scratch 2.0, this is captured by `interp.boolArg.`
         * Treats some string values differently from JavaScript.
         * @param {*} value Value to cast to boolean.
         * @return {boolean} The Scratch-casted boolean value.
         */
        static toBoolean(value) {
          if (typeof value === "boolean") {
            return value;
          }
          if (typeof value === "string") {
            if (value === "" || value === "0" || value.toLowerCase() === "false") {
              return false;
            }
            return true;
          }
          return Boolean(value);
        }
        /**
         * Scratch cast to string.
         * @param {*} value Value to cast to string.
         * @return {string} The Scratch-casted string value.
         */
        static toString(value) {
          return String(value);
        }
        /**
         * Cast any Scratch argument to an RGB color array to be used for the renderer.
         * @param {*} value Value to convert to RGB color array.
         * @return {Array.<number>} [r,g,b], values between 0-255.
         */
        static toRgbColorList(value) {
          const color = _Cast.toRgbColorObject(value);
          return [color.r, color.g, color.b];
        }
        /**
         * Cast any Scratch argument to an RGB color object to be used for the renderer.
         * @param {*} value Value to convert to RGB color object.
         * @return {RGBOject} [r,g,b], values between 0-255.
         */
        static toRgbColorObject(value) {
          let color;
          if (typeof value === "string" && value.substring(0, 1) === "#") {
            color = Color.hexToRgb(value);
            if (!color) color = { r: 0, g: 0, b: 0, a: 255 };
          } else {
            color = Color.decimalToRgb(_Cast.toNumber(value));
          }
          return color;
        }
        /**
         * Determine if a Scratch argument is a white space string (or null / empty).
         * @param {*} val value to check.
         * @return {boolean} True if the argument is all white spaces or null / empty.
         */
        static isWhiteSpace(val) {
          return val === null || typeof val === "string" && val.trim().length === 0;
        }
        /**
         * Compare two values, using Scratch cast, case-insensitive string compare, etc.
         * In Scratch 2.0, this is captured by `interp.compare.`
         * @param {*} v1 First value to compare.
         * @param {*} v2 Second value to compare.
         * @returns {number} Negative number if v1 < v2; 0 if equal; positive otherwise.
         */
        static compare(v1, v2) {
          let n1 = Number(v1);
          let n2 = Number(v2);
          if (n1 === 0 && isNotActuallyZero(v1)) {
            n1 = NaN;
          } else if (n2 === 0 && isNotActuallyZero(v2)) {
            n2 = NaN;
          }
          if (isNaN(n1) || isNaN(n2)) {
            const s1 = String(v1).toLowerCase();
            const s2 = String(v2).toLowerCase();
            if (s1 < s2) {
              return -1;
            } else if (s1 > s2) {
              return 1;
            }
            return 0;
          }
          if (n1 === Infinity && n2 === Infinity || n1 === -Infinity && n2 === -Infinity) {
            return 0;
          }
          return n1 - n2;
        }
        /**
         * Determine if a Scratch argument number represents a round integer.
         * @param {*} val Value to check.
         * @return {boolean} True if number looks like an integer.
         */
        static isInt(val) {
          if (typeof val === "number") {
            if (isNaN(val)) {
              return true;
            }
            return val === Math.floor(val);
          } else if (typeof val === "boolean") {
            return true;
          } else if (typeof val === "string") {
            return val.indexOf(".") < 0;
          }
          return false;
        }
        static get LIST_INVALID() {
          return "INVALID";
        }
        static get LIST_ALL() {
          return "ALL";
        }
        /**
         * Compute a 1-based index into a list, based on a Scratch argument.
         * Two special cases may be returned:
         * LIST_ALL: if the block is referring to all of the items in the list.
         * LIST_INVALID: if the index was invalid in any way.
         * @param {*} index Scratch arg, including 1-based numbers or special cases.
         * @param {number} length Length of the list.
         * @param {boolean} acceptAll Whether it should accept "all" or not.
         * @return {(number|string)} 1-based index for list, LIST_ALL, or LIST_INVALID.
         */
        static toListIndex(index, length, acceptAll) {
          if (typeof index !== "number") {
            if (index === "all") {
              return acceptAll ? _Cast.LIST_ALL : _Cast.LIST_INVALID;
            }
            if (index === "last") {
              if (length > 0) {
                return length;
              }
              return _Cast.LIST_INVALID;
            } else if (index === "random" || index === "any") {
              if (length > 0) {
                return 1 + Math.floor(Math.random() * length);
              }
              return _Cast.LIST_INVALID;
            }
          }
          index = Math.floor(_Cast.toNumber(index));
          if (index < 1 || index > length) {
            return _Cast.LIST_INVALID;
          }
          return index;
        }
      };
      module.exports = Cast;
    }
  });

  // vendor/turbowarp-compiler/src/util/log.js
  var require_log = __commonJS({
    "vendor/turbowarp-compiler/src/util/log.js"(exports, module) {
      var tag = "[\u9AD8\u901F\u30E2\u30FC\u30C9]";
      module.exports = {
        debug() {
        },
        info() {
        },
        log() {
        },
        warn: (...args) => console.warn(tag, ...args),
        error: (...args) => console.error(tag, ...args)
      };
    }
  });

  // vendor/turbowarp-compiler/src/util/string-util.js
  var require_string_util = __commonJS({
    "vendor/turbowarp-compiler/src/util/string-util.js"(exports, module) {
      var log = require_log();
      var StringUtil = class _StringUtil {
        static withoutTrailingDigits(s) {
          let i = s.length - 1;
          while (i >= 0 && "0123456789".indexOf(s.charAt(i)) > -1) i--;
          return s.slice(0, i + 1);
        }
        static unusedName(name, existingNames) {
          if (existingNames.indexOf(name) < 0) return name;
          name = _StringUtil.withoutTrailingDigits(name);
          let i = 2;
          while (existingNames.indexOf(name + i) >= 0) i++;
          return name + i;
        }
        /**
         * @param {string} name
         * @param {string[]} existingNames
         * @returns {string}
         */
        static caseInsensitiveUnusedName(name, existingNames) {
          const exists = (needle) => existingNames.some((i2) => i2.toLowerCase() === needle.toLowerCase());
          if (!exists(name)) return name;
          name = _StringUtil.withoutTrailingDigits(name);
          let i = 2;
          while (exists(`${name}${i}`)) i++;
          return `${name}${i}`;
        }
        /**
         * Split a string on the first occurrence of a split character.
         * @param {string} text - the string to split.
         * @param {string} separator - split the text on this character.
         * @returns {string[]} - the two parts of the split string, or [text, null] if no split character found.
         * @example
         * // returns ['foo', 'tar.gz']
         * splitFirst('foo.tar.gz', '.');
         * @example
         * // returns ['foo', null]
         * splitFirst('foo', '.');
         * @example
         * // returns ['foo', '']
         * splitFirst('foo.', '.');
         */
        static splitFirst(text, separator) {
          const index = text.indexOf(separator);
          if (index >= 0) {
            return [text.substring(0, index), text.substring(index + 1)];
          }
          return [text, null];
        }
        /**
         * A customized version of JSON.stringify that sets Infinity/NaN to 0,
         * instead of the default (null).
         * Needed because null is not of type number, but Infinity/NaN are, which
         * can lead to serialization producing JSON that isn't valid based on the parser schema.
         * It is also consistent with the behavior of saving 2.0 projects.
         * This is only needed when stringifying an object for saving.
         *
         * @param {!object} obj - The object to serialize
         * @return {!string} The JSON.stringified string with Infinity/NaN replaced with 0
         */
        static stringify(obj) {
          return JSON.stringify(obj, (_key, value) => {
            if (typeof value === "number" && (value === Infinity || value === -Infinity || isNaN(value))) {
              return 0;
            }
            return value;
          });
        }
        /**
         * A function to replace unsafe characters (not allowed in XML) with safe ones. This is used
         * in cases where we're replacing non-user facing strings (e.g. variable IDs).
         * When replacing user facing strings, the xmlEscape utility function should be used
         * instead so that the user facing string does not change how it displays.
         * @param {!string | !Array.<string>} unsafe Unsafe string possibly containing unicode control characters.
         * In some cases this argument may be an array (e.g. hacked inputs from 2.0)
         * @return {string} String with control characters replaced.
         */
        static replaceUnsafeChars(unsafe) {
          if (typeof unsafe !== "string") {
            if (Array.isArray(unsafe)) {
              unsafe = String(unsafe);
            } else {
              log.error("Unexpected input recieved in replaceUnsafeChars");
              return unsafe;
            }
          }
          return unsafe.replace(/[<>&'"]/g, (c) => {
            switch (c) {
              case "<":
                return "lt";
              case ">":
                return "gt";
              case "&":
                return "amp";
              case "'":
                return "apos";
              case '"':
                return "quot";
            }
          });
        }
      };
      module.exports = StringUtil;
    }
  });

  // vendor/turbowarp-compiler/src/extension-support/block-type.js
  var require_block_type = __commonJS({
    "vendor/turbowarp-compiler/src/extension-support/block-type.js"(exports, module) {
      var BlockType = {
        /**
         * Boolean reporter with hexagonal shape
         */
        BOOLEAN: "Boolean",
        /**
         * A button (not an actual block) for some special action, like making a variable
         */
        BUTTON: "button",
        /**
         * A text label (not an actual block) for adding comments or labling blocks
         */
        LABEL: "label",
        /**
         * Command block
         */
        COMMAND: "command",
        /**
         * Specialized command block which may or may not run a child branch
         * The thread continues with the next block whether or not a child branch ran.
         */
        CONDITIONAL: "conditional",
        /**
         * Specialized hat block with no implementation function
         * This stack only runs if the corresponding event is emitted by other code.
         */
        EVENT: "event",
        /**
         * Hat block which conditionally starts a block stack
         */
        HAT: "hat",
        /**
         * Specialized command block which may or may not run a child branch
         * If a child branch runs, the thread evaluates the loop block again.
         */
        LOOP: "loop",
        /**
         * General reporter with numeric or string value
         */
        REPORTER: "reporter",
        /**
         * Arbitrary scratch-blocks XML.
         */
        XML: "xml"
      };
      module.exports = BlockType;
    }
  });

  // vendor/turbowarp-compiler/src/util/uid.js
  var require_uid = __commonJS({
    "vendor/turbowarp-compiler/src/util/uid.js"(exports, module) {
      var soup_ = "!#%()*+,-./:;=?@[]^_`{|}~ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
      var uid = function() {
        const length = 20;
        const soupLength = soup_.length;
        const id = [];
        for (let i = 0; i < length; i++) {
          id[i] = soup_.charAt(Math.random() * soupLength);
        }
        return id.join("");
      };
      module.exports = uid;
    }
  });

  // vendor/turbowarp-compiler/src/util/xml-escape.js
  var require_xml_escape = __commonJS({
    "vendor/turbowarp-compiler/src/util/xml-escape.js"(exports, module) {
      var log = require_log();
      var xmlEscape = function(unsafe) {
        if (typeof unsafe !== "string") {
          if (Array.isArray(unsafe)) {
            unsafe = String(unsafe);
          } else {
            log.error("Unexpected input recieved in replaceUnsafeChars");
            return unsafe;
          }
        }
        return unsafe.replace(/[<>&'"]/g, (c) => {
          switch (c) {
            case "<":
              return "&lt;";
            case ">":
              return "&gt;";
            case "&":
              return "&amp;";
            case "'":
              return "&apos;";
            case '"':
              return "&quot;";
          }
        });
      };
      module.exports = xmlEscape;
    }
  });

  // vendor/turbowarp-compiler/src/engine/variable.js
  var require_variable = __commonJS({
    "vendor/turbowarp-compiler/src/engine/variable.js"(exports, module) {
      var uid = require_uid();
      var xmlEscape = require_xml_escape();
      var Variable = class _Variable {
        /**
         * Do not new() this class directly - use Variable.create instead.
         * @param {string | null} id Id of the variable.
         * @param {string} name Name of the variable.
         * @param {string} type Type of the variable, one of '' or 'list'
         * @param {boolean} isCloud Whether the variable is stored in the cloud.
         * @constructor
         */
        constructor(id, name, type, isCloud) {
          this.id = id || uid();
          this.name = name;
          this.type = type;
          this.isCloud = isCloud;
          switch (this.type) {
            case _Variable.SCALAR_TYPE:
              this.value = 0;
              break;
            case _Variable.LIST_TYPE:
              this.value = [];
              this._monitorUpToDate = false;
              break;
            case _Variable.BROADCAST_MESSAGE_TYPE:
              this.value = this.name;
              break;
            default:
              throw new Error(`Invalid variable type: ${this.type}`);
          }
        }
        /**
         * Create a new variable.
         * @param {string | null} id Id of the variable.
         * @param {string} name Name of the variable.
         * @param {string} type Type of the variable, one of '' or 'list'
         * @param {boolean} isCloud Whether the variable is stored in the cloud.
         * @returns {Variable} The new variable.
         */
        static create(id, name, type, isCloud) {
          if (type === _Variable.LIST_TYPE) {
            return new ListSpecializedVariable(id, name, type, isCloud);
          }
          const SpecializedVariable = class extends _Variable {
          };
          return new SpecializedVariable(id, name, type, isCloud);
        }
        /**
         * Create a clone of a variable to give to a clone of a sprite.
         * @param {Variable} original The variable whose class to reuse.
         * @param {string | null} id Id of the variable.
         * @param {string} name Name of the variable.
         * @param {string} type Type of the variable, one of '' or 'list'
         * @param {boolean} isCloud Whether the variable is stored in the cloud.
         * @returns {Variable} The new variable.
         */
        static createSibling(original, id, name, type, isCloud) {
          const SpecializedVariable = original.constructor;
          return new SpecializedVariable(id, name, type, isCloud);
        }
        toXML(isLocal) {
          isLocal = isLocal === true;
          return `<variable type="${this.type}" id="${this.id}" islocal="${isLocal}" iscloud="${this.isCloud}">${xmlEscape(this.name)}</variable>`;
        }
        /**
         * Type representation for scalar variables.
         * This is currently represented as ''
         * for compatibility with blockly.
         * @const {string}
         */
        static get SCALAR_TYPE() {
          return "";
        }
        /**
         * Type representation for list variables.
         * @const {string}
         */
        static get LIST_TYPE() {
          return "list";
        }
        /**
         * Type representation for list variables.
         * @const {string}
         */
        static get BROADCAST_MESSAGE_TYPE() {
          return "broadcast_msg";
        }
      };
      var ListSpecializedVariable = class extends Variable {
      };
      module.exports = Variable;
    }
  });

  // vendor/turbowarp-compiler/src/compiler/compat-blocks.js
  var require_compat_blocks = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/compat-blocks.js"(exports, module) {
      var stacked = [
        "looks_changestretchby",
        "looks_hideallsprites",
        "looks_sayforsecs",
        "looks_setstretchto",
        "looks_switchbackdroptoandwait",
        "looks_thinkforsecs",
        "motion_align_scene",
        "motion_glidesecstoxy",
        "motion_glideto",
        "motion_goto",
        "motion_pointtowards",
        "motion_scroll_right",
        "motion_scroll_up",
        "sensing_askandwait",
        "sensing_setdragmode",
        "sound_changeeffectby",
        "sound_changevolumeby",
        "sound_cleareffects",
        "sound_play",
        "sound_playuntildone",
        "sound_seteffectto",
        "sound_setvolumeto",
        "sound_stopallsounds"
      ];
      var inputs = [
        "motion_xscroll",
        "motion_yscroll",
        "sensing_loud",
        "sensing_loudness",
        "sensing_online",
        "sensing_userid",
        "sound_volume"
      ];
      module.exports = {
        stacked,
        inputs
      };
    }
  });

  // vendor/turbowarp-compiler/src/compiler/enums.js
  var require_enums = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/enums.js"(exports, module) {
      var InputType = {
        /** The value Infinity */
        NUMBER_POS_INF: 1,
        /** Any natural number */
        NUMBER_POS_INT: 2,
        /** Any positive fractional number, excluding integers. */
        NUMBER_POS_FRACT: 4,
        /** Any positive number excluding 0 and Infinity. Equal to NUMBER_POS_INT | NUMBER_POS_FRACT */
        NUMBER_POS_REAL: 6,
        /** The value 0 */
        NUMBER_ZERO: 8,
        /** The value -0 */
        NUMBER_NEG_ZERO: 16,
        /** Any negitive integer excluding -0 */
        NUMBER_NEG_INT: 32,
        /** Any negitive fractional number, excluding integers. */
        NUMBER_NEG_FRACT: 64,
        /** Any negitive number excluding -0 and -Infinity. Equal to NUMBER_NEG_INT | NUMBER_NEG_FRACT */
        NUMBER_NEG_REAL: 96,
        /** The value -Infinity */
        NUMBER_NEG_INF: 128,
        /** The value NaN */
        NUMBER_NAN: 256,
        /** Either 0 or -0. Equal to NUMBER_ZERO | NUMBER_NEG_ZERO */
        NUMBER_ANY_ZERO: 24,
        /** Either Infinity or -Infinity. Equal to NUMBER_POS_INF | NUMBER_NEG_INF */
        NUMBER_INF: 129,
        /** Any positive number, excluding 0. Equal to NUMBER_POS_REAL | NUMBER_POS_INF */
        NUMBER_POS: 7,
        /** Any negitive number, excluding -0. Equal to NUMBER_NEG_REAL | NUMBER_NEG_INF */
        NUMBER_NEG: 224,
        /** Any whole number. Equal to NUMBER_POS_INT | NUMBER_ZERO */
        NUMBER_WHOLE: 10,
        /** Any integer. Equal to NUMBER_POS_INT | NUMBER_ANY_ZERO | NUMBER_NEG_INT */
        NUMBER_INT: 58,
        /** Any number that works as an array index. Equal to NUMBER_INT | NUMBER_INF | NUMBER_NAN */
        NUMBER_INDEX: 443,
        /** Any fractional non-integer numbers. Equal to NUMBER_POS_FRACT | NUMBER_NEG_FRACT */
        NUMBER_FRACT: 68,
        /** Any real number. Equal to NUMBER_POS_REAL | NUMBER_ANY_ZERO | NUMBER_NEG_REAL */
        NUMBER_REAL: 126,
        /** Any number, excluding NaN. Equal to NUMBER_REAL | NUMBER_INF */
        NUMBER: 255,
        /** Any number, including NaN. Equal to NUMBER | NUMBER_NAN */
        NUMBER_OR_NAN: 511,
        /** Anything that can be interperated as a number. Equal to NUMBER | STRING_NUM | BOOLEAN */
        NUMBER_INTERPRETABLE: 4863,
        /** Any string which as a non-NaN neumeric interpretation, excluding ''.  */
        STRING_NUM: 512,
        /** Any string which has no non-NaN neumeric interpretation, including ''. */
        STRING_NAN: 1024,
        /** Either of the strings 'true' or 'false'. */
        STRING_BOOLEAN: 2048,
        /** Any string. Equal to STRING_NUM | STRING_NAN | STRING_BOOLEAN */
        STRING: 3584,
        /** Any boolean. */
        BOOLEAN: 4096,
        /** Any input that can be interperated as a boolean. Equal to BOOLEAN | STRING_BOOLEAN */
        BOOLEAN_INTERPRETABLE: 6144,
        /** Any value type (a type a scratch variable can hold). Equal to NUMBER_OR_NAN | STRING | BOOLEAN */
        ANY: 8191,
        /** An array of values in the form [R, G, B] */
        COLOR: 8192
      };
      var StackOpcode = {
        NOP: "noop",
        ADDON_CALL: "addons.call",
        DEBUGGER: "tw.debugger",
        VISUAL_REPORT: "visualReport",
        COMPATIBILITY_LAYER: "compat",
        OLD_COMPILER_COMPATIBILITY_LAYER: "oldCompiler",
        HAT_EDGE: "hat.edge",
        HAT_PREDICATE: "hat.predicate",
        CONTROL_IF_ELSE: "control.if",
        CONTROL_CLONE_CREATE: "control.createClone",
        CONTROL_CLONE_DELETE: "control.deleteClone",
        CONTROL_WHILE: "control.while",
        CONTROL_FOR: "control.for",
        CONTROL_REPEAT: "control.repeat",
        CONTROL_STOP_ALL: "control.stopAll",
        CONTROL_STOP_OTHERS: "control.stopOthers",
        CONTROL_STOP_SCRIPT: "control.stopScript",
        CONTROL_WAIT: "control.wait",
        CONTROL_WAIT_UNTIL: "control.waitUntil",
        CONTROL_CLEAR_COUNTER: "control.counterClear",
        CONTORL_INCR_COUNTER: "control.counterIncr",
        LIST_ADD: "list.add",
        LIST_INSERT: "list.instert",
        LIST_REPLACE: "list.replace",
        LIST_DELETE_ALL: "list.deleteAll",
        LIST_DELETE: "list.delete",
        LIST_SHOW: "list.show",
        LIST_HIDE: "list.hide",
        VAR_SET: "var.set",
        VAR_SHOW: "var.show",
        VAR_HIDE: "var.hide",
        EVENT_BROADCAST: "event.broadcast",
        EVENT_BROADCAST_AND_WAIT: "event.broadcastAndWait",
        LOOKS_EFFECT_SET: "looks.setEffect",
        LOOKS_EFFECT_CHANGE: "looks.changeEffect",
        LOOKS_EFFECT_CLEAR: "looks.clearEffects",
        LOOKS_SIZE_CHANGE: "looks.changeSize",
        LOOKS_SIZE_SET: "looks.setSize",
        LOOKS_LAYER_FORWARD: "looks.forwardLayers",
        LOOKS_LAYER_BACKWARD: "looks.backwardLayers",
        LOOKS_LAYER_FRONT: "looks.goToFront",
        LOOKS_LAYER_BACK: "looks.goToBack",
        LOOKS_HIDE: "looks.hide",
        LOOKS_SHOW: "looks.show",
        LOOKS_BACKDROP_NEXT: "looks.nextBackdrop",
        LOOKS_BACKDROP_SET: "looks.switchBackdrop",
        LOOKS_COSTUME_NEXT: "looks.nextCostume",
        LOOKS_COSTUME_SET: "looks.switchCostume",
        LOOKS_SAY: "looks.say",
        LOOKS_THINK: "looks.think",
        MOTION_X_SET: "motion.setX",
        MOTION_X_CHANGE: "motion.changeX",
        MOTION_Y_SET: "motion.setY",
        MOTION_Y_CHANGE: "motion.changeY",
        MOTION_XY_SET: "motion.setXY",
        MOTION_IF_ON_EDGE_BOUNCE: "motion.ifOnEdgeBounce",
        MOTION_STEP: "motion.step",
        MOTION_ROTATION_STYLE_SET: "motion.setRotationStyle",
        MOTION_DIRECTION_SET: "motion.setDirection",
        PEN_UP: "pen.up",
        PEN_DOWN: "pen.down",
        PEN_CLEAR: "pen.clear",
        PEN_COLOR_PARAM_SET: "pen.setParam",
        PEN_COLOR_PARAM_CHANGE: "pen.changeParam",
        PEN_COLOR_HUE_CHANGE_LEGACY: "pen.legacyChangeHue",
        PEN_COLOR_HUE_SET_LEGACY: "pen_setPenHueToNumber",
        PEN_COLOR_SHADE_CHANGE_LEGACY: "pen.legacyChangeShade",
        PEN_COLOR_SHADE_SET_LEGACY: "pen.legacySetShade",
        PEN_COLOR_SET: "pen.setColor",
        PEN_SIZE_SET: "pen.setSize",
        PEN_SIZE_CHANGE: "pen.changeSize",
        PEN_STAMP: "pen.stamp",
        SENSING_TIMER_RESET: "timer.reset",
        PROCEDURE_RETURN: "procedures.return",
        PROCEDURE_CALL: "procedures.call"
      };
      var InputOpcode = {
        NOP: "noop",
        ADDON_CALL: "addons.call",
        CONSTANT: "constant",
        CAST_NUMBER: "cast.toNumber",
        CAST_NUMBER_INDEX: "cast.toInteger",
        CAST_NUMBER_OR_NAN: "cast.toNumberOrNaN",
        CAST_STRING: "cast.toString",
        CAST_BOOLEAN: "cast.toBoolean",
        CAST_COLOR: "cast.toColor",
        COMPATIBILITY_LAYER: "compat",
        OLD_COMPILER_COMPATIBILITY_LAYER: "oldCompiler",
        LOOKS_BACKDROP_NUMBER: "looks.backdropNumber",
        LOOKS_BACKDROP_NAME: "looks.backdropName",
        LOOKS_COSTUME_NUMBER: "looks.costumeNumber",
        LOOKS_COSTUME_NAME: "looks.costumeName",
        LOOKS_SIZE_GET: "looks.size",
        VAR_GET: "var.get",
        LIST_GET: "list.get",
        LIST_LENGTH: "list.length",
        LIST_CONTAINS: "list.contains",
        LIST_INDEX_OF: "list.indexOf",
        LIST_CONTENTS: "list.contents",
        MOTION_X_GET: "motion.x",
        MOTION_Y_GET: "motion.y",
        MOTION_DIRECTION_GET: "motion.direction",
        OP_ADD: "op.add",
        OP_AND: "op.and",
        OP_CONTAINS: "op.contains",
        OP_DIVIDE: "op.divide",
        OP_EQUALS: "op.equals",
        OP_GREATER: "op.greater",
        OP_LESS: "op.less",
        OP_JOIN: "op.join",
        OP_LENGTH: "op.length",
        OP_LETTER_OF: "op.letterOf",
        OP_ABS: "op.abs",
        OP_FLOOR: "op.floor",
        OP_CEILING: "op.ceiling",
        OP_SQRT: "op.sqrt",
        OP_SIN: "op.sin",
        OP_COS: "op.cos",
        OP_TAN: "op.tan",
        OP_ASIN: "op.asin",
        OP_ACOS: "op.acos",
        OP_ATAN: "op.atan",
        OP_LOG_E: "op.ln",
        OP_LOG_10: "op.log",
        OP_POW_E: "op.e^",
        OP_POW_10: "op.10^",
        OP_MOD: "op.mod",
        OP_MULTIPLY: "op.multiply",
        OP_NOT: "op.not",
        OP_OR: "op.or",
        OP_RANDOM: "op.random",
        OP_ROUND: "op.round",
        OP_SUBTRACT: "op.subtract",
        SENSING_ANSWER: "sensing.answer",
        SENSING_COLOR_TOUCHING_COLOR: "sensing.colorTouchingColor",
        SENSING_TIME_YEAR: "sensing.year",
        SENSING_TIME_MONTH: "sensing.month",
        SENSING_TIME_DATE: "sensing.date",
        SENSING_TIME_WEEKDAY: "sensing.dayofweek",
        SENSING_TIME_HOUR: "sensing.hour",
        SENSING_TIME_MINUTE: "sensing.minute",
        SENSING_TIME_SECOND: "sensing.second",
        SENSING_TIME_DAYS_SINCE_2000: "sensing.daysSince2000",
        SENSING_DISTANCE: "sensing.distance",
        SENSING_KEY_DOWN: "keyboard.pressed",
        SENSING_MOUSE_DOWN: "mouse.down",
        SENSING_MOUSE_X: "mouse.x",
        SENSING_MOUSE_Y: "mouse.y",
        SENSING_OF: "sensing.of",
        SENSING_OF_BACKDROP_NAME: "sensing.of.backdropName",
        SENSING_OF_BACKDROP_NUMBER: "sensing.of.backdropNumber",
        SENSING_OF_COSTUME_NAME: "sensing.of.costumeName",
        SENSING_OF_COSTUME_NUMBER: "sensing.of.costumeNumber",
        SENSING_OF_VOLUME: "sensing.of.volume",
        SENSING_OF_POS_X: "sensing.of.x",
        SENSING_OF_POS_Y: "sensing.of.y",
        SENSING_OF_DIRECTION: "sensing.of.direction",
        SENSING_OF_SIZE: "sensing.of.size",
        SENSING_OF_VAR: "sensing.of.var",
        SENSING_TIMER_GET: "timer.get",
        SENSING_TOUCHING_COLOR: "sensing.touchingColor",
        SENSING_TOUCHING_OBJECT: "sensing.touching",
        SENSING_USERNAME: "sensing.username",
        PROCEDURE_CALL: "procedures.call",
        PROCEDURE_ARGUMENT: "procedures.argument",
        CONTROL_COUNTER: "control.counter",
        TW_KEY_LAST_PRESSED: "tw.lastKeyPressed"
      };
      module.exports = {
        StackOpcode,
        InputOpcode,
        InputType
      };
    }
  });

  // vendor/turbowarp-compiler/src/compiler/intermediate.js
  var require_intermediate = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/intermediate.js"(exports, module) {
      var Cast = require_cast();
      var { InputOpcode, InputType } = require_enums();
      var log = require_log();
      var IntermediateStackBlock = class {
        /**
         * @param {import("./enums").StackOpcode} opcode
         * @param {Object} inputs
         * @param {boolean} yields
         */
        constructor(opcode, inputs = {}, yields = false) {
          this.opcode = opcode;
          this.inputs = inputs;
          this.yields = yields;
          this.blockId = null;
          this.ignoreState = false;
          this.entryState = null;
          this.exitState = null;
        }
      };
      var IntermediateInput = class _IntermediateInput {
        static getNumberInputType(number) {
          if (typeof number !== "number") throw new Error("Expected a number.");
          if (number === Infinity) return InputType.NUMBER_POS_INF;
          if (number === -Infinity) return InputType.NUMBER_NEG_INF;
          if (number < 0) return Number.isInteger(number) ? InputType.NUMBER_NEG_INT : InputType.NUMBER_NEG_FRACT;
          if (number > 0) return Number.isInteger(number) ? InputType.NUMBER_POS_INT : InputType.NUMBER_POS_FRACT;
          if (Number.isNaN(number)) return InputType.NUMBER_NAN;
          if (Object.is(number, -0)) return InputType.NUMBER_NEG_ZERO;
          return InputType.NUMBER_ZERO;
        }
        /**
         * @param {InputOpcode} opcode
         * @param {InputType} type
         * @param {Object} inputs
         * @param {boolean} yields
         */
        constructor(opcode, type, inputs = {}, yields = false) {
          this.opcode = opcode;
          this.type = type;
          this.inputs = inputs;
          this.yields = yields;
        }
        /**
         * Is this input a constant whos value equals value.
         * @param {*} value The value
         * @returns {boolean}
         */
        isConstant(value) {
          if (this.opcode !== InputOpcode.CONSTANT) return false;
          let equal = this.inputs.value === value;
          if (!equal && typeof value === "number") equal = +this.inputs.value === value;
          return equal;
        }
        /**
         * Is the type of this input guaranteed to always be the type at runtime.
         * @param {InputType} type
         * @returns {boolean}
         */
        isAlwaysType(type) {
          return (this.type & type) === this.type;
        }
        /**
         * Is it possible for this input to be the type at runtime.
         * @param {InputType} type
         * @returns
         */
        isSometimesType(type) {
          return (this.type & type) !== 0;
        }
        /**
         * Converts this input to a target type.
         * If this input is a constant the conversion is performed now, at compile time.
         * If the input changes, the conversion is performed at runtime.
         * @param {InputType} targetType
         * @returns {IntermediateInput} An input with the new type.
         */
        toType(targetType) {
          let castOpcode;
          switch (targetType) {
            case InputType.BOOLEAN:
              castOpcode = InputOpcode.CAST_BOOLEAN;
              break;
            case InputType.NUMBER:
              castOpcode = InputOpcode.CAST_NUMBER;
              break;
            case InputType.NUMBER_INDEX:
              castOpcode = InputOpcode.CAST_NUMBER_INDEX;
              break;
            case InputType.NUMBER_OR_NAN:
              castOpcode = InputOpcode.CAST_NUMBER_OR_NAN;
              break;
            case InputType.STRING:
              castOpcode = InputOpcode.CAST_STRING;
              break;
            case InputType.COLOR:
              castOpcode = InputOpcode.CAST_COLOR;
              break;
            default:
              log.warn(`Cannot cast to type: ${targetType}`, this);
              throw new Error(`Cannot cast to type: ${targetType}`);
          }
          if (this.isAlwaysType(targetType)) return this;
          if (this.opcode === InputOpcode.CONSTANT) {
            switch (castOpcode) {
              case InputOpcode.CAST_BOOLEAN:
                this.inputs.value = Cast.toBoolean(this.inputs.value);
                this.type = InputType.BOOLEAN;
                break;
              case InputOpcode.CAST_NUMBER:
              case InputOpcode.CAST_NUMBER_INDEX:
              case InputOpcode.CAST_NUMBER_OR_NAN: {
                if (this.isAlwaysType(InputType.BOOLEAN)) {
                  this.type = InputType.NUMBER;
                  this.inputs.value = +Cast.toBoolean(this.inputs.value);
                }
                const numberValue = +this.inputs.value;
                if (numberValue) {
                  this.inputs.value = numberValue;
                } else if (Object.is(numberValue, -0)) {
                  this.inputs.value = -0;
                } else {
                  this.inputs.value = 0;
                }
                if (castOpcode === InputOpcode.CAST_NUMBER_INDEX) {
                  this.inputs.value |= 0;
                }
                this.type = _IntermediateInput.getNumberInputType(this.inputs.value);
                break;
              }
              case InputOpcode.CAST_STRING:
                this.inputs.value += "";
                this.type = InputType.STRING;
                break;
              case InputOpcode.CAST_COLOR:
                this.inputs.value = Cast.toRgbColorList(this.inputs.value);
                this.type = InputType.COLOR;
                break;
            }
            return this;
          }
          return new _IntermediateInput(castOpcode, targetType, { target: this });
        }
      };
      var stringifyType = (type) => {
        let formatFlags = [];
        for (const enumValue in InputType) {
          const testFormat = InputType[enumValue];
          if ((testFormat & type) === testFormat) {
            for (const existingFormat of formatFlags) {
              if ((testFormat & InputType[existingFormat]) === testFormat) {
                continue;
              }
            }
            formatFlags = formatFlags.filter((value) => (InputType[value] & testFormat) !== InputType[value]);
            formatFlags.push(enumValue);
          }
        }
        let str = null;
        for (const formatFlag of formatFlags) {
          if (str === null) {
            str = formatFlag;
          } else {
            str = `${str} | ${formatFlag}`;
          }
        }
        if (str === null) {
          return "INVALID";
        }
        return str;
      };
      var IntermediateStack = class {
        /**
         * @param {IntermediateStackBlock[]} [blocks]
         */
        constructor(blocks) {
          this.blocks = blocks != null ? blocks : [];
        }
      };
      var IntermediateScript = class {
        constructor() {
          this.topBlockId = null;
          this.stack = null;
          this.isProcedure = false;
          this.procedureVariant = "";
          this.procedureCode = "";
          this.arguments = [];
          this.isWarp = false;
          this.yields = false;
          this.warpTimer = false;
          this.dependedProcedures = [];
          this.cachedCompileResult = null;
          this.cachedAnalysisEndState = null;
          this.executableHat = false;
        }
      };
      var IntermediateRepresentation = class {
        /**
         *
         * @param {IntermediateScript} entry
         * @param {Object.<string, IntermediateScript>} procedures
         */
        constructor(entry, procedures) {
          this.entry = entry;
          this.procedures = procedures;
        }
        /**
         * Gets the first procedure with the given proccode.
         * @param {string} proccode
         * @returns {IntermediateScript | undefined}
         */
        getProcedure(proccode) {
          return Object.values(this.procedures).find((procedure) => procedure.procedureCode === proccode);
        }
      };
      module.exports = {
        IntermediateStackBlock,
        IntermediateInput,
        IntermediateStack,
        IntermediateScript,
        IntermediateRepresentation,
        stringifyType
      };
    }
  });

  // vendor/turbowarp-compiler/src/compiler/old-compiler-compatibility.js
  var require_old_compiler_compatibility = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/old-compiler-compatibility.js"(exports, module) {
      var { InputOpcode, InputType } = require_enums();
      var { IntermediateInput, IntermediateStackBlock, IntermediateStack } = require_intermediate();
      var IRGeneratorStub = class {
        // Doesn't seem like extensions override anything, though the class may
        // still need to exist to avoid type errors.
      };
      var ScriptTreeGeneratorStub = class {
        /**
         * @param {import("./irgen").ScriptTreeGenerator} real
         */
        constructor(real) {
          this.real = real;
          this.fakeThis = {
            thread: real.thread,
            target: real.target,
            blocks: real.blocks,
            runtime: real.runtime,
            stage: real.stage,
            script: real.script,
            /**
             * @param parentBlock Parent VM block.
             * @param {string} inputName Name of input.
             * @returns opaque object
             */
            descendInputOfBlock(parentBlock, inputName) {
              const node = real.descendInputOfBlock(parentBlock, inputName, true);
              return node;
            },
            /**
             * @param {*} parentBlock Parent VM block.
             * @param {*} substackName Name of substack.
             * @returns opaque object
             */
            descendSubstack(parentBlock, substackName) {
              const substack = real.descendSubstack(parentBlock, substackName);
              return substack;
            },
            analyzeLoop() {
              real.script.yields = true;
            }
          };
        }
        /**
         * Intended for extensions to override.
         * Always call from `fakeThis` context.
         * @param {{opcode: string}} block VM block
         * @returns {{kind: string}} Node object from old compiler.
         */
        descendInput(block) {
          return null;
        }
        /**
         * Intended for extensions to override.
         * Always call from `fakeThis` context.
         * @param {{opcode: string}} block VM block
         * @returns {{kind: string}} Node object from old compiler.
         */
        descendStackedBlock(block) {
          return null;
        }
        /**
         * @param block VM block
         * @returns {IntermediateInput|null}
         */
        descendInputFromNewCompiler(block) {
          const node = this.descendInput.call(this.fakeThis, block);
          if (node) {
            return new IntermediateInput(InputOpcode.OLD_COMPILER_COMPATIBILITY_LAYER, InputType.ANY, {
              oldNode: node
            }, true);
          }
          return null;
        }
        /**
         * @param block VM block
         * @returns {IntermediateStackBlock|null}
         */
        descendStackedBlockFromNewCompiler(block) {
          const node = this.descendStackedBlock.call(this.fakeThis, block);
          if (node) {
            return new IntermediateStackBlock(InputOpcode.OLD_COMPILER_COMPATIBILITY_LAYER, {
              oldNode: node
            }, true);
          }
          return null;
        }
      };
      var TYPE_NUMBER = 1;
      var TYPE_STRING = 2;
      var TYPE_BOOLEAN = 3;
      var TYPE_UNKNOWN = 4;
      var TYPE_NUMBER_NAN = 5;
      var TypedInput = class {
        /**
         * @param {string} source JavaScript
         * @param {number|IntermediateInput} typeOrIntermediate
         */
        constructor(source, typeOrIntermediate) {
          this.source = source;
          if (typeOrIntermediate instanceof IntermediateInput) {
            this.intermediate = typeOrIntermediate;
            this.type = TYPE_UNKNOWN;
          } else {
            this.intermediate = null;
            this.type = typeOrIntermediate;
          }
        }
        asNumber() {
          return `(+${this.source} || 0)`;
        }
        asNumberOrNaN() {
          return `(+${this.source})`;
        }
        asString() {
          return `("" + ${this.source})`;
        }
        asBoolean() {
          return `toBoolean(${this.source})`;
        }
        asColor() {
          return this.asUnknown();
        }
        asUnknown() {
          return this.source;
        }
        asSafe() {
          return this.asUnknown();
        }
        isAlwaysNumber() {
          return false;
        }
        isAlwaysNumberOrNaN() {
          return false;
        }
        isNeverNumber() {
          return false;
        }
      };
      var VariablePool = class {
        constructor(prefix) {
          this.prefix = prefix;
          this.count = 0;
        }
        next() {
          return `${this.prefix}${this.count++}`;
        }
      };
      var Frame = class {
        constructor(isLoop) {
          this.isLoop = isLoop;
          this.isLastBlock = false;
        }
      };
      var JSGeneratorStub = class {
        /**
         * @param {import("./jsgen")} real
         */
        constructor(real) {
          this.real = real;
          this.fakeThis = {
            script: real.script,
            ir: real.ir,
            target: real.target,
            get frames() {
              return real.frames;
            },
            get currentFrame() {
              return real.currentFrame;
            },
            get source() {
              return real.source;
            },
            set source(newSource) {
              real.source = newSource;
            },
            localVariables: new VariablePool("oldCompilerLocal"),
            /**
             * @param {IntermediateInput} intermediate
             * @returns {void} output is concatenated in this.source
             */
            descendInput(intermediate) {
              const js = real.descendInput(intermediate);
              return new TypedInput(js, intermediate);
            },
            /**
             * @param {IntermediateStack} stack Stack of blocks.
             * @param {Frame} frame New frame
             */
            descendStack(stack, frame) {
              real.descendStack(stack, frame);
            },
            yieldLoop: () => real.yieldLoop(),
            yieldNotWarp: () => real.yieldNotWarp(),
            yieldStuckOrNotWarp: () => real.yieldStuckOrNotWarp(),
            yielded: () => real.yielded(),
            requestRedraw: () => real.requestRedraw()
          };
        }
        /**
         * Intended for extensions to override.
         * Always call from `fakeThis` context.
         * @param {{kind: string}} node Old compiler AST node.
         * @returns {TypedInput} Old compiler TypedInput.
         */
        descendInput(node) {
          throw new Error(`Unknown input: ${node.kind}`);
        }
        /**
         * Intended for extensions to override.
         * Always call from `fakeThis` context.
         * @param {{kind: string}} node Old compiler AST node.
         */
        descendStackedBlock(node) {
          throw new Error(`Unknown stacked block: ${node.kind}`);
        }
        /**
         * @param {IntermediateInput} intermediate
         * @returns {string} JavaScript
         */
        descendInputFromNewCompiler(intermediate) {
          const oldNode = intermediate.inputs.oldNode;
          const typedInput = this.descendInput.call(this.fakeThis, oldNode);
          return typedInput.asSafe();
        }
        /**
         * @param {IntermediateStackBlock} intermediate
         * @returns {void} source property on real JSGenerator is modified directly
         */
        descendStackedBlockFromNewCompiler(intermediate) {
          const oldNode = intermediate.inputs.oldNode;
          this.descendStackedBlock.call(this.fakeThis, oldNode);
        }
      };
      JSGeneratorStub.unstable_exports = {
        TYPE_NUMBER,
        TYPE_STRING,
        TYPE_BOOLEAN,
        TYPE_UNKNOWN,
        TYPE_NUMBER_NAN,
        VariablePool,
        TypedInput,
        Frame
      };
      var oldCompilerCompatibility = {
        enabled: false,
        IRGeneratorStub,
        ScriptTreeGeneratorStub,
        TypedInput,
        JSGeneratorStub
      };
      module.exports = oldCompilerCompatibility;
    }
  });

  // vendor/turbowarp-compiler/src/compiler/irgen.js
  var require_irgen = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/irgen.js"(exports, module) {
      var Cast = require_cast();
      var StringUtil = require_string_util();
      var BlockType = require_block_type();
      var Variable = require_variable();
      var log = require_log();
      var compatBlocks = require_compat_blocks();
      var { StackOpcode, InputOpcode, InputType } = require_enums();
      var {
        IntermediateStackBlock,
        IntermediateInput,
        IntermediateStack,
        IntermediateScript,
        IntermediateRepresentation
      } = require_intermediate();
      var oldCompilerCompatiblity = require_old_compiler_compatibility();
      var SCALAR_TYPE = "";
      var LIST_TYPE = "list";
      var generateProcedureVariant = (code, warp) => {
        if (warp) {
          return `W${code}`;
        }
        return `Z${code}`;
      };
      var parseProcedureCode = (variant) => variant.substring(1);
      var parseIsWarp = (variant) => variant.charAt(0) === "W";
      var ScriptTreeGenerator = class {
        constructor(thread) {
          this.thread = thread;
          this.target = thread.target;
          this.blocks = thread.blockContainer;
          this.runtime = this.target.runtime;
          this.stage = this.runtime.getTargetForStage();
          this.script = new IntermediateScript();
          this.script.warpTimer = this.target.runtime.compilerOptions.warpTimer;
          this.variableCache = {};
          this.usesTimer = false;
          this.namesOfCostumesAndSounds = /* @__PURE__ */ new Set();
          for (const target of this.runtime.targets) {
            if (target.isOriginal) {
              const sprite = target.sprite;
              for (const costume of sprite.costumes) {
                this.namesOfCostumesAndSounds.add(costume.name);
              }
              for (const sound of sprite.sounds) {
                this.namesOfCostumesAndSounds.add(sound.name);
              }
            }
          }
          this.oldCompilerStub = oldCompilerCompatiblity.enabled ? new oldCompilerCompatiblity.ScriptTreeGeneratorStub(this) : null;
        }
        setProcedureVariant(procedureVariant) {
          const procedureCode = parseProcedureCode(procedureVariant);
          this.script.procedureVariant = procedureVariant;
          this.script.procedureCode = procedureCode;
          this.script.isProcedure = true;
          const paramNamesIdsAndDefaults = this.blocks.getProcedureParamNamesIdsAndDefaults(procedureCode);
          if (paramNamesIdsAndDefaults === null) {
            throw new Error(`IR: cannot find procedure: ${procedureVariant}`);
          }
          const [paramNames, _paramIds, _paramDefaults] = paramNamesIdsAndDefaults;
          this.script.arguments = paramNames;
        }
        enableWarp() {
          this.script.isWarp = true;
        }
        getBlockById(blockId) {
          return this.blocks.getBlock(blockId) || this.blocks.runtime.flyoutBlocks.getBlock(blockId);
        }
        getBlockInfo(fullOpcode) {
          const [category, opcode] = StringUtil.splitFirst(fullOpcode, "_");
          if (!category || !opcode) {
            return null;
          }
          const categoryInfo = this.runtime._blockInfo.find((ci) => ci.id === category);
          if (!categoryInfo) {
            return null;
          }
          const blockInfo = categoryInfo.blocks.find((b) => b.info.opcode === opcode);
          if (!blockInfo) {
            return null;
          }
          return blockInfo;
        }
        createConstantInput(constant, preserveStrings = false) {
          if (constant === null) throw new Error("IR: Constant cannot have a null value.");
          constant += "";
          const numConstant = +constant;
          const preserve = preserveStrings && this.namesOfCostumesAndSounds.has(constant);
          if (!Number.isNaN(numConstant) && (constant.trim() !== "" || constant.includes("	"))) {
            if (!preserve && numConstant.toString() === constant) {
              return new IntermediateInput(InputOpcode.CONSTANT, IntermediateInput.getNumberInputType(numConstant), { value: numConstant });
            }
            return new IntermediateInput(InputOpcode.CONSTANT, InputType.STRING_NUM, { value: constant });
          }
          if (!preserve) {
            if (constant === "true") {
              return new IntermediateInput(InputOpcode.CONSTANT, InputType.STRING_BOOLEAN, { value: constant });
            } else if (constant === "false") {
              return new IntermediateInput(InputOpcode.CONSTANT, InputType.STRING_BOOLEAN, { value: constant });
            }
          }
          return new IntermediateInput(InputOpcode.CONSTANT, InputType.STRING_NAN, { value: constant });
        }
        /**
         * Descend into a child input of a block. (eg. the input STRING of "length of ( )")
         * @param {*} parentBlock The parent Scratch block that contains the input.
         * @param {string} inputName The name of the input to descend into.
         * @param {boolean} preserveStrings Should this input keep the names of costumes and sounds at strings.
         * @private
         * @returns {IntermediateInput} Compiled input node for this input.
         */
        descendInputOfBlock(parentBlock, inputName, preserveStrings = false) {
          const input = parentBlock.inputs[inputName];
          if (!input) {
            log.warn(`IR: ${parentBlock.opcode}: missing input ${inputName}`, parentBlock);
            return this.createConstantInput(0);
          }
          const inputId = input.block;
          const block = this.getBlockById(inputId);
          if (!block) {
            log.warn(`IR: ${parentBlock.opcode}: could not find input ${inputName} with ID ${inputId}`);
            return this.createConstantInput(0);
          }
          const intermediate = this.descendInput(block, preserveStrings);
          this.script.yields = this.script.yields || intermediate.yields;
          return intermediate;
        }
        /**
         * Descend into an input. (eg. "length of ( )")
         * @param {*} block The parent Scratch block input.
         * @param {boolean} preserveStrings Should this input keep the names of costumes and sounds at strings.
         * @private
         * @returns {IntermediateInput} Compiled input node for this input.
         */
        descendInput(block, preserveStrings = false) {
          if (this.oldCompilerStub) {
            const oldCompilerResult = this.oldCompilerStub.descendInputFromNewCompiler(block);
            if (oldCompilerResult) {
              return oldCompilerResult;
            }
          }
          switch (block.opcode) {
            case "colour_picker":
              return this.createConstantInput(block.fields.COLOUR.value, true);
            case "math_angle":
            case "math_integer":
            case "math_number":
            case "math_positive_number":
            case "math_whole_number":
              return this.createConstantInput(block.fields.NUM.value, preserveStrings);
            case "text":
              return this.createConstantInput(block.fields.TEXT.value, preserveStrings);
            case "argument_reporter_string_number": {
              const name = String(block.fields.VALUE.value);
              const index = this.script.arguments.lastIndexOf(name);
              if (index === -1) {
                if (name.toLowerCase() === "last key pressed") {
                  return new IntermediateInput(InputOpcode.TW_KEY_LAST_PRESSED, InputType.STRING);
                }
              }
              if (index === -1) {
                return this.createConstantInput(0);
              }
              return new IntermediateInput(InputOpcode.PROCEDURE_ARGUMENT, InputType.ANY, { index });
            }
            case "argument_reporter_boolean": {
              const name = String(block.fields.VALUE.value);
              const index = this.script.arguments.lastIndexOf(name);
              if (index === -1) {
                if (name.toLowerCase() === "is compiled?" || name.toLowerCase() === "is turbowarp?") {
                  return this.createConstantInput(true).toType(InputType.BOOLEAN);
                }
                return this.createConstantInput(0);
              }
              return new IntermediateInput(InputOpcode.PROCEDURE_ARGUMENT, InputType.ANY, { index });
            }
            case "data_variable":
              return new IntermediateInput(InputOpcode.VAR_GET, InputType.ANY, {
                variable: this.descendVariable(block, "VARIABLE", SCALAR_TYPE)
              });
            case "data_itemoflist":
              return new IntermediateInput(InputOpcode.LIST_GET, InputType.ANY, {
                list: this.descendVariable(block, "LIST", LIST_TYPE),
                index: this.descendInputOfBlock(block, "INDEX")
              });
            case "data_lengthoflist":
              return new IntermediateInput(InputOpcode.LIST_LENGTH, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO, {
                list: this.descendVariable(block, "LIST", LIST_TYPE)
              });
            case "data_listcontainsitem":
              return new IntermediateInput(InputOpcode.LIST_CONTAINS, InputType.BOOLEAN, {
                list: this.descendVariable(block, "LIST", LIST_TYPE),
                item: this.descendInputOfBlock(block, "ITEM")
              });
            case "data_itemnumoflist":
              return new IntermediateInput(InputOpcode.LIST_INDEX_OF, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO, {
                list: this.descendVariable(block, "LIST", LIST_TYPE),
                item: this.descendInputOfBlock(block, "ITEM")
              });
            case "data_listcontents":
              return new IntermediateInput(InputOpcode.LIST_CONTENTS, InputType.STRING, {
                list: this.descendVariable(block, "LIST", LIST_TYPE)
              });
            case "event_broadcast_menu": {
              const broadcastOption = block.fields.BROADCAST_OPTION;
              const broadcastVariable = this.target.lookupBroadcastMsg(broadcastOption.id, broadcastOption.value);
              const broadcastName = broadcastVariable ? broadcastVariable.name : "";
              return this.createConstantInput(broadcastName);
            }
            case "looks_backdropnumbername":
              if (block.fields.NUMBER_NAME.value === "number") {
                return new IntermediateInput(InputOpcode.LOOKS_BACKDROP_NUMBER, InputType.NUMBER_POS_INT);
              }
              return new IntermediateInput(InputOpcode.LOOKS_BACKDROP_NAME, InputType.STRING);
            case "looks_costumenumbername":
              if (block.fields.NUMBER_NAME.value === "number") {
                return new IntermediateInput(InputOpcode.LOOKS_COSTUME_NUMBER, InputType.NUMBER_POS_INT);
              }
              return new IntermediateInput(InputOpcode.LOOKS_COSTUME_NAME, InputType.STRING);
            case "looks_size":
              return new IntermediateInput(InputOpcode.LOOKS_SIZE_GET, InputType.NUMBER_POS | InputType.NUMBER_ZERO);
            case "motion_direction":
              return new IntermediateInput(InputOpcode.MOTION_DIRECTION_GET, InputType.NUMBER_REAL);
            case "motion_xposition":
              return new IntermediateInput(InputOpcode.MOTION_X_GET, InputType.NUMBER);
            case "motion_yposition":
              return new IntermediateInput(InputOpcode.MOTION_Y_GET, InputType.NUMBER);
            case "operator_add":
              return new IntermediateInput(InputOpcode.OP_ADD, InputType.NUMBER_OR_NAN, {
                left: this.descendInputOfBlock(block, "NUM1").toType(InputType.NUMBER),
                right: this.descendInputOfBlock(block, "NUM2").toType(InputType.NUMBER)
              });
            case "operator_and":
              return new IntermediateInput(InputOpcode.OP_AND, InputType.BOOLEAN, {
                left: this.descendInputOfBlock(block, "OPERAND1").toType(InputType.BOOLEAN),
                right: this.descendInputOfBlock(block, "OPERAND2").toType(InputType.BOOLEAN)
              });
            case "operator_contains":
              return new IntermediateInput(InputOpcode.OP_CONTAINS, InputType.BOOLEAN, {
                string: this.descendInputOfBlock(block, "STRING1").toType(InputType.STRING),
                contains: this.descendInputOfBlock(block, "STRING2").toType(InputType.STRING)
              });
            case "operator_divide":
              return new IntermediateInput(InputOpcode.OP_DIVIDE, InputType.NUMBER_OR_NAN, {
                left: this.descendInputOfBlock(block, "NUM1").toType(InputType.NUMBER),
                right: this.descendInputOfBlock(block, "NUM2").toType(InputType.NUMBER)
              });
            case "operator_equals":
              return new IntermediateInput(InputOpcode.OP_EQUALS, InputType.BOOLEAN, {
                left: this.descendInputOfBlock(block, "OPERAND1"),
                right: this.descendInputOfBlock(block, "OPERAND2")
              });
            case "operator_gt":
              return new IntermediateInput(InputOpcode.OP_GREATER, InputType.BOOLEAN, {
                left: this.descendInputOfBlock(block, "OPERAND1"),
                right: this.descendInputOfBlock(block, "OPERAND2")
              });
            case "operator_join":
              return new IntermediateInput(InputOpcode.OP_JOIN, InputType.STRING, {
                left: this.descendInputOfBlock(block, "STRING1").toType(InputType.STRING),
                right: this.descendInputOfBlock(block, "STRING2").toType(InputType.STRING)
              });
            case "operator_length":
              return new IntermediateInput(InputOpcode.OP_LENGTH, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO, {
                string: this.descendInputOfBlock(block, "STRING").toType(InputType.STRING)
              });
            case "operator_letter_of":
              return new IntermediateInput(InputOpcode.OP_LETTER_OF, InputType.STRING, {
                letter: this.descendInputOfBlock(block, "LETTER").toType(InputType.NUMBER_INDEX),
                string: this.descendInputOfBlock(block, "STRING").toType(InputType.STRING)
              });
            case "operator_lt":
              return new IntermediateInput(InputOpcode.OP_LESS, InputType.BOOLEAN, {
                left: this.descendInputOfBlock(block, "OPERAND1"),
                right: this.descendInputOfBlock(block, "OPERAND2")
              });
            case "operator_mathop": {
              const value = this.descendInputOfBlock(block, "NUM").toType(InputType.NUMBER);
              const operator = block.fields.OPERATOR.value.toLowerCase();
              switch (operator) {
                case "abs":
                  return new IntermediateInput(InputOpcode.OP_ABS, InputType.NUMBER_POS | InputType.NUMBER_ZERO, { value });
                case "floor":
                  return new IntermediateInput(InputOpcode.OP_FLOOR, InputType.NUMBER_INT | InputType.NUMBER_INF, { value });
                case "ceiling":
                  return new IntermediateInput(InputOpcode.OP_CEILING, InputType.NUMBER_INT | InputType.NUMBER_INF, { value });
                case "sqrt":
                  return new IntermediateInput(InputOpcode.OP_SQRT, InputType.NUMBER_OR_NAN, { value });
                case "sin":
                  return new IntermediateInput(InputOpcode.OP_SIN, InputType.NUMBER_OR_NAN, { value });
                case "cos":
                  return new IntermediateInput(InputOpcode.OP_COS, InputType.NUMBER_OR_NAN, { value });
                case "tan":
                  return new IntermediateInput(InputOpcode.OP_TAN, InputType.NUMBER_OR_NAN, { value });
                case "asin":
                  return new IntermediateInput(InputOpcode.OP_ASIN, InputType.NUMBER_OR_NAN, { value });
                case "acos":
                  return new IntermediateInput(InputOpcode.OP_ACOS, InputType.NUMBER_OR_NAN, { value });
                case "atan":
                  return new IntermediateInput(InputOpcode.OP_ATAN, InputType.NUMBER, { value });
                case "ln":
                  return new IntermediateInput(InputOpcode.OP_LOG_E, InputType.NUMBER_OR_NAN, { value });
                case "log":
                  return new IntermediateInput(InputOpcode.OP_LOG_10, InputType.NUMBER_OR_NAN, { value });
                case "e ^":
                  return new IntermediateInput(InputOpcode.OP_POW_E, InputType.NUMBER, { value });
                case "10 ^":
                  return new IntermediateInput(InputOpcode.OP_POW_10, InputType.NUMBER, { value });
                default:
                  return this.createConstantInput(0);
              }
            }
            case "operator_mod":
              return new IntermediateInput(InputOpcode.OP_MOD, InputType.NUMBER_OR_NAN, {
                left: this.descendInputOfBlock(block, "NUM1").toType(InputType.NUMBER),
                right: this.descendInputOfBlock(block, "NUM2").toType(InputType.NUMBER)
              });
            case "operator_multiply":
              return new IntermediateInput(InputOpcode.OP_MULTIPLY, InputType.NUMBER_OR_NAN, {
                left: this.descendInputOfBlock(block, "NUM1").toType(InputType.NUMBER),
                right: this.descendInputOfBlock(block, "NUM2").toType(InputType.NUMBER)
              });
            case "operator_not":
              return new IntermediateInput(InputOpcode.OP_NOT, InputType.BOOLEAN, {
                operand: this.descendInputOfBlock(block, "OPERAND").toType(InputType.BOOLEAN)
              });
            case "operator_or":
              return new IntermediateInput(InputOpcode.OP_OR, InputType.BOOLEAN, {
                left: this.descendInputOfBlock(block, "OPERAND1").toType(InputType.BOOLEAN),
                right: this.descendInputOfBlock(block, "OPERAND2").toType(InputType.BOOLEAN)
              });
            case "operator_random": {
              const from = this.descendInputOfBlock(block, "FROM");
              const to = this.descendInputOfBlock(block, "TO");
              if (from.opcode === InputOpcode.CONSTANT && to.opcode === InputOpcode.CONSTANT) {
                const sFrom = from.inputs.value;
                const sTo = to.inputs.value;
                const nFrom = Cast.toNumber(sFrom);
                const nTo = Cast.toNumber(sTo);
                if (nFrom === nTo) {
                  return this.createConstantInput(nFrom);
                }
                if (Cast.isInt(sFrom) && Cast.isInt(sTo)) {
                  return new IntermediateInput(InputOpcode.OP_RANDOM, InputType.NUMBER, {
                    low: (nFrom <= nTo ? from : to).toType(InputType.NUMBER),
                    high: (nFrom <= nTo ? to : from).toType(InputType.NUMBER),
                    useInts: true,
                    useFloats: false
                  });
                }
                return new IntermediateInput(InputOpcode.OP_RANDOM, InputType.NUMBER_OR_NAN, {
                  low: (nFrom <= nTo ? from : to).toType(InputType.NUMBER),
                  high: (nFrom <= nTo ? to : from).toType(InputType.NUMBER),
                  useInts: false,
                  useFloats: true
                });
              } else if (from.opcode === InputOpcode.CONSTANT) {
                if (!Cast.isInt(Cast.toNumber(from.inputs.value))) {
                  return new IntermediateInput(InputOpcode.OP_RANDOM, InputType.NUMBER_OR_NAN, {
                    low: from.toType(InputType.NUMBER),
                    high: to.toType(InputType.NUMBER),
                    useInts: false,
                    useFloats: true
                  });
                }
              } else if (to.opcode === InputOpcode.CONSTANT) {
                if (!Cast.isInt(Cast.toNumber(from.inputs.value))) {
                  return new IntermediateInput(InputOpcode.OP_RANDOM, InputType.NUMBER_OR_NAN, {
                    low: from.toType(InputType.NUMBER),
                    high: to.toType(InputType.NUMBER),
                    useInts: false,
                    useFloats: true
                  });
                }
              }
              return new IntermediateInput(InputOpcode.OP_RANDOM, InputType.NUMBER_OR_NAN, {
                low: from,
                high: to,
                useInts: false,
                useFloats: false
              });
            }
            case "operator_round":
              return new IntermediateInput(InputOpcode.OP_ROUND, InputType.NUMBER_INT | InputType.NUMBER_INF, {
                value: this.descendInputOfBlock(block, "NUM").toType(InputType.NUMBER)
              });
            case "operator_subtract":
              return new IntermediateInput(InputOpcode.OP_SUBTRACT, InputType.NUMBER_OR_NAN, {
                left: this.descendInputOfBlock(block, "NUM1").toType(InputType.NUMBER),
                right: this.descendInputOfBlock(block, "NUM2").toType(InputType.NUMBER)
              });
            case "procedures_call": {
              const procedureInfo = this.getProcedureInfo(block);
              return new IntermediateInput(procedureInfo.opcode, InputType.ANY, procedureInfo.inputs, procedureInfo.yields);
            }
            case "sensing_answer":
              return new IntermediateInput(InputOpcode.SENSING_ANSWER, InputType.STRING);
            case "sensing_coloristouchingcolor":
              return new IntermediateInput(InputOpcode.SENSING_COLOR_TOUCHING_COLOR, InputType.BOOLEAN, {
                target: this.descendInputOfBlock(block, "COLOR2").toType(InputType.COLOR),
                mask: this.descendInputOfBlock(block, "COLOR").toType(InputType.COLOR)
              });
            case "sensing_current":
              switch (block.fields.CURRENTMENU.value.toLowerCase()) {
                case "year":
                  return new IntermediateInput(InputOpcode.SENSING_TIME_YEAR, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO);
                case "month":
                  return new IntermediateInput(InputOpcode.SENSING_TIME_MONTH, InputType.NUMBER_POS_INT);
                case "date":
                  return new IntermediateInput(InputOpcode.SENSING_TIME_DATE, InputType.NUMBER_POS_INT);
                case "dayofweek":
                  return new IntermediateInput(InputOpcode.SENSING_TIME_WEEKDAY, InputType.NUMBER_POS_INT);
                case "hour":
                  return new IntermediateInput(InputOpcode.SENSING_TIME_HOUR, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO);
                case "minute":
                  return new IntermediateInput(InputOpcode.SENSING_TIME_MINUTE, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO);
                case "second":
                  return new IntermediateInput(InputOpcode.SENSING_TIME_SECOND, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO);
                default:
                  return this.createConstantInput(0);
              }
            case "sensing_dayssince2000":
              return new IntermediateInput(InputOpcode.SENSING_TIME_DAYS_SINCE_2000, InputType.NUMBER);
            case "sensing_distanceto":
              return new IntermediateInput(InputOpcode.SENSING_DISTANCE, InputType.NUMBER_POS | InputType.NUMBER_ZERO, {
                target: this.descendInputOfBlock(block, "DISTANCETOMENU").toType(InputType.STRING)
              });
            case "sensing_keypressed":
              return new IntermediateInput(InputOpcode.SENSING_KEY_DOWN, InputType.BOOLEAN, {
                key: this.descendInputOfBlock(block, "KEY_OPTION", true)
              });
            case "sensing_mousedown":
              return new IntermediateInput(InputOpcode.SENSING_MOUSE_DOWN, InputType.BOOLEAN);
            case "sensing_mousex":
              return new IntermediateInput(InputOpcode.SENSING_MOUSE_X, InputType.NUMBER);
            case "sensing_mousey":
              return new IntermediateInput(InputOpcode.SENSING_MOUSE_Y, InputType.NUMBER);
            case "sensing_of": {
              const property = block.fields.PROPERTY.value;
              const object = this.descendInputOfBlock(block, "OBJECT").toType(InputType.STRING);
              if (object.opcode !== InputOpcode.CONSTANT) {
                return new IntermediateInput(InputOpcode.SENSING_OF, InputType.ANY, { object, property });
              }
              if (property === "volume") {
                return new IntermediateInput(InputOpcode.SENSING_OF_VOLUME, InputType.NUMBER_POS_REAL | InputType.NUMBER_ZERO, { object, property });
              }
              if (object.isConstant("_stage_")) {
                switch (property) {
                  case "background #":
                  // fallthrough for scratch 1.0 compatibility
                  case "backdrop #":
                    return new IntermediateInput(InputOpcode.SENSING_OF_BACKDROP_NUMBER, InputType.NUMBER_POS_INT);
                  case "backdrop name":
                    return new IntermediateInput(InputOpcode.SENSING_OF_BACKDROP_NAME, InputType.STRING);
                }
              } else {
                switch (property) {
                  case "x position":
                    return new IntermediateInput(InputOpcode.SENSING_OF_POS_X, InputType.NUMBER, { object });
                  case "y position":
                    return new IntermediateInput(InputOpcode.SENSING_OF_POS_Y, InputType.NUMBER, { object });
                  case "direction":
                    return new IntermediateInput(InputOpcode.SENSING_OF_DIRECTION, InputType.NUMBER_REAL, { object });
                  case "costume #":
                    return new IntermediateInput(InputOpcode.SENSING_OF_COSTUME_NUMBER, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO, { object });
                  case "costume name":
                    return new IntermediateInput(InputOpcode.SENSING_OF_COSTUME_NAME, InputType.STRING | InputType.NUMBER_ZERO, { object });
                  case "size":
                    return new IntermediateInput(InputOpcode.SENSING_OF_SIZE, InputType.NUMBER_POS | InputType.NUMBER_ZERO, { object });
                }
              }
              return new IntermediateInput(InputOpcode.SENSING_OF_VAR, InputType.ANY, { object, property });
            }
            case "sensing_timer":
              this.usesTimer = true;
              return new IntermediateInput(InputOpcode.SENSING_TIMER_GET, InputType.NUMBER_POS_REAL | InputType.NUMBER_ZERO);
            case "sensing_touchingcolor":
              return new IntermediateInput(InputOpcode.SENSING_TOUCHING_COLOR, InputType.BOOLEAN, {
                color: this.descendInputOfBlock(block, "COLOR").toType(InputType.COLOR)
              });
            case "sensing_touchingobject":
              return new IntermediateInput(InputOpcode.SENSING_TOUCHING_OBJECT, InputType.BOOLEAN, {
                object: this.descendInputOfBlock(block, "TOUCHINGOBJECTMENU")
              });
            case "sensing_username":
              return new IntermediateInput(InputOpcode.SENSING_USERNAME, InputType.STRING);
            case "sound_sounds_menu":
              return this.createConstantInput(block.fields.SOUND_MENU.value, true);
            case "control_get_counter":
              return new IntermediateInput(InputOpcode.CONTROL_COUNTER, InputType.NUMBER_POS_INT | InputType.NUMBER_ZERO);
            case "tw_getLastKeyPressed":
              return new IntermediateInput(InputOpcode.TW_KEY_LAST_PRESSED, InputType.STRING);
            default: {
              const opcodeFunction = this.runtime.getOpcodeFunction(block.opcode);
              if (opcodeFunction) {
                if (compatBlocks.inputs.includes(block.opcode)) {
                  return this.descendCompatLayerInput(block);
                }
                const blockInfo = this.getBlockInfo(block.opcode);
                if (blockInfo) {
                  const type = blockInfo.info.blockType;
                  if (type === BlockType.REPORTER || type === BlockType.BOOLEAN) {
                    return this.descendCompatLayerInput(block);
                  }
                }
              }
              const inputs = Object.keys(block.inputs);
              const fields = Object.keys(block.fields);
              if (inputs.length === 0 && fields.length === 1) {
                return this.createConstantInput(block.fields[fields[0]].value, preserveStrings);
              }
              log.warn(`IR: Unknown input: ${block.opcode}`, block);
              throw new Error(`IR: Unknown input: ${block.opcode}`);
            }
          }
        }
        /**
         * Descend into a stacked block. (eg. "move ( ) steps")
         * @param {*} block The Scratch block to parse.
         * @private
         * @returns {IntermediateStackBlock} Compiled node for this block.
         */
        descendStackedBlock(block) {
          if (this.oldCompilerStub) {
            const oldCompilerResult = this.oldCompilerStub.descendStackedBlockFromNewCompiler(block);
            if (oldCompilerResult) {
              return oldCompilerResult;
            }
          }
          switch (block.opcode) {
            case "control_all_at_once":
              return new IntermediateStackBlock(StackOpcode.CONTROL_IF_ELSE, {
                condition: this.createConstantInput(true).toType(InputType.BOOLEAN),
                whenTrue: this.descendSubstack(block, "SUBSTACK"),
                whenFalse: new IntermediateStack()
              });
            case "control_create_clone_of":
              return new IntermediateStackBlock(StackOpcode.CONTROL_CLONE_CREATE, {
                target: this.descendInputOfBlock(block, "CLONE_OPTION").toType(InputType.STRING)
              });
            case "control_delete_this_clone":
              return new IntermediateStackBlock(StackOpcode.CONTROL_CLONE_DELETE);
            case "control_forever":
              return new IntermediateStackBlock(StackOpcode.CONTROL_WHILE, {
                condition: this.createConstantInput(true).toType(InputType.BOOLEAN),
                do: this.descendSubstack(block, "SUBSTACK")
              }, this.analyzeLoop());
            case "control_for_each":
              return new IntermediateStackBlock(StackOpcode.CONTROL_FOR, {
                variable: this.descendVariable(block, "VARIABLE", SCALAR_TYPE),
                count: this.descendInputOfBlock(block, "VALUE").toType(InputType.NUMBER),
                do: this.descendSubstack(block, "SUBSTACK")
              }, this.analyzeLoop());
            case "control_if":
              return new IntermediateStackBlock(StackOpcode.CONTROL_IF_ELSE, {
                condition: this.descendInputOfBlock(block, "CONDITION").toType(InputType.BOOLEAN),
                whenTrue: this.descendSubstack(block, "SUBSTACK"),
                whenFalse: new IntermediateStack()
              });
            case "control_if_else":
              return new IntermediateStackBlock(StackOpcode.CONTROL_IF_ELSE, {
                condition: this.descendInputOfBlock(block, "CONDITION").toType(InputType.BOOLEAN),
                whenTrue: this.descendSubstack(block, "SUBSTACK"),
                whenFalse: this.descendSubstack(block, "SUBSTACK2")
              });
            case "control_repeat":
              return new IntermediateStackBlock(StackOpcode.CONTROL_REPEAT, {
                times: this.descendInputOfBlock(block, "TIMES").toType(InputType.NUMBER),
                do: this.descendSubstack(block, "SUBSTACK")
              }, this.analyzeLoop());
            case "control_repeat_until": {
              this.usesTimer = false;
              const condition = this.descendInputOfBlock(block, "CONDITION").toType(InputType.BOOLEAN);
              const needsWarpTimer = this.usesTimer;
              return new IntermediateStackBlock(StackOpcode.CONTROL_WHILE, {
                condition: new IntermediateInput(InputOpcode.OP_NOT, InputType.BOOLEAN, {
                  operand: condition
                }),
                do: this.descendSubstack(block, "SUBSTACK"),
                warpTimer: needsWarpTimer
              }, this.analyzeLoop() || needsWarpTimer);
            }
            case "control_stop": {
              const level = block.fields.STOP_OPTION.value;
              if (level === "all") {
                return new IntermediateStackBlock(StackOpcode.CONTROL_STOP_ALL);
              } else if (level === "other scripts in sprite" || level === "other scripts in stage") {
                return new IntermediateStackBlock(StackOpcode.CONTROL_STOP_OTHERS);
              } else if (level === "this script") {
                return new IntermediateStackBlock(StackOpcode.CONTROL_STOP_SCRIPT);
              }
              return new IntermediateStackBlock(StackOpcode.NOP);
            }
            case "control_wait":
              return new IntermediateStackBlock(StackOpcode.CONTROL_WAIT, {
                seconds: this.descendInputOfBlock(block, "DURATION").toType(InputType.NUMBER)
              }, true);
            case "control_wait_until":
              return new IntermediateStackBlock(StackOpcode.CONTROL_WAIT_UNTIL, {
                condition: this.descendInputOfBlock(block, "CONDITION").toType(InputType.BOOLEAN)
              }, true);
            case "control_while":
              return new IntermediateStackBlock(StackOpcode.CONTROL_WHILE, {
                condition: this.descendInputOfBlock(block, "CONDITION").toType(InputType.BOOLEAN),
                do: this.descendSubstack(block, "SUBSTACK"),
                // We should consider analyzing this like we do for control_repeat_until
                warpTimer: false
              }, this.analyzeLoop());
            case "control_clear_counter":
              return new IntermediateStackBlock(StackOpcode.CONTROL_CLEAR_COUNTER);
            case "control_incr_counter":
              return new IntermediateStackBlock(StackOpcode.CONTORL_INCR_COUNTER);
            case "data_addtolist":
              return new IntermediateStackBlock(StackOpcode.LIST_ADD, {
                list: this.descendVariable(block, "LIST", LIST_TYPE),
                item: this.descendInputOfBlock(block, "ITEM", true)
              });
            case "data_changevariableby": {
              const variable = this.descendVariable(block, "VARIABLE", SCALAR_TYPE);
              return new IntermediateStackBlock(StackOpcode.VAR_SET, {
                variable,
                value: new IntermediateInput(InputOpcode.OP_ADD, InputType.NUMBER_OR_NAN, {
                  left: new IntermediateInput(InputOpcode.VAR_GET, InputType.ANY, { variable }).toType(InputType.NUMBER),
                  right: this.descendInputOfBlock(block, "VALUE").toType(InputType.NUMBER)
                })
              });
            }
            case "data_deletealloflist":
              return new IntermediateStackBlock(StackOpcode.LIST_DELETE_ALL, {
                list: this.descendVariable(block, "LIST", LIST_TYPE)
              });
            case "data_deleteoflist": {
              const index = this.descendInputOfBlock(block, "INDEX");
              if (index.isConstant("all")) {
                return new IntermediateStackBlock(StackOpcode.LIST_DELETE_ALL, {
                  list: this.descendVariable(block, "LIST", LIST_TYPE)
                });
              }
              return new IntermediateStackBlock(StackOpcode.LIST_DELETE, {
                list: this.descendVariable(block, "LIST", LIST_TYPE),
                index
              });
            }
            case "data_hidelist":
              return new IntermediateStackBlock(StackOpcode.LIST_HIDE, {
                list: this.descendVariable(block, "LIST", LIST_TYPE)
              });
            case "data_hidevariable":
              return new IntermediateStackBlock(StackOpcode.VAR_HIDE, {
                variable: this.descendVariable(block, "VARIABLE", SCALAR_TYPE)
              });
            case "data_insertatlist":
              return new IntermediateStackBlock(StackOpcode.LIST_INSERT, {
                list: this.descendVariable(block, "LIST", LIST_TYPE),
                index: this.descendInputOfBlock(block, "INDEX"),
                item: this.descendInputOfBlock(block, "ITEM", true)
              });
            case "data_replaceitemoflist":
              return new IntermediateStackBlock(StackOpcode.LIST_REPLACE, {
                list: this.descendVariable(block, "LIST", LIST_TYPE),
                index: this.descendInputOfBlock(block, "INDEX"),
                item: this.descendInputOfBlock(block, "ITEM", true)
              });
            case "data_setvariableto":
              return new IntermediateStackBlock(StackOpcode.VAR_SET, {
                variable: this.descendVariable(block, "VARIABLE", SCALAR_TYPE),
                value: this.descendInputOfBlock(block, "VALUE", true)
              });
            case "data_showlist":
              return new IntermediateStackBlock(StackOpcode.LIST_SHOW, {
                list: this.descendVariable(block, "LIST", LIST_TYPE)
              });
            case "data_showvariable":
              return new IntermediateStackBlock(StackOpcode.VAR_SHOW, {
                variable: this.descendVariable(block, "VARIABLE", SCALAR_TYPE)
              });
            case "event_broadcast":
              return new IntermediateStackBlock(StackOpcode.EVENT_BROADCAST, {
                broadcast: this.descendInputOfBlock(block, "BROADCAST_INPUT").toType(InputType.STRING)
              });
            case "event_broadcastandwait":
              return new IntermediateStackBlock(StackOpcode.EVENT_BROADCAST_AND_WAIT, {
                broadcast: this.descendInputOfBlock(block, "BROADCAST_INPUT").toType(InputType.STRING)
              }, true);
            case "looks_changeeffectby":
              return new IntermediateStackBlock(StackOpcode.LOOKS_EFFECT_CHANGE, {
                effect: block.fields.EFFECT.value.toLowerCase(),
                value: this.descendInputOfBlock(block, "CHANGE").toType(InputType.NUMBER)
              });
            case "looks_changesizeby":
              return new IntermediateStackBlock(StackOpcode.LOOKS_SIZE_CHANGE, {
                size: this.descendInputOfBlock(block, "CHANGE").toType(InputType.NUMBER)
              });
            case "looks_cleargraphiceffects":
              return new IntermediateStackBlock(StackOpcode.LOOKS_EFFECT_CLEAR);
            case "looks_goforwardbackwardlayers":
              if (block.fields.FORWARD_BACKWARD.value === "forward") {
                return new IntermediateStackBlock(StackOpcode.LOOKS_LAYER_FORWARD, {
                  layers: this.descendInputOfBlock(block, "NUM").toType(InputType.NUMBER)
                });
              }
              return new IntermediateStackBlock(StackOpcode.LOOKS_LAYER_BACKWARD, {
                layers: this.descendInputOfBlock(block, "NUM").toType(InputType.NUMBER)
              });
            case "looks_gotofrontback":
              if (block.fields.FRONT_BACK.value === "front") {
                return new IntermediateStackBlock(StackOpcode.LOOKS_LAYER_FRONT);
              }
              return new IntermediateStackBlock(StackOpcode.LOOKS_LAYER_BACK);
            case "looks_hide":
              return new IntermediateStackBlock(StackOpcode.LOOKS_HIDE);
            case "looks_nextbackdrop":
              return new IntermediateStackBlock(StackOpcode.LOOKS_BACKDROP_NEXT);
            case "looks_nextcostume":
              return new IntermediateStackBlock(StackOpcode.LOOKS_COSTUME_NEXT);
            case "looks_say":
              return new IntermediateStackBlock(StackOpcode.LOOKS_SAY, {
                message: this.descendInputOfBlock(block, "MESSAGE")
              });
            case "looks_seteffectto":
              return new IntermediateStackBlock(StackOpcode.LOOKS_EFFECT_SET, {
                effect: block.fields.EFFECT.value.toLowerCase(),
                value: this.descendInputOfBlock(block, "VALUE").toType(InputType.NUMBER)
              });
            case "looks_setsizeto":
              return new IntermediateStackBlock(StackOpcode.LOOKS_SIZE_SET, {
                size: this.descendInputOfBlock(block, "SIZE").toType(InputType.NUMBER)
              });
            case "looks_show":
              return new IntermediateStackBlock(StackOpcode.LOOKS_SHOW);
            case "looks_switchbackdropto":
              return new IntermediateStackBlock(StackOpcode.LOOKS_BACKDROP_SET, {
                backdrop: this.descendInputOfBlock(block, "BACKDROP", true)
              });
            case "looks_switchcostumeto":
              return new IntermediateStackBlock(StackOpcode.LOOKS_COSTUME_SET, {
                costume: this.descendInputOfBlock(block, "COSTUME", true)
              });
            case "looks_think":
              return new IntermediateStackBlock(StackOpcode.LOOKS_THINK, {
                message: this.descendInputOfBlock(block, "MESSAGE")
              });
            case "motion_changexby":
              return new IntermediateStackBlock(StackOpcode.MOTION_X_CHANGE, {
                dx: this.descendInputOfBlock(block, "DX").toType(InputType.NUMBER)
              });
            case "motion_changeyby":
              return new IntermediateStackBlock(StackOpcode.MOTION_Y_CHANGE, {
                dy: this.descendInputOfBlock(block, "DY").toType(InputType.NUMBER)
              });
            case "motion_gotoxy":
              return new IntermediateStackBlock(StackOpcode.MOTION_XY_SET, {
                x: this.descendInputOfBlock(block, "X").toType(InputType.NUMBER),
                y: this.descendInputOfBlock(block, "Y").toType(InputType.NUMBER)
              });
            case "motion_ifonedgebounce":
              return new IntermediateStackBlock(StackOpcode.MOTION_IF_ON_EDGE_BOUNCE);
            case "motion_movesteps":
              return new IntermediateStackBlock(StackOpcode.MOTION_STEP, {
                steps: this.descendInputOfBlock(block, "STEPS").toType(InputType.NUMBER)
              });
            case "motion_pointindirection":
              return new IntermediateStackBlock(StackOpcode.MOTION_DIRECTION_SET, {
                direction: this.descendInputOfBlock(block, "DIRECTION").toType(InputType.NUMBER)
              });
            case "motion_setrotationstyle":
              return new IntermediateStackBlock(StackOpcode.MOTION_ROTATION_STYLE_SET, {
                style: block.fields.STYLE.value
              });
            case "motion_setx":
              return new IntermediateStackBlock(StackOpcode.MOTION_X_SET, {
                x: this.descendInputOfBlock(block, "X").toType(InputType.NUMBER)
              });
            case "motion_sety":
              return new IntermediateStackBlock(StackOpcode.MOTION_Y_SET, {
                y: this.descendInputOfBlock(block, "Y").toType(InputType.NUMBER)
              });
            case "motion_turnleft":
              return new IntermediateStackBlock(StackOpcode.MOTION_DIRECTION_SET, {
                direction: new IntermediateInput(InputOpcode.OP_SUBTRACT, InputType.NUMBER, {
                  left: new IntermediateInput(InputOpcode.MOTION_DIRECTION_GET, InputType.NUMBER),
                  right: this.descendInputOfBlock(block, "DEGREES").toType(InputType.NUMBER)
                })
              });
            case "motion_turnright":
              return new IntermediateStackBlock(StackOpcode.MOTION_DIRECTION_SET, {
                direction: new IntermediateInput(InputOpcode.OP_ADD, InputType.NUMBER, {
                  left: new IntermediateInput(InputOpcode.MOTION_DIRECTION_GET, InputType.NUMBER),
                  right: this.descendInputOfBlock(block, "DEGREES").toType(InputType.NUMBER)
                })
              });
            case "pen_clear":
              return new IntermediateStackBlock(StackOpcode.PEN_CLEAR);
            case "pen_changePenColorParamBy":
              return new IntermediateStackBlock(StackOpcode.PEN_COLOR_PARAM_CHANGE, {
                param: this.descendInputOfBlock(block, "COLOR_PARAM").toType(InputType.STRING),
                value: this.descendInputOfBlock(block, "VALUE").toType(InputType.NUMBER)
              });
            case "pen_changePenHueBy":
              return new IntermediateStackBlock(StackOpcode.PEN_COLOR_HUE_CHANGE_LEGACY, {
                hue: this.descendInputOfBlock(block, "HUE").toType(InputType.NUMBER)
              });
            case "pen_changePenShadeBy":
              return new IntermediateStackBlock(StackOpcode.PEN_COLOR_SHADE_CHANGE_LEGACY, {
                shade: this.descendInputOfBlock(block, "SHADE").toType(InputType.NUMBER)
              });
            case "pen_penDown":
              return new IntermediateStackBlock(StackOpcode.PEN_DOWN);
            case "pen_penUp":
              return new IntermediateStackBlock(StackOpcode.PEN_UP);
            case "pen_setPenColorParamTo":
              return new IntermediateStackBlock(StackOpcode.PEN_COLOR_PARAM_SET, {
                param: this.descendInputOfBlock(block, "COLOR_PARAM").toType(InputType.STRING),
                value: this.descendInputOfBlock(block, "VALUE").toType(InputType.NUMBER)
              });
            case "pen_setPenColorToColor":
              return new IntermediateStackBlock(StackOpcode.PEN_COLOR_SET, {
                color: this.descendInputOfBlock(block, "COLOR")
              });
            case "pen_setPenHueToNumber":
              return new IntermediateStackBlock(StackOpcode.PEN_COLOR_HUE_SET_LEGACY, {
                hue: this.descendInputOfBlock(block, "HUE").toType(InputType.NUMBER)
              });
            case "pen_setPenShadeToNumber":
              return new IntermediateStackBlock(StackOpcode.PEN_COLOR_SHADE_SET_LEGACY, {
                shade: this.descendInputOfBlock(block, "SHADE").toType(InputType.NUMBER)
              });
            case "pen_setPenSizeTo":
              return new IntermediateStackBlock(StackOpcode.PEN_SIZE_SET, {
                size: this.descendInputOfBlock(block, "SIZE").toType(InputType.NUMBER)
              });
            case "pen_changePenSizeBy":
              return new IntermediateStackBlock(StackOpcode.PEN_SIZE_CHANGE, {
                size: this.descendInputOfBlock(block, "SIZE").toType(InputType.NUMBER)
              });
            case "pen_stamp":
              return new IntermediateStackBlock(StackOpcode.PEN_STAMP);
            case "procedures_call": {
              const procedureCode = block.mutation.proccode;
              if (block.mutation.return) {
                const visualReport = this.descendVisualReport(block);
                if (visualReport) {
                  return visualReport;
                }
              }
              if (procedureCode === "tw:debugger;") {
                return new IntermediateStackBlock(StackOpcode.DEBUGGER);
              }
              const procedure = this.getProcedureInfo(block);
              return new IntermediateStackBlock(procedure.opcode, procedure.inputs, procedure.yields);
            }
            case "procedures_return":
              return new IntermediateStackBlock(StackOpcode.PROCEDURE_RETURN, {
                value: this.descendInputOfBlock(block, "VALUE")
              });
            case "sensing_resettimer":
              return new IntermediateStackBlock(StackOpcode.SENSING_TIMER_RESET);
            default: {
              const opcodeFunction = this.runtime.getOpcodeFunction(block.opcode);
              if (opcodeFunction) {
                if (compatBlocks.stacked.includes(block.opcode)) {
                  return this.descendCompatLayerStack(block);
                }
                const blockInfo = this.getBlockInfo(block.opcode);
                if (blockInfo) {
                  const type = blockInfo.info.blockType;
                  if (type === BlockType.COMMAND || type === BlockType.CONDITIONAL || type === BlockType.LOOP) {
                    return this.descendCompatLayerStack(block);
                  }
                }
              }
              const asVisualReport = this.descendVisualReport(block);
              if (asVisualReport) {
                return asVisualReport;
              }
              log.warn(`IR: Unknown stacked block: ${block.opcode}`, block);
              throw new Error(`IR: Unknown stacked block: ${block.opcode}`);
            }
          }
        }
        /**
         * Descend into a stack of blocks (eg. the blocks contained within an "if" block)
         * @param {*} parentBlock The parent Scratch block that contains the stack to parse.
         * @param {string} substackName The name of the stack to descend into.
         * @private
         * @returns {IntermediateStack} Stacked blocks.
         */
        descendSubstack(parentBlock, substackName) {
          const input = parentBlock.inputs[substackName];
          if (!input) {
            return new IntermediateStack();
          }
          const stackId = input.block;
          return this.walkStack(stackId);
        }
        /**
         * Descend into and walk the siblings of a stack.
         * @param {string} startingBlockId The ID of the first block of a stack.
         * @private
         * @returns {IntermediateStack} List of stacked block nodes.
         */
        walkStack(startingBlockId) {
          const result = new IntermediateStack();
          let blockId = startingBlockId;
          while (blockId !== null) {
            const block = this.getBlockById(blockId);
            if (!block) {
              break;
            }
            const node = this.descendStackedBlock(block);
            node.blockId = blockId;
            this.script.yields = this.script.yields || node.yields;
            result.blocks.push(node);
            blockId = block.next;
          }
          return result;
        }
        /**
         * @param {*} block
         * @returns {{
         *  opcode: StackOpcode & InputOpcode,
         *  inputs?: *,
         *  yields: boolean
         * }}
         */
        getProcedureInfo(block) {
          const procedureCode = block.mutation.proccode;
          const paramNamesIdsAndDefaults = this.blocks.getProcedureParamNamesIdsAndDefaults(procedureCode);
          if (paramNamesIdsAndDefaults === null) {
            return { opcode: StackOpcode.NOP, yields: false };
          }
          const [paramNames, paramIds, paramDefaults] = paramNamesIdsAndDefaults;
          const addonBlock = this.runtime.getAddonBlock(procedureCode);
          if (addonBlock) {
            const args2 = {};
            for (let i = 0; i < paramIds.length; i++) {
              let value;
              if (block.inputs[paramIds[i]] && block.inputs[paramIds[i]].block) {
                value = this.descendInputOfBlock(block, paramIds[i], true);
              } else {
                value = this.createConstantInput(paramDefaults[i], true);
              }
              args2[paramNames[i]] = value;
            }
            return {
              opcode: StackOpcode.ADDON_CALL,
              inputs: {
                code: procedureCode,
                arguments: args2,
                blockId: block.id
              },
              yields: true
            };
          }
          const definitionId = this.blocks.getProcedureDefinition(procedureCode);
          const definitionBlock = this.blocks.getBlock(definitionId);
          if (!definitionBlock) {
            return { opcode: StackOpcode.NOP, yields: false };
          }
          const innerDefinition = this.blocks.getBlock(definitionBlock.inputs.custom_block.block);
          let isWarp = this.script.isWarp;
          if (!isWarp) {
            if (innerDefinition && innerDefinition.mutation) {
              const warp = innerDefinition.mutation.warp;
              if (typeof warp === "boolean") {
                isWarp = warp;
              } else if (typeof warp === "string") {
                isWarp = JSON.parse(warp);
              }
            }
          }
          const variant = generateProcedureVariant(procedureCode, isWarp);
          if (!this.script.dependedProcedures.includes(variant)) {
            this.script.dependedProcedures.push(variant);
          }
          const args = [];
          for (let i = 0; i < paramIds.length; i++) {
            let value;
            if (block.inputs[paramIds[i]] && block.inputs[paramIds[i]].block) {
              value = this.descendInputOfBlock(block, paramIds[i], true);
            } else {
              value = this.createConstantInput(paramDefaults[i], true);
            }
            args.push(value);
          }
          return {
            opcode: StackOpcode.PROCEDURE_CALL,
            inputs: {
              code: procedureCode,
              variant,
              arguments: args
            },
            yields: !this.script.isWarp && procedureCode === this.script.procedureCode
          };
        }
        /**
         * @param {*} block
         * @returns {IntermediateStackBlock | null}
         */
        descendVisualReport(block) {
          if (!this.thread.stackClick || block.next) {
            return null;
          }
          try {
            const input = this.descendInput(block);
            return new IntermediateStackBlock(StackOpcode.VISUAL_REPORT, {
              input
            }, input.yields);
          } catch (e) {
            return null;
          }
        }
        /**
         * Descend into a variable.
         * @param {*} block The block that has the variable.
         * @param {string} fieldName The name of the field that the variable is stored in.
         * @param {''|'list'} type Variable type, '' for scalar and 'list' for list.
         * @private
         * @returns {*} A parsed variable object.
         */
        descendVariable(block, fieldName, type) {
          const variable = block.fields[fieldName];
          const id = variable.id;
          if (id && Object.prototype.hasOwnProperty.call(this.variableCache, id)) {
            return this.variableCache[id];
          }
          const data = this._descendVariable(id, variable.value, type);
          this.variableCache[String(data.id)] = data;
          return data;
        }
        /**
         * @param {string|null} id The ID of the variable.
         * @param {string} name The name of the variable.
         * @param {''|'list'} type The variable type.
         * @private
         * @returns {DescendedVariable} A parsed variable object.
         */
        _descendVariable(id, name, type) {
          const target = this.target;
          const stage = this.stage;
          if (Object.prototype.hasOwnProperty.call(target.variables, id)) {
            const currVar = target.variables[String(id)];
            return {
              scope: "target",
              id: currVar.id,
              name: currVar.name,
              isCloud: currVar.isCloud
            };
          }
          if (!target.isStage) {
            if (stage && Object.prototype.hasOwnProperty.call(stage.variables, id)) {
              const currVar = stage.variables[String(id)];
              return {
                scope: "stage",
                id: currVar.id,
                name: currVar.name,
                isCloud: currVar.isCloud
              };
            }
          }
          for (const varId in target.variables) {
            if (Object.prototype.hasOwnProperty.call(target.variables, varId)) {
              const currVar = target.variables[varId];
              if (currVar.name === name && currVar.type === type) {
                return {
                  scope: "target",
                  id: currVar.id,
                  name: currVar.name,
                  isCloud: currVar.isCloud
                };
              }
            }
          }
          if (!target.isStage && stage) {
            for (const varId in stage.variables) {
              if (Object.prototype.hasOwnProperty.call(stage.variables, varId)) {
                const currVar = stage.variables[varId];
                if (currVar.name === name && currVar.type === type) {
                  return {
                    scope: "stage",
                    id: currVar.id,
                    name: currVar.name,
                    isCloud: currVar.isCloud
                  };
                }
              }
            }
          }
          const newVariable = Variable.create(id, name, type, false);
          target.variables[String(id)] = newVariable;
          if (target.sprite) {
            for (const clone of target.sprite.clones) {
              if (!Object.prototype.hasOwnProperty.call(clone.variables, id)) {
                clone.variables[String(id)] = Variable.createSibling(newVariable, id, name, type, false);
              }
            }
          }
          return {
            scope: "target",
            // If the given ID was null, this won't match the .id property of the Variable object.
            // This is intentional to match vanilla Scratch quirks.
            id,
            name: newVariable.name,
            isCloud: newVariable.isCloud
          };
        }
        /**
         * Descend into an input block that uses the compatibility layer.
         * @param {*} block The block to use the compatibility layer for.
         * @private
         * @returns {IntermediateInput} The parsed node.
         */
        descendCompatLayerInput(block) {
          const inputs = {};
          const fields = {};
          for (const name of Object.keys(block.inputs)) {
            inputs[name] = this.descendInputOfBlock(block, name, true);
          }
          for (const name of Object.keys(block.fields)) {
            fields[name] = block.fields[name].value;
          }
          return new IntermediateInput(InputOpcode.COMPATIBILITY_LAYER, InputType.ANY, {
            opcode: block.opcode,
            id: block.id,
            inputs,
            fields
          }, true);
        }
        /**
         * Descend into a stack block that uses the compatibility layer.
         * @param {*} block The block to use the compatibility layer for.
         * @private
         * @returns {IntermediateStackBlock} The parsed node.
         */
        descendCompatLayerStack(block) {
          const inputs = {};
          for (const name of Object.keys(block.inputs)) {
            if (!name.startsWith("SUBSTACK")) {
              inputs[name] = this.descendInputOfBlock(block, name, true);
            }
          }
          const fields = {};
          for (const name of Object.keys(block.fields)) {
            fields[name] = block.fields[name].value;
          }
          const blockInfo = this.getBlockInfo(block.opcode);
          const blockType = blockInfo && blockInfo.info && blockInfo.info.blockType || BlockType.COMMAND;
          const substacks = {};
          if (blockType === BlockType.CONDITIONAL || blockType === BlockType.LOOP) {
            for (const inputName in block.inputs) {
              if (!inputName.startsWith("SUBSTACK")) continue;
              const branchNum = inputName === "SUBSTACK" ? 1 : +inputName.substring("SUBSTACK".length);
              if (!isNaN(branchNum)) {
                substacks[branchNum] = this.descendSubstack(block, inputName);
              }
            }
          }
          return new IntermediateStackBlock(StackOpcode.COMPATIBILITY_LAYER, {
            opcode: block.opcode,
            id: block.id,
            blockType,
            inputs,
            fields,
            substacks
          }, true);
        }
        analyzeLoop() {
          return !this.script.isWarp || this.script.warpTimer;
        }
        readTopBlockComment(commentId) {
          const comment = this.target.comments[commentId];
          if (!comment) {
            return;
          }
          const text = comment.text;
          for (const line of text.split("\n")) {
            if (!/^tw\b/.test(line)) {
              continue;
            }
            const flags = line.split(" ");
            for (const flag of flags) {
              switch (flag) {
                case "nocompile":
                  throw new Error("Script explicitly disables compilation");
                case "stuck":
                  this.script.warpTimer = true;
                  break;
              }
            }
            break;
          }
        }
        /**
         * @param {*} hatBlock
         * @returns {IntermediateStack}
         */
        walkHat(hatBlock) {
          const nextBlock = hatBlock.next;
          const opcode = hatBlock.opcode;
          const hatInfo = this.runtime._hats[opcode];
          if (this.thread.stackClick) {
            const opcodeFunction2 = this.runtime.getOpcodeFunction(opcode);
            if (opcodeFunction2) {
              const hat = this.descendCompatLayerStack(hatBlock);
              this.script.yields = this.script.yields || hat.yields;
              return new IntermediateStack([
                hat,
                ...this.walkStack(nextBlock).blocks
              ]);
            }
            return this.walkStack(nextBlock);
          }
          if (this.runtime.baiHatsRunByInterpreter) {
            return this.walkStack(nextBlock);
          }
          if (hatInfo.edgeActivated) {
            this.script.yields = true;
            this.script.executableHat = true;
            return new IntermediateStack([
              new IntermediateStackBlock(StackOpcode.HAT_EDGE, {
                id: hatBlock.id,
                condition: this.descendCompatLayerInput(hatBlock).toType(InputType.BOOLEAN)
              }),
              ...this.walkStack(nextBlock).blocks
            ]);
          }
          const opcodeFunction = this.runtime.getOpcodeFunction(opcode);
          if (opcodeFunction) {
            this.script.yields = true;
            this.script.executableHat = true;
            return new IntermediateStack([
              new IntermediateStackBlock(StackOpcode.HAT_PREDICATE, {
                condition: this.descendCompatLayerInput(hatBlock).toType(InputType.BOOLEAN)
              }),
              ...this.walkStack(nextBlock).blocks
            ]);
          }
          return this.walkStack(nextBlock);
        }
        /**
         * @param {string} topBlockId The ID of the top block of the script.
         * @returns {IntermediateScript}
         */
        generate(topBlockId) {
          this.blocks.populateProcedureCache();
          this.script.topBlockId = topBlockId;
          const topBlock = this.getBlockById(topBlockId);
          if (!topBlock) {
            if (this.script.isProcedure) {
              return this.script;
            }
            throw new Error("Cannot find top block");
          }
          if (topBlock.comment) {
            this.readTopBlockComment(topBlock.comment);
          }
          const hatInfo = this.runtime._hats[topBlock.opcode];
          const isHat = !!hatInfo;
          if (isHat) {
            this.script.stack = this.walkHat(topBlock);
          } else {
            let entryBlock;
            if (topBlock.opcode === "procedures_definition") {
              entryBlock = topBlock.next;
            } else {
              entryBlock = topBlockId;
            }
            if (entryBlock) {
              this.script.stack = this.walkStack(entryBlock);
            }
          }
          return this.script;
        }
      };
      var IRGenerator = class {
        constructor(thread) {
          this.thread = thread;
          this.blocks = thread.blockContainer;
          this.proceduresToCompile = /* @__PURE__ */ new Map();
          this.compilingProcedures = /* @__PURE__ */ new Map();
          this.procedures = {};
          this.analyzedProcedures = /* @__PURE__ */ new Set();
        }
        addProcedureDependencies(dependencies) {
          for (const procedureVariant of dependencies) {
            if (Object.prototype.hasOwnProperty.call(this.procedures, procedureVariant)) {
              continue;
            }
            if (this.compilingProcedures.has(procedureVariant)) {
              continue;
            }
            if (this.proceduresToCompile.has(procedureVariant)) {
              continue;
            }
            const procedureCode = parseProcedureCode(procedureVariant);
            const definition = this.blocks.getProcedureDefinition(procedureCode);
            this.proceduresToCompile.set(procedureVariant, definition);
          }
        }
        /**
         * @param {ScriptTreeGenerator} generator The generator to run.
         * @param {string} topBlockId The ID of the top block in the stack.
         * @returns {IntermediateScript} Intermediate script.
         */
        generateScriptTree(generator, topBlockId) {
          const result = generator.generate(topBlockId);
          this.addProcedureDependencies(result.dependedProcedures);
          return result;
        }
        /**
         * Recursively analyze a script and its dependencies.
         * @param {IntermediateScript} script Intermediate script.
         */
        analyzeScript(script) {
          let madeChanges = false;
          for (const procedureCode of script.dependedProcedures) {
            const procedureData = this.procedures[procedureCode];
            if (!this.analyzedProcedures.has(procedureCode)) {
              this.analyzedProcedures.add(procedureCode);
              if (this.analyzeScript(procedureData)) {
                madeChanges = true;
              }
            }
            if (procedureData.yields && !script.yields) {
              script.yields = true;
              madeChanges = true;
            }
          }
          return madeChanges;
        }
        /**
         * @returns {IntermediateRepresentation} Intermediate representation.
         */
        generate() {
          const entry = this.generateScriptTree(new ScriptTreeGenerator(this.thread), this.thread.topBlock);
          const procedureTreeCache = this.blocks._cache.compiledProcedures;
          while (this.proceduresToCompile.size > 0) {
            this.compilingProcedures = this.proceduresToCompile;
            this.proceduresToCompile = /* @__PURE__ */ new Map();
            for (const [procedureVariant, definitionId] of this.compilingProcedures.entries()) {
              if (procedureTreeCache[procedureVariant]) {
                const result = procedureTreeCache[procedureVariant];
                this.procedures[procedureVariant] = result;
                this.addProcedureDependencies(result.dependedProcedures);
              } else {
                const isWarp = parseIsWarp(procedureVariant);
                const generator = new ScriptTreeGenerator(this.thread);
                generator.setProcedureVariant(procedureVariant);
                if (isWarp) generator.enableWarp();
                const compiledProcedure = this.generateScriptTree(generator, definitionId);
                this.procedures[procedureVariant] = compiledProcedure;
                procedureTreeCache[procedureVariant] = compiledProcedure;
              }
            }
          }
          while (this.analyzeScript(entry)) {
            this.analyzedProcedures = /* @__PURE__ */ new Set();
          }
          return new IntermediateRepresentation(entry, this.procedures);
        }
      };
      module.exports = {
        ScriptTreeGenerator,
        IRGenerator
      };
    }
  });

  // vendor/turbowarp-compiler/src/compiler/iroptimizer.js
  var require_iroptimizer = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/iroptimizer.js"(exports, module) {
      var { StackOpcode, InputOpcode, InputType } = require_enums();
      var log = require_log();
      var {
        IntermediateStack,
        IntermediateInput,
        IntermediateScript,
        IntermediateRepresentation,
        IntermediateStackBlock
      } = require_intermediate();
      var TypeState = class _TypeState {
        constructor() {
          this.variables = /* @__PURE__ */ Object.create(null);
        }
        /**
         * @returns {boolean}
         */
        clear() {
          let modified = false;
          for (const varId in this.variables) {
            if (this.variables[varId] !== InputType.ANY) {
              modified = true;
              break;
            }
          }
          this.variables = /* @__PURE__ */ Object.create(null);
          return modified;
        }
        /**
         * @returns {TypeState}
         */
        clone() {
          const clone = new _TypeState();
          for (const varId in this.variables) {
            clone.variables[varId] = this.variables[varId];
          }
          return clone;
        }
        /**
         * @param {TypeState} other
         * @param {(varId: string) => InputType | 0} stateMutator
         * @returns {boolean}
         * @private
         */
        mutate(other, stateMutator) {
          let modified = false;
          for (const varId in other.variables) {
            const newValue = stateMutator(varId);
            if (newValue !== this.variables[varId]) {
              this.variables[varId] = newValue;
              modified = modified || true;
            }
          }
          for (const varId in this.variables) {
            if (!other.variables[varId]) {
              const newValue = stateMutator(varId);
              if (newValue !== this.variables[varId]) {
                this.variables[varId] = newValue;
                modified = modified || true;
              }
            }
          }
          return modified;
        }
        /**
         * @param {TypeState} other
         * @returns {boolean}
         */
        or(other) {
          return this.mutate(other, (varId) => {
            var _a, _b;
            const thisType = (_a = this.variables[varId]) != null ? _a : InputType.ANY;
            const otherType = (_b = other.variables[varId]) != null ? _b : InputType.ANY;
            return thisType | otherType;
          });
        }
        /**
         * @param {TypeState} other
         * @returns {boolean}
         */
        after(other) {
          return this.mutate(other, (varId) => {
            var _a;
            const otherType = other.variables[varId];
            if (otherType) return otherType;
            return (_a = this.variables[varId]) != null ? _a : InputType.ANY;
          });
        }
        /**
         * @param {TypeState} other
         * @returns {boolean}
         */
        overwrite(other) {
          return this.mutate(other, (varId) => {
            var _a;
            return (_a = other.variables[varId]) != null ? _a : InputType.ANY;
          });
        }
        /**
         * @param {*} variable A variable codegen object.
         * @param {InputType} type The type to set this variable to
         * @returns {boolean}
         */
        setVariableType(variable, type) {
          if (this.variables[variable.id] === type) return false;
          this.variables[variable.id] = type;
          return true;
        }
        /**
         *
         * @param {*} variable A variable codegen object.
         * @returns {InputType}
         */
        getVariableType(variable) {
          var _a;
          return (_a = this.variables[variable.id]) != null ? _a : InputType.ANY;
        }
      };
      var IROptimizer = class {
        /**
         * @param {IntermediateRepresentation} ir
         */
        constructor(ir) {
          this.ir = ir;
          this.ignoreYields = false;
          this.exitState = null;
        }
        /**
         * @param {IntermediateInput} inputBlock
         * @param {TypeState} state
         * @returns {InputType}
         */
        getInputType(inputBlock, state) {
          const inputs = inputBlock.inputs;
          switch (inputBlock.opcode) {
            case InputOpcode.VAR_GET:
              return state.getVariableType(inputs.variable);
            case InputOpcode.ADDON_CALL:
              break;
            case InputOpcode.CAST_BOOLEAN: {
              const innerType = inputs.target.type;
              if ((innerType & InputType.BOOLEAN) === innerType) return innerType;
              return InputType.BOOLEAN;
            }
            case InputOpcode.CAST_NUMBER: {
              const innerType = inputs.target.type;
              if ((innerType & InputType.NUMBER) === innerType) return innerType;
              return InputType.NUMBER;
            }
            case InputOpcode.CAST_NUMBER_INDEX: {
              const innerType = inputs.target.type;
              if ((innerType & InputType.NUMBER_INDEX) === innerType) return innerType;
              return InputType.NUMBER_INDEX;
            }
            case InputOpcode.CAST_NUMBER_OR_NAN: {
              const innerType = inputs.target.type;
              if ((innerType & InputType.NUMBER_OR_NAN) === innerType) return innerType;
              return InputType.NUMBER_OR_NAN;
            }
            case InputOpcode.CAST_STRING: {
              const innerType = inputs.target.type;
              if ((innerType & InputType.STRING) === innerType) return innerType;
              return InputType.STRING;
            }
            case InputOpcode.OP_ADD: {
              const leftType = inputs.left.type;
              const rightType = inputs.right.type;
              let resultType = 0;
              const canBeNaN = function() {
                if (leftType & InputType.NUMBER_POS_INF && rightType & InputType.NUMBER_NEG_INF) return true;
                if (leftType & InputType.NUMBER_NEG_INF && rightType & InputType.NUMBER_POS_INF) return true;
              };
              if (canBeNaN()) resultType |= InputType.NUMBER_NAN;
              const canBeFractional = function() {
                if (leftType & InputType.NUMBER_FRACT) return true;
                if (rightType & InputType.NUMBER_FRACT) return true;
              };
              const canBeFract = canBeFractional();
              const canBePos = function() {
                if (leftType & InputType.NUMBER_POS) return true;
                if (rightType & InputType.NUMBER_POS) return true;
              };
              if (canBePos()) {
                resultType |= InputType.NUMBER_POS_INT | InputType.NUMBER_POS_INF;
                if (canBeFract) resultType |= InputType.NUMBER_POS_FRACT;
              }
              const canBeNeg = function() {
                if (leftType & InputType.NUMBER_NEG) return true;
                if (rightType & InputType.NUMBER_NEG) return true;
              };
              if (canBeNeg()) {
                resultType |= InputType.NUMBER_NEG_INT | InputType.NUMBER_NEG_INF;
                if (canBeFract) resultType |= InputType.NUMBER_NEG_FRACT;
              }
              const canBeZero = function() {
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_NEG_REAL) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_ZERO) return true;
              };
              if (canBeZero()) resultType |= InputType.NUMBER_ZERO;
              const canBeNegZero = function() {
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_NEG_ZERO) return true;
              };
              if (canBeNegZero()) resultType |= InputType.NUMBER_NEG_ZERO;
              return resultType;
            }
            case InputOpcode.OP_SUBTRACT: {
              const leftType = inputs.left.type;
              const rightType = inputs.right.type;
              let resultType = 0;
              const canBeNaN = function() {
                if (leftType & InputType.NUMBER_POS_INF && rightType & InputType.NUMBER_POS_INF) return true;
                if (leftType & InputType.NUMBER_NEG_INF && rightType & InputType.NUMBER_NEG_INF) return true;
              };
              if (canBeNaN()) resultType |= InputType.NUMBER_NAN;
              const canBeFractional = function() {
                if (leftType & InputType.NUMBER_FRACT) return true;
                if (rightType & InputType.NUMBER_FRACT) return true;
              };
              const canBeFract = canBeFractional();
              const canBePos = function() {
                if (leftType & InputType.NUMBER_POS) return true;
                if (rightType & InputType.NUMBER_NEG) return true;
              };
              if (canBePos()) {
                resultType |= InputType.NUMBER_POS_INT | InputType.NUMBER_POS_INF;
                if (canBeFract) resultType |= InputType.NUMBER_POS_FRACT;
              }
              const canBeNeg = function() {
                if (leftType & InputType.NUMBER_NEG) return true;
                if (rightType & InputType.NUMBER_POS) return true;
              };
              if (canBeNeg()) {
                resultType |= InputType.NUMBER_NEG_INT | InputType.NUMBER_NEG_INF;
                if (canBeFract) resultType |= InputType.NUMBER_NEG_FRACT;
              }
              const canBeZero = function() {
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_NEG_REAL) return true;
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_NEG_ZERO) return true;
              };
              if (canBeZero()) resultType |= InputType.NUMBER_ZERO;
              const canBeNegZero = function() {
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_ZERO) return true;
              };
              if (canBeNegZero()) resultType |= InputType.NUMBER_NEG_ZERO;
              return resultType;
            }
            case InputOpcode.OP_MULTIPLY: {
              const leftType = inputs.left.type;
              const rightType = inputs.right.type;
              let resultType = 0;
              const canBeNaN = function() {
                if (leftType & InputType.NUMBER_INF && rightType & InputType.NUMBER_ANY_ZERO) return true;
                if (leftType & InputType.NUMBER_ANY_ZERO && rightType & InputType.NUMBER_INF) return true;
              };
              if (canBeNaN()) resultType |= InputType.NUMBER_NAN;
              const canBeFractional = function() {
                if (leftType & InputType.NUMBER_FRACT) return true;
                if (rightType & InputType.NUMBER_FRACT) return true;
              };
              const canBeFract = canBeFractional();
              const canBePos = function() {
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_POS) return true;
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_NEG) return true;
              };
              if (canBePos()) {
                resultType |= InputType.NUMBER_POS_INT | InputType.NUMBER_POS_INF;
                if (canBeFract) resultType |= InputType.NUMBER_POS_FRACT;
              }
              const canBeNeg = function() {
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_NEG) return true;
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_POS) return true;
              };
              if (canBeNeg()) {
                resultType |= InputType.NUMBER_NEG_INT | InputType.NUMBER_NEG_INF;
                if (canBeFract) resultType |= InputType.NUMBER_NEG_FRACT;
              }
              const canBeZero = function() {
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_NEG_REAL) return true;
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_FRACT && rightType & InputType.NUMBER_FRACT) return true;
              };
              if (canBeZero()) resultType |= InputType.NUMBER_ZERO;
              const canBeNegZero = function() {
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_NEG_REAL) return true;
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_NEG_REAL) return true;
              };
              if (canBeNegZero()) resultType |= InputType.NUMBER_NEG_ZERO;
              return resultType;
            }
            case InputOpcode.OP_DIVIDE: {
              const leftType = inputs.left.type;
              const rightType = inputs.right.type;
              let resultType = 0;
              const canBeNaN = function() {
                if (leftType & InputType.NUMBER_ANY_ZERO && rightType & InputType.NUMBER_ANY_ZERO) return true;
                if (leftType & InputType.NUMBER_INF && rightType & InputType.NUMBER_INF) return true;
                if (leftType & InputType.NUMBER_ANY_ZERO && rightType & InputType.NUMBER_NAN) return true;
              };
              if (canBeNaN()) resultType |= InputType.NUMBER_NAN;
              const canBePos = function() {
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_POS) return true;
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_NEG) return true;
              };
              if (canBePos()) resultType |= InputType.NUMBER_POS;
              const canBeNegInfinity = function() {
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_NEG_REAL) return true;
              };
              if (canBeNegInfinity()) resultType |= InputType.NUMBER_NEG_INF;
              const canBeInfinity = function() {
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_ZERO) return true;
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_NEG_ZERO) return true;
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_NEG_REAL) return true;
              };
              if (canBeInfinity()) resultType |= InputType.NUMBER_POS_INF;
              const canBeNeg = function() {
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_NEG) return true;
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_POS) return true;
              };
              if (canBeNeg()) resultType |= InputType.NUMBER_NEG;
              const canBeZero = function() {
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_POS) return true;
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_NEG) return true;
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_NEG_REAL) return true;
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_POS_INF) return true;
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_NEG_INF) return true;
              };
              if (canBeZero()) resultType |= InputType.NUMBER_ZERO;
              const canBeNegZero = function() {
                if (leftType & InputType.NUMBER_NEG_ZERO && rightType & InputType.NUMBER_POS) return true;
                if (leftType & InputType.NUMBER_ZERO && rightType & InputType.NUMBER_NEG) return true;
                if (leftType & InputType.NUMBER_NEG_REAL && rightType & InputType.NUMBER_POS_REAL) return true;
                if (leftType & InputType.NUMBER_POS_REAL && rightType & InputType.NUMBER_NEG_REAL) return true;
                if (leftType & InputType.NUMBER_POS && rightType & InputType.NUMBER_NEG_INF) return true;
                if (leftType & InputType.NUMBER_NEG && rightType & InputType.NUMBER_POS_INF) return true;
              };
              if (canBeNegZero()) resultType |= InputType.NUMBER_NEG_ZERO;
              return resultType;
            }
          }
          return inputBlock.type;
        }
        /**
         * @param {IntermediateInput} inputBlock
         * @param {TypeState} state
         * @returns {boolean}
         * @private
         */
        analyzeInputBlock(inputBlock, state) {
          const inputs = inputBlock.inputs;
          let modified = this.analyzeInputs(inputs, state);
          const newType = this.getInputType(inputBlock, state);
          modified = modified || newType !== inputBlock.type;
          inputBlock.type = newType;
          switch (inputBlock.opcode) {
            case InputOpcode.ADDON_CALL:
              modified = state.clear() || modified;
              break;
            case InputOpcode.PROCEDURE_CALL: {
              modified = this.analyzeInputs(inputs.inputs, state) || modified;
              const script = this.ir.procedures[inputs.variant];
              if (!script || !script.cachedAnalysisEndState) {
                modified = state.clear() || modified;
              } else if (script.yields) {
                modified = state.overwrite(script.cachedAnalysisEndState) || modified;
              } else {
                modified = state.after(script.cachedAnalysisEndState) || modified;
              }
              break;
            }
          }
          return modified;
        }
        /**
         * @param {Object<any, any>} inputs
         * @param {TypeState} state
         * @returns {boolean} modified
         */
        analyzeInputs(inputs, state) {
          let modified = false;
          for (const inputName in inputs) {
            const input = inputs[inputName];
            if (input instanceof IntermediateInput) {
              modified = this.analyzeInputBlock(input, state) || modified;
            }
          }
          return modified;
        }
        /**
         * @param {TypeState} state
         */
        addPossibleExitState(state) {
          if (this.exitState === null) {
            this.exitState = state.clone();
            return;
          }
          this.exitState.or(state);
        }
        /**
         * @param {IntermediateStackBlock} stackBlock
         * @param {TypeState} state
         * @returns {boolean}
         * @private
         */
        analyzeStackBlock(stackBlock, state) {
          const inputs = stackBlock.inputs;
          let modified = false;
          if (stackBlock.ignoreState) {
            state = state.clone();
          }
          switch (stackBlock.opcode) {
            case StackOpcode.VAR_SET:
              modified = this.analyzeInputs(inputs, state) || modified;
              modified = state.setVariableType(inputs.variable, inputs.value.type) || modified;
              break;
            case StackOpcode.CONTROL_WHILE:
            case StackOpcode.CONTROL_FOR:
              modified = this.analyzeInputs(inputs, state) || modified;
              modified = this.analyzeLoopedStack(inputs.do, state, stackBlock, true) || modified;
              break;
            case StackOpcode.CONTROL_REPEAT:
              modified = this.analyzeInputs(inputs, state) || modified;
              modified = this.analyzeLoopedStack(inputs.do, state, stackBlock, false) || modified;
              break;
            case StackOpcode.CONTROL_IF_ELSE: {
              modified = this.analyzeInputs(inputs, state) || modified;
              const trueState = state.clone();
              modified = this.analyzeStack(inputs.whenTrue, trueState) || modified;
              modified = this.analyzeStack(inputs.whenFalse, state) || modified;
              modified = state.or(trueState) || modified;
              break;
            }
            case StackOpcode.CONTROL_STOP_SCRIPT:
            case StackOpcode.PROCEDURE_RETURN: {
              modified = this.analyzeInputs(inputs, state) || modified;
              this.addPossibleExitState(state);
              break;
            }
            case StackOpcode.CONTROL_WAIT_UNTIL: {
              modified = state.clear() || modified;
              modified = this.analyzeInputs(inputs, state) || modified;
              break;
            }
            case StackOpcode.PROCEDURE_CALL: {
              modified = this.analyzeInputs(inputs, state) || modified;
              modified = this.analyzeInputs(inputs.inputs, state) || modified;
              const script = this.ir.procedures[inputs.variant];
              if (!script || !script.cachedAnalysisEndState) {
                modified = state.clear() || modified;
              } else if (script.yields) {
                modified = state.overwrite(script.cachedAnalysisEndState) || modified;
              } else {
                modified = state.after(script.cachedAnalysisEndState) || modified;
              }
              break;
            }
            case StackOpcode.COMPATIBILITY_LAYER: {
              modified = this.analyzeInputs(inputs, state) || modified;
              this.analyzeInputs(inputs.inputs, state);
              for (const substackName in inputs.substacks) {
                const newState = state.clone();
                modified = this.analyzeStack(inputs.substacks[substackName], newState) || modified;
                modified = state.or(newState) || modified;
              }
              break;
            }
            default:
              modified = this.analyzeInputs(inputs, state) || modified;
              break;
          }
          return modified;
        }
        /**
         * @param {IntermediateStack?} stack
         * @param {TypeState} state
         * @returns {boolean}
         * @private
         */
        analyzeStack(stack, state) {
          if (!stack) return false;
          let modified = false;
          for (const stackBlock of stack.blocks) {
            let stateChanged = this.analyzeStackBlock(stackBlock, state);
            if (!stackBlock.ignoreState) {
              if (stackBlock.yields && !this.ignoreYields) stateChanged = state.clear() || stateChanged;
              if (stateChanged) {
                if (stackBlock.exitState) stackBlock.exitState.or(state);
                else stackBlock.exitState = state.clone();
                modified = true;
              }
            }
          }
          return modified;
        }
        /**
         * @param {IntermediateStack} stack
         * @param {TypeState} state
         * @param {IntermediateStackBlock} block
         * @param {boolean} willReevaluateInputs
         * @returns {boolean}
         * @private
         */
        analyzeLoopedStack(stack, state, block, willReevaluateInputs) {
          let modified = false;
          if (block.yields && !this.ignoreYields) {
            modified = state.clear();
            if (willReevaluateInputs) {
              modified = this.analyzeInputs(block.inputs, state) || modified;
            }
            block.entryState = state.clone();
            block.exitState = state.clone();
            return this.analyzeStack(stack, state) || modified;
          }
          let iterations = 0;
          let keepLooping;
          do {
            if (iterations > 1e4) {
              log.error("analyzeLoopedStack stuck in likely infinite loop; quitting", block, state);
              modified = state.clear();
              block.entryState = state.clone();
              block.exitState = state.clone();
              modified = this.analyzeInputs(block.inputs, state) || modified;
              return this.analyzeStack(stack, state) || modified;
            }
            iterations++;
            const newState = state.clone();
            modified = this.analyzeStack(stack, newState) || modified;
            modified = (keepLooping = state.or(newState)) || modified;
            if (willReevaluateInputs) {
              modified = this.analyzeInputs(block.inputs, state) || modified;
            }
          } while (keepLooping);
          block.entryState = state.clone();
          return modified;
        }
        /**
         * @param {IntermediateInput} input
         * @param {TypeState} state
         * @returns {IntermediateInput}
         * @private
         */
        optimizeInput(input, state) {
          for (const inputKey in input.inputs) {
            const inputInput = input.inputs[inputKey];
            if (inputInput instanceof IntermediateInput) {
              input.inputs[inputKey] = this.optimizeInput(inputInput, state);
            }
          }
          switch (input.opcode) {
            case InputOpcode.CAST_BOOLEAN: {
              const targetType = input.inputs.target.type;
              if ((targetType & InputType.BOOLEAN) === targetType) {
                return input.inputs.target;
              }
              return input;
            }
            case InputOpcode.CAST_NUMBER: {
              const targetType = input.inputs.target.type;
              if ((targetType & InputType.NUMBER) === targetType) {
                return input.inputs.target;
              }
              return input;
            }
            case InputOpcode.CAST_NUMBER_INDEX: {
              const targetType = input.inputs.target.type;
              if ((targetType & InputType.NUMBER_INDEX) === targetType) {
                return input.inputs.target;
              }
              return input;
            }
            case InputOpcode.CAST_NUMBER_OR_NAN: {
              const targetType = input.inputs.target.type;
              if ((targetType & InputType.NUMBER_OR_NAN) === targetType) {
                return input.inputs.target;
              }
              return input;
            }
            case InputOpcode.CAST_STRING: {
              const targetType = input.inputs.target.type;
              if ((targetType & InputType.STRING) === targetType) {
                return input.inputs.target;
              }
              return input;
            }
          }
          return input;
        }
        /**
         * @param {IntermediateStack?} stack
         * @param {TypeState} state The state of the project before this stack is run.
         * @private
         */
        optimizeStack(stack, state) {
          if (!stack) return;
          for (const stackBlock of stack.blocks) {
            if (stackBlock.entryState) state = stackBlock.entryState;
            for (const inputKey in stackBlock.inputs) {
              const input = stackBlock.inputs[inputKey];
              if (input instanceof IntermediateInput) {
                stackBlock.inputs[inputKey] = this.optimizeInput(input, state);
              } else if (input instanceof IntermediateStack) {
                this.optimizeStack(input, state);
              }
            }
            if (stackBlock.exitState) {
              state = stackBlock.exitState;
            }
          }
        }
        /**
         * @param {IntermediateScript} script
         * @param {Set<string>} alreadyOptimized
         * @private
         */
        optimizeScript(script, alreadyOptimized) {
          if (script.isProcedure) {
            if (alreadyOptimized.has(script.procedureVariant)) {
              return;
            }
            alreadyOptimized.add(script.procedureVariant);
          }
          for (const procVariant of script.dependedProcedures) {
            this.optimizeScript(this.ir.procedures[procVariant], alreadyOptimized);
          }
          this.exitState = null;
          const exitState = new TypeState();
          this.analyzeStack(script.stack, exitState);
          this.addPossibleExitState(exitState);
          script.cachedAnalysisEndState = this.exitState;
          this.optimizeStack(script.stack, new TypeState());
        }
        optimize() {
          this.optimizeScript(this.ir.entry, /* @__PURE__ */ new Set());
        }
      };
      module.exports = {
        IROptimizer,
        TypeState
      };
    }
  });

  // vendor/turbowarp-compiler/src/compiler/variable-pool.js
  var require_variable_pool = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/variable-pool.js"(exports, module) {
      var VariablePool = class {
        /**
         * @param {string} prefix The prefix at the start of the variable name.
         */
        constructor(prefix) {
          if (prefix.trim().length === 0) {
            throw new Error("prefix cannot be empty");
          }
          this.prefix = prefix;
          this.count = 0;
        }
        next() {
          return `${this.prefix}${this.count++}`;
        }
      };
      module.exports = VariablePool;
    }
  });

  // vendor/turbowarp-compiler/src/util/timer.js
  var require_timer = __commonJS({
    "vendor/turbowarp-compiler/src/util/timer.js"(exports, module) {
      var Timer = class _Timer {
        constructor(nowObj = _Timer.nowObj) {
          this.startTime = 0;
          this.nowObj = nowObj;
        }
        /**
         * Disable use of self.performance for now as it results in lower performance
         * However, instancing it like below (caching the self.performance to a local variable) negates most of the issues.
         * @type {boolean}
         */
        static get USE_PERFORMANCE() {
          return false;
        }
        /**
         * Legacy object to allow for us to call now to get the old style date time (for backwards compatibility)
         * @deprecated This is only called via the nowObj.now() if no other means is possible...
         */
        static get legacyDateCode() {
          return {
            now: function() {
              return (/* @__PURE__ */ new Date()).getTime();
            }
          };
        }
        /**
         * Use this object to route all time functions through single access points.
         */
        static get nowObj() {
          if (_Timer.USE_PERFORMANCE && typeof self !== "undefined" && self.performance && "now" in self.performance) {
            return self.performance;
          } else if (Date.now) {
            return Date;
          }
          return _Timer.legacyDateCode;
        }
        /**
         * Return the currently known absolute time, in ms precision.
         * @returns {number} ms elapsed since 1 January 1970 00:00:00 UTC.
         */
        time() {
          return this.nowObj.now();
        }
        /**
         * Start a timer for measuring elapsed time,
         * at the most accurate precision possible.
         */
        start() {
          this.startTime = this.nowObj.now();
        }
        timeElapsed() {
          return this.nowObj.now() - this.startTime;
        }
        /**
         * Call a handler function after a specified amount of time has elapsed.
         * @param {function} handler - function to call after the timeout
         * @param {number} timeout - number of milliseconds to delay before calling the handler
         * @returns {number} - the ID of the new timeout
         */
        setTimeout(handler, timeout) {
          return global.setTimeout(handler, timeout);
        }
        /**
         * Clear a timeout from the pending timeout pool.
         * @param {number} timeoutId - the ID returned by `setTimeout()`
         * @memberof Timer
         */
        clearTimeout(timeoutId) {
          global.clearTimeout(timeoutId);
        }
      };
      module.exports = Timer;
    }
  });

  // vendor/turbowarp-compiler/src/engine/block-utility.js
  var require_block_utility = __commonJS({
    "vendor/turbowarp-compiler/src/engine/block-utility.js"(exports, module) {
      var Thread = { STATUS_RUNNING: 0, STATUS_PROMISE_WAIT: 1, STATUS_YIELD: 2, STATUS_YIELD_TICK: 3, STATUS_DONE: 4 };
      var Timer = require_timer();
      var BlockUtility = class {
        constructor(sequencer = null, thread = null) {
          this.sequencer = sequencer;
          this.thread = thread;
          this._nowObj = {
            now: () => this.sequencer.runtime.currentMSecs
          };
        }
        /**
         * The target the primitive is working on.
         * @type {Target}
         */
        get target() {
          return this.thread.target;
        }
        /**
         * The runtime the block primitive is running in.
         * @type {Runtime}
         */
        get runtime() {
          return this.sequencer.runtime;
        }
        /**
         * Use the runtime's currentMSecs value as a timestamp value for now
         * This is useful in some cases where we need compatibility with Scratch 2
         * @type {function}
         */
        get nowObj() {
          if (this.runtime) {
            return this._nowObj;
          }
          return null;
        }
        /**
         * The stack frame used by loop and other blocks to track internal state.
         * @type {object}
         */
        get stackFrame() {
          const frame = this.thread.peekStackFrame();
          if (frame.executionContext === null) {
            frame.executionContext = {};
          }
          return frame.executionContext;
        }
        /**
         * Check the stack timer and return a boolean based on whether it has finished or not.
         * @return {boolean} - true if the stack timer has finished.
         */
        stackTimerFinished() {
          const timeElapsed = this.stackFrame.timer.timeElapsed();
          if (timeElapsed < this.stackFrame.duration) {
            return false;
          }
          return true;
        }
        /**
         * Check if the stack timer needs initialization.
         * @return {boolean} - true if the stack timer needs to be initialized.
         */
        stackTimerNeedsInit() {
          return !this.stackFrame.timer;
        }
        /**
         * Create and start a stack timer
         * @param {number} duration - a duration in milliseconds to set the timer for.
         */
        startStackTimer(duration) {
          if (this.nowObj) {
            this.stackFrame.timer = new Timer(this.nowObj);
          } else {
            this.stackFrame.timer = new Timer();
          }
          this.stackFrame.timer.start();
          this.stackFrame.duration = duration;
        }
        /**
         * Set the thread to yield.
         */
        yield() {
          this.thread.status = Thread.STATUS_YIELD;
        }
        /**
         * Set the thread to yield until the next tick of the runtime.
         */
        yieldTick() {
          this.thread.status = Thread.STATUS_YIELD_TICK;
        }
        /**
         * Start a branch in the current block.
         * @param {number} branchNum Which branch to step to (i.e., 1, 2).
         * @param {boolean} isLoop Whether this block is a loop.
         */
        startBranch(branchNum, isLoop) {
          this.sequencer.stepToBranch(this.thread, branchNum, isLoop);
        }
        /**
         * Stop all threads.
         */
        stopAll() {
          this.sequencer.runtime.stopAll();
        }
        /**
         * Stop threads other on this target other than the thread holding the
         * executed block.
         */
        stopOtherTargetThreads() {
          this.sequencer.runtime.stopForTarget(this.thread.target, this.thread);
        }
        /**
         * Stop this thread.
         */
        stopThisScript() {
          this.thread.stopThisScript();
        }
        /**
         * Start a specified procedure on this thread.
         * @param {string} procedureCode Procedure code for procedure to start.
         */
        startProcedure(procedureCode) {
          this.sequencer.stepToProcedure(this.thread, procedureCode);
        }
        /**
         * Get names and ids of parameters for the given procedure.
         * @param {string} procedureCode Procedure code for procedure to query.
         * @return {Array.<string>} List of param names for a procedure.
         */
        getProcedureParamNamesAndIds(procedureCode) {
          return this.thread.target.blocks.getProcedureParamNamesAndIds(procedureCode);
        }
        /**
         * Get names, ids, and defaults of parameters for the given procedure.
         * @param {string} procedureCode Procedure code for procedure to query.
         * @return {Array.<string>} List of param names for a procedure.
         */
        getProcedureParamNamesIdsAndDefaults(procedureCode) {
          return this.thread.target.blocks.getProcedureParamNamesIdsAndDefaults(procedureCode);
        }
        /**
         * Initialize procedure parameters in the thread before pushing parameters.
         */
        initParams() {
          this.thread.initParams();
        }
        /**
         * Store a procedure parameter value by its name.
         * @param {string} paramName The procedure's parameter name.
         * @param {*} paramValue The procedure's parameter value.
         */
        pushParam(paramName, paramValue) {
          this.thread.pushParam(paramName, paramValue);
        }
        /**
         * Retrieve the stored parameter value for a given parameter name.
         * @param {string} paramName The procedure's parameter name.
         * @return {*} The parameter's current stored value.
         */
        getParam(paramName) {
          return this.thread.getParam(paramName);
        }
        /**
         * Start all relevant hats.
         * @param {!string} requestedHat Opcode of hats to start.
         * @param {object=} optMatchFields Optionally, fields to match on the hat.
         * @param {Target=} optTarget Optionally, a target to restrict to.
         * @return {Array.<Thread>} List of threads started by this function.
         */
        startHats(requestedHat, optMatchFields, optTarget) {
          const callerThread = this.thread;
          const callerSequencer = this.sequencer;
          const result = this.sequencer.runtime.startHats(requestedHat, optMatchFields, optTarget);
          this.thread = callerThread;
          this.sequencer = callerSequencer;
          return result;
        }
        /**
         * Query a named IO device.
         * @param {string} device The name of like the device, like keyboard.
         * @param {string} func The name of the device's function to query.
         * @param {Array.<*>} args Arguments to pass to the device's function.
         * @return {*} The expected output for the device's function.
         */
        ioQuery(device, func, args) {
          if (this.sequencer.runtime.ioDevices[device] && this.sequencer.runtime.ioDevices[device][func]) {
            const devObject = this.sequencer.runtime.ioDevices[device];
            return devObject[func].apply(devObject, args);
          }
        }
      };
      module.exports = BlockUtility;
    }
  });

  // vendor/turbowarp-compiler/src/compiler/compat-block-utility.js
  var require_compat_block_utility = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/compat-block-utility.js"(exports, module) {
      var BlockUtility = require_block_utility();
      var CompatibilityLayerBlockUtility = class extends BlockUtility {
        constructor() {
          super();
          this._stackFrame = {};
          this._startedBranch = null;
        }
        get stackFrame() {
          var _a;
          return (_a = this.thread) == null ? void 0 : _a.compatibilityStackFrame;
        }
        startBranch(branchNumber, isLoop) {
          this._startedBranch = [branchNumber, isLoop];
        }
        startProcedure() {
          throw new Error("startProcedure is not supported by this BlockUtility");
        }
        // Parameters are not used by compiled scripts.
        initParams() {
          throw new Error("initParams is not supported by this BlockUtility");
        }
        pushParam() {
          throw new Error("pushParam is not supported by this BlockUtility");
        }
        getParam() {
          throw new Error("getParam is not supported by this BlockUtility");
        }
        init(thread, fakeBlockId, stackFrame) {
          this.thread = thread;
          this.sequencer = thread.target.runtime.sequencer;
          this._startedBranch = null;
          if (thread.isCompiled) thread.stack[0] = fakeBlockId;
          thread.compatibilityStackFrame = stackFrame;
        }
      };
      module.exports = new CompatibilityLayerBlockUtility();
    }
  });

  // vendor/turbowarp-compiler/src/compiler/jsexecute.js
  var require_jsexecute = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/jsexecute.js"(exports, module) {
      var RETIRE_MAGIC = 1;
      var globalState = {
        Timer: require_timer(),
        Cast: require_cast(),
        log: require_log(),
        blockUtility: require_compat_block_utility(),
        /** @type{import("../engine/thread")?} */
        thread: null
      };
      var baseRuntime = "";
      var runtimeFunctions = {};
      baseRuntime += `let stuckCounter = 0;
const isStuck = () => {
    // The real time is not checked on every call for performance.
    stuckCounter++;
    if (stuckCounter === 100) {
        stuckCounter = 0;
        return globalState.thread.target.runtime.sequencer.timer.timeElapsed() > 500;
    }
    return false;
};`;
      runtimeFunctions.startHats = `const startHats = (requestedHat, optMatchFields) => {
    const thread = globalState.thread;
    const threads = thread.target.runtime.startHats(requestedHat, optMatchFields);
    return threads;
}`;
      runtimeFunctions.waitThreads = `const waitThreads = function*(threads) {
    const thread = globalState.thread;
    const runtime = thread.target.runtime;

    while (true) {
        // determine whether any threads are running
        let anyRunning = false;
        for (let i = 0; i < threads.length; i++) {
            if (runtime.threads.indexOf(threads[i]) !== -1) {
                anyRunning = true;
                break;
            }
        }
        if (!anyRunning) {
            // all threads are finished, can resume
            return;
        }

        let allWaiting = true;
        for (let i = 0; i < threads.length; i++) {
            if (!runtime.isWaitingThread(threads[i])) {
                allWaiting = false;
                break;
            }
        }
        if (allWaiting) {
            thread.status = 3; // STATUS_YIELD_TICK
        }

        yield;
    }
}`;
      runtimeFunctions.executeInCompatibilityLayer = `let hasResumedFromPromise = false;
const waitPromise = function*(promise) {
    const thread = globalState.thread;
    let returnValue;

    // enter STATUS_PROMISE_WAIT and yield
    // this will stop script execution until the promise handlers reset the thread status
    // because promise handlers might execute immediately, configure thread.status here
    thread.status = 1; // STATUS_PROMISE_WAIT

    promise
        .then(value => {
            returnValue = value;
            thread.status = 0; // STATUS_RUNNING
        }, error => {
            thread.status = 0; // STATUS_RUNNING
            globalState.log.warn('Promise rejected in compiled script:', error);
            returnValue = '' + error;
            thread.status = 0; // STATUS_RUNNING
        });

    yield;

    return returnValue;
};
const isPromise = value => (
    // see engine/execute.js
    value !== null &&
    typeof value === 'object' &&
    typeof value.then === 'function'
);
const executeInCompatibilityLayer = function*(inputs, blockFunction, isWarp, useFlags, blockId, branchInfo) {
    const thread = globalState.thread;
    const blockUtility = globalState.blockUtility;
    const stackFrame = branchInfo ? branchInfo.stackFrame : {};

    const finish = (returnValue) => {
        if (branchInfo) {
            if (typeof returnValue === 'undefined' && blockUtility._startedBranch) {
                branchInfo.isLoop = blockUtility._startedBranch[1];
                return blockUtility._startedBranch[0];
            }
            branchInfo.isLoop = branchInfo.defaultIsLoop;
            return returnValue;
        }
        return returnValue;
    };

    const executeBlock = () => {
        blockUtility.init(thread, blockId, stackFrame);
        return blockFunction(inputs, blockUtility);
    };

    let returnValue = executeBlock();
    if (isPromise(returnValue)) {
        returnValue = finish(yield* waitPromise(returnValue));
        if (useFlags) hasResumedFromPromise = true;
        return returnValue;
    }

    if (thread.status === 1 /* STATUS_PROMISE_WAIT */ || thread.status === 4 /* STATUS_DONE */) {
        // Something external is forcing us to stop
        yield;
        // Make up a return value because whatever is forcing us to stop can't specify one
        return '';
    }

    while (thread.status === 2 /* STATUS_YIELD */ || thread.status === 3 /* STATUS_YIELD_TICK */) {
        // Yielded threads will run next iteration.
        if (thread.status === 2 /* STATUS_YIELD */) {
            thread.status = 0; // STATUS_RUNNING
            // Yield back to the event loop when stuck or not in warp mode.
            if (!isWarp || isStuck()) {
                yield;
            }
        } else {
            // status is STATUS_YIELD_TICK, always yield to the event loop
            yield;
        }

        returnValue = executeBlock();
        if (isPromise(returnValue)) {
            returnValue = finish(yield* waitPromise(returnValue));
            if (useFlags) hasResumedFromPromise = true;
            return returnValue;
        }

        if (thread.status === 1 /* STATUS_PROMISE_WAIT */ || thread.status === 4 /* STATUS_DONE */) {
            yield;
            return finish('');
        }
    }

    // todo: do we have to do anything extra if status is STATUS_DONE?

    return finish(returnValue);
}`;
      runtimeFunctions.createBranchInfo = `const createBranchInfo = (isLoop) => ({
    defaultIsLoop: isLoop,
    isLoop: false,
    branch: 0,
    stackFrame: {}
});`;
      runtimeFunctions.retire = `const retire = () => {
    const thread = globalState.thread;
    thread.target.runtime.sequencer.retireThread(thread);
}`;
      runtimeFunctions.toBoolean = `const toBoolean = value => {
    if (typeof value === 'boolean') {
        return value;
    }
    if (typeof value === 'string') {
        if (value === '' || value === '0' || value.toLowerCase() === 'false') {
            return false;
        }
        return true;
    }
    return !!value;
}`;
      runtimeFunctions.limitPrecision = `const limitPrecision = value => {
    const rounded = Math.round(value);
    const delta = value - rounded;
    return (Math.abs(delta) < 1e-9) ? rounded : value;
}`;
      baseRuntime += `const isNotActuallyZero = val => {
    if (typeof val !== 'string') return false;
    for (let i = 0; i < val.length; i++) {
        const code = val.charCodeAt(i);
        if ((code >= 48 && code <= 57) || code === 9) {
            return false;
        }
    }
    return true;
};`;
      baseRuntime += `const compareEqualSlow = (v1, v2) => {
    const n1 = +v1;
    if (n1 !== n1 || (n1 === 0 && isNotActuallyZero(v1))) return ('' + v1).toLowerCase() === ('' + v2).toLowerCase();
    const n2 = +v2;
    if (n2 !== n2 || (n2 === 0 && isNotActuallyZero(v2))) return ('' + v1).toLowerCase() === ('' + v2).toLowerCase();
    return n1 === n2;
};
const compareEqual = (v1, v2) => (typeof v1 === 'number' && typeof v2 === 'number' && v1 === v1 && v2 === v2 || v1 === v2) ? v1 === v2 : compareEqualSlow(v1, v2);`;
      baseRuntime += `const listFind = (list, item) => {
    const itemNumber = +item;
    const itemString = ('' + item).toLowerCase();
    if (itemNumber !== itemNumber || (itemNumber === 0 && isNotActuallyZero(item))) {
        for (let i = 0; i < list.length; i++) {
            const value = list[i];
            if (value === item || ('' + value).toLowerCase() === itemString) {
                return i;
            }
        }
        return -1;
    }
    for (let i = 0; i < list.length; i++) {
        const value = list[i];
        const n = +value;
        if (n !== n || (n === 0 && isNotActuallyZero(value))) {
            if (('' + value).toLowerCase() === itemString) {
                return i;
            }
        } else if (n === itemNumber) {
            return i;
        }
    }
    return -1;
};`;
      runtimeFunctions.compareGreaterThan = `const compareGreaterThanSlow = (v1, v2) => {
    let n1 = +v1;
    let n2 = +v2;
    if (n1 === 0 && isNotActuallyZero(v1)) {
        n1 = NaN;
    } else if (n2 === 0 && isNotActuallyZero(v2)) {
        n2 = NaN;
    }
    if (n1 !== n1 || n2 !== n2) {
        const s1 = ('' + v1).toLowerCase();
        const s2 = ('' + v2).toLowerCase();
        return s1 > s2;
    }
    return n1 > n2;
};
const compareGreaterThan = (v1, v2) => typeof v1 === 'number' && typeof v2 === 'number' && v1 === v1 ? v1 > v2 : compareGreaterThanSlow(v1, v2)`;
      runtimeFunctions.compareLessThan = `const compareLessThanSlow = (v1, v2) => {
    let n1 = +v1;
    let n2 = +v2;
    if (n1 === 0 && isNotActuallyZero(v1)) {
        n1 = NaN;
    } else if (n2 === 0 && isNotActuallyZero(v2)) {
        n2 = NaN;
    }
    if (n1 !== n1 || n2 !== n2) {
        const s1 = ('' + v1).toLowerCase();
        const s2 = ('' + v2).toLowerCase();
        return s1 < s2;
    }
    return n1 < n2;
};
const compareLessThan = (v1, v2) => typeof v1 === 'number' && typeof v2 === 'number' && v2 === v2 ? v1 < v2 : compareLessThanSlow(v1, v2)`;
      runtimeFunctions.randomInt = `const randomInt = (low, high) => low + Math.floor(Math.random() * ((high + 1) - low))`;
      runtimeFunctions.randomFloat = `const randomFloat = (low, high) => (Math.random() * (high - low)) + low`;
      runtimeFunctions.timer = `const timer = () => {
    const t = new globalState.Timer({
        now: () => globalState.thread.target.runtime.currentMSecs
    });
    t.start();
    return t;
}`;
      runtimeFunctions.daysSince2000 = `const daysSince2000 = () => (Date.now() - 946684800000) / (24 * 60 * 60 * 1000)`;
      runtimeFunctions.distance = `const distance = menu => {
    const thread = globalState.thread;
    if (thread.target.isStage) return 10000;

    let targetX = 0;
    let targetY = 0;
    if (menu === '_mouse_') {
        targetX = thread.target.runtime.ioDevices.mouse.getScratchX();
        targetY = thread.target.runtime.ioDevices.mouse.getScratchY();
    } else {
        const distTarget = thread.target.runtime.getSpriteTargetByName(menu);
        if (!distTarget) return 10000;
        targetX = distTarget.x;
        targetY = distTarget.y;
    }

    const dx = thread.target.x - targetX;
    const dy = thread.target.y - targetY;
    return Math.sqrt((dx * dx) + (dy * dy));
}`;
      baseRuntime += `const listIndexSlow = (index, length) => {
    if (index === 'last') {
        return length - 1;
    } else if (index === 'random' || index === 'any') {
        if (length > 0) {
            return (Math.random() * length) | 0;
        }
        return -1;
    }
    index = (+index || 0) | 0;
    if (index < 1 || index > length) {
        return -1;
    }
    return index - 1;
};
const listIndex = (index, length) => {
    if (typeof index !== 'number') {
      return listIndexSlow(index, length);
    }
    index = index | 0;
    return index < 1 || index > length ? -1 : index - 1;
};`;
      runtimeFunctions.listGet = `const listGetSlow = (list, idx) => {
    const index = listIndex(idx, list.length);
    if (index === -1) {
        return '';
    }
    return list[index];
};
const listGet = (list, idx) => {
    if (typeof idx === 'number' && idx >= 1) {
        const item = list[(idx | 0) - 1];
        return item === undefined ? '' : item;
    }
    return listGetSlow(list, idx);
}`;
      runtimeFunctions.listReplace = `const listReplaceSlow = (list, idx, value) => {
    const index = listIndex(idx, list.value.length);
    if (index === -1) {
        return;
    }
    list.value[index] = value;
    list._monitorUpToDate = false;
};
const listReplace = (list, idx, value) => {
    if (typeof idx === 'number' && idx >= 1 && idx <= list.value.length) {
        list.value[(idx | 0) - 1] = value;
        list._monitorUpToDate = false;
    } else {
        listReplaceSlow(list, idx, value);
    }
}`;
      runtimeFunctions.listInsert = `const listInsert = (list, idx, value) => {
    const index = listIndex(idx, list.value.length + 1);
    if (index === -1) {
        return;
    }
    list.value.splice(index, 0, value);
    list._monitorUpToDate = false;
}`;
      runtimeFunctions.listDelete = `const listDelete = (list, idx) => {
    if (idx === 'all') {
        list.value = [];
        return;
    }
    const index = listIndex(idx, list.value.length);
    if (index === -1) {
        return;
    }
    if (index === 0) {
        list.value.shift();
    } else if (index === list.value.length - 1) {
        list.value.pop();
    } else {
        list.value.splice(index, 1);
    }
    list._monitorUpToDate = false;
}`;
      runtimeFunctions.listContains = `const listContains = (list, item) => {
    // TODO: evaluate whether indexOf is worthwhile here
    if (list.value.indexOf(item) !== -1) {
        return true;
    }
    return listFind(list.value, item) !== -1;
}`;
      runtimeFunctions.listContents = `const listContents = list => {
    for (let i = 0; i < list.value.length; i++) {
        const listItem = list.value[i];
        // this is an intentional break from what scratch 3 does to address our automatic string -> number conversions
        // it fixes more than it breaks
        if ((listItem + '').length !== 1) {
            return list.value.join(' ');
        }
    }
    return list.value.join('');
}`;
      runtimeFunctions.colorToList = `const colorToList = color => globalState.Cast.toRgbColorList(color)`;
      runtimeFunctions.mod = `const mod = (n, modulus) => {
    let result = n % modulus;
    if (result / modulus < 0) result += modulus;
    return result;
}`;
      runtimeFunctions.tan = `const tan = (angle) => {
    angle = angle % 360;
    switch (angle) {
    case -270: case 90: return Infinity;
    case -90: case 270: return -Infinity;
    }
    return Math.round(Math.tan((Math.PI * angle) / 180) * 1e10) / 1e10;
}`;
      runtimeFunctions.yieldThenCall = `const yieldThenCall = function* (callback, ...args) {
    yield;
    return callback(...args);
}`;
      runtimeFunctions.yieldThenCallGenerator = `const yieldThenCallGenerator = function* (callback, ...args) {
    yield;
    return yield* callback(...args);
}`;
      var execute = (thread) => {
        try {
          globalState.thread = thread;
          if (thread.compiledFunction) {
            thread.compiledFunction();
          } else {
            thread.generator.next();
          }
        } catch (e) {
          if (e !== RETIRE_MAGIC) {
            throw e;
          }
        }
      };
      var threadStack = [];
      var saveGlobalState = () => {
        threadStack.push(globalState.thread);
      };
      var restoreGlobalState = () => {
        globalState.thread = threadStack.pop();
      };
      var insertRuntime = (source) => {
        let result = baseRuntime;
        for (const functionName of Object.keys(runtimeFunctions)) {
          if (source.includes(functionName)) {
            result += `${runtimeFunctions[functionName]};`;
          }
        }
        result += `return ${source}`;
        return result;
      };
      var scopedEval = (source) => {
        const withRuntime = insertRuntime(source);
        try {
          return new Function("globalState", withRuntime)(globalState);
        } catch (e) {
          globalState.log.error("was unable to compile script", withRuntime);
          throw e;
        }
      };
      execute.scopedEval = scopedEval;
      execute.runtimeFunctions = runtimeFunctions;
      execute.saveGlobalState = saveGlobalState;
      execute.restoreGlobalState = restoreGlobalState;
      execute.RETIRE_MAGIC = RETIRE_MAGIC;
      module.exports = execute;
    }
  });

  // vendor/turbowarp-compiler/src/compiler/environment.js
  var require_environment = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/environment.js"(exports, module) {
      var supportsNullishCoalescing = () => {
        try {
          const fn = new Function("undefined ?? 3");
          return true;
        } catch (e) {
          return false;
        }
      };
      module.exports = {
        supportsNullishCoalescing: supportsNullishCoalescing()
      };
    }
  });

  // vendor/turbowarp-compiler/src/engine/tw-sampler.js
  var require_tw_sampler = __commonJS({
    "vendor/turbowarp-compiler/src/engine/tw-sampler.js"(exports, module) {
      var _Sampler = class _Sampler {
        constructor(runtime) {
          this.runtime = runtime;
          this.pc = null;
          this.enableBasic = false;
          this.enableCommands = false;
          this.locations = [];
          this.blockLocations = /* @__PURE__ */ new Map();
        }
        /**
         * Only checks sampling-time requirements. It doesn't check that a Worker will have required high-precision
         * wait APIs for doing a reasonable timer, or that performance.now() will be precise enough.
         * @returns {boolean}
         */
        isAvailable() {
          return typeof SharedArrayBuffer === "function";
        }
        /**
         * Change enableness for newly-started scripts.
         * Do not call during a VM step. It must be called between.
         * @param {number} level See LEVEL_* constants.
         */
        setEnabled(level) {
          if (level > 0 && !this.isAvailable()) {
            throw new Error("Sampler is not available");
          }
          if (this.pc === null && level > 0) {
            this.pc = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
          }
          this.enableBasic = level >= _Sampler.LEVEL_BASIC;
          this.enableCommands = level >= _Sampler.LEVEL_COMMANDS;
          this.runtime.resetAllCaches();
        }
        /**
         * @param {string} spriteId ID of the original target (not a clone) that owns the block.
         * @param {string} blockId
         * @returns {number} Location ID. Same block always gets the same ID.
         */
        blockToLocation(spriteId, blockId) {
          let spriteLocations = this.blockLocations.get(spriteId);
          if (!spriteLocations) {
            spriteLocations = /* @__PURE__ */ new Map();
            this.blockLocations.set(spriteId, spriteLocations);
          }
          let location = spriteLocations.get(blockId);
          if (typeof location === "undefined") {
            this.locations.push({
              blockId,
              spriteId
            });
            location = this.locations.length - 1;
            spriteLocations.set(blockId, location);
          }
          return location;
        }
        /**
         * @param {number} location
         * @returns {{blockId: string; spriteId: string;}}
         */
        locationToBlock(location) {
          if (location < 0) {
            throw new Error(`Tried to get block from a reserved location ID`);
          }
          return this.locations[location];
        }
      };
      // Reserved values get negative location IDs.
      // Blocks get everything else.
      __publicField(_Sampler, "IDLE", -1);
      __publicField(_Sampler, "RUNTIME", -2);
      __publicField(_Sampler, "RENDERER", -3);
      __publicField(_Sampler, "WARP_TIMER", -4);
      __publicField(_Sampler, "LEVEL_BASIC", 1);
      __publicField(_Sampler, "LEVEL_COMMANDS", 2);
      var Sampler = _Sampler;
      module.exports = Sampler;
    }
  });

  // vendor/turbowarp-compiler/src/compiler/jsgen.js
  var require_jsgen = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/jsgen.js"(exports, module) {
      var log = require_log();
      var BlockType = require_block_type();
      var VariablePool = require_variable_pool();
      var jsexecute = require_jsexecute();
      var environment = require_environment();
      var { StackOpcode, InputOpcode, InputType } = require_enums();
      var oldCompilerCompatibility = require_old_compiler_compatibility();
      var Sampler = require_tw_sampler();
      var {
        IntermediateStackBlock,
        IntermediateInput,
        IntermediateStack,
        IntermediateScript,
        IntermediateRepresentation
      } = require_intermediate();
      var sanitize = (string) => {
        if (typeof string !== "string") {
          log.warn(`sanitize got unexpected type: ${typeof string}`);
          string = "" + string;
        }
        return JSON.stringify(string).slice(1, -1);
      };
      var PEN_EXT = "runtime.ext_pen";
      var PEN_STATE = `${PEN_EXT}._getPenState(target)`;
      var factoryNameVariablePool = new VariablePool("factory");
      var functionNameVariablePool = new VariablePool("fun");
      var generatorNameVariablePool = new VariablePool("gen");
      var isSafeInputForEqualsOptimization = (input, other) => {
        if (input.opcode !== InputOpcode.CONSTANT) return false;
        if (input.isAlwaysType(InputType.NUMBER) || input.isAlwaysType(InputType.STRING_NUM)) {
          if (other.isSometimesType(InputType.NUMBER_NAN | InputType.STRING_NAN | InputType.BOOLEAN_INTERPRETABLE)) {
            return +input.inputs.value !== 0;
          }
          return true;
        }
        return false;
      };
      var Frame = class {
        constructor(isLoop) {
          this.isLoop = isLoop;
          this.isLastBlock = false;
        }
      };
      var JSGenerator = class _JSGenerator {
        /**
         * @param {IntermediateScript} script
         * @param {IntermediateRepresentation} ir
         * @param {import("../sprites/rendered-target")} target
         */
        constructor(script, ir, target) {
          this.script = script;
          this.ir = ir;
          this.target = target;
          this.source = "";
          this.isWarp = script.isWarp;
          this.isProcedure = script.isProcedure;
          this.warpTimer = script.warpTimer;
          this.frames = [];
          this.currentFrame = null;
          this.localVariables = new VariablePool("a");
          this._setupVariablesPool = new VariablePool("b");
          this._setupVariables = {};
          this.usesTemporaryLocal = false;
          this.descendedIntoModulo = false;
          this.isInHat = false;
          this.debug = this.target.runtime.debug;
          const sampler = this.target.runtime.sampler;
          this.sampler = sampler.enableCommands ? sampler : null;
          this.currentSamplerLocation = -1;
          this.oldCompilerStub = new oldCompilerCompatibility.JSGeneratorStub(this);
        }
        /**
         * Enter a new frame
         * @param {Frame} frame New frame.
         */
        pushFrame(frame) {
          this.frames.push(frame);
          this.currentFrame = frame;
        }
        /**
         * Exit the current frame
         */
        popFrame() {
          this.frames.pop();
          this.currentFrame = this.frames[this.frames.length - 1];
        }
        /**
         * @returns {boolean} true if the current block is the last command of a loop
         */
        isLastBlockInLoop() {
          for (let i = this.frames.length - 1; i >= 0; i--) {
            const frame = this.frames[i];
            if (!frame.isLastBlock) {
              return false;
            }
            if (frame.isLoop) {
              return true;
            }
          }
          return false;
        }
        /**
         * @param {IntermediateInput} block Input node to compile.
         * @returns {string} Compiled input.
         */
        descendInput(block) {
          const node = block.inputs;
          switch (block.opcode) {
            case InputOpcode.NOP:
              return `""`;
            case InputOpcode.PROCEDURE_ARGUMENT:
              return `p${node.index}`;
            case InputOpcode.ADDON_CALL:
              return `(${this.descendAddonCall(node)})`;
            case InputOpcode.CAST_BOOLEAN:
              return `toBoolean(${this.descendInput(node.target)})`;
            case InputOpcode.CAST_NUMBER:
              if (node.target.isAlwaysType(InputType.BOOLEAN)) {
                return `(+${this.descendInput(node.target)})`;
              }
              this.usesTemporaryLocal = true;
              if (node.target.isAlwaysType(InputType.NUMBER_OR_NAN)) {
                return `((t = ${this.descendInput(node.target)}) === t ? t : 0)`;
              }
              return `((t = +${this.descendInput(node.target)}) === t ? t : 0)`;
            case InputOpcode.CAST_NUMBER_OR_NAN:
              return `(+${this.descendInput(node.target)})`;
            case InputOpcode.CAST_NUMBER_INDEX:
              return `(${this.descendInput(node.target.toType(InputType.NUMBER_OR_NAN))} | 0)`;
            case InputOpcode.CAST_STRING:
              return `("" + ${this.descendInput(node.target)})`;
            case InputOpcode.CAST_COLOR:
              return `colorToList(${this.descendInput(node.target)})`;
            case InputOpcode.COMPATIBILITY_LAYER:
              return `(${this.generateCompatibilityLayerCall(node, false)})`;
            case InputOpcode.OLD_COMPILER_COMPATIBILITY_LAYER:
              return this.oldCompilerStub.descendInputFromNewCompiler(block);
            case InputOpcode.CONSTANT:
              if (block.isAlwaysType(InputType.NUMBER)) {
                if (typeof node.value !== "number") throw new Error(`JS: '${block.type}' type constant had ${typeof node.value} type value. Expected number.`);
                if (Object.is(node.value, -0)) return "-0";
                return node.value.toString();
              } else if (block.isAlwaysType(InputType.BOOLEAN)) {
                if (typeof node.value !== "boolean") throw new Error(`JS: '${block.type}' type constant had ${typeof node.value} type value. Expected boolean.`);
                return node.value.toString();
              } else if (block.isAlwaysType(InputType.COLOR)) {
                if (!Array.isArray(node.value)) throw new Error(`JS: '${block.type}' type constant was not an array.`);
                if (node.value.length !== 3) throw new Error(`JS: '${block.type}' type constant had an array of length '${node.value.length}'. Expected 3.`);
                for (let i = 0; i < 3; i++) {
                  if (typeof node.value[i] !== "number") {
                    throw new Error(`JS: '${block.type}' type constant element ${i} had a value of type '${node.value[i]}'. Expected number.`);
                  }
                }
                return `[${node.value[0]},${node.value[1]},${node.value[2]}]`;
              } else if (block.isSometimesType(InputType.STRING)) {
                return `"${sanitize(node.value.toString())}"`;
              }
              throw new Error(`JS: Unknown constant input type '${block.type}'.`);
            case InputOpcode.SENSING_KEY_DOWN:
              return `runtime.ioDevices.keyboard.getKeyIsDown(${this.descendInput(node.key)})`;
            case InputOpcode.LIST_CONTAINS:
              return `listContains(${this.referenceVariable(node.list)}, ${this.descendInput(node.item)})`;
            case InputOpcode.LIST_CONTENTS:
              return `listContents(${this.referenceVariable(node.list)})`;
            case InputOpcode.LIST_GET: {
              if (environment.supportsNullishCoalescing) {
                if (node.index.isAlwaysType(InputType.NUMBER_INTERPRETABLE | InputType.NUMBER_NAN)) {
                  return `(${this.referenceVariable(node.list)}.value[${this.descendInput(node.index.toType(InputType.NUMBER_INDEX))} - 1] ?? "")`;
                }
                if (node.index.isConstant("last")) {
                  return `(${this.referenceVariable(node.list)}.value[${this.referenceVariable(node.list)}.value.length - 1] ?? "")`;
                }
              }
              return `listGet(${this.referenceVariable(node.list)}.value, ${this.descendInput(node.index)})`;
            }
            case InputOpcode.LIST_INDEX_OF:
              return `(listFind(${this.referenceVariable(node.list)}.value, ${this.descendInput(node.item)}) + 1)`;
            case InputOpcode.LIST_LENGTH:
              return `${this.referenceVariable(node.list)}.value.length`;
            case InputOpcode.LOOKS_SIZE_GET:
              return "Math.round(target.size)";
            case InputOpcode.LOOKS_BACKDROP_NAME:
              return "stage.getCostumes()[stage.currentCostume].name";
            case InputOpcode.LOOKS_BACKDROP_NUMBER:
              return "(stage.currentCostume + 1)";
            case InputOpcode.LOOKS_COSTUME_NAME:
              return "target.getCostumes()[target.currentCostume].name";
            case InputOpcode.LOOKS_COSTUME_NUMBER:
              return "(target.currentCostume + 1)";
            case InputOpcode.MOTION_DIRECTION_GET:
              return "target.direction";
            case InputOpcode.MOTION_X_GET:
              return "limitPrecision(target.x)";
            case InputOpcode.MOTION_Y_GET:
              return "limitPrecision(target.y)";
            case InputOpcode.SENSING_MOUSE_DOWN:
              return "runtime.ioDevices.mouse.getIsDown()";
            case InputOpcode.SENSING_MOUSE_X:
              return "runtime.ioDevices.mouse.getScratchX()";
            case InputOpcode.SENSING_MOUSE_Y:
              return "runtime.ioDevices.mouse.getScratchY()";
            case InputOpcode.OP_ABS:
              return `Math.abs(${this.descendInput(node.value)})`;
            case InputOpcode.OP_ACOS:
              return `((Math.acos(${this.descendInput(node.value)}) * 180) / Math.PI)`;
            case InputOpcode.OP_ADD:
              return `(${this.descendInput(node.left)} + ${this.descendInput(node.right)})`;
            case InputOpcode.OP_AND:
              return `(${this.descendInput(node.left)} && ${this.descendInput(node.right)})`;
            case InputOpcode.OP_ASIN:
              return `((Math.asin(${this.descendInput(node.value)}) * 180) / Math.PI)`;
            case InputOpcode.OP_ATAN:
              return `((Math.atan(${this.descendInput(node.value)}) * 180) / Math.PI)`;
            case InputOpcode.OP_CEILING:
              return `Math.ceil(${this.descendInput(node.value)})`;
            case InputOpcode.OP_CONTAINS:
              return `(${this.descendInput(node.string)}.toLowerCase().indexOf(${this.descendInput(node.contains)}.toLowerCase()) !== -1)`;
            case InputOpcode.OP_COS:
              return `(Math.round(Math.cos((Math.PI * ${this.descendInput(node.value)}) / 180) * 1e10) / 1e10)`;
            case InputOpcode.OP_DIVIDE:
              return `(${this.descendInput(node.left)} / ${this.descendInput(node.right)})`;
            case InputOpcode.OP_EQUALS: {
              const left = node.left;
              const right = node.right;
              if (!left.isSometimesType(InputType.NUMBER_INTERPRETABLE) || !right.isSometimesType(InputType.NUMBER_INTERPRETABLE)) {
                return `(${this.descendInput(left.toType(InputType.STRING))}.toLowerCase() === ${this.descendInput(right.toType(InputType.STRING))}.toLowerCase())`;
              }
              if (left.isAlwaysType(InputType.NUMBER_INTERPRETABLE) && right.isAlwaysType(InputType.NUMBER_INTERPRETABLE)) {
                return `(${this.descendInput(left.toType(InputType.NUMBER))} === ${this.descendInput(right.toType(InputType.NUMBER))})`;
              }
              if (isSafeInputForEqualsOptimization(left, right) || isSafeInputForEqualsOptimization(right, left)) {
                return `(${this.descendInput(left.toType(InputType.NUMBER))} === ${this.descendInput(right.toType(InputType.NUMBER))})`;
              }
              return `compareEqual(${this.descendInput(left)}, ${this.descendInput(right)})`;
            }
            case InputOpcode.OP_POW_E:
              return `Math.exp(${this.descendInput(node.value)})`;
            case InputOpcode.OP_FLOOR:
              return `Math.floor(${this.descendInput(node.value)})`;
            case InputOpcode.OP_GREATER: {
              const left = node.left;
              const right = node.right;
              if (left.isAlwaysType(InputType.NUMBER_INTERPRETABLE) && right.isAlwaysType(InputType.NUMBER_INTERPRETABLE | InputType.NUMBER_NAN)) {
                return `(${this.descendInput(left.toType(InputType.NUMBER))} > ${this.descendInput(right.toType(InputType.NUMBER_OR_NAN))})`;
              }
              if (left.isAlwaysType(InputType.NUMBER_INTERPRETABLE | InputType.NUMBER_NAN) && right.isAlwaysType(InputType.NUMBER_INTERPRETABLE)) {
                return `!(${this.descendInput(left.toType(InputType.NUMBER_OR_NAN))} <= ${this.descendInput(right.toType(InputType.NUMBER))})`;
              }
              if (!left.isSometimesType(InputType.NUMBER_INTERPRETABLE) || !right.isSometimesType(InputType.NUMBER_INTERPRETABLE)) {
                return `(${this.descendInput(left.toType(InputType.STRING))}.toLowerCase() > ${this.descendInput(right.toType(InputType.STRING))}.toLowerCase())`;
              }
              return `compareGreaterThan(${this.descendInput(left)}, ${this.descendInput(right)})`;
            }
            case InputOpcode.OP_JOIN:
              return `(${this.descendInput(node.left)} + ${this.descendInput(node.right)})`;
            case InputOpcode.OP_LENGTH:
              return `${this.descendInput(node.string)}.length`;
            case InputOpcode.OP_LESS: {
              const left = node.left;
              const right = node.right;
              if (left.isAlwaysType(InputType.NUMBER_INTERPRETABLE | InputType.NUMBER_NAN) && right.isAlwaysType(InputType.NUMBER_INTERPRETABLE)) {
                return `(${this.descendInput(left.toType(InputType.NUMBER_OR_NAN))} < ${this.descendInput(right.toType(InputType.NUMBER))})`;
              }
              if (left.isAlwaysType(InputType.NUMBER_INTERPRETABLE) && right.isAlwaysType(InputType.NUMBER_INTERPRETABLE | InputType.NUMBER_NAN)) {
                return `!(${this.descendInput(left.toType(InputType.NUMBER))} >= ${this.descendInput(right.toType(InputType.NUMBER_OR_NAN))})`;
              }
              if (!left.isSometimesType(InputType.NUMBER_INTERPRETABLE) || !right.isSometimesType(InputType.NUMBER_INTERPRETABLE)) {
                return `(${this.descendInput(left.toType(InputType.STRING))}.toLowerCase() < ${this.descendInput(right.toType(InputType.STRING))}.toLowerCase())`;
              }
              return `compareLessThan(${this.descendInput(left)}, ${this.descendInput(right)})`;
            }
            case InputOpcode.OP_LETTER_OF:
              return `((${this.descendInput(node.string)})[${this.descendInput(node.letter)} - 1] || "")`;
            case InputOpcode.OP_LOG_E:
              return `Math.log(${this.descendInput(node.value)})`;
            case InputOpcode.OP_LOG_10:
              return `(Math.log(${this.descendInput(node.value)}) / Math.LN10)`;
            case InputOpcode.OP_MOD:
              this.descendedIntoModulo = true;
              return `mod(${this.descendInput(node.left)}, ${this.descendInput(node.right)})`;
            case InputOpcode.OP_MULTIPLY:
              return `(${this.descendInput(node.left)} * ${this.descendInput(node.right)})`;
            case InputOpcode.OP_NOT:
              return `!${this.descendInput(node.operand)}`;
            case InputOpcode.OP_OR:
              return `(${this.descendInput(node.left)} || ${this.descendInput(node.right)})`;
            case InputOpcode.OP_RANDOM:
              if (node.useInts) {
                return `randomInt(${this.descendInput(node.low)}, ${this.descendInput(node.high)})`;
              }
              if (node.useFloats) {
                return `randomFloat(${this.descendInput(node.low)}, ${this.descendInput(node.high)})`;
              }
              return `runtime.ext_scratch3_operators._random(${this.descendInput(node.low)}, ${this.descendInput(node.high)})`;
            case InputOpcode.OP_ROUND:
              return `Math.round(${this.descendInput(node.value)})`;
            case InputOpcode.OP_SIN:
              return `(Math.round(Math.sin((Math.PI * ${this.descendInput(node.value)}) / 180) * 1e10) / 1e10)`;
            case InputOpcode.OP_SQRT:
              return `Math.sqrt(${this.descendInput(node.value)})`;
            case InputOpcode.OP_SUBTRACT:
              return `(${this.descendInput(node.left)} - ${this.descendInput(node.right)})`;
            case InputOpcode.OP_TAN:
              return `tan(${this.descendInput(node.value)})`;
            case InputOpcode.OP_POW_10:
              return `(10 ** ${this.descendInput(node.value)})`;
            case InputOpcode.PROCEDURE_CALL: {
              const procedureCode = node.code;
              const procedureVariant = node.variant;
              const procedureData = this.ir.procedures[procedureVariant];
              if (procedureData.stack === null) {
                return '""';
              }
              const procedureReference = `thread.procedures["${sanitize(procedureVariant)}"]`;
              const args = [];
              for (const input of node.arguments) {
                args.push(this.descendInput(input));
              }
              const joinedArgs = args.join(",");
              const yieldForRecursion = !this.isWarp && procedureCode === this.script.procedureCode;
              const yieldForHat = this.isInHat;
              if (yieldForRecursion || yieldForHat) {
                const runtimeFunction = procedureData.yields ? "yieldThenCallGenerator" : "yieldThenCall";
                return `(yield* ${runtimeFunction}(${procedureReference}, ${joinedArgs}))`;
              }
              if (procedureData.yields) {
                return `(yield* ${procedureReference}(${joinedArgs}))`;
              }
              return `${procedureReference}(${joinedArgs})`;
            }
            case InputOpcode.SENSING_ANSWER:
              return `runtime.ext_scratch3_sensing._answer`;
            case InputOpcode.SENSING_COLOR_TOUCHING_COLOR:
              return `target.colorIsTouchingColor(${this.descendInput(node.target)}, ${this.descendInput(node.mask)})`;
            case InputOpcode.SENSING_TIME_DATE:
              return `(new Date().getDate())`;
            case InputOpcode.SENSING_TIME_WEEKDAY:
              return `(new Date().getDay() + 1)`;
            case InputOpcode.SENSING_TIME_DAYS_SINCE_2000:
              return "daysSince2000()";
            case InputOpcode.SENSING_DISTANCE:
              return `distance(${this.descendInput(node.target)})`;
            case InputOpcode.SENSING_TIME_HOUR:
              return `(new Date().getHours())`;
            case InputOpcode.SENSING_TIME_MINUTE:
              return `(new Date().getMinutes())`;
            case InputOpcode.SENSING_TIME_MONTH:
              return `(new Date().getMonth() + 1)`;
            case InputOpcode.SENSING_OF:
              return `runtime.ext_scratch3_sensing.getAttributeOf({OBJECT: ${this.descendInput(node.object)}, PROPERTY: "${sanitize(node.property)}" })`;
            case InputOpcode.SENSING_OF_VOLUME: {
              const targetRef = this.descendTargetReference(node.object);
              return `(${targetRef} ? ${targetRef}.volume : 0)`;
            }
            case InputOpcode.SENSING_OF_BACKDROP_NUMBER:
              return `(stage.currentCostume + 1)`;
            case InputOpcode.SENSING_OF_BACKDROP_NAME:
              return `stage.getCostumes()[stage.currentCostume].name`;
            case InputOpcode.SENSING_OF_POS_X: {
              const targetRef = this.descendTargetReference(node.object);
              return `(${targetRef} ? ${targetRef}.x : 0)`;
            }
            case InputOpcode.SENSING_OF_POS_Y: {
              const targetRef = this.descendTargetReference(node.object);
              return `(${targetRef} ? ${targetRef}.y : 0)`;
            }
            case InputOpcode.SENSING_OF_DIRECTION: {
              const targetRef = this.descendTargetReference(node.object);
              return `(${targetRef} ? ${targetRef}.direction : 0)`;
            }
            case InputOpcode.SENSING_OF_COSTUME_NUMBER: {
              const targetRef = this.descendTargetReference(node.object);
              return `(${targetRef} ? ${targetRef}.currentCostume + 1 : 0)`;
            }
            case InputOpcode.SENSING_OF_COSTUME_NAME: {
              const targetRef = this.descendTargetReference(node.object);
              return `(${targetRef} ? ${targetRef}.getCostumes()[${targetRef}.currentCostume].name : 0)`;
            }
            case InputOpcode.SENSING_OF_SIZE: {
              const targetRef = this.descendTargetReference(node.object);
              return `(${targetRef} ? ${targetRef}.size : 0)`;
            }
            case InputOpcode.SENSING_OF_VAR: {
              const targetRef = this.descendTargetReference(node.object);
              const varRef = this.evaluateOnce(`${targetRef} && ${targetRef}.lookupVariableByNameAndType("${sanitize(node.property)}", "", true)`);
              return `(${varRef} ? ${varRef}.value : 0)`;
            }
            case InputOpcode.SENSING_TIME_SECOND:
              return `(new Date().getSeconds())`;
            case InputOpcode.SENSING_TOUCHING_OBJECT:
              return `target.isTouchingObject(${this.descendInput(node.object)})`;
            case InputOpcode.SENSING_TOUCHING_COLOR:
              return `target.isTouchingColor(${this.descendInput(node.color)})`;
            case InputOpcode.SENSING_USERNAME:
              return "runtime.ioDevices.userData.getUsername()";
            case InputOpcode.SENSING_TIME_YEAR:
              return `(new Date().getFullYear())`;
            case InputOpcode.SENSING_TIMER_GET:
              return "runtime.ioDevices.clock.projectTimer()";
            case InputOpcode.CONTROL_COUNTER:
              return "runtime.ext_scratch3_control._counter";
            case InputOpcode.TW_KEY_LAST_PRESSED:
              return "runtime.ioDevices.keyboard.getLastKeyPressed()";
            case InputOpcode.VAR_GET:
              return `${this.referenceVariable(node.variable)}.value`;
            default:
              log.warn(`JS: Unknown input: ${block.opcode}`, node);
              throw new Error(`JS: Unknown input: ${block.opcode}`);
          }
        }
        /**
         * @param {IntermediateStackBlock} block Stacked block to compile.
         */
        descendStackedBlock(block) {
          const node = block.inputs;
          switch (block.opcode) {
            case StackOpcode.ADDON_CALL: {
              this.source += `${this.descendAddonCall(node)};
`;
              break;
            }
            case StackOpcode.COMPATIBILITY_LAYER: {
              const isLastInLoop = this.isLastBlockInLoop();
              const blockType = node.blockType;
              if (blockType === BlockType.COMMAND || blockType === BlockType.HAT) {
                this.source += `${this.generateCompatibilityLayerCall(node, isLastInLoop)};
`;
              } else if (blockType === BlockType.CONDITIONAL || blockType === BlockType.LOOP) {
                const branchVariable = this.localVariables.next();
                this.source += `const ${branchVariable} = createBranchInfo(${blockType === BlockType.LOOP});
`;
                this.source += `while (${branchVariable}.branch = +(${this.generateCompatibilityLayerCall(node, false, branchVariable)})) {
`;
                this.source += `switch (${branchVariable}.branch) {
`;
                for (const index in node.substacks) {
                  this.source += `case ${+index}: {
`;
                  this.descendStack(node.substacks[index], new Frame(false));
                  this.source += `break;
`;
                  this.source += `}
`;
                }
                this.source += "}\n";
                this.source += `if (!${branchVariable}.isLoop) break;
`;
                this.yieldLoop();
                this.source += "}\n";
              } else {
                throw new Error(`Unknown block type: ${blockType}`);
              }
              if (isLastInLoop) {
                this.source += "if (hasResumedFromPromise) {hasResumedFromPromise = false;continue;}\n";
              }
              break;
            }
            case InputOpcode.OLD_COMPILER_COMPATIBILITY_LAYER:
              return this.oldCompilerStub.descendStackedBlockFromNewCompiler(block);
            case StackOpcode.HAT_EDGE:
              this.isInHat = true;
              this.source += "{\n";
              this.source += `const resolvedValue = ${this.descendInput(node.condition)};
`;
              this.source += `const id = "${sanitize(node.id)}";
`;
              this.source += "const hasOldEdgeValue = target.hasEdgeActivatedValue(id);\n";
              this.source += `const oldEdgeValue = target.updateEdgeActivatedValue(id, resolvedValue);
`;
              this.source += `const edgeWasActivated = hasOldEdgeValue ? (!oldEdgeValue && resolvedValue) : resolvedValue;
`;
              this.source += `if (!edgeWasActivated) {
`;
              this.retire();
              this.source += "}\n";
              this.source += "yield;\n";
              this.source += "}\n";
              this.isInHat = false;
              break;
            case StackOpcode.HAT_PREDICATE:
              this.isInHat = true;
              this.source += `if (!${this.descendInput(node.condition)}) {
`;
              this.retire();
              this.source += "}\n";
              this.source += "yield;\n";
              this.isInHat = false;
              break;
            case StackOpcode.CONTROL_CLONE_CREATE:
              this.source += `runtime.ext_scratch3_control._createClone(${this.descendInput(node.target)}, target);
`;
              break;
            case StackOpcode.CONTROL_CLONE_DELETE:
              this.source += "if (!target.isOriginal) {\n";
              this.source += "  runtime.disposeTarget(target);\n";
              this.source += "  runtime.stopForTarget(target);\n";
              this.retire();
              this.source += "}\n";
              break;
            case StackOpcode.CONTROL_FOR: {
              const index = this.localVariables.next();
              this.source += `var ${index} = 0; `;
              this.source += `while (${index} < ${this.descendInput(node.count)}) { `;
              this.source += `${index}++; `;
              this.source += `${this.referenceVariable(node.variable)}.value = ${index};
`;
              this.descendStack(node.do, new Frame(true));
              this.yieldLoop();
              this.source += "}\n";
              break;
            }
            case StackOpcode.CONTROL_IF_ELSE:
              this.source += `if (${this.descendInput(node.condition)}) {
`;
              this.descendStack(node.whenTrue, new Frame(false));
              if (node.whenFalse.blocks.length) {
                this.source += `} else {
`;
                this.descendStack(node.whenFalse, new Frame(false));
              }
              this.source += `}
`;
              break;
            case StackOpcode.CONTROL_REPEAT: {
              const i = this.localVariables.next();
              if (node.times.isAlwaysType(InputType.NUMBER_INT | InputType.NUMBER_INF)) {
                this.source += `for (var ${i} = ${this.descendInput(node.times)}; ${i} > 0; ${i}--) {
`;
              } else {
                this.source += `for (var ${i} = ${this.descendInput(node.times)}; ${i} >= 0.5; ${i}--) {
`;
              }
              this.descendStack(node.do, new Frame(true));
              this.yieldLoop();
              this.source += `}
`;
              break;
            }
            case StackOpcode.CONTROL_STOP_ALL:
              this.source += "runtime.stopAll();\n";
              this.retire();
              break;
            case StackOpcode.CONTROL_STOP_OTHERS:
              this.source += "runtime.stopForTarget(target, thread);\n";
              break;
            case StackOpcode.CONTROL_STOP_SCRIPT:
              this.stopScript();
              break;
            case StackOpcode.CONTROL_WAIT: {
              const duration = this.localVariables.next();
              this.source += `thread.timer = timer();
`;
              this.source += `var ${duration} = Math.max(0, 1000 * ${this.descendInput(node.seconds)});
`;
              this.requestRedraw();
              this.yieldNotWarp();
              this.source += `while (thread.timer.timeElapsed() < ${duration}) {
`;
              this.yieldStuckOrNotWarp();
              this.source += "}\n";
              this.source += "thread.timer = null;\n";
              break;
            }
            case StackOpcode.CONTROL_WAIT_UNTIL: {
              this.source += `while (!${this.descendInput(node.condition)}) {
`;
              this.yieldStuckOrNotWarp();
              this.source += `}
`;
              break;
            }
            case StackOpcode.CONTROL_WHILE:
              this.source += `while (${this.descendInput(node.condition)}) {
`;
              this.descendStack(node.do, new Frame(true));
              if (node.warpTimer) {
                this.yieldStuckOrNotWarp();
              } else {
                this.yieldLoop();
              }
              this.source += `}
`;
              break;
            case StackOpcode.CONTROL_CLEAR_COUNTER:
              this.source += "runtime.ext_scratch3_control._counter = 0;\n";
              break;
            case StackOpcode.CONTORL_INCR_COUNTER:
              this.source += "runtime.ext_scratch3_control._counter++;\n";
              break;
            case StackOpcode.EVENT_BROADCAST:
              this.source += `startHats("event_whenbroadcastreceived", { BROADCAST_OPTION: ${this.descendInput(node.broadcast)} });
`;
              break;
            case StackOpcode.EVENT_BROADCAST_AND_WAIT:
              this.source += `yield* waitThreads(startHats("event_whenbroadcastreceived", { BROADCAST_OPTION: ${this.descendInput(node.broadcast)} }));
`;
              this.yielded();
              break;
            case StackOpcode.LIST_ADD: {
              const list = this.referenceVariable(node.list);
              this.source += `${list}.value.push(${this.descendInput(node.item)});
`;
              this.source += `${list}._monitorUpToDate = false;
`;
              break;
            }
            case StackOpcode.LIST_DELETE: {
              const list = this.referenceVariable(node.list);
              if (node.index.isConstant("last")) {
                this.source += `${list}.value.pop();
`;
                this.source += `${list}._monitorUpToDate = false;
`;
                break;
              }
              if (node.index.isConstant(1)) {
                this.source += `${list}.value.shift();
`;
                this.source += `${list}._monitorUpToDate = false;
`;
                break;
              }
              this.source += `listDelete(${list}, ${this.descendInput(node.index)});
`;
              break;
            }
            case StackOpcode.LIST_DELETE_ALL:
              this.source += `${this.referenceVariable(node.list)}.value = [];
`;
              break;
            case StackOpcode.LIST_HIDE:
              this.source += `runtime.monitorBlocks.changeBlock({ id: "${sanitize(node.list.id)}", element: "checkbox", value: false }, runtime);
`;
              break;
            case StackOpcode.LIST_INSERT: {
              const list = this.referenceVariable(node.list);
              const item = this.descendInput(node.item);
              if (node.index.isConstant(1)) {
                this.source += `${list}.value.unshift(${item});
`;
                this.source += `${list}._monitorUpToDate = false;
`;
                break;
              }
              this.source += `listInsert(${list}, ${this.descendInput(node.index)}, ${item});
`;
              break;
            }
            case StackOpcode.LIST_REPLACE:
              this.source += `listReplace(${this.referenceVariable(node.list)}, ${this.descendInput(node.index)}, ${this.descendInput(node.item)});
`;
              break;
            case StackOpcode.LIST_SHOW:
              this.source += `runtime.monitorBlocks.changeBlock({ id: "${sanitize(node.list.id)}", element: "checkbox", value: true }, runtime);
`;
              break;
            case StackOpcode.LOOKS_LAYER_BACKWARD:
              if (!this.target.isStage) {
                this.source += `target.goBackwardLayers(${this.descendInput(node.layers)});
`;
              }
              break;
            case StackOpcode.LOOKS_EFFECT_CLEAR:
              this.source += "target.clearEffects();\n";
              break;
            case StackOpcode.LOOKS_EFFECT_CHANGE:
              if (Object.prototype.hasOwnProperty.call(this.target.effects, node.effect)) {
                this.source += `target.setEffect("${sanitize(node.effect)}", runtime.ext_scratch3_looks.clampEffect("${sanitize(node.effect)}", ${this.descendInput(node.value)} + target.effects["${sanitize(node.effect)}"]));
`;
              }
              break;
            case StackOpcode.LOOKS_SIZE_CHANGE:
              this.source += `target.setSize(target.size + ${this.descendInput(node.size)});
`;
              break;
            case StackOpcode.LOOKS_LAYER_FORWARD:
              if (!this.target.isStage) {
                this.source += `target.goForwardLayers(${this.descendInput(node.layers)});
`;
              }
              break;
            case StackOpcode.LOOKS_LAYER_BACK:
              if (!this.target.isStage) {
                this.source += "target.goToBack();\n";
              }
              break;
            case StackOpcode.LOOKS_LAYER_FRONT:
              if (!this.target.isStage) {
                this.source += "target.goToFront();\n";
              }
              break;
            case StackOpcode.LOOKS_HIDE:
              this.source += "target.setVisible(false);\n";
              this.source += "runtime.ext_scratch3_looks._renderBubble(target);\n";
              break;
            case StackOpcode.LOOKS_BACKDROP_NEXT:
              this.source += "runtime.ext_scratch3_looks._setBackdrop(stage, stage.currentCostume + 1, true);\n";
              break;
            case StackOpcode.LOOKS_COSTUME_NEXT:
              this.source += "target.setCostume(target.currentCostume + 1);\n";
              break;
            case StackOpcode.LOOKS_EFFECT_SET:
              if (Object.prototype.hasOwnProperty.call(this.target.effects, node.effect)) {
                this.source += `target.setEffect("${sanitize(node.effect)}", runtime.ext_scratch3_looks.clampEffect("${sanitize(node.effect)}", ${this.descendInput(node.value)}));
`;
              }
              break;
            case StackOpcode.LOOKS_SIZE_SET:
              this.source += `target.setSize(${this.descendInput(node.size)});
`;
              break;
            case StackOpcode.LOOKS_SHOW:
              this.source += "target.setVisible(true);\n";
              this.source += "runtime.ext_scratch3_looks._renderBubble(target);\n";
              break;
            case StackOpcode.LOOKS_BACKDROP_SET:
              this.source += `runtime.ext_scratch3_looks._setBackdrop(stage, ${this.descendInput(node.backdrop)});
`;
              break;
            case StackOpcode.LOOKS_COSTUME_SET:
              this.source += `runtime.ext_scratch3_looks._setCostume(target, ${this.descendInput(node.costume)});
`;
              break;
            case StackOpcode.LOOKS_SAY:
              this.source += `runtime.ext_scratch3_looks._say(${this.descendInput(node.message)}, target);
`;
              break;
            case StackOpcode.LOOKS_THINK:
              this.source += `runtime.ext_scratch3_looks._think(${this.descendInput(node.message)}, target);
`;
              break;
            case StackOpcode.MOTION_X_CHANGE:
              this.source += `target.setXY(target.x + ${this.descendInput(node.dx)}, target.y);
`;
              break;
            case StackOpcode.MOTION_Y_CHANGE:
              this.source += `target.setXY(target.x, target.y + ${this.descendInput(node.dy)});
`;
              break;
            case StackOpcode.MOTION_IF_ON_EDGE_BOUNCE:
              this.source += `runtime.ext_scratch3_motion._ifOnEdgeBounce(target);
`;
              break;
            case StackOpcode.MOTION_DIRECTION_SET:
              this.source += `target.setDirection(${this.descendInput(node.direction)});
`;
              break;
            case StackOpcode.MOTION_ROTATION_STYLE_SET:
              this.source += `target.setRotationStyle("${sanitize(node.style)}");
`;
              break;
            case StackOpcode.MOTION_X_SET:
            // fallthrough
            case StackOpcode.MOTION_Y_SET:
            // fallthrough
            case StackOpcode.MOTION_XY_SET: {
              this.descendedIntoModulo = false;
              const x = "x" in node ? this.descendInput(node.x) : "target.x";
              const y = "y" in node ? this.descendInput(node.y) : "target.y";
              this.source += `target.setXY(${x}, ${y});
`;
              if (this.descendedIntoModulo) {
                this.source += `if (target.interpolationData) target.interpolationData = null;
`;
              }
              break;
            }
            case StackOpcode.MOTION_STEP:
              this.source += `runtime.ext_scratch3_motion._moveSteps(${this.descendInput(node.steps)}, target);
`;
              break;
            case StackOpcode.NOP:
              break;
            case StackOpcode.PEN_CLEAR:
              this.source += `${PEN_EXT}.clear();
`;
              break;
            case StackOpcode.PEN_DOWN:
              this.source += `${PEN_EXT}._penDown(target);
`;
              break;
            case StackOpcode.PEN_COLOR_PARAM_CHANGE:
              this.source += `${PEN_EXT}._setOrChangeColorParam(${this.descendInput(node.param)}, ${this.descendInput(node.value)}, ${PEN_STATE}, true);
`;
              break;
            case StackOpcode.PEN_SIZE_CHANGE:
              this.source += `${PEN_EXT}._changePenSizeBy(${this.descendInput(node.size)}, target);
`;
              break;
            case StackOpcode.PEN_COLOR_HUE_CHANGE_LEGACY:
              this.source += `${PEN_EXT}._changePenHueBy(${this.descendInput(node.hue)}, target);
`;
              break;
            case StackOpcode.PEN_COLOR_SHADE_CHANGE_LEGACY:
              this.source += `${PEN_EXT}._changePenShadeBy(${this.descendInput(node.shade)}, target);
`;
              break;
            case StackOpcode.PEN_COLOR_HUE_SET_LEGACY:
              this.source += `${PEN_EXT}._setPenHueToNumber(${this.descendInput(node.hue)}, target);
`;
              break;
            case StackOpcode.PEN_COLOR_SHADE_SET_LEGACY:
              this.source += `${PEN_EXT}._setPenShadeToNumber(${this.descendInput(node.shade)}, target);
`;
              break;
            case StackOpcode.PEN_COLOR_SET:
              this.source += `${PEN_EXT}._setPenColorToColor(${this.descendInput(node.color)}, target);
`;
              break;
            case StackOpcode.PEN_COLOR_PARAM_SET:
              this.source += `${PEN_EXT}._setOrChangeColorParam(${this.descendInput(node.param)}, ${this.descendInput(node.value)}, ${PEN_STATE}, false);
`;
              break;
            case StackOpcode.PEN_SIZE_SET:
              this.source += `${PEN_EXT}._setPenSizeTo(${this.descendInput(node.size)}, target);
`;
              break;
            case StackOpcode.PEN_STAMP:
              this.source += `${PEN_EXT}._stamp(target);
`;
              break;
            case StackOpcode.PEN_UP:
              this.source += `${PEN_EXT}._penUp(target);
`;
              break;
            case StackOpcode.PROCEDURE_CALL: {
              const procedureCode = node.code;
              const procedureVariant = node.variant;
              const procedureData = this.ir.procedures[procedureVariant];
              if (procedureData.stack === null) {
                break;
              }
              const yieldForRecursion = !this.isWarp && procedureCode === this.script.procedureCode;
              if (yieldForRecursion) {
                this.yieldNotWarp();
              }
              if (procedureData.yields) {
                this.source += "yield* ";
                if (!this.script.yields) {
                  throw new Error("Script uses yielding procedure but is not marked as yielding.");
                }
              }
              this.source += `thread.procedures["${sanitize(procedureVariant)}"](`;
              const args = [];
              for (const input of node.arguments) {
                args.push(this.descendInput(input));
              }
              this.source += args.join(",");
              this.source += `);
`;
              break;
            }
            case StackOpcode.PROCEDURE_RETURN:
              this.stopScriptAndReturn(this.descendInput(node.value));
              break;
            case StackOpcode.SENSING_TIMER_RESET:
              this.source += "runtime.ioDevices.clock.resetProjectTimer();\n";
              break;
            case StackOpcode.DEBUGGER:
              this.source += "debugger;\n";
              break;
            case StackOpcode.VAR_HIDE:
              this.source += `runtime.monitorBlocks.changeBlock({ id: "${sanitize(node.variable.id)}", element: "checkbox", value: false }, runtime);
`;
              break;
            case StackOpcode.VAR_SET: {
              const varReference = this.referenceVariable(node.variable);
              this.source += `${varReference}.value = ${this.descendInput(node.value)};
`;
              if (node.variable.isCloud) {
                this.source += `runtime.ioDevices.cloud.requestUpdateVariable("${sanitize(node.variable.name)}", ${varReference}.value);
`;
              }
              break;
            }
            case StackOpcode.VAR_SHOW:
              this.source += `runtime.monitorBlocks.changeBlock({ id: "${sanitize(node.variable.id)}", element: "checkbox", value: true }, runtime);
`;
              break;
            case StackOpcode.VISUAL_REPORT: {
              const value = this.localVariables.next();
              this.source += `const ${value} = ${this.descendInput(node.input)};`;
              this.source += `if (${value} !== undefined) runtime.visualReport(target, "${sanitize(this.script.topBlockId)}", ${value});
`;
              break;
            }
            default:
              log.warn(`JS: Unknown stacked block: ${block.opcode}`, node);
              throw new Error(`JS: Unknown stacked block: ${block.opcode}`);
          }
        }
        /**
         * Compiles a reference to a target.
         * @param {IntermediateInput} input The target reference. Must be a string.
         * @returns {string} The compiled target reference
         */
        descendTargetReference(input) {
          if (!input.isAlwaysType(InputType.STRING)) {
            throw new Error(`JS: Object references must be strings!`);
          }
          if (input.isConstant("_stage_")) return "stage";
          return this.evaluateOnce(`runtime.getSpriteTargetByName(${this.descendInput(input)})`);
        }
        /**
         * Compile a Record of input objects into a safe JS string.
         * @param {Record<string, IntermediateInput>} inputs
         * @returns {string}
         */
        descendInputRecord(inputs) {
          let result = "{";
          for (const name of Object.keys(inputs)) {
            const node = inputs[name];
            result += `"${sanitize(name)}":${this.descendInput(node)},`;
          }
          result += "}";
          return result;
        }
        /**
         * @param {IntermediateStack} stack
         * @param {Frame} frame
         */
        descendStack(stack, frame) {
          this.pushFrame(frame);
          const parentSamplerLocation = this.currentSamplerLocation;
          for (let i = 0; i < stack.blocks.length; i++) {
            frame.isLastBlock = i === stack.blocks.length - 1;
            const block = stack.blocks[i];
            if (this.sampler && block.blockId) {
              const originalTargetId = this.target.sprite.clones[0].id;
              this.currentSamplerLocation = this.sampler.blockToLocation(originalTargetId, block.blockId);
              this.source += `pc[0] = ${this.currentSamplerLocation};
`;
            }
            this.descendStackedBlock(block);
          }
          if (this.sampler && frame.isLoop) {
            this.source += `pc[0] = ${parentSamplerLocation};
`;
          }
          this.currentSamplerLocation = parentSamplerLocation;
          this.popFrame();
        }
        /**
         * @param {*} node
         * @returns {string}
         */
        descendAddonCall(node) {
          const inputs = this.descendInputRecord(node.arguments);
          const blockFunction = `runtime.getAddonBlock("${sanitize(node.code)}").callback`;
          const blockId = `"${sanitize(node.blockId)}"`;
          return `yield* executeInCompatibilityLayer(${inputs}, ${blockFunction}, ${this.isWarp}, false, ${blockId})`;
        }
        /**
         * @param {*} variable
         * @returns {string}
         */
        referenceVariable(variable) {
          if (variable.scope === "target") {
            return this.evaluateOnce(`target.variables["${sanitize(variable.id)}"]`);
          }
          return this.evaluateOnce(`stage.variables["${sanitize(variable.id)}"]`);
        }
        /**
         * @param {string} source
         * @returns {string}
         */
        evaluateOnce(source) {
          if (Object.prototype.hasOwnProperty.call(this._setupVariables, source)) {
            return this._setupVariables[source];
          }
          const variable = this._setupVariablesPool.next();
          this._setupVariables[source] = variable;
          return variable;
        }
        retire() {
          if (this.isProcedure) {
            this.source += `retire(); throw ${jsexecute.RETIRE_MAGIC};
`;
          } else {
            this.source += "retire(); return;\n";
          }
        }
        yieldLoop() {
          if (this.warpTimer) {
            this.yieldStuckOrNotWarp();
          } else {
            this.yieldNotWarp();
          }
        }
        /**
         * Write JS to yield the current thread if warp mode is disabled.
         */
        yieldNotWarp() {
          if (!this.isWarp) {
            this.source += "yield;\n";
            this.yielded();
            if (this.sampler) {
              this.source += `pc[0] = ${this.currentSamplerLocation};
`;
            }
          }
        }
        /**
         * Write JS to yield the current thread if warp mode is disabled or if the script seems to be stuck.
         */
        yieldStuckOrNotWarp() {
          if (this.isWarp) {
            if (this.sampler) {
              this.source += `pc[0] = ${Sampler.WARP_TIMER};
`;
            }
            this.source += "if (isStuck()) yield;\n";
          } else {
            this.source += "yield;\n";
          }
          this.yielded();
          if (this.sampler) {
            this.source += `pc[0] = ${this.currentSamplerLocation};
`;
          }
        }
        yielded() {
          if (!this.script.yields) {
            throw new Error("Script yielded but is not marked as yielding.");
          }
        }
        /**
         * Write JS to request a redraw.
         */
        requestRedraw() {
          this.source += "runtime.requestRedraw();\n";
        }
        /**
         * Generate a call into the compatibility layer.
         * @param {*} node The node of the block to generate from.
         * @param {boolean} setFlags Whether flags should be set describing how this function was processed.
         * @param {string|null} [frameName] Name of the stack frame variable, if any
         * @returns {string} The JS of the call.
         */
        generateCompatibilityLayerCall(node, setFlags, frameName = null) {
          const opcode = node.opcode;
          let result = "yield* executeInCompatibilityLayer({";
          for (const inputName of Object.keys(node.inputs)) {
            const input = node.inputs[inputName];
            const compiledInput = this.descendInput(input);
            result += `"${sanitize(inputName)}":${compiledInput},`;
          }
          for (const fieldName of Object.keys(node.fields)) {
            const field = node.fields[fieldName];
            result += `"${sanitize(fieldName)}":"${sanitize(field)}",`;
          }
          const opcodeFunction = this.evaluateOnce(`runtime.getOpcodeFunction("${sanitize(opcode)}")`);
          result += `}, ${opcodeFunction}, ${this.isWarp}, ${setFlags}, "${sanitize(node.id)}", ${frameName})`;
          this.yielded();
          return result;
        }
        getScriptFactoryName() {
          return factoryNameVariablePool.next();
        }
        getScriptName(yields) {
          let name = yields ? generatorNameVariablePool.next() : functionNameVariablePool.next();
          if (this.isProcedure) {
            const simplifiedProcedureCode = this.script.procedureCode.replace(/%[\w]/g, "").replace(/[^a-zA-Z0-9]/g, "_").substring(0, 20);
            name += `_${simplifiedProcedureCode}`;
          }
          return name;
        }
        stopScript() {
          if (this.isProcedure) {
            this.source += 'return "";\n';
          } else {
            this.retire();
          }
        }
        /**
         * @param {string} valueJS JS code of value to return.
         */
        stopScriptAndReturn(valueJS) {
          if (this.isProcedure) {
            this.source += `return ${valueJS};
`;
          } else {
            this.retire();
          }
        }
        /**
         * Generate the JS to pass into eval() based on the current state of the compiler.
         * @returns {string} JS to pass into eval()
         */
        createScriptFactory() {
          let script = "";
          script += `(function ${this.getScriptFactoryName()}(thread) { `;
          script += "const target = thread.target; ";
          script += "const runtime = target.runtime; ";
          script += "const stage = runtime.getTargetForStage();\n";
          if (this.sampler) {
            script += "const pc = runtime.sampler.pc;\n";
          }
          for (const varValue of Object.keys(this._setupVariables)) {
            const varName = this._setupVariables[varValue];
            script += `const ${varName} = ${varValue};
`;
          }
          script += "return ";
          if (this.script.yields) {
            script += `function* `;
          } else {
            script += `function `;
          }
          script += this.getScriptName(this.script.yields);
          script += " (";
          if (this.script.arguments.length) {
            const args = [];
            for (let i = 0; i < this.script.arguments.length; i++) {
              args.push(`p${i}`);
            }
            script += args.join(",");
          }
          script += ") {\n";
          if (this.usesTemporaryLocal) {
            script += "let t;\n";
          }
          script += this.source;
          script += "}; })";
          return script;
        }
        /**
         * Compile this script.
         * @returns {Function} The factory function for the script.
         */
        compile() {
          if (this.script.stack) {
            this.descendStack(this.script.stack, new Frame(false));
          }
          this.stopScript();
          const factory = this.createScriptFactory();
          const fn = jsexecute.scopedEval(factory);
          if (this.debug) {
            log.info(`JS: ${this.target.getName()}: compiled ${this.script.procedureCode || "script"}`, factory);
          }
          if (_JSGenerator.testingApparatus) {
            _JSGenerator.testingApparatus.report(this, factory);
          }
          return fn;
        }
      };
      JSGenerator.unstable_exports = {
        factoryNameVariablePool,
        functionNameVariablePool,
        generatorNameVariablePool,
        VariablePool,
        PEN_EXT,
        PEN_STATE,
        Frame,
        sanitize
      };
      JSGenerator.testingApparatus = null;
      module.exports = JSGenerator;
    }
  });

  // vendor/turbowarp-compiler/src/compiler/compile.js
  var require_compile = __commonJS({
    "vendor/turbowarp-compiler/src/compiler/compile.js"(exports, module) {
      var { IRGenerator } = require_irgen();
      var { IROptimizer } = require_iroptimizer();
      var JSGenerator = require_jsgen();
      var compile = (thread) => {
        const irGenerator = new IRGenerator(thread);
        const ir = irGenerator.generate();
        const irOptimizer = new IROptimizer(ir);
        irOptimizer.optimize();
        const procedures = {};
        const target = thread.target;
        const compileScript = (script) => {
          if (script.cachedCompileResult) {
            return script.cachedCompileResult;
          }
          const compiler = new JSGenerator(script, ir, target);
          const result = compiler.compile();
          script.cachedCompileResult = result;
          return result;
        };
        const entry = compileScript(ir.entry);
        for (const procedureVariant of Object.keys(ir.procedures)) {
          const procedureData = ir.procedures[procedureVariant];
          const procedureTree = compileScript(procedureData);
          procedures[procedureVariant] = procedureTree;
        }
        return {
          startingFunction: entry,
          yields: ir.entry.yields,
          procedures,
          executableHat: ir.entry.executableHat
        };
      };
      module.exports = compile;
    }
  });

  // src/turbo/adapter.js
  var require_adapter = __commonJS({
    "src/turbo/adapter.js"(exports, module) {
      var compile = require_compile();
      var compilerExecute = require_jsexecute();
      var { IRGenerator, ScriptTreeGenerator } = require_irgen();
      var { IROptimizer } = require_iroptimizer();
      var { IntermediateRepresentation } = require_intermediate();
      var JSGenerator = require_jsgen();
      var STATUS_PROMISE_WAIT = 1;
      var STATUS_YIELD = 2;
      var STATUS_YIELD_TICK = 3;
      var STATUS_DONE = 4;
      var WARP_TIME = 500;
      var VERSION = "1.1.0";
      var MODES = { off: 1, warp: 1, all: 1 };
      function ensureCaches(blocks) {
        const c = blocks._cache;
        if (!c.compiledScripts) c.compiledScripts = {};
        if (!c.compiledProcedures) c.compiledProcedures = {};
        if (typeof c.proceduresPopulated === "undefined") c.proceduresPopulated = false;
      }
      function patchBlocks(runtime) {
        const BP = Object.getPrototypeOf(runtime.flyoutBlocks);
        if (BP.__baiTurbo) return;
        BP.__baiTurbo = true;
        const origReset = BP.resetCache;
        BP.resetCache = function() {
          origReset.call(this);
          this._cache.compiledScripts = {};
          this._cache.compiledProcedures = {};
          this._cache.proceduresPopulated = false;
          this._cache.baiWarp = {};
        };
        BP.getCachedCompileResult = function(blockId) {
          ensureCaches(this);
          if (Object.prototype.hasOwnProperty.call(this._cache.compiledScripts, blockId)) {
            return this._cache.compiledScripts[blockId];
          }
          return null;
        };
        BP.cacheCompileResult = function(blockId, value) {
          ensureCaches(this);
          this._cache.compiledScripts[blockId] = { success: true, value };
        };
        BP.cacheCompileError = function(blockId, error) {
          ensureCaches(this);
          this._cache.compiledScripts[blockId] = { success: false, value: error };
        };
        if (typeof BP.populateProcedureCache !== "function") {
          BP.populateProcedureCache = function() {
            ensureCaches(this);
            if (this._cache.proceduresPopulated) return;
            for (const id in this._blocks) {
              if (!Object.prototype.hasOwnProperty.call(this._blocks, id)) continue;
              const block = this._blocks[id];
              if (block.opcode === "procedures_prototype") {
                const name = block.mutation.proccode;
                if (!this._cache.procedureParamNames[name]) {
                  try {
                    const names = JSON.parse(block.mutation.argumentnames);
                    const ids = JSON.parse(block.mutation.argumentids);
                    const defaults = JSON.parse(block.mutation.argumentdefaults);
                    this._cache.procedureParamNames[name] = [names, ids, defaults];
                  } catch (e) {
                  }
                }
                continue;
              }
              if (block.opcode === "procedures_definition") {
                const internal = this._getCustomBlockInternal(block);
                if (internal) {
                  const name = internal.mutation.proccode;
                  if (!this._cache.procedureDefinitions[name]) {
                    this._cache.procedureDefinitions[name] = id;
                  }
                }
              }
            }
            this._cache.proceduresPopulated = true;
          };
        }
        const origListen = BP.blocklyListen;
        const RESET_ON = { var_create: 1, var_delete: 1, var_rename: 1, comment_create: 1, comment_change: 1, comment_delete: 1 };
        BP.blocklyListen = function(e) {
          const r = origListen.apply(this, arguments);
          if (e && RESET_ON[e.type]) this.resetCache();
          return r;
        };
      }
      function resetAllCaches(runtime) {
        for (const t of runtime.targets) if (t.isOriginal) t.blocks.resetCache();
        runtime.flyoutBlocks.resetCache();
        runtime.monitorBlocks.resetCache();
      }
      function installExtShims(runtime) {
        const prim = (op) => runtime._primitives[op];
        const util = {
          target: null,
          thread: null,
          stackFrame: {},
          get runtime() {
            return runtime;
          },
          get sequencer() {
            return runtime.sequencer;
          },
          ioQuery(device, func, args) {
            const d = runtime.ioDevices[device];
            if (d && d[func]) return d[func].apply(d, args);
          },
          startHats(hat, fields, target) {
            return runtime.startHats(hat, fields, target);
          },
          stopAll() {
            runtime.stopAll();
          },
          stopOtherTargetThreads() {
            runtime.stopForTarget(this.target, this.thread);
          },
          yield() {
          },
          yieldTick() {
          },
          startBranch() {
          },
          stackTimerFinished() {
            return true;
          },
          stackTimerNeedsInit() {
            return false;
          },
          startStackTimer() {
          }
        };
        const call = (op, args, target) => {
          const fn = prim(op);
          if (!fn) return;
          util.target = target;
          return fn(args, util);
        };
        const def = (name, obj) => {
          if (runtime[name]) return;
          Object.defineProperty(runtime, name, { value: obj, configurable: true, writable: true });
        };
        def("ext_scratch3_looks", {
          // かべ（0〜100 など）におさめる：ゆうれい 0〜100、明るさ -100〜100、ほかはそのまま
          clampEffect(effect, value) {
            if (effect === "ghost") return Math.min(100, Math.max(0, value));
            if (effect === "brightness") return Math.min(100, Math.max(-100, value));
            return value;
          },
          _renderBubble(target) {
            call(target.visible ? "looks_show" : "looks_hide", {}, target);
          },
          _setBackdrop(stage, value, zeroIndex) {
            if (zeroIndex === true) return call("looks_nextbackdrop", {}, stage);
            return call("looks_switchbackdropto", { BACKDROP: value }, stage);
          },
          _setCostume(target, value) {
            return call("looks_switchcostumeto", { COSTUME: value }, target);
          },
          _say(message, target) {
            return call("looks_say", { MESSAGE: message }, target);
          },
          _think(message, target) {
            return call("looks_think", { MESSAGE: message }, target);
          }
        });
        def("ext_scratch3_motion", {
          _moveSteps(steps, target) {
            return call("motion_movesteps", { STEPS: steps }, target);
          },
          _ifOnEdgeBounce(target) {
            return call("motion_ifonedgebounce", {}, target);
          }
        });
        def("ext_scratch3_operators", {
          _random(from, to) {
            return prim("operator_random")({ FROM: from, TO: to });
          }
        });
        const sensing = {
          getAttributeOf(args) {
            return call("sensing_of", args, runtime.getTargetForStage());
          }
        };
        Object.defineProperty(sensing, "_answer", { get: () => prim("sensing_answer")({}, util) });
        def("ext_scratch3_sensing", sensing);
        const control = {
          _createClone(option, target) {
            return call("control_create_clone_of", { CLONE_OPTION: option }, target);
          }
        };
        Object.defineProperty(control, "_counter", {
          get: () => prim("control_get_counter")({}, util),
          set: (v) => {
            const now = prim("control_get_counter")({}, util);
            if (v === 0) prim("control_clear_counter")({}, util);
            else if (v === now + 1) prim("control_incr_counter")({}, util);
          }
        });
        def("ext_scratch3_control", control);
        const penCall = (op, args, target) => call(op, args, target);
        if (!runtime.ext_pen) {
          Object.defineProperty(runtime, "ext_pen", {
            configurable: true,
            get: () => prim("pen_clear") ? penShim : void 0
          });
        }
        const penShim = {
          clear() {
            prim("pen_clear")({}, util);
          },
          _getPenState(target) {
            return { target };
          },
          _penDown(target) {
            penCall("pen_penDown", {}, target);
          },
          _penUp(target) {
            penCall("pen_penUp", {}, target);
          },
          _stamp(target) {
            penCall("pen_stamp", {}, target);
          },
          _setOrChangeColorParam(param, value, state, change) {
            penCall(change ? "pen_changePenColorParamBy" : "pen_setPenColorParamTo", { COLOR_PARAM: param, VALUE: value }, state.target);
          },
          _changePenSizeBy(size, target) {
            penCall("pen_changePenSizeBy", { SIZE: size }, target);
          },
          _setPenSizeTo(size, target) {
            penCall("pen_setPenSizeTo", { SIZE: size }, target);
          },
          _changePenHueBy(hue, target) {
            penCall("pen_changePenHueBy", { HUE: hue }, target);
          },
          _setPenHueToNumber(hue, target) {
            penCall("pen_setPenHueToNumber", { HUE: hue }, target);
          },
          _changePenShadeBy(shade, target) {
            penCall("pen_changePenShadeBy", { SHADE: shade }, target);
          },
          _setPenShadeToNumber(shade, target) {
            penCall("pen_setPenShadeToNumber", { SHADE: shade }, target);
          },
          _setPenColorToColor(color, target) {
            penCall("pen_setPenColorToColor", { COLOR: color }, target);
          }
        };
      }
      function makeTryCompile(runtime, state) {
        return function tryCompile(thread) {
          if (!thread.blockContainer) return;
          thread.triedToCompile = true;
          const canCache = !thread.stackClick;
          const topBlock = thread.topBlock;
          const blocks = thread.blockContainer.getBlock(topBlock) ? thread.blockContainer : runtime.flyoutBlocks;
          ensureCaches(blocks);
          ensureCaches(thread.blockContainer);
          const cached = canCache && blocks.getCachedCompileResult(topBlock);
          if (cached && !cached.success) return;
          let result;
          if (cached) {
            result = cached.value;
          } else {
            try {
              result = compile(thread);
              state.compiled++;
              if (canCache) blocks.cacheCompileResult(topBlock, result);
            } catch (error) {
              state.failed++;
              state.lastError = String(error && error.message || error);
              if (canCache) blocks.cacheCompileError(topBlock, error);
              return;
            }
          }
          try {
            thread.procedures = {};
            for (const procedureCode of Object.keys(result.procedures)) {
              thread.procedures[procedureCode] = result.procedures[procedureCode](thread);
            }
            const startingFunction = result.startingFunction(thread);
            if (result.yields) {
              thread.generator = startingFunction();
              thread.compiledFunction = null;
            } else {
              thread.generator = null;
              thread.compiledFunction = startingFunction;
            }
          } catch (error) {
            state.failed++;
            state.lastError = String(error && error.message || error);
            thread.procedures = null;
            thread.generator = null;
            thread.compiledFunction = null;
            if (canCache) blocks.cacheCompileError(topBlock, error);
            return;
          }
          thread.executableHat = false;
          thread.compatibilityStackFrame = null;
          if (!thread.blockContainer.forceNoGlow) {
            thread.blockGlowInFrame = thread.topBlock;
            thread.requestScriptGlowInFrame = true;
          }
          thread.isCompiled = true;
        };
      }
      function compileProcedureEntry(target, variant) {
        const blocks = target.blocks;
        const pseudoThread = { target, blockContainer: blocks, topBlock: null, stackClick: false };
        ensureCaches(blocks);
        blocks.populateProcedureCache();
        const irgen = new IRGenerator(pseudoThread);
        irgen.addProcedureDependencies([variant]);
        const procedureTreeCache = blocks._cache.compiledProcedures;
        while (irgen.proceduresToCompile.size > 0) {
          irgen.compilingProcedures = irgen.proceduresToCompile;
          irgen.proceduresToCompile = /* @__PURE__ */ new Map();
          for (const [procedureVariant, definitionId] of irgen.compilingProcedures.entries()) {
            if (procedureTreeCache[procedureVariant]) {
              const result = procedureTreeCache[procedureVariant];
              irgen.procedures[procedureVariant] = result;
              irgen.addProcedureDependencies(result.dependedProcedures);
            } else {
              const generator = new ScriptTreeGenerator(pseudoThread);
              generator.setProcedureVariant(procedureVariant);
              if (procedureVariant.charAt(0) === "W") generator.enableWarp();
              const compiledProcedure = irgen.generateScriptTree(generator, definitionId);
              irgen.procedures[procedureVariant] = compiledProcedure;
              procedureTreeCache[procedureVariant] = compiledProcedure;
            }
          }
        }
        const entry = irgen.procedures[variant];
        if (!entry) throw new Error("cannot find procedure " + variant);
        irgen.analyzedProcedures = /* @__PURE__ */ new Set();
        while (irgen.analyzeScript(entry)) irgen.analyzedProcedures = /* @__PURE__ */ new Set();
        const ir = new IntermediateRepresentation(entry, irgen.procedures);
        new IROptimizer(ir).optimize();
        const factories = {};
        for (const procedureVariant of Object.keys(ir.procedures)) {
          const script = ir.procedures[procedureVariant];
          if (!script.cachedCompileResult) script.cachedCompileResult = new JSGenerator(script, ir, target).compile();
          factories[procedureVariant] = script.cachedCompileResult;
        }
        return { factories };
      }
      function isDeclaredWarp(blocks, procedureCode) {
        const definition = blocks.getProcedureDefinition(procedureCode);
        if (!definition) return false;
        const definitionBlock = blocks.getBlock(definition);
        const inner = definitionBlock && definitionBlock.inputs && definitionBlock.inputs.custom_block && blocks.getBlock(definitionBlock.inputs.custom_block.block);
        const warp = inner && inner.mutation && inner.mutation.warp;
        if (typeof warp === "boolean") return warp;
        if (typeof warp === "string") return warp === "true";
        return false;
      }
      function getThreadProcedure(state, thread, variant) {
        const blocks = thread.target.blocks;
        ensureCaches(blocks);
        const c = blocks._cache;
        if (!c.baiWarp) c.baiWarp = {};
        const cache = c.baiWarp;
        let entry = cache[variant];
        if (entry === void 0) {
          const t0 = Date.now();
          try {
            entry = compileProcedureEntry(thread.target, variant);
            state.compiled++;
          } catch (error) {
            entry = null;
            state.failed++;
            state.lastError = String(error && error.message || error);
          }
          state.compileMs += Date.now() - t0;
          cache[variant] = entry;
        }
        if (!entry) return null;
        if (thread.baiProcCache !== cache) {
          thread.baiProcCache = cache;
          thread.baiProcReady = {};
          thread.procedures = {};
        }
        if (!thread.baiProcReady[variant]) {
          for (const procedureVariant of Object.keys(entry.factories)) {
            if (!thread.procedures[procedureVariant]) thread.procedures[procedureVariant] = entry.factories[procedureVariant](thread);
          }
          thread.baiProcReady[variant] = true;
        }
        return thread.procedures[variant];
      }
      function makeWarpCall(runtime, state, origCall) {
        const step = (thread, frame) => {
          const gen = frame.baiGen;
          let done = false;
          const savedGenerator = thread.generator;
          const savedFunction = thread.compiledFunction;
          thread.generator = { next: () => {
            const r = gen.next();
            done = r.done;
            return r;
          } };
          thread.compiledFunction = null;
          compilerExecute.saveGlobalState();
          try {
            compilerExecute(thread);
          } finally {
            compilerExecute.restoreGlobalState();
            thread.generator = savedGenerator;
            thread.compiledFunction = savedFunction;
          }
          return done;
        };
        const run = (thread, frame) => {
          let done;
          try {
            done = step(thread, frame);
          } catch (error) {
            state.runtimeErrors++;
            state.lastError = String(error && error.message || error);
            try {
              thread.target.blocks._cache.baiWarp[frame.baiVariant] = null;
            } catch (e) {
            }
            if (typeof console !== "undefined") console.warn("[\u9AD8\u901F\u30E2\u30FC\u30C9] \u30D6\u30ED\u30C3\u30AF\u5B9A\u7FA9\u306E\u9014\u4E2D\u3067\u30A8\u30E9\u30FC\u3002\u6B21\u304B\u3089\u306F\u3044\u3064\u3082\u306E Scratch \u3067\u52D5\u304B\u3057\u307E\u3059:", error);
            done = true;
          }
          if (thread.status === STATUS_DONE) {
            frame.baiGen = null;
            return;
          }
          if (done) {
            frame.baiGen = null;
            frame.baiDone = true;
            return;
          }
          if (thread.status !== STATUS_PROMISE_WAIT) thread.status = STATUS_YIELD_TICK;
        };
        return function(args, util) {
          if (state.mode === "off") return origCall(args, util);
          const thread = util.thread;
          if (!thread || thread.isCompiled || !thread.target) return origCall(args, util);
          const frame = util.stackFrame;
          if (frame.baiGen) return run(thread, frame);
          if (frame.baiDone || frame.executed) return;
          const procedureCode = args.mutation && args.mutation.proccode;
          const blocks = thread.target.blocks;
          const info = blocks.getProcedureParamNamesIdsAndDefaults(procedureCode);
          if (info === null) return;
          const stackFrame = thread.peekStackFrame();
          const inWarp = !!(stackFrame && stackFrame.warpMode);
          if (!inWarp && !isDeclaredWarp(blocks, procedureCode)) return origCall(args, util);
          const variant = "W" + procedureCode;
          let params = frame.baiParams;
          if (!params) {
            const [, paramIds, paramDefaults] = info;
            params = [];
            for (let i = 0; i < paramIds.length; i++) {
              params.push(Object.prototype.hasOwnProperty.call(args, paramIds[i]) ? args[paramIds[i]] : paramDefaults[i]);
            }
            if (inWarp && thread.warpTimer && thread.warpTimer.timeElapsed() > WARP_TIME) {
              frame.baiParams = params;
              thread.status = STATUS_YIELD;
              return;
            }
          }
          const fn = getThreadProcedure(state, thread, variant);
          if (!fn) return origCall(args, util);
          state.calls++;
          frame.baiParams = null;
          frame.baiVariant = variant;
          frame.baiGen = { next: () => {
            const r = fn(...params);
            if (Object.prototype.toString.call(r) === "[object Generator]") {
              frame.baiGen = r;
              return r.next();
            }
            return { done: true, value: r };
          } };
          return run(thread, frame);
        };
      }
      function install(vm, options) {
        const runtime = vm && vm.runtime;
        if (!runtime || !runtime.sequencer) return null;
        if (runtime.__baiTurbo) return runtime.__baiTurbo;
        try {
          if (new Function("return 1")() !== 1) return null;
        } catch (e) {
          return null;
        }
        const opts = options || {};
        let mode = opts.mode || (opts.enabled ? "all" : "off");
        if (!MODES[mode]) mode = "off";
        const state = { mode, compiled: 0, failed: 0, runtimeErrors: 0, lastError: "", calls: 0, compileMs: 0 };
        Object.defineProperty(state, "enabled", { get: () => state.mode === "all" });
        runtime.compilerOptions = Object.assign({ warpTimer: true }, runtime.compilerOptions || {}, { enabled: state.mode !== "off", warpTimer: true });
        runtime.baiHatsRunByInterpreter = true;
        if (!("debug" in runtime)) runtime.debug = false;
        if (!runtime.sampler) runtime.sampler = { enableBasic: false, enableCommands: false, pc: [0] };
        if (typeof runtime.getAddonBlock !== "function") runtime.getAddonBlock = () => null;
        if (typeof runtime.emitCompileError !== "function") runtime.emitCompileError = () => {
        };
        installExtShims(runtime);
        patchBlocks(runtime);
        const tryCompile = makeTryCompile(runtime, state);
        const origCall = runtime._primitives.procedures_call;
        if (typeof origCall === "function") runtime._primitives.procedures_call = makeWarpCall(runtime, state, origCall);
        const origPush = runtime._pushThread;
        runtime._pushThread = function(id, target, opts2) {
          const thread = origPush.apply(this, arguments);
          if (thread && state.mode === "all" && !(opts2 && opts2.updateMonitor)) tryCompile(thread);
          return thread;
        };
        const origRestart = runtime._restartThread;
        runtime._restartThread = function(thread) {
          const t2 = origRestart.apply(this, arguments);
          if (t2 && t2 !== thread && thread.triedToCompile && state.mode === "all") tryCompile(t2);
          return t2;
        };
        const seq = runtime.sequencer;
        const origStepThread = seq.stepThread;
        seq.stepThread = function(thread) {
          if (thread.isCompiled) {
            try {
              compilerExecute(thread);
            } catch (error) {
              state.runtimeErrors++;
              state.lastError = String(error && error.message || error);
              try {
                const blocks = thread.blockContainer && thread.blockContainer.getBlock(thread.topBlock) ? thread.blockContainer : runtime.flyoutBlocks;
                if (blocks && !thread.stackClick) blocks.cacheCompileError(thread.topBlock, error);
              } catch (e) {
              }
              try {
                seq.retireThread(thread);
              } catch (e) {
                thread.status = STATUS_DONE;
              }
              if (typeof console !== "undefined") console.warn("[\u9AD8\u901F\u30E2\u30FC\u30C9] \u30B9\u30AF\u30EA\u30D7\u30C8\u306E\u9014\u4E2D\u3067\u30A8\u30E9\u30FC\u3002\u3044\u3064\u3082\u306E Scratch \u3067\u52D5\u304B\u3057\u307E\u3059:", error);
            }
            return;
          }
          return origStepThread.apply(this, arguments);
        };
        const origRetire = seq.retireThread;
        seq.retireThread = function(thread) {
          const r = origRetire.apply(this, arguments);
          if (thread.isCompiled) {
            thread.procedures = null;
            thread.generator = null;
            thread.compiledFunction = null;
          }
          return r;
        };
        const setMode = (m) => {
          if (!MODES[m]) m = "off";
          state.mode = m;
          runtime.compilerOptions.enabled = m !== "off";
          resetAllCaches(runtime);
        };
        const api = {
          VERSION,
          getMode: () => state.mode,
          setMode,
          isEnabled: () => state.mode !== "off",
          setEnabled: (on) => setMode(on ? "all" : "off"),
          stats: () => ({
            mode: state.mode,
            enabled: state.mode === "all",
            compiled: state.compiled,
            failed: state.failed,
            runtimeErrors: state.runtimeErrors,
            lastError: state.lastError,
            calls: state.calls,
            compileMs: state.compileMs,
            compiledThreads: runtime.threads.filter((t) => t.isCompiled).length,
            threads: runtime.threads.length
          }),
          resetAllCaches: () => resetAllCaches(runtime)
        };
        resetAllCaches(runtime);
        runtime.__baiTurbo = api;
        return api;
      }
      module.exports = { install, VERSION };
    }
  });

  // src/turbo/entry-browser.js
  var turbo = require_adapter();
  if (typeof window !== "undefined") window.BaiTurbo = turbo;
})();
