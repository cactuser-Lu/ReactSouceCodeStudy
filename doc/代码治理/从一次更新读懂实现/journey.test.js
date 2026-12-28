const { createElement: h, Fragment, useState } = require('react');
const { jsxDEV } = require('react/jsx-dev-runtime');
const { createRoot } = require('react-dom/client');
const { flushSyncCallback: flush } = require('react-reconciler/src/syncTaskQueue');

function setup() {
  const box = document.createElement('div');
  const root = createRoot(box);
  return { box, render(element) { root.render(element); flush(); } };
}

test('01 两个入口保留同一个 key', () => {
  const a = h('li', { key: 0 }, 'A');
  const b = jsxDEV('li', { children: 'A' }, 0);
  expect(a.key).toBe('0');
  expect(b.key).toBe(a.key);
  expect(b.props).toEqual({ children: 'A' });
  expect(jsxDEV('li', { key: 'B' }, 'A').key).toBe('B');
});

test('02 单个孩子消失再回来', () => {
  const { box, render } = setup();
  const view = show => h('div', null, show && h('b', null, 'A'));
  render(view(true));
  render(view(false));
  expect(box.innerHTML).toBe('<div></div>');
  render(view(true));
  expect(box.textContent).toBe('A');
});

test('02 数组中间留空，零仍然显示', () => {
  const { box, render } = setup();
  render(h('div', null, [0, null, undefined, false, 'B']));
  expect(box.textContent).toBe('0B');
});

test('03 相同 key 不能把 b 变成 i', () => {
  const { box, render } = setup();
  const view = tag => h('div', null, [h(tag, { key: 'x' }, 'A')]);
  render(view('b'));
  render(view('i'));
  expect(box.innerHTML).toBe('<div><i>A</i></div>');
});

test('03 列表里的函数组件可以更新和移动', () => {
  const { box, render } = setup();
  let inc;
  function Row({ id }) {
    const [n, set] = useState(0);
    if (id === 'A') inc = () => set(x => x + 1);
    return h('b', null, id + n);
  }
  const list = ids => h('div', null, ids.map(id => h(Row, { key: id, id })));
  render(list(['A', 'B']));
  const a = box.querySelector('b');
  inc(); flush();
  expect(box.textContent).toBe('A1B0');
  render(list(['B', 'A']));
  expect(box.textContent).toBe('B0A1');
  expect(box.querySelectorAll('b')[1]).toBe(a);
});

test('03 显式字符串 0 和位置 0 可以共存', () => {
  const { box, render } = setup();
  render(h('div', null, ['A', h('b', { key: '0' }, 'B')]));
  render(h('div', null, []));
  expect(box.textContent).toBe('');
});

test('04 单个带 key 的 Fragment 保留子节点', () => {
  const { box, render } = setup();
  const view = t => h(Fragment, { key: 'g' }, h('b', null, t));
  render(view('A'));
  const b = box.firstChild;
  render(view('B'));
  expect(box.textContent).toBe('B');
  expect(box.firstChild).toBe(b);
});

test('04 组内追加仍在组外尾巴之前', () => {
  const { box, render } = setup();
  const view = extra => h('div', null, [
    h(Fragment, { key: 'g' }, extra ? ['A', 'X'] : ['A']),
    h('i', { key: 'tail' }, 'T')
  ]);
  render(view(false));
  const tail = box.querySelector('i');
  render(view(true));
  expect(box.textContent).toBe('AXT');
  expect(box.querySelector('i')).toBe(tail);
});

test('05 多次 render 后只调用最新回调一次', () => {
  const { box, render } = setup();
  const calls = [];
  const view = n => h('button', { onClick: () => calls.push(n) }, '点');
  render(view(1));
  render(view(2));
  box.firstChild.click();
  expect(calls).toEqual([2]);
});

test('05 捕获和冒泡分别读到自己的节点', () => {
  const { box, render } = setup();
  const calls = [];
  const log = e => calls.push(e.target.tagName + '/' + e.currentTarget.tagName);
  render(h('section', { onClickCapture: log, onClick: log },
    h('button', { onClick: log }, '点')));
  box.querySelector('button').click();
  expect(calls).toEqual(['BUTTON/SECTION', 'BUTTON/BUTTON', 'BUTTON/SECTION']);
});

test('05 捕获中停止传播', () => {
  const { box, render } = setup();
  const hit = jest.fn();
  render(h('section', { onClickCapture: e => e.stopPropagation(), onClick: hit },
    h('button', { onClick: hit }, '点')));
  box.querySelector('button').click();
  expect(hit).not.toHaveBeenCalled();
});

test('06 三次计算只增加一次渲染', async () => {
  const { box, render } = setup();
  let renders = 0;
  function Counter() {
    renders++;
    const [n, set] = useState(0);
    return h('button', { onClick() {
      set(x => x + 1); set(x => x + 1); set(x => x + 1);
    } }, n);
  }
  render(h(Counter));
  await Promise.resolve();
  box.firstChild.click();
  expect(box.textContent).toBe('0');
  await Promise.resolve();
  expect([box.textContent, renders]).toEqual(['3', 2]);
});

test('06 A 抛错后 B 还能连续更新', () => {
  const a = setup(), b = setup();
  function Bad() { useState('A'); throw Error('boom'); }
  function Good() { const [n] = useState('B'); return h('b', null, n); }
  expect(() => a.render(h(Bad))).toThrow('boom');
  b.render(h(Good));
  b.render(h(Good));
  expect(b.box.textContent).toBe('B');
});

test('06 少读一个 Hook 也能发现', () => {
  const { render } = setup();
  function Form({ full }) {
    useState('姓名');
    if (full) useState('地址');
    return h('div');
  }
  render(h(Form, { full: true }));
  expect(() => render(h(Form, { full: false }))).toThrow(/少/);
});

test('06 同批中 A 失败，B 仍能执行', async () => {
  const a = createRoot(document.createElement('div'));
  const box = document.createElement('div');
  const b = createRoot(box);
  function Bad() { throw Error('boom'); }
  a.render(h(Bad));
  b.render(h('b', null, 'B'));
  expect(flush).toThrow('boom');
  expect(box.textContent).toBe('');
  await Promise.resolve();
  expect(box.textContent).toBe('B');
});

test('07 计数、倒序、插入提示、移除提示', () => {
  const { box, render } = setup();
  function Row({ id }) {
    const [n, set] = useState(0);
    return h('button', { onClick: () => set(x => x + 1) }, id + n);
  }
  function view(ids, tip) {
    return h('div', null, [
      h(Fragment, { key: 'rows' }, [
        ...ids.map(id => h(Row, { key: id, id })),
        tip ? h('em', { key: 'tip' }, '!') : null
      ]),
      h('i', { key: 'tail' }, 'T')
    ]);
  }
  render(view(['A', 'B'], false));
  const a = box.querySelector('button');
  a.click(); flush();
  render(view(['B', 'A'], true));
  expect(box.textContent).toBe('B0A1!T');
  expect(box.querySelectorAll('button')[1]).toBe(a);
  render(view(['B', 'A'], false));
  a.click(); flush();
  expect(box.textContent).toBe('B0A2T');
});
