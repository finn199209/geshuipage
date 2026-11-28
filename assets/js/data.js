(function (global) {
  'use strict';

  var app = global.IncomeDemo;
  var config = app.Config;
  var utils = app.Utils;
  var sequence = 0;

  function isoTime(date) {
    var value = date === undefined ? new Date() : date;
    if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
      throw utils.failure('初始化日期无效。', 'DATE');
    }
    return value.toISOString();
  }

  function createYear(year, date) {
    if (!utils.isYear(year)) {
      throw utils.failure('年度必须在 2022—2028 之间。', 'YEAR');
    }
    var updatedAt = isoTime(date);
    var doubleMonths = config.DOUBLE_MONTHS[year] || [];
    var records = [];
    for (var month = 1; month <= 12; month += 1) {
      var count = doubleMonths.indexOf(month) === -1 ? 1 : 2;
      for (var index = 0; index < count; index += 1) {
        records.push({
          id: 'default-' + year + '-' + String(month).padStart(2, '0') + '-' + (index + 1),
          year: year,
          month: month,
          incomeType: config.DEFAULT_INCOME_TYPE,
          employer: config.DEFAULT_EMPLOYER,
          incomeCents: config.DEFAULT_INCOME_CENTS,
          taxCents: config.DEFAULT_TAX_CENTS,
          sortOrder: index,
          updatedAt: updatedAt
        });
      }
    }
    return records;
  }

  function createState(selectedYear, date) {
    var year = selectedYear === undefined ? utils.getDefaultYear(date) : selectedYear;
    if (!utils.isYear(year)) {
      throw utils.failure('所选年度必须在 2022—2028 之间。', 'YEAR');
    }
    var now = date === undefined ? new Date() : date;
    var state = { schemaVersion: config.SCHEMA_VERSION, selectedYear: year, recordsByYear: {} };
    config.YEARS.forEach(function (item) { state.recordsByYear[item] = createYear(item, now); });
    return state;
  }

  function createId(state) {
    var ids = new Set();
    if (state && state.recordsByYear) {
      config.YEARS.forEach(function (year) {
        (state.recordsByYear[year] || []).forEach(function (record) { ids.add(record.id); });
      });
    }
    var id;
    do {
      sequence += 1;
      id = 'record-' + Date.now().toString(36) + '-' + sequence.toString(36);
    } while (ids.has(id));
    return id;
  }

  function createRecord(year, month, state, date) {
    if (!utils.isYear(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      throw utils.failure('新增记录的年度或月份无效。', 'MONTH');
    }
    var highestOrder = -1;
    var occupiedOrders = new Set();
    var records = state && state.recordsByYear && state.recordsByYear[year] || [];
    records.forEach(function (record) {
      if (record.month === month) {
        highestOrder = Math.max(highestOrder, record.sortOrder);
        occupiedOrders.add(record.sortOrder);
      }
    });
    var sortOrder = highestOrder < Number.MAX_SAFE_INTEGER ? highestOrder + 1 : 0;
    while (occupiedOrders.has(sortOrder)) {
      sortOrder += 1;
    }
    return utils.validateRecord({
      id: createId(state),
      year: year,
      month: month,
      incomeType: config.DEFAULT_INCOME_TYPE,
      employer: config.DEFAULT_EMPLOYER,
      incomeCents: config.DEFAULT_INCOME_CENTS,
      taxCents: config.DEFAULT_TAX_CENTS,
      sortOrder: sortOrder,
      updatedAt: isoTime(date)
    }, year);
  }

  function resetYear(state, year, date) {
    if (!utils.isYear(year)) {
      throw utils.failure('重置年度必须在 2022—2028 之间。', 'YEAR');
    }
    var candidate = utils.cloneState(state);
    var defaults = createYear(year, date);
    candidate.recordsByYear[year] = [];
    var reservedIds = new Set();
    config.YEARS.forEach(function (item) {
      candidate.recordsByYear[item].forEach(function (record) { reservedIds.add(record.id); });
    });
    defaults.forEach(function (record) {
      if (reservedIds.has(record.id)) {
        record.id = createId(candidate);
      }
      reservedIds.add(record.id);
      candidate.recordsByYear[year].push(record);
    });
    return utils.validateState(candidate);
  }

  app.Data = Object.freeze({
    createYear: createYear,
    createState: createState,
    createId: createId,
    createRecord: createRecord,
    resetYear: resetYear
  });
}(window));
