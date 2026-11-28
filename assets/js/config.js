(function (global) {
  'use strict';

  var app = global.IncomeDemo = global.IncomeDemo || {};
  app.Config = Object.freeze({
    MIN_YEAR: 2022,
    MAX_YEAR: 2028,
    YEARS: Object.freeze([2022, 2023, 2024, 2025, 2026, 2027, 2028]),
    SCHEMA_VERSION: 1,
    STORAGE_KEY: 'income-demo:v1',
    MAX_IMPORT_BYTES: 1024 * 1024,
    DEFAULT_INCOME_TYPE: '正常工资薪金',
    DEFAULT_EMPLOYER: '深圳市虎一科技有限公司',
    DEFAULT_INCOME_CENTS: 2900000,
    DEFAULT_TAX_CENTS: 0,
    DOUBLE_MONTHS: Object.freeze({
      2025: Object.freeze([2, 9]),
      2026: Object.freeze([2, 6])
    })
  });
}(window));
