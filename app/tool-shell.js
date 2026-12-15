/* Shared navigation for the ten project-scoped tools; no research state is changed. */
(function () {
  'use strict';
  const workflow = [
    ['eligibility.html', 'Eligibility criteria', '纳入与排除标准'],
    ['search-strategy.html', 'Search strategy', '检索策略'],
    ['title-abstract-screening.html', 'Title and abstract screening', '题目与摘要筛选'],
    ['full-text-screening.html', 'Full-text assess', '全文评估'],
    ['extraction.html', 'Extraction', '数据提取'],
    ['risk-of-bias.html', 'Risk of bias assessment', '偏倚风险评估'],
    ['analysis.html', 'Analysis', '统计分析'],
    ['certainty-of-evidence.html', 'Certainty of evidence', '证据确定性评价']
  ];
  const writing = [
    ['build-protocol.html', 'Proposal', '方案'],
    ['drafting-manuscript.html', 'Report', '报告']
  ];
  const url = new URL(location.href);
  const allTools = [writing[0], ...workflow, writing[1]];
  const current = allTools.find(step => url.pathname.endsWith('/' + step[0]));
  let steps = workflow;
  let index = steps.indexOf(current);
  const nav = document.querySelector('.tool-flow');
  if (!current || !nav) return;
  const projectId = url.searchParams.get('projectId') || url.searchParams.get('project') || url.searchParams.get('id') || '';
  let projectReady = false;
  function destination(file) {
    const target = new URL(file, url);
    if (projectId) target.searchParams.set('projectId', projectId);
    return target.href;
  }
  const home = nav.querySelector('[data-flow-home]');
  const previous = nav.querySelector('[data-flow-previous]');
  const next = nav.querySelector('[data-flow-next]');
  const picker = nav.querySelector('[data-flow-picker]');
  const label = nav.querySelector('[data-flow-label]');
  const projects = destination(projectId ? 'index.html?view=project' : 'index.html?view=toolset');
  home.href = projects;
  function setLink(link, href) {
    if (!link) return;
    if (href) {
      link.href = href;
      link.removeAttribute('aria-disabled');
      link.removeAttribute('tabindex');
    } else {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
      link.setAttribute('tabindex', '-1');
    }
  }
  // The real next anchor is kept in place, including Eligibility's save handler.
  // Jumping to another tool uses an anchor too, so the dashboard iframe router
  // can intercept it and keep its history and selected project in sync.
  const jump = document.createElement('a');
  jump.hidden = true;
  jump.setAttribute('aria-hidden', 'true');
  jump.tabIndex = -1;
  nav.appendChild(jump);
  picker.addEventListener('change', () => {
    const selected = steps.find(step => step[0] === picker.value);
    if (selected && selected !== current) {
      if (selected === steps[index + 1] && next) next.click();
      else if (selected === steps[index - 1] && previous) previous.click();
      else { jump.href = destination(selected[0]); jump.click(); }
    }
    picker.value = current[0];
  });
  nav.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.defaultPrevented || link === next && next.id === 'next-search-strategy') return;
    if (link.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return; }
    const before = new CustomEvent('aimstep:before-tool-navigation', {cancelable:true, detail:{href:link.href}});
    if (!document.dispatchEvent(before)) event.preventDefault();
  });
  function renderLanguage() {
    steps = projectReady ? allTools : workflow;
    index = steps.indexOf(current);
    setLink(previous, index > 0 ? destination(steps[index - 1][0]) : null);
    setLink(next, index < 0 ? null : index < steps.length - 1 ? destination(steps[index + 1][0]) : projects);
    const chinese = window.AIMSTEP?.lang() === 'zh' || document.documentElement.lang === 'zh-CN';
    const titleIndex = chinese ? 2 : 1;
    nav.setAttribute('aria-label', chinese ? '工具导航' : 'Tools navigation');
    home.textContent = chinese ? '返回项目' : 'Projects';
    if (previous) previous.textContent = chinese ? '上一步' : 'Previous';
    if (next) next.textContent = index === steps.length - 1 ? (chinese ? '返回项目' : 'Back to projects') : (chinese ? '下一步' : 'Next');
    if (previous) previous.title = index > 0 ? (chinese ? '上一步：' : 'Previous: ') + steps[index - 1][titleIndex] : (chinese ? '当前为第一步' : 'This is the first step');
    if (next) next.title = index >= 0 && index < steps.length - 1 ? (chinese ? '下一步：' : 'Next: ') + steps[index + 1][titleIndex] : home.textContent;
    label.textContent = chinese ? '选择工具' : 'Choose a tool';
    const group = document.createElement('optgroup');
    group.label = chinese ? '工具' : 'Tools';
    const optionFor = step => {
      const option = document.createElement('option');
      option.value = step[0]; option.textContent = step[titleIndex]; return option;
    };
    group.append(...steps.map(optionFor));
    picker.replaceChildren(group);
    picker.value = current[0];
  }
  // The project this tool is working on, centred under Projects and level with the tool picker (user request, 2026-12-15).
  const projectName = document.createElement('span');
  projectName.className = 'tool-flow-project';
  projectName.hidden = true;
  home.after(projectName);
  if (!document.getElementById('tool-flow-project-style')) {
    const style = document.createElement('style');
    style.id = 'tool-flow-project-style';
    // A soft brand-coloured chip: the project name stands out without competing with the Next button.
    style.textContent = '.tool-flow-project{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:48ch;height:28px;padding:0 11px;' +
      'border:1px solid #d3dbff;border-radius:6px;background:var(--brand-soft,#eef2ff);color:var(--brand-text,#3b55db);font:600 13px/1 var(--tool-font,inherit);white-space:nowrap}' +
      '.tool-flow-project[hidden]{display:none}' +
      '.tool-flow-project span{min-width:0;overflow:hidden;text-overflow:ellipsis}@media(max-width:760px){.tool-flow-project{max-width:24ch}}';
    document.head.appendChild(style);
  }
  function renderProject() {
    const name = projectId && projectReady ? window.AIMSTEPProjectAccess?.name?.() || '' : '';
    projectName.hidden = !name;
    if (!name) { projectName.replaceChildren(); projectName.removeAttribute('title'); return; }
    const chinese = window.AIMSTEP?.lang() === 'zh' || document.documentElement.lang === 'zh-CN';
    const value = document.createElement('span');
    value.textContent = name;
    projectName.replaceChildren(value);
    projectName.setAttribute('aria-label', (chinese ? '当前项目：' : 'Current project: ') + name);
    projectName.title = (chinese ? '当前项目：' : 'Current project: ') + name;
  }
  document.addEventListener('aimstep:lang', renderLanguage);
  document.addEventListener('aimstep:lang', renderProject);
  renderLanguage();
  window.AIMSTEPProjectAccess?.onRegistry?.(renderProject);
  window.AIMSTEPProjectAccess?.ready().then(allowed => {
    projectReady = allowed;
    renderLanguage();
    renderProject();
  });
  // Whether a task is running in this tool: a Stop control is showing (every tool shows one while it works), or a
  // page registered a task with begin/end. The workspace keeps such a document mounted, and leaving or reloading
  // the page asks first: a running task stops only when its user clicks Stop, the network is lost or the API is
  // unavailable (user rule, 2026-12-15).
  const stopControls = '[id^="stop-"],[id$="-stop"],#cancel-generation,[data-ensemble="stop"]';
  const held = new Set();
  window.AIMSTEPTasks = {
    begin(name) { held.add(name); },
    end(name) { held.delete(name); },
    running() {
      if (held.size) return true;
      return [...document.querySelectorAll(stopControls)].some(el => !el.hidden && !el.closest('[hidden]') &&
        el.style.display !== 'none' && !el.closest('dialog:not([open])') && !el.disabled);
    }
  };
  window.addEventListener('beforeunload', event => {
    if (!window.AIMSTEPTasks.running()) return;
    event.preventDefault();
    event.returnValue = '';
  });
  // A newer release while this tool is open (user report, 2026-12-15: a deployed change did not show). The tool
  // offers to reload instead of reloading itself, so a running search or screening is never cut off.
  const loaded = url.searchParams.get('appVersion') || '';
  const releasePattern = /^(\d{8})-criteria-release-(\d{1,6})$/;
  function newer(a, b) {
    const x = releasePattern.exec(a || ''), y = releasePattern.exec(b || '');
    return !!x && (!y || x[1] > y[1] || (x[1] === y[1] && Number(x[2]) > Number(y[2])));
  }
  const update = document.createElement('div');
  update.className = 'tool-update';
  update.hidden = true;
  update.setAttribute('role', 'status');
  nav.after(update);
  let checkedAt = 0;
  async function checkRelease() {
    if (document.visibilityState === 'hidden' || Date.now() - checkedAt < 60000) return;
    checkedAt = Date.now();
    try {
      const response = await fetch(new URL('app/eligibility-release.json', url).href + '?check=' + Math.floor(Date.now() / 60000), {cache: 'no-store'});
      const latest = response.ok ? (await response.json()).version : '';
      if (!newer(latest, loaded)) return;
      const chinese = window.AIMSTEP?.lang() === 'zh' || document.documentElement.lang === 'zh-CN';
      const target = new URL(location.href);
      target.searchParams.set('appVersion', latest);
      update.innerHTML = '';
      const text = document.createElement('span');
      text.textContent = chinese ? '此工具有新版本。' : 'A new version of this tool is available.';
      const reload = document.createElement('button');
      reload.type = 'button';
      reload.className = 'btn small';
      reload.textContent = chinese ? '重新加载' : 'Reload';
      reload.addEventListener('click', () => {
        if (window.AIMSTEPTasks.running()) {
          text.textContent = chinese ? '任务运行中：完成或停止后再重新加载。' : 'A task is running: reload after it finishes or is stopped.';
          return;
        }
        location.replace(target.href);
      });
      update.append(text, reload);
      update.hidden = false;
    } catch (_) {}
  }
  if (releasePattern.test(loaded)) {
    window.addEventListener('focus', checkRelease);
    document.addEventListener('visibilitychange', checkRelease);
    setInterval(checkRelease, 120000);
    checkRelease();
  }
})();

/* Keep status text intact for localisation and accessibility; only its dots animate. */
(function () {
  'use strict';
  const selector = 'button,[role="status"],[role="alert"],[data-ui-localize],.hint,.machine-word-placeholder';
  const excluded = 'script,style,textarea,pre,code,[contenteditable="true"],[data-ui-preserve]';
  function decorate(node) {
    if (node.nodeType !== 3) return;
    const parent = node.parentElement, text = node.nodeValue;
    // Most text does not end in an ellipsis: skip it before any lookup, so large tables render without extra work.
    if (!/(…|\.{3})\s*$/.test(text) && !parent?.classList.contains('generating-dots')) return;
    if (!parent || parent.closest(excluded) || !parent.closest(selector)) return;
    const match = text.match(/^(?:Generating\b|正在生成)[^\n]*?(…|\.{3})\s*$/);
    let label = parent.closest('.generating-dots');
    if (!match) { if (label) label.classList.remove('generating-dots'); return; }
    if (!label) {
      label = document.createElement('span');
      label.className = 'generating-dots';
      parent.insertBefore(label, node);
      label.appendChild(node);
    }
    const range = document.createRange();
    const end = text.trimEnd().length;
    range.setStart(node, end - match[1].length); range.setEnd(node, end);
    const width = range.getBoundingClientRect?.().width;
    const value = width > 0 ? width + 'px' : (match[1] === '…' ? '1em' : '.84em');
    if (label.style.getPropertyValue('--generating-dots-width') !== value) label.style.setProperty('--generating-dots-width', value);
  }
  function scan(root) {
    if (root.nodeType === 3) { decorate(root); return; }
    if (root.nodeType !== 1 || root.matches(excluded)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach(decorate);
  }
  const observer = new MutationObserver(records => {
    observer.disconnect();
    for (const record of records) {
      if (record.type === 'characterData') scan(record.target);
      else record.addedNodes.forEach(scan);
    }
    observe();
  });
  function observe() { observer.observe(document.body, {subtree:true, childList:true, characterData:true}); }
  scan(document.body); observe();
  document.fonts?.ready.then(() => scan(document.body));
})();
