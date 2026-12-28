// 对应 doc/weak-react 第 14 章代码治理 01、05，可用 Jest -t T1 按编号运行。
'use strict';

const {
	createTestRenderer
} = require('../../../scripts/jest/governanceTestUtils');

describe('WorkLoop · 首屏与多根同步调度', () => {
	it('T1 首屏什么时候可以查到 ul', async () => {
		const { h, scene } = createTestRenderer();
		const { box, root } = scene();
		// 首屏也要经过同步任务队列。分别在当前调用栈和微任务之后读同一个容器。
		root.render(h('ul', null, h('li', null, 'A')));
		expect(box.querySelector('ul')).toBeNull();
		await Promise.resolve();
		expect(box.querySelector('ul').childElementCount).toBe(1);
	});

	it('H4 两个根共享刷新，互不吞掉更新', async () => {
		const { h, scene } = createTestRenderer();
		const a = scene(),
			b = scene();
		const calls = [];
		function Label({ name }) {
			calls.push(name);
			return h('p', null, name);
		}
		// 在一个同步调用栈内依次排入 A1、B、A2。A 可以复用预约，B 仍要单独执行。
		a.root.render(h(Label, { name: 'A1' }));
		b.root.render(h(Label, { name: 'B' }));
		a.root.render(h(Label, { name: 'A2' }));
		expect(calls).toEqual([]);
		await Promise.resolve();
		expect(calls).toEqual(['A2', 'B']);
		expect([a.box.textContent, b.box.textContent]).toEqual(['A2', 'B']);
	});
});
