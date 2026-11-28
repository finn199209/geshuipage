(function () {
  "use strict";

  const tests = [];
  const TEST_KEY = "income-demo:isolated-unit-tests";
  let Config;
  let Utils;
  let Data;
  let Storage;

  function test(id, title, scope, run) {
    tests.push({ id, title, scope, run });
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message || "断言不成立");
  }

  function equal(actual, expected, message) {
    if (actual !== expected) {
      throw new Error((message || "值不相等") + "；预期 " + JSON.stringify(expected) + "，实际 " + JSON.stringify(actual));
    }
  }

  function same(actual, expected, message) {
    equal(JSON.stringify(actual), JSON.stringify(expected), message || "数据应完全一致");
  }

  function throws(run, message) {
    let error = null;
    try { run(); } catch (caught) { error = caught; }
    assert(error instanceof Error, message || "应拒绝并提供 Error");
    assert(error.message.length > 0, "拒绝时应提供可读错误信息");
    return error;
  }

  function memoryStorage(seed) {
    const values = new Map(Object.entries(seed || {}));
    return {
      reads: 0,
      writes: 0,
      failRead: false,
      failWrite: false,
      getItem(key) {
        this.reads += 1;
        if (this.failRead) throw new Error("模拟读取权限被拒绝");
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key, value) {
        this.writes += 1;
        if (this.failWrite) throw new Error("模拟存储空间不足");
        values.set(key, String(value));
      },
      removeItem(key) { values.delete(key); },
      raw(key) { return values.has(key) ? values.get(key) : null; },
      keys() { return Array.from(values.keys()); }
    };
  }

  function fresh(year) { return Data.createState(year === undefined ? 2026 : year); }
  function clone(state) { return Utils.cloneState(state); }
  function allRecords(state) { return Config.YEARS.flatMap(function (year) { return state.recordsByYear[String(year)]; }); }
  function monthRecords(state, year, month) { return state.recordsByYear[String(year)].filter(function (record) { return record.month === month; }); }
  function serviceFor(state) {
    const store = memoryStorage();
    const service = Storage.createService(store, TEST_KEY);
    if (state) service.save(state);
    return { store, service };
  }
  function totals(state, year) { return Utils.sumRecords(state.recordsByYear[String(year)]); }
  function expectOnlyRecordChanged(before, after, id) {
    allRecords(before).forEach(function (record) {
      if (record.id !== id) {
        const result = allRecords(after).find(function (item) { return item.id === record.id; });
        same(result, record, "其他记录不得变化：" + record.id);
      }
    });
  }

  test("T01.a", "首次数据含七个年度、88 条记录", "初始化数据核心", function () {
    const state = fresh();
    same(Object.keys(state.recordsByYear).sort(), ["2022", "2023", "2024", "2025", "2026", "2027", "2028"]);
    equal(allRecords(state).length, 88);
    equal(state.schemaVersion, 1);
    equal(state.selectedYear, 2026);
    allRecords(state).forEach(function (record) {
      equal(record.incomeCents, 2900000);
      equal(record.taxCents, 0);
      equal(record.incomeType, "正常工资薪金");
      assert(record.employer.indexOf("示例科技有限公司") !== -1, "使用约定的虚构雇主");
    });
  });

  [2025, 2026].forEach(function (year) {
    test(year === 2025 ? "T02.a" : "T03.a", year + " 年特殊月份数量与合计", "初始化数据核心", function () {
      const state = fresh();
      const doubleMonths = year === 2025 ? [2, 9] : [2, 6];
      equal(state.recordsByYear[String(year)].length, 14);
      for (let month = 1; month <= 12; month += 1) {
        equal(monthRecords(state, year, month).length, doubleMonths.includes(month) ? 2 : 1, year + "-" + month + " 条数");
      }
      same(totals(state, year), { incomeCents: 40600000, taxCents: 0 });
    });
  });

  test("T04.a", "其余五年度每月一条及准确合计", "初始化数据核心", function () {
    const state = fresh();
    [2022, 2023, 2024, 2027, 2028].forEach(function (year) {
      equal(state.recordsByYear[String(year)].length, 12);
      for (let month = 1; month <= 12; month += 1) equal(monthRecords(state, year, month).length, 1);
      same(totals(state, year), { incomeCents: 34800000, taxCents: 0 });
    });
  });

  test("T05.a", "88 个默认 ID 全局唯一且初始化稳定", "ID 核心", function () {
    const first = fresh();
    const second = fresh();
    equal(new Set(allRecords(first).map(function (record) { return record.id; })).size, 88);
    same(allRecords(first).map(function (record) { return record.id; }), allRecords(second).map(function (record) { return record.id; }));
    allRecords(first).forEach(function (record) { assert(typeof record.id === "string" && record.id.length > 0, "ID 必须为非空字符串"); });
  });

  test("T05.b", "新增记录 ID 不与默认或其他新增记录冲突", "ID 核心", function () {
    const state = fresh();
    for (let index = 0; index < 100; index += 1) {
      const record = Data.createRecord(2026, 2, state);
      assert(!allRecords(state).some(function (item) { return item.id === record.id; }), "新增 ID 与现有 ID 重复");
      state.recordsByYear["2026"].push(record);
    }
    equal(new Set(allRecords(state).map(function (record) { return record.id; })).size, 188);
  });

  test("T11.b", "合法导入的最大 sortOrder 不阻止同月新增", "排序边界回归", function () {
    const state = fresh();
    monthRecords(state, 2026, 2)[1].sortOrder = Number.MAX_SAFE_INTEGER;
    Utils.validateState(state);
    const before = clone(state);
    const added = Data.createRecord(2026, 2, state);
    assert(Number.isSafeInteger(added.sortOrder) && added.sortOrder >= 0, "新增排序值必须为非负安全整数");
    same(state, before, "创建记录不得改变现有记录以腾出排序值");
    state.recordsByYear["2026"].push(added);
    const saved = serviceFor().service.save(state);
    equal(monthRecords(saved, 2026, 2).length, 3);
    same(totals(saved, 2026), { incomeCents: 43500000, taxCents: 0 });
    expectOnlyRecordChanged(before, saved, added.id);
  });

  test("T06.a", "有效选中年度保存并恢复，记录按年度独立读取", "存储核心；年度按钮另验", function () {
    const state = fresh(2022);
    const pair = serviceFor(state);
    state.selectedYear = 2028;
    pair.service.save(state);
    const restored = pair.service.load();
    equal(restored.status, "ready");
    equal(restored.state.selectedYear, 2028);
    restored.state.recordsByYear["2028"].forEach(function (record) { equal(record.year, 2028); });
    same(totals(restored.state, 2028), { incomeCents: 34800000, taxCents: 0 });
  });

  test("T07.a", "修改特殊月份收入只改变该 ID 的收入", "候选状态与存储核心；编辑界面另验", function () {
    const before = fresh();
    const after = clone(before);
    const record = monthRecords(after, 2025, 2)[0];
    record.incomeCents = Utils.parseMoney("30000.01");
    const pair = serviceFor();
    const saved = pair.service.save(after);
    same(totals(saved, 2025), { incomeCents: 40700001, taxCents: 0 });
    equal(record.taxCents, 0);
    expectOnlyRecordChanged(before, saved, record.id);
  });

  test("T08.a", "修改税额不改变收入或同月其他记录", "候选状态与存储核心；编辑界面另验", function () {
    const before = fresh();
    const after = clone(before);
    const record = monthRecords(after, 2026, 6)[1];
    record.taxCents = Utils.parseMoney("123.45");
    const saved = serviceFor().service.save(after);
    same(totals(saved, 2026), { incomeCents: 40600000, taxCents: 12345 });
    equal(record.incomeCents, 2900000);
    expectOnlyRecordChanged(before, saved, record.id);
  });

  [[2025, 2], [2025, 9], [2026, 2], [2026, 6]].forEach(function (entry) {
    [0, 1].forEach(function (index) {
      test("T09." + entry[0] + "-" + entry[1] + "-" + (index + 1), "双记录独立编辑：" + entry[0] + " 年 " + entry[1] + " 月第 " + (index + 1) + " 条", "八条记录逐一验证", function () {
        const before = fresh();
        const after = clone(before);
        const record = monthRecords(after, entry[0], entry[1])[index];
        record.incomeCents = 3000001;
        record.taxCents = 12345;
        const saved = serviceFor().service.save(after);
        same(totals(saved, entry[0]), { incomeCents: 40700001, taxCents: 12345 });
        expectOnlyRecordChanged(before, saved, record.id);
      });
    });
  });

  test("T10.a", "独立草稿未提交时原数据与存储保持不变", "克隆/事务核心；实际取消按钮另验", function () {
    const state = fresh();
    const before = JSON.stringify(state);
    const pair = serviceFor(state);
    const raw = pair.store.raw(TEST_KEY);
    const draft = clone(state);
    Object.assign(draft.recordsByYear["2025"][0], { month: 1, incomeType: "未保存类别", employer: "未保存虚构单位", incomeCents: 1, taxCents: 2 });
    equal(JSON.stringify(state), before);
    equal(pair.store.raw(TEST_KEY), raw);
    same(pair.service.load().state, state);
  });

  test("T11.a", "已有月份新增只增加相应金额且保留所有原记录", "新增候选与存储核心", function () {
    const before = fresh();
    const candidate = clone(before);
    const record = Data.createRecord(2025, 2, candidate);
    record.incomeCents = 10001;
    record.taxCents = 202;
    candidate.recordsByYear["2025"].push(record);
    const saved = serviceFor().service.save(candidate);
    equal(monthRecords(saved, 2025, 2).length, 3);
    same(totals(saved, 2025), { incomeCents: 40610001, taxCents: 202 });
    expectOnlyRecordChanged(before, saved, record.id);
  });

  test("T12.a", "删除候选未提交不变，提交后仅删除指定 ID", "删除事务核心；确认对话框另验", function () {
    const state = fresh();
    const pair = serviceFor(state);
    const raw = pair.store.raw(TEST_KEY);
    const candidate = clone(state);
    const target = monthRecords(candidate, 2025, 9)[0];
    candidate.recordsByYear["2025"] = candidate.recordsByYear["2025"].filter(function (record) { return record.id !== target.id; });
    equal(pair.store.raw(TEST_KEY), raw, "提交前存储不变");
    const saved = pair.service.save(candidate);
    equal(saved.recordsByYear["2025"].length, 13);
    equal(monthRecords(saved, 2025, 9).length, 1);
    assert(!allRecords(saved).some(function (record) { return record.id === target.id; }), "仅目标 ID 被删除");
    same(totals(saved, 2025), { incomeCents: 37700000, taxCents: 0 });
    allRecords(saved).forEach(function (record) { same(record, allRecords(state).find(function (item) { return item.id === record.id; })); });
  });

  test("T13.a", "空年度合计为零，重新读取不自动补记录", "空年度持久化核心；空视图另验", function () {
    const state = fresh();
    state.recordsByYear["2025"] = [];
    const pair = serviceFor(state);
    const restored = pair.service.load().state;
    equal(restored.recordsByYear["2025"].length, 0);
    same(totals(restored, 2025), { incomeCents: 0, taxCents: 0 });
    equal(Utils.formatMoney(0), "0.00");
  });

  test("T14.a", "月份倒序，同月按 sortOrder 与 ID 稳定排序且不改输入", "排序核心；列表重绘另验", function () {
    const state = fresh();
    const records = state.recordsByYear["2025"];
    const edited = records.find(function (record) { return record.month === 12; });
    edited.month = 1;
    const before = JSON.stringify(records);
    const sorted = Utils.sortRecords(records);
    equal(JSON.stringify(records), before, "排序不得原地改变输入");
    for (let index = 1; index < sorted.length; index += 1) {
      const a = sorted[index - 1];
      const b = sorted[index];
      assert(a.month >= b.month, "月份应降序");
      if (a.month === b.month) {
        assert(a.sortOrder <= b.sortOrder, "同月顺序应稳定");
        if (a.sortOrder === b.sortOrder) assert(a.id <= b.id, "相同 sortOrder 应以 ID 兜底排序");
      }
    }
    equal(sorted[0].month, 11);
  });

  test("T15.a", "编辑、新增、删除及选中年度全部可重新读取", "刷新所需存储恢复核心；浏览器刷新另验", function () {
    const state = fresh(2028);
    state.recordsByYear["2025"][0].employer = "持久化示例单位（虚构）";
    state.recordsByYear["2025"][0].taxCents = 345;
    state.recordsByYear["2026"].pop();
    const record = Data.createRecord(2028, 1, state);
    record.incomeCents = 10;
    state.recordsByYear["2028"].push(record);
    const pair = serviceFor(state);
    const newService = Storage.createService(pair.store, TEST_KEY);
    same(newService.load().state, Utils.validateState(state));
  });

  test("T16.a", "编辑 2025 后其他六年度字段完整保留", "年度隔离核心", function () {
    const before = fresh();
    const state = clone(before);
    state.recordsByYear["2025"][0].incomeCents = 100;
    state.recordsByYear["2025"][0].taxCents = 300;
    const saved = serviceFor().service.save(state);
    Config.YEARS.filter(function (year) { return year !== 2025; }).forEach(function (year) {
      same(saved.recordsByYear[String(year)], before.recordsByYear[String(year)], year + " 应保持不变");
    });
  });

  test("T17.a", "只替换当前年度默认数据，其他年度编辑仍保留", "重置候选与存储核心；确认另验", function () {
    const state = fresh();
    state.recordsByYear["2025"][0].incomeCents = 100;
    state.recordsByYear["2026"][0].employer = "保留编辑的虚构单位";
    const untouched = JSON.stringify(state.recordsByYear["2026"]);
    const candidate = Data.resetYear(state, 2025);
    const saved = serviceFor().service.save(candidate);
    equal(JSON.stringify(saved.recordsByYear["2026"]), untouched);
    equal(saved.recordsByYear["2025"].length, 14);
    same(totals(saved, 2025), { incomeCents: 40600000, taxCents: 0 });
  });

  test("T17.b", "重置当前年避让其他年度合法占用的默认 ID", "跨年度 ID 碰撞回归", function () {
    const state = fresh(2028);
    const current = monthRecords(state, 2025, 2)[0];
    const occupiedId = current.id;
    current.id = "custom-current-year-record-for-reset-test";
    current.incomeCents = 1;
    const other = state.recordsByYear["2026"][0];
    other.id = occupiedId;
    other.employer = "保留其他年度字段的虚构单位";
    other.taxCents = 12345;
    Utils.validateState(state);
    const before = clone(state);
    const candidate = Data.resetYear(state, 2025);
    same(state, before, "重置必须生成独立候选，不修改输入状态");
    equal(candidate.selectedYear, 2028);
    Config.YEARS.filter(function (year) { return year !== 2025; }).forEach(function (year) {
      same(candidate.recordsByYear[String(year)], before.recordsByYear[String(year)], "重置不能更改其他年度 ID 或字段");
    });
    equal(candidate.recordsByYear["2025"].length, 14);
    same(totals(candidate, 2025), { incomeCents: 40600000, taxCents: 0 });
    assert(!candidate.recordsByYear["2025"].some(function (record) { return record.id === occupiedId; }), "被其他年度占用的默认 ID 必须避让");
    equal(new Set(allRecords(candidate).map(function (record) { return record.id; })).size, 88);
    same(serviceFor().service.save(candidate), Utils.validateState(candidate));
  });

  test("T18.a", "全量默认候选不隐式写入，明确提交恢复 88 条", "重置事务核心；二次确认另验", function () {
    const state = fresh();
    state.recordsByYear["2025"] = [];
    const pair = serviceFor(state);
    const raw = pair.store.raw(TEST_KEY);
    const reset = fresh(2026);
    equal(pair.store.raw(TEST_KEY), raw);
    const saved = pair.service.save(reset);
    equal(allRecords(saved).length, 88);
    same(totals(saved, 2025), { incomeCents: 40600000, taxCents: 0 });
  });

  test("T19.a", "长文本保存及重新读取时不截断字段", "数据完整性核心；列表省略与编辑显示另验", function () {
    const state = fresh();
    const text = "仅用于测试的虚构单位与类别".repeat(60);
    state.recordsByYear["2025"][0].employer = text;
    state.recordsByYear["2025"][0].incomeType = text;
    const pair = serviceFor(state);
    const restored = pair.service.load().state.recordsByYear["2025"][0];
    equal(restored.employer, text);
    equal(restored.incomeType, text);
  });

  test("T20.a", "历史与未来边界年度合法，当前年超界时钳制", "年度工具核心；模拟标识另验", function () {
    equal(Utils.getDefaultYear(new Date("2020-06-01T00:00:00Z")), 2022);
    equal(Utils.getDefaultYear(new Date("2030-06-01T00:00:00Z")), 2028);
    equal(Utils.getDefaultYear(new Date("2026-06-01T00:00:00Z")), 2026);
    equal(Utils.validateState(fresh(2022)).selectedYear, 2022);
    equal(Utils.validateState(fresh(2028)).selectedYear, 2028);
  });

  test("T21.a", "0.10 + 0.20 使用整数分准确显示 0.30", "金额核心", function () {
    const state = fresh();
    const one = state.recordsByYear["2022"][0];
    const two = state.recordsByYear["2022"][1];
    one.incomeCents = Utils.parseMoney("0.10");
    two.incomeCents = Utils.parseMoney("0.20");
    equal(Utils.formatMoney(Utils.sumRecords([one, two]).incomeCents), "0.30");
  });

  test("T22.a", "0、1、1.2、1.23 格式化为固定两位", "金额核心", function () {
    [["0", 0, "0.00"], ["1", 100, "1.00"], ["1.2", 120, "1.20"], ["1.23", 123, "1.23"]].forEach(function (entry) {
      equal(Utils.parseMoney(entry[0]), entry[1]);
      equal(Utils.formatMoney(entry[1]), entry[2]);
    });
  });

  test("T23.a", "拒绝空值、负数、三位小数、指数及非十进制金额", "金额校验核心", function () {
    ["", " ", "-1", "1.234", "1e3", "NaN", "Infinity", "+1", "0x10", "1,000", "1.2.3"].forEach(function (value) {
      throws(function () { Utils.parseMoney(value); }, "应拒绝金额 " + JSON.stringify(value));
    });
  });

  test("T23.b", "无效金额字段不能写入，已有存储不变", "存储校验事务核心", function () {
    const pair = serviceFor(fresh());
    const raw = pair.store.raw(TEST_KEY);
    [-1, 1.5, NaN, Infinity, "100"].forEach(function (value) {
      const candidate = fresh();
      candidate.recordsByYear["2025"][0].incomeCents = value;
      throws(function () { pair.service.save(candidate); });
      equal(pair.store.raw(TEST_KEY), raw);
    });
  });

  test("T24.a", "安全整数金额边界精确转换并拒绝超界", "金额精度核心", function () {
    equal(Utils.parseMoney("90071992547409.91"), Number.MAX_SAFE_INTEGER);
    equal(Utils.formatMoney(Number.MAX_SAFE_INTEGER), "90071992547409.91");
    throws(function () { Utils.parseMoney("90071992547409.92"); });
    throws(function () { Utils.parseMoney("999999999999999999999999999"); });
    throws(function () { Utils.formatMoney(Number.MAX_SAFE_INTEGER + 1); });
  });

  test("T24.b", "任一年度汇总超界时拒绝保存和导入，原状态完整", "汇总溢出事务核心", function () {
    const pair = serviceFor(fresh());
    const raw = pair.store.raw(TEST_KEY);
    ["incomeCents", "taxCents"].forEach(function (field) {
      const candidate = fresh();
      candidate.recordsByYear["2025"].forEach(function (record) { record[field] = 0; });
      candidate.recordsByYear["2025"][0][field] = Number.MAX_SAFE_INTEGER;
      candidate.recordsByYear["2025"][1][field] = 1;
      throws(function () { pair.service.save(candidate); });
      throws(function () { Storage.parseImport(JSON.stringify(candidate)); });
      equal(pair.store.raw(TEST_KEY), raw);
    });
  });

  test("T25.a", "月份、所属年度、空白文本及字段类型无效均拒绝", "记录校验核心", function () {
    const base = fresh().recordsByYear["2025"][0];
    const changes = [
      { month: 0 }, { month: 13 }, { month: 1.5 }, { month: "2" },
      { year: 2026 }, { year: 2021 }, { incomeType: "   " }, { employer: "\n\t" },
      { employer: 123 }, { id: "" }, { sortOrder: -1 }, { sortOrder: 0.5 }, { updatedAt: "无效时间" }
    ];
    changes.forEach(function (change) {
      throws(function () { Utils.validateRecord(Object.assign({}, base, change), 2025); }, "应拒绝 " + JSON.stringify(change));
    });
    throws(function () { Data.createYear(2021); });
    throws(function () { Data.createYear(2029); });
  });

  test("T25.b", "跨年度记录和缺失年度不能写入", "完整状态校验核心", function () {
    const pair = serviceFor(fresh());
    const raw = pair.store.raw(TEST_KEY);
    const wrongYear = fresh();
    wrongYear.recordsByYear["2025"][0].year = 2026;
    throws(function () { pair.service.save(wrongYear); });
    const missingYear = fresh();
    delete missingYear.recordsByYear["2028"];
    throws(function () { pair.service.save(missingYear); });
    equal(pair.store.raw(TEST_KEY), raw);
  });

  test("T26.a", "HTML 字符串按原始文本保存与导入", "文本存储核心；应用 DOM 纯文本渲染另验", function () {
    const state = fresh();
    const payload = "<img src=x onerror=window.__incomeDemoXSS=1><script>window.__incomeDemoXSS=2</script>";
    state.recordsByYear["2025"][0].employer = payload;
    state.recordsByYear["2025"][0].incomeType = payload;
    const pair = serviceFor(state);
    const imported = Storage.parseImport(pair.service.exportJSON(pair.service.load().state));
    equal(imported.recordsByYear["2025"][0].employer, payload);
    equal(imported.recordsByYear["2025"][0].incomeType, payload);
    assert(window.__incomeDemoXSS === undefined, "测试不应执行字符串中的代码");
  });

  test("T27.a", "存储写入异常抛错，原存储与调用方候选保留", "持久化失败核心；界面草稿与提示另验", function () {
    const pair = serviceFor(fresh());
    const raw = pair.store.raw(TEST_KEY);
    const candidate = fresh();
    candidate.recordsByYear["2025"][0].incomeCents = 123;
    const draft = JSON.stringify(candidate);
    pair.store.failWrite = true;
    throws(function () { pair.service.save(candidate); });
    equal(pair.store.raw(TEST_KEY), raw);
    equal(JSON.stringify(candidate), draft, "失败后候选草稿必须保留");
    pair.store.failWrite = false;
    equal(pair.service.save(candidate).recordsByYear["2025"][0].incomeCents, 123, "可重试保存");
  });

  test("T27.b", "首次读取/写入失败明确标记 unavailable 并提供内存数据", "存储降级核心；界面提示另验", function () {
    ["failRead", "failWrite"].forEach(function (field) {
      const store = memoryStorage();
      store[field] = true;
      const result = Storage.createService(store, TEST_KEY).load();
      equal(result.status, "unavailable");
      assert(result.error && result.error.message, "不可用状态需错误信息");
      equal(allRecords(result.state).length, 88, "不可用时仍提供默认内存演示数据");
    });
  });

  test("T28.a", "损坏 JSON 保留原文且不静默覆盖", "错误恢复存储核心；恢复界面另验", function () {
    ["{损坏 JSON", "null", "[]", "{}"].forEach(function (raw) {
      const store = memoryStorage({ [TEST_KEY]: raw });
      const service = Storage.createService(store, TEST_KEY);
      const result = service.load();
      assert(result.status === "corrupt" || result.status === "incompatible", "错误数据不得进入 ready/initialized");
      equal(result.state, null);
      equal(store.writes, 0);
      equal(service.readRaw(), raw);
      equal(store.raw(TEST_KEY), raw);
    });
  });

  test("T28.b", "已有有效数据与空年度读取不因默认规则而被升级覆盖", "不覆盖既有数据核心", function () {
    const state = fresh();
    state.recordsByYear["2025"] = state.recordsByYear["2025"].filter(function (record) { return record.month !== 2; });
    state.recordsByYear["2026"] = [];
    state.recordsByYear["2027"][0].incomeCents = 654321;
    const store = memoryStorage({ [TEST_KEY]: JSON.stringify(state) });
    const result = Storage.createService(store, TEST_KEY).load();
    equal(result.status, "ready");
    equal(store.writes, 0);
    same(result.state, Utils.validateState(state));
  });

  test("T29.a", "修改后的整份数据导出再导入保持一致", "备份核心", function () {
    const state = fresh(2028);
    state.recordsByYear["2025"][0].incomeCents = 3000001;
    state.recordsByYear["2026"][0].taxCents = 12345;
    state.recordsByYear["2027"] = [];
    const exported = Storage.exportJSON(state);
    assert(typeof exported === "string", "导出为 JSON 字符串");
    same(Storage.parseImport(exported), Utils.validateState(state));
    [[2025, 2], [2025, 9], [2026, 2], [2026, 6]].forEach(function (entry) {
      equal(monthRecords(Storage.parseImport(exported), entry[0], entry[1]).length, 2);
    });
  });

  test("T30.a", "无效 JSON、重复 ID、缺失年度与非法字段导入不影响原存储", "导入完整校验核心", function () {
    const pair = serviceFor(fresh());
    const raw = pair.store.raw(TEST_KEY);
    const duplicate = fresh();
    duplicate.recordsByYear["2026"][0].id = duplicate.recordsByYear["2025"][0].id;
    const missing = fresh();
    delete missing.recordsByYear["2022"];
    const invalid = fresh();
    invalid.recordsByYear["2025"][0].taxCents = -1;
    ["not json", "null", JSON.stringify(duplicate), JSON.stringify(missing), JSON.stringify(invalid)].forEach(function (text) {
      throws(function () { pair.service.parseImport(text); });
      equal(pair.store.raw(TEST_KEY), raw);
    });
  });

  test("T30.b", "导入体积上限同时检查文件体积与实际文本体积", "导入防御上限核心", function () {
    const good = Storage.exportJSON(fresh());
    throws(function () { Storage.parseImport(good, Config.MAX_IMPORT_BYTES + 1); });
    const state = fresh();
    state.recordsByYear["2025"][0].employer = "测".repeat(Math.floor(Config.MAX_IMPORT_BYTES / 3) + 1);
    throws(function () { Storage.parseImport(JSON.stringify(state)); }, "超限 UTF-8 文本应拒绝");
  });

  test("T30.c", "导入只接受必要字段，不注入未知字段或原型", "导入字段清理核心", function () {
    const state = fresh();
    state.extra = "不应进入持久化对象";
    state.recordsByYear["2025"][0].untrusted = "额外字段";
    let clean;
    try { clean = Storage.parseImport(JSON.stringify(state)); } catch (error) {
      assert(error instanceof Error && error.message, "允许明确拒绝未知字段");
      return;
    }
    assert(!Object.prototype.hasOwnProperty.call(clean, "extra"), "未知根字段应清理");
    assert(!Object.prototype.hasOwnProperty.call(clean.recordsByYear["2025"][0], "untrusted"), "未知记录字段应清理");
    const malicious = Storage.exportJSON(fresh()).replace('"schemaVersion":', '"__proto__":{"incomeDemoPolluted":true},"schemaVersion":');
    try { Storage.parseImport(malicious); } catch (error) { assert(error instanceof Error, "允许拒绝原型字段"); }
    equal(Object.prototype.incomeDemoPolluted, undefined, "不得污染原型");
  });

  test("T31.a", "仅解析导入不覆盖，提交后整份替换而不合并", "覆盖事务核心；确认按钮另验", function () {
    const current = fresh();
    current.recordsByYear["2025"][0].employer = "旧数据的虚构单位";
    const pair = serviceFor(current);
    const raw = pair.store.raw(TEST_KEY);
    const imported = fresh(2022);
    imported.recordsByYear["2025"] = [];
    imported.recordsByYear["2028"][0].taxCents = 999;
    const preview = pair.service.parseImport(Storage.exportJSON(imported));
    equal(pair.store.raw(TEST_KEY), raw, "解析和取消不应写入");
    pair.service.save(preview);
    same(pair.service.load().state, Utils.validateState(imported));
    equal(pair.service.load().state.recordsByYear["2025"].length, 0, "不得隐式合并旧年度记录");
  });

  test("T32.a", "不兼容版本提示且原始备份不被覆盖", "版本保护核心；恢复界面另验", function () {
    [0, 2, 999].forEach(function (version) {
      const state = fresh();
      state.schemaVersion = version;
      const raw = JSON.stringify(state);
      const store = memoryStorage({ [TEST_KEY]: raw });
      const service = Storage.createService(store, TEST_KEY);
      const result = service.load();
      equal(result.status, "incompatible");
      equal(result.state, null);
      equal(store.writes, 0);
      equal(service.readRaw(), raw);
      throws(function () { service.parseImport(raw); });
      equal(store.raw(TEST_KEY), raw);
    });
  });

  test("隔离.a", "测试服务只访问显式注入的测试 key", "测试安全边界", function () {
    const store = memoryStorage({ [Config.STORAGE_KEY]: "正式数据占位符，禁止修改" });
    const service = Storage.createService(store, TEST_KEY);
    const result = service.load();
    equal(result.status, "initialized");
    equal(store.raw(Config.STORAGE_KEY), "正式数据占位符，禁止修改");
    same(store.keys().sort(), [Config.STORAGE_KEY, TEST_KEY].sort());
  });

  function renderResult(result) {
    const row = document.createElement("li");
    row.className = result.status.toLowerCase();
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = result.status;
    const title = document.createElement("strong");
    title.textContent = result.id + " · " + result.title;
    const scope = document.createElement("span");
    scope.className = "description";
    scope.textContent = result.scope;
    row.append(badge, title, scope);
    if (result.error) {
      const error = document.createElement("pre");
      error.textContent = result.error;
      row.append(error);
    }
    document.getElementById("results").append(row);
  }

  async function runTests() {
    const button = document.getElementById("run-tests");
    if (button.disabled) return;
    button.disabled = true;
    document.getElementById("results").replaceChildren();
    document.getElementById("summary").textContent = "正在运行隔离核心测试……";
    const started = performance.now();
    const report = { status: "running", passed: 0, failed: 0, total: tests.length, startedAt: new Date().toISOString(), environment: navigator.userAgent, results: [] };
    window.__incomeDemoTests = report;
    document.getElementById("environment").textContent = "执行时间：" + report.startedAt + "；环境：" + report.environment;
    try {
      const namespace = window.IncomeDemo || {};
      Config = namespace.Config;
      Utils = namespace.Utils;
      Data = namespace.Data;
      Storage = namespace.Storage;
      assert(Config && Utils && Data && Storage, "业务模块未加载，请通过本地 HTTP 检查脚本路径及控制台");
      for (const item of tests) {
        const result = { id: item.id, title: item.title, scope: item.scope, status: "PASS", error: null };
        try {
          await item.run();
          report.passed += 1;
        } catch (error) {
          result.status = "FAIL";
          result.error = error && error.stack ? error.stack : String(error);
          report.failed += 1;
        }
        report.results.push(result);
        renderResult(result);
      }
      report.status = report.failed ? "failed" : "passed";
    } catch (error) {
      report.status = "failed";
      report.failed += 1;
      const result = { id: "加载", title: "测试启动", scope: "尚未执行业务测试", status: "FAIL", error: error.message };
      report.results.push(result);
      renderResult(result);
    } finally {
      report.durationMs = Math.round(performance.now() - started);
      document.getElementById("summary").textContent = "已执行 " + report.results.length + " 项核心子场景：" + report.passed + " PASS，" + report.failed + " FAIL（" + report.durationMs + " ms）。界面及真机项目请另行验收。";
      button.disabled = false;
    }
  }

  document.getElementById("run-tests").addEventListener("click", runTests);
  runTests();
}());
