(function () {
  'use strict';

  const { Config, Utils, Data, Storage } = window.IncomeDemo;
  const byId = (id) => document.getElementById(id);
  const sandbox = new URLSearchParams(window.location.search).get('sandbox') === '1';
  let browserStorage;
  try { browserStorage = window.localStorage; } catch (_) { browserStorage = null; }
  const service = Storage.createService(browserStorage, sandbox ? 'income-demo:test-ui:v1' : Config.STORAGE_KEY);
  const loaded = service.load();
  let state = loaded.state || Data.createState();
  let recovery = loaded.status === 'corrupt' || loaded.status === 'incompatible';
  let memoryMode = loaded.status === 'unavailable';
  let rawBackup = loaded.raw;
  let view = recovery ? 'manage' : 'detail';
  let draft = null;
  let initialForm = '';
  let pendingImport = null;
  let importGeneration = 0;
  let feedbackTimer;
  const views = ['detail', 'years', 'edit', 'manage'];

  byId('sandbox-note').hidden = !sandbox;
  for (let month = 1; month <= 12; month += 1) {
    const option = document.createElement('option');
    option.value = String(month);
    option.textContent = String(month).padStart(2, '0') + ' 月';
    byId('record-month').append(option);
  }

  function notice() {
    const el = byId('storage-notice');
    let message = '';
    if (recovery) message = '本地数据无法读取，原始存储未改动。请先导出原始存储，再导入有效备份或明确重置全部年度。' + (loaded.error ? ' ' + loaded.error.message : '');
    else if (memoryMode) message = '持久化不可用：当前仅在内存中演示，刷新会丢失变更。请导出备份。';
    el.textContent = message;
    el.hidden = !message;
    byId('raw-export-button').hidden = !recovery;
    byId('export-button').disabled = recovery;
    byId('reset-year-button').disabled = recovery;
  }

  function feedback(message) {
    clearTimeout(feedbackTimer);
    byId('feedback').textContent = message;
    byId('feedback').hidden = false;
    feedbackTimer = setTimeout(() => { byId('feedback').hidden = true; }, 6000);
  }

  function errorAt(id, error) {
    const el = byId(id);
    el.textContent = error instanceof Error ? error.message : String(error);
    el.hidden = false;
  }

  function formValues() {
    return {
      month: byId('record-month').value,
      incomeType: byId('record-type').value,
      employer: byId('record-employer').value,
      income: byId('record-income').value,
      tax: byId('record-tax').value
    };
  }

  function isDirty() { return view === 'edit' && JSON.stringify(formValues()) !== initialForm; }

  function confirmAction(message) {
    const dialog = byId('confirm-dialog');
    if (typeof dialog.showModal !== 'function') return Promise.resolve(window.confirm(message));
    return new Promise((resolve) => {
      byId('confirm-message').textContent = message;
      dialog.returnValue = 'cancel';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
      dialog.showModal();
    });
  }

  async function leaveDraft() {
    return !isDirty() || await confirmAction('有未保存的修改。是否放弃这些修改？');
  }

  // Persist a validated candidate before replacing the visible application state.
  function commit(candidate) {
    if (recovery) throw new Error('原始数据尚未恢复。请导入有效备份或重置全部年度。');
    state = memoryMode ? Utils.validateState(candidate) : service.save(candidate);
  }

  function savedMessage(message) {
    feedback(memoryMode ? message + '（仅在内存中，尚未持久保存）' : message + '，已保存到此浏览器');
  }

  function renderDetails() {
    const records = Utils.sortRecords(state.recordsByYear[state.selectedYear]);
    const totals = Utils.sumRecords(records);
    byId('income-total').textContent = Utils.formatMoney(totals.incomeCents);
    byId('tax-total').textContent = Utils.formatMoney(totals.taxCents);
    byId('detail-view').setAttribute('aria-label', state.selectedYear + ' 年度收入与税额明细');
    byId('empty-state').hidden = records.length !== 0;
    const positions = {};
    const fragment = document.createDocumentFragment();
    records.forEach((record) => {
      positions[record.month] = (positions[record.month] || 0) + 1;
      const li = document.createElement('li');
      li.className = 'record';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'record-button';
      button.dataset.id = record.id;
      const monthLabel = record.year + '-' + String(record.month).padStart(2, '0');
      const ordinal = positions[record.month];
      button.setAttribute('aria-label', '编辑 ' + monthLabel + ' 第 ' + ordinal + ' 条记录');
      const heading = document.createElement('div');
      heading.className = 'record-heading';
      const title = document.createElement('strong');
      title.textContent = '工资薪金';
      const date = document.createElement('span');
      date.className = 'record-date';
      date.textContent = monthLabel;
      heading.append(title, date);
      const body = document.createElement('div');
      body.className = 'record-body';
      const info = document.createElement('div');
      info.className = 'record-info';
      [
        ['所得项目小类：', record.incomeType],
        ['扣缴义务人：', record.employer]
      ].forEach(([labelText, valueText]) => {
        const p = document.createElement('p');
        p.className = 'record-field';
        const label = document.createElement('span');
        label.className = 'record-label';
        label.textContent = labelText;
        const value = document.createElement('span');
        value.className = 'record-value';
        value.textContent = valueText;
        p.append(label, value);
        info.append(p);
      });
      [
        ['收入：' + Utils.formatMoney(record.incomeCents) + '元', 'record-money'],
        ['已申报税额：' + Utils.formatMoney(record.taxCents) + '元', 'record-money']
      ].forEach(([text, className]) => {
        const p = document.createElement('p');
        p.textContent = text;
        p.className = className;
        info.append(p);
      });
      const open = document.createElement('span');
      open.className = 'record-open';
      open.setAttribute('aria-hidden', 'true');
      body.append(info, open);
      button.append(heading, body);
      li.append(button);
      fragment.append(li);
    });
    byId('record-list').replaceChildren(fragment);
  }

  function renderYears() {
    const fragment = document.createDocumentFragment();
    [...Config.YEARS].reverse().forEach((year) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'year-button';
      button.type = 'button';
      button.dataset.year = String(year);
      button.setAttribute('aria-current', String(year === state.selectedYear));
      const title = document.createElement('strong');
      title.textContent = year + ' 年';
      const count = document.createElement('span');
      count.textContent = state.recordsByYear[year].length + ' 条模拟记录' + (year === state.selectedYear ? ' · 当前' : '');
      button.append(title, count);
      li.append(button);
      fragment.append(li);
    });
    byId('year-list').replaceChildren(fragment);
  }

  function showView(next, focus) {
    view = next;
    views.forEach((name) => { byId(name + '-view').hidden = name !== next; });
    const titles = { detail: '收入纳税明细', years: '选择年度', edit: draft && draft.isNew ? '新增记录' : '编辑记录', manage: '数据管理' };
    byId('view-title').textContent = titles[next];
    byId('back-button').textContent = '返回';
    byId('back-button').disabled = recovery;
    byId('back-button').hidden = recovery;
    byId('manage-button').hidden = next === 'manage';
    byId('reset-year-button').textContent = '重置 ' + state.selectedYear + ' 年度';
    if (next === 'detail') renderDetails();
    if (next === 'years') renderYears();
    notice();
    if (focus) byId('view-title').focus({ preventScroll: true });
  }

  function openEditor(id) {
    const current = id ? state.recordsByYear[state.selectedYear].find((record) => record.id === id) : null;
    if (id && !current) return;
    let base;
    try {
      base = current || Data.createRecord(state.selectedYear, Math.min(12, new Date().getMonth() + 1), state);
    } catch (error) {
      feedback('无法创建记录：' + error.message);
      return;
    }
    draft = { record: { ...base }, isNew: !current };
    byId('record-month').value = String(base.month);
    byId('record-type').value = base.incomeType;
    byId('record-employer').value = base.employer;
    byId('record-income').value = Utils.formatMoney(base.incomeCents);
    byId('record-tax').value = Utils.formatMoney(base.taxCents);
    byId('edit-context').textContent = '所属年度：' + state.selectedYear + ' 年。仅修改这一条记录，其他记录保持原值。';
    byId('form-error').hidden = true;
    byId('delete-button').hidden = draft.isNew;
    initialForm = JSON.stringify(formValues());
    byId('edit-view').scrollTop = 0;
    showView('edit', true);
  }

  byId('back-button').addEventListener('click', async () => {
    if (!await leaveDraft()) return;
    draft = null;
    showView(view === 'detail' ? 'years' : 'detail', true);
  });
  byId('manage-button').addEventListener('click', async () => {
    if (!await leaveDraft()) return;
    draft = null;
    byId('manage-error').hidden = true;
    showView('manage', true);
  });
  byId('year-list').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-year]');
    if (!button) return;
    try {
      const candidate = Utils.cloneState(state);
      candidate.selectedYear = Number(button.dataset.year);
      commit(candidate);
      showView('detail', true);
      byId('record-scroll').scrollTop = 0;
    } catch (error) { feedback('年度选择未保存：' + error.message); }
  });
  byId('record-list').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-id]');
    if (button) openEditor(button.dataset.id);
  });
  byId('add-button').addEventListener('click', () => openEditor());
  byId('cancel-button').addEventListener('click', async () => {
    if (!await leaveDraft()) return;
    draft = null;
    showView('detail', true);
  });

  byId('record-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!draft) return;
    byId('form-error').hidden = true;
    try {
      const values = formValues();
      const updated = Utils.validateRecord({
        ...draft.record,
        month: Number(values.month),
        incomeType: values.incomeType,
        employer: values.employer,
        incomeCents: Utils.parseMoney(values.income),
        taxCents: Utils.parseMoney(values.tax),
        updatedAt: new Date().toISOString()
      }, state.selectedYear);
      const candidate = Utils.cloneState(state);
      if (draft.isNew) candidate.recordsByYear[state.selectedYear].push(updated);
      else candidate.recordsByYear[state.selectedYear] = candidate.recordsByYear[state.selectedYear].map((record) => record.id === updated.id ? updated : record);
      commit(candidate);
      draft = null;
      showView('detail', true);
      savedMessage('记录已更新');
    } catch (error) { errorAt('form-error', error); }
  });

  byId('delete-button').addEventListener('click', async () => {
    if (!draft || draft.isNew || !await confirmAction('确认删除这条模拟记录？仅删除当前记录，其他同月记录不会受影响。')) return;
    try {
      const candidate = Utils.cloneState(state);
      candidate.recordsByYear[state.selectedYear] = candidate.recordsByYear[state.selectedYear].filter((record) => record.id !== draft.record.id);
      commit(candidate);
      draft = null;
      showView('detail', true);
      savedMessage('记录已删除');
    } catch (error) { errorAt('form-error', error); }
  });

  function download(text, filename, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  byId('export-button').addEventListener('click', () => {
    try {
      download(Storage.exportJSON(state), 'income-demo-backup-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json;charset=utf-8');
      feedback('已发起本地备份下载；iOS 可在浏览器下载或文件中保存。');
    } catch (error) { errorAt('manage-error', error); }
  });
  byId('raw-export-button').addEventListener('click', () => {
    try {
      const raw = rawBackup == null ? service.readRaw() : rawBackup;
      if (raw == null) throw new Error('没有可导出的原始存储。');
      download(raw, 'income-demo-raw-' + new Date().toISOString().slice(0, 10) + '.txt', 'text/plain;charset=utf-8');
      feedback('已发起原始存储下载，恢复操作前请先保存文件。');
    } catch (error) { errorAt('manage-error', error); }
  });

  function clearImport() {
    importGeneration += 1;
    pendingImport = null;
    byId('import-file').value = '';
    byId('import-preview').hidden = true;
    byId('import-actions').hidden = true;
  }
  byId('import-file').addEventListener('change', async () => {
    const generation = ++importGeneration;
    pendingImport = null;
    byId('import-preview').hidden = true;
    byId('import-actions').hidden = true;
    byId('manage-error').hidden = true;
    const file = byId('import-file').files[0];
    if (!file) return;
    try {
      if (file.size > Config.MAX_IMPORT_BYTES) throw new Error('文件超过 1 MiB 上限，请选择较小的有效备份。');
      const text = await file.text();
      if (generation !== importGeneration) return;
      pendingImport = Storage.parseImport(text, file.size);
      const count = Config.YEARS.reduce((sum, year) => sum + pendingImport.recordsByYear[year].length, 0);
      byId('import-preview').textContent = '备份校验通过：7 个年度，共 ' + count + ' 条记录。将覆盖全部现有数据，并恢复备份选择的 ' + pendingImport.selectedYear + ' 年。';
      byId('import-preview').hidden = false;
      byId('import-actions').hidden = false;
    } catch (error) {
      if (generation === importGeneration) errorAt('manage-error', error);
    }
  });
  byId('cancel-import-button').addEventListener('click', clearImport);
  byId('confirm-import-button').addEventListener('click', async () => {
    if (!pendingImport || !await confirmAction('确认用这份备份覆盖全部七个年度？此操作会替换所有现有记录。')) return;
    try {
      const candidate = pendingImport;
      const restored = memoryMode ? Utils.validateState(candidate) : service.save(candidate);
      state = restored;
      recovery = false;
      rawBackup = null;
      clearImport();
      byId('manage-error').hidden = true;
      showView('detail', true);
      byId('record-scroll').scrollTop = 0;
      savedMessage('备份已导入');
    } catch (error) { errorAt('manage-error', error); }
  });

  byId('reset-year-button').addEventListener('click', async () => {
    if (!await confirmAction('确认重置 ' + state.selectedYear + ' 年度？该年度所有记录将恢复默认值，其他年度不变。')) return;
    try {
      const candidate = Data.resetYear(state, state.selectedYear);
      commit(candidate);
      clearImport();
      showView('detail', true);
      byId('record-scroll').scrollTop = 0;
      savedMessage('当前年度已重置');
    } catch (error) { errorAt('manage-error', error); }
  });
  byId('reset-all-button').addEventListener('click', async () => {
    if (!await confirmAction('确认重置全部七个年度？所有编辑、新增和删除结果将被替换为 88 条默认模拟记录。建议先导出备份。')) return;
    try {
      const candidate = Data.createState(state.selectedYear);
      state = memoryMode ? Utils.validateState(candidate) : service.save(candidate);
      recovery = false;
      rawBackup = null;
      clearImport();
      showView('detail', true);
      byId('record-scroll').scrollTop = 0;
      savedMessage('全部年度已重置');
    } catch (error) { errorAt('manage-error', error); }
  });

  window.addEventListener('beforeunload', (event) => {
    if (!isDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  });

  showView(view, false);
})();
