// 对应 doc/weak-react 第 14 章代码治理 02，可用 Jest -t D1 按编号运行。
'use strict';

const {
	createTestRenderer
} = require('../../../scripts/jest/governanceTestUtils');

describe('ChildFiber · 子节点匹配与复用', () => {
	it('D1 数组中跳过空位但保留 0', () => {
		const { h, scene } = createTestRenderer();
		const { box, show } = scene();
		// 空值和布尔值不生成节点，数字 0 仍然需要渲染为文本。
		show(h('div', null, [null, undefined, false, 0, 'A']));
		expect(box.textContent).toBe('0A');
	});

	it('D2 从一个孩子切到空，再恢复', () => {
		const { h, scene } = createTestRenderer();
		const { box, show } = scene();
		const draw = (child) => show(h('div', null, child));
		draw(h('i', null, 'A'));
		// 父 div 仍在，检查它的子节点，避免只断言空字符串而漏掉残留元素。
		draw(null);
		expect(box.firstChild.childNodes).toHaveLength(0);
		draw('B');
		expect(box.textContent).toBe('B');
	});

	it('D3 同 key 换标签要替换 DOM', () => {
		const { h, scene } = createTestRenderer();
		const { box, show } = scene();
		// 刻意传入单项数组，走 updateFromMap。相同的 key 只能找到候选节点。
		const draw = (tag) => show(h('div', null, [h(tag, { key: 'x' }, 'X')]));
		draw('i');
		const old = box.querySelector('i');
		draw('b');
		expect(box.innerHTML).toBe('<div><b>X</b></div>');
		expect(old.parentNode).toBeNull();
	});

	it('D4 任务行自己的状态应该留在任务行', () => {
		const { React, h, scene, flush } = createTestRenderer();
		const { box, show } = scene();
		let setDone;
		function Row() {
			const [done, set] = React.useState(false);
			setDone = set;
			return h('li', null, done ? '完成' : '待办');
		}
		// 直接调用行组件的 setter，排除事件派发的影响。单项数组仍要走列表 Diff。
		show(h('ul', null, [h(Row, { key: 'A' })]));
		const li = box.querySelector('li');
		setDone(true);
		flush();
		expect(box.textContent).toBe('完成');
		expect(box.querySelector('li')).toBe(li);
	});

	it('D5 单个带 key 的 Fragment 更新内容并保留节点', () => {
		const { React, h, scene } = createTestRenderer();
		const { box, show } = scene();
		// 带 key 的分组保留自己的 Fiber。只看文字无法区分复用和重新挂载。
		const draw = (s) => show(h(React.Fragment, { key: 'g' }, h('b', null, s)));
		draw('A');
		const first = box.firstChild;
		draw('B');
		expect(box.textContent).toBe('B');
		expect(box.firstChild).toBe(first);
	});

	it('D6 位置 0 不等于显式 key="0"', () => {
		const { h, scene } = createTestRenderer();
		const { box, show } = scene();
		// 旧文本使用数字下标 0，显式 key 经 JSX 处理后是字符串 "0"，两者应能同时查到。
		show(h('div', null, ['A', h('b', { key: 0 }, 'B')]));
		const b = box.querySelector('b');
		show(h('div', null, [h('b', { key: 0 }, 'B')]));
		expect(box.textContent).toBe('B');
		expect(box.querySelector('b')).toBe(b);
	});
});
