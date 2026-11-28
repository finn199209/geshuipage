(function (global) {
  'use strict';

  var app = global.IncomeDemo;
  var config = app.Config;

  function failure(message, code) {
    var error = new Error(message);
    error.code = code || 'VALIDATION';
    return error;
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isYear(value) {
    return Number.isInteger(value) && value >= config.MIN_YEAR && value <= config.MAX_YEAR;
  }

  function requireCents(value, label) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw failure((label || '金额') + '必须为非负安全整数分。', 'AMOUNT_RANGE');
    }
    return value;
  }

  function parseMoney(value) {
    if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) {
      throw failure('请输入非负金额，最多保留两位小数。', 'AMOUNT_FORMAT');
    }
    var parts = value.trim().split('.');
    var digits = parts[0] + ((parts[1] || '') + '00').slice(0, 2);
    var cents = Number(digits);
    return requireCents(cents, '金额');
  }

  function formatMoney(cents) {
    requireCents(cents);
    return String(Math.floor(cents / 100)) + '.' + String(cents % 100).padStart(2, '0');
  }

  function getDefaultYear(date) {
    var current = date instanceof Date ? date : new Date();
    var year = current.getFullYear();
    if (!Number.isFinite(year)) {
      throw failure('当前日期无效。', 'DATE');
    }
    return Math.min(config.MAX_YEAR, Math.max(config.MIN_YEAR, year));
  }

  function sumRecords(records) {
    if (!Array.isArray(records)) {
      throw failure('年度记录必须为数组。');
    }
    return records.reduce(function (total, record) {
      if (!isObject(record)) {
        throw failure('记录结构无效。');
      }
      requireCents(record.incomeCents, '收入');
      requireCents(record.taxCents, '税额');
      total.incomeCents += record.incomeCents;
      total.taxCents += record.taxCents;
      if (!Number.isSafeInteger(total.incomeCents) || !Number.isSafeInteger(total.taxCents)) {
        throw failure('年度金额合计超出安全整数范围，请减小金额。', 'TOTAL_RANGE');
      }
      return total;
    }, { incomeCents: 0, taxCents: 0 });
  }

  function validateRecord(record, expectedYear) {
    if (!isObject(record)) {
      throw failure('记录结构无效。');
    }
    if (!isYear(expectedYear) || record.year !== expectedYear) {
      throw failure('记录年度必须与当前年度一致，且在 2022—2028 之间。', 'YEAR');
    }
    if (typeof record.id !== 'string' || !record.id.trim()) {
      throw failure('记录 ID 不能为空。', 'ID');
    }
    if (!Number.isInteger(record.month) || record.month < 1 || record.month > 12) {
      throw failure('月份必须为 1—12 的整数。', 'MONTH');
    }
    if (typeof record.incomeType !== 'string' || !record.incomeType.trim()) {
      throw failure('所得项目小类不能为空。', 'TEXT');
    }
    if (typeof record.employer !== 'string' || !record.employer.trim()) {
      throw failure('扣缴义务人不能为空。', 'TEXT');
    }
    requireCents(record.incomeCents, '收入');
    requireCents(record.taxCents, '税额');
    if (!Number.isSafeInteger(record.sortOrder) || record.sortOrder < 0) {
      throw failure('记录排序值必须为非负安全整数。', 'SORT_ORDER');
    }
    if (typeof record.updatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(record.updatedAt) ||
        !Number.isFinite(Date.parse(record.updatedAt)) || new Date(record.updatedAt).toISOString() !== record.updatedAt) {
      throw failure('记录更新时间必须为有效 ISO 时间字符串。', 'DATE');
    }
    return {
      id: record.id,
      year: record.year,
      month: record.month,
      incomeType: record.incomeType,
      employer: record.employer,
      incomeCents: record.incomeCents,
      taxCents: record.taxCents,
      sortOrder: record.sortOrder,
      updatedAt: record.updatedAt
    };
  }

  function validateState(state) {
    if (!isObject(state)) {
      throw failure('备份必须为完整的数据对象。');
    }
    if (state.schemaVersion !== config.SCHEMA_VERSION) {
      throw failure('数据版本不兼容。原数据已保留，请先导出原始备份，或使用兼容版本恢复。', 'VERSION');
    }
    if (!isYear(state.selectedYear)) {
      throw failure('所选年度必须在 2022—2028 之间。', 'YEAR');
    }
    if (!isObject(state.recordsByYear)) {
      throw failure('缺少完整的年度数据。');
    }
    var keys = Object.keys(state.recordsByYear);
    if (keys.length !== config.YEARS.length || keys.some(function (key) {
      return !config.YEARS.some(function (year) { return String(year) === key; });
    })) {
      throw failure('年度数据必须完整包含 2022—2028 七个年度。', 'YEAR');
    }
    var clean = {
      schemaVersion: config.SCHEMA_VERSION,
      selectedYear: state.selectedYear,
      recordsByYear: {}
    };
    var ids = new Set();
    config.YEARS.forEach(function (year) {
      var records = state.recordsByYear[String(year)];
      if (!Array.isArray(records)) {
        throw failure(year + ' 年的记录必须为数组。');
      }
      clean.recordsByYear[year] = Array.from(records).map(function (record) {
        var valid = validateRecord(record, year);
        if (ids.has(valid.id)) {
          throw failure('记录 ID 重复：' + valid.id, 'DUPLICATE_ID');
        }
        ids.add(valid.id);
        return valid;
      });
      sumRecords(clean.recordsByYear[year]);
    });
    return clean;
  }

  function sortRecords(records) {
    return records.slice().sort(function (a, b) {
      if (a.month !== b.month) { return b.month - a.month; }
      if (a.sortOrder !== b.sortOrder) { return a.sortOrder - b.sortOrder; }
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  app.Utils = Object.freeze({
    failure: failure,
    isYear: isYear,
    parseMoney: parseMoney,
    formatMoney: formatMoney,
    getDefaultYear: getDefaultYear,
    validateRecord: validateRecord,
    validateState: validateState,
    cloneState: validateState,
    sumRecords: sumRecords,
    sortRecords: sortRecords
  });
}(window));
