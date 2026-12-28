// 对应 doc/weak-react 第 14 章代码治理 05，可用 Jest -t H1 按编号运行。
'use strict';

const {
	createTestRenderer
} = require('../../../scripts/jest/governanceTestUtils');

describe('FiberHooks · Hook 上下文与卸载后的更新', () => {
	it('H1 A 抛错，B 的第一个 Hook 仍属于 B', () => {
		const { React, h, scene, flush } = createTestRenderer();
		const a = scene(),
			b = scene();
		function Bad() {
			React.useState(9);
			throw new Error('A failed');
		}
		let inc;
		function Good() {
			const [n, set] = React.useState(0);
			inc = () => set((x) => x + 1);
			return h('p', null, n);
		}
		a.root.render(h(Bad));
		b.root.render(h(Good));
		// A 在创建第一个 Hook 后抛错。再次刷新时，队列中剩下的 B 应能独立挂载。
		expect(flush).toThrow('A failed');
		flush();
		expect(b.box.textContent).toBe('0');
		// 首屏的 0 来自局部变量，下一次更新才能检验 Hook 是否挂在 B 的链表上。
		inc();
		flush();
		expect(b.box.textContent).toBe('1');
	});

	it('H2 更新结束后从统一入口拒绝组件外调用', () => {
		const { React, h, scene } = createTestRenderer();
		const { show } = scene();
		function Demo() {
			const [n] = React.useState(1);
			return h('p', null, n);
		}
		// 第二次渲染会切到更新用的 Dispatcher。随后在组件外调用应得到明确的 Hook 错误。
		show(h(Demo));
		show(h(Demo));
		expect(() => React.useState(0)).toThrow('Hook 只能在函数组件执行');
	});

	it.each([0, 1])('H3 更新 %i 次后卸载，旧 setter 应失效', (times) => {
		const { React, h, scene, flush } = createTestRenderer();
		const { show, box } = scene();
		let set,
			renders = 0;
		function Old() {
			const [n, update] = React.useState(0);
			set = update;
			return h('i', null, n);
		}
		function Next() {
			renders++;
			return h('b', null, 'B');
		}
		show(h(Old));
		// 分别覆盖挂载后直接卸载、切换到 alternate 后再卸载。setter 始终引用挂载时的 Fiber。
		if (times) {
			set(1);
			flush();
		}
		show(h(Next));
		expect(() => {
			set(2);
			flush();
		}).not.toThrow();
		expect(box.textContent).toBe('B');
		// 页面文本可能没有变化，同时确认旧 setter 没有让新组件多渲染一次。
		expect(renders).toBe(1);
	});
});
