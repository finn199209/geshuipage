(function (global) {
  'use strict';

  var app = global.IncomeDemo;
  var config = app.Config;
  var utils = app.Utils;

  function byteLength(text) {
    if (typeof global.TextEncoder === 'function') {
      return new global.TextEncoder().encode(text).length;
    }
    // UTF-8 byte count, including replacement characters for unpaired surrogates.
    var bytes = 0;
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code < 0x80) { bytes += 1; }
      else if (code < 0x800) { bytes += 2; }
      else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length &&
          text.charCodeAt(i + 1) >= 0xDC00 && text.charCodeAt(i + 1) <= 0xDFFF) {
        bytes += 4;
        i += 1;
      } else { bytes += 3; }
    }
    return bytes;
  }

  function parseJSON(text) {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw utils.failure('JSON 文件格式损坏，现有数据未修改。', 'JSON');
    }
  }

  function parseImport(text, size) {
    if (typeof text !== 'string') {
      throw utils.failure('请导入有效的 JSON 文本。', 'JSON');
    }
    if (size !== undefined && (!Number.isSafeInteger(size) || size < 0)) {
      throw utils.failure('文件大小无效。', 'IMPORT_SIZE');
    }
    if ((size !== undefined && size > config.MAX_IMPORT_BYTES) || byteLength(text) > config.MAX_IMPORT_BYTES) {
      throw utils.failure('导入文件不能超过 1 MiB。', 'IMPORT_SIZE');
    }
    return utils.validateState(parseJSON(text));
  }

  function exportJSON(state) {
    return JSON.stringify(utils.validateState(state), null, 2);
  }

  function storageError(error, action) {
    var result = utils.failure(action + '失败：浏览器本地存储不可用或空间不足。请保留草稿并导出备份后重试。', 'STORAGE');
    result.cause = error;
    return result;
  }

  function createService(storage, key) {
    var storageKey = key === undefined ? config.STORAGE_KEY : key;
    if (typeof storageKey !== 'string' || !storageKey) {
      throw utils.failure('存储键无效。', 'STORAGE_KEY');
    }
    var provided = arguments.length > 0 && storage !== undefined;

    function getStorage() {
      var target = provided ? storage : global.localStorage;
      if (!target || typeof target.getItem !== 'function' || typeof target.setItem !== 'function') {
        throw utils.failure('浏览器不支持本地存储。', 'STORAGE');
      }
      return target;
    }

    function readRaw() {
      try {
        return getStorage().getItem(storageKey);
      } catch (error) {
        throw storageError(error, '读取');
      }
    }

    function save(state) {
      // Validate and serialize before touching storage; callers commit their state only after success.
      var valid = utils.validateState(state);
      var text = JSON.stringify(valid);
      try {
        getStorage().setItem(storageKey, text);
      } catch (error) {
        throw storageError(error, '保存');
      }
      return valid;
    }

    function load() {
      var raw;
      try {
        raw = readRaw();
      } catch (error) {
        return { status: 'unavailable', state: app.Data.createState(), raw: null, error: error };
      }
      if (raw === null) {
        var initial = app.Data.createState();
        try {
          return { status: 'initialized', state: save(initial), raw: null, error: null };
        } catch (error) {
          return { status: 'unavailable', state: initial, raw: null, error: error };
        }
      }
      try {
        return { status: 'ready', state: utils.validateState(parseJSON(raw)), raw: raw, error: null };
      } catch (error) {
        return { status: error.code === 'VERSION' ? 'incompatible' : 'corrupt', state: null, raw: raw, error: error };
      }
    }

    return Object.freeze({
      key: storageKey,
      load: load,
      save: save,
      readRaw: readRaw,
      parseImport: parseImport,
      exportJSON: exportJSON
    });
  }

  app.Storage = Object.freeze({
    createService: createService,
    create: createService,
    parseImport: parseImport,
    exportJSON: exportJSON
  });
}(window));
