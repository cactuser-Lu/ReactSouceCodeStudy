// 对应 doc/weak-react 第 14 章代码治理 06，可用 Jest -t R1 按编号运行。
'use strict';

const {
	createTestRenderer
} = require('../../../scripts/jest/governanceTestUtils');

describe('TaskListDemo · 真实任务页的状态和节点身份', () => {
	it('R1 在真实任务页标记、反转、删除，检查行身份', () => {
		const { h, scene, flush } = createTestRenderer();
		const { TaskListDemo } = require('../../../src/TaskListDemo');
		const { box, show } = scene();
		show(h(TaskListDemo));
		const rows = () => Array.from(box.querySelectorAll('li'));
		const click = (node) => {
			node.click();
			flush();
		};
		// 固定第一条任务的 DOM 引用，验证完成状态和节点身份都随任务移动。
		const first = rows()[0];
		click(first.querySelector('button'));
		expect(rows()[0].textContent).toContain('已完成');
		// 反转后，原来的第一条任务移到末尾。
		click(box.querySelector('header button'));
		expect(rows()[2]).toBe(first);
		expect(first.textContent).toContain('已完成');
		// 删除反转后的首行，原来的第一条任务从第三行前移到第二行。
		click(rows()[0].querySelectorAll('button')[1]);
		expect(rows()).toHaveLength(2);
		expect(rows()[1]).toBe(first);
	});
});
