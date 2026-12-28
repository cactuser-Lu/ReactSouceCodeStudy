// 对应 doc/weak-react 第 14 章代码治理 04，可用 Jest -t E1 按编号运行。
'use strict';

const {
	createTestRenderer
} = require('../../../scripts/jest/governanceTestUtils');

describe('SyntheticEvent · 根事件委托与传播', () => {
	it('E1 同一个根 render 两次，只调用一次最新回调', () => {
		const { h, scene } = createTestRenderer();
		const { box, show } = scene();
		// 记录回调的版本和次数，避免批量更新把重复派发掩盖掉。
		const log = [];
		const draw = (n) => show(h('button', { onClick: () => log.push(n) }, '点'));
		draw(1);
		const button = box.firstChild;
		draw(2);
		expect(box.firstChild).toBe(button);
		button.click();
		expect(log).toEqual([2]);
	});

	it('E2 捕获顺序与停止传播', () => {
		const { h, scene } = createTestRenderer();
		const { box, show } = scene();
		const log = [];
		const handlers = (id) => ({
			onClickCapture: () => log.push(id + '↓'),
			onClick: (e) => {
				log.push(id + '↑');
				e.stopPropagation();
			}
		});
		show(h('div', handlers('外'), h('button', handlers('内'), '点')));
		// 捕获先外后内。内层冒泡时停止传播，外层冒泡回调不应执行。
		box.querySelector('button').click();
		expect(log).toEqual(['外↓', '内↓', '内↑']);
	});
});
