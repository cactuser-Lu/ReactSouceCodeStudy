// 对应 doc/weak-react 第 14 章代码治理 01，可用 Jest -t T3 按编号运行。
'use strict';

describe('FragmentDemo · 首屏提交与列表观察器', () => {
	it('T3 第十三章的观察器能绑定到首屏列表', async () => {
		jest.resetModules();
		document.body.innerHTML = '<div id="root"></div><div id="changes"></div>';
		try {
			// 入口加载时就挂载页面并安装观察器，先准备好页面节点。
			require('../../../src/FragmentDemo');
			await Promise.resolve();
			const list = document.querySelector('#root ul');
			expect(list.childElementCount).toBe(4);
			document.querySelector('#root button').click();
			// 先等点击产生的提交，再等 MutationObserver 收到删除通知。
			await Promise.resolve();
			await Promise.resolve();
			expect(list.textContent).toBe('左右');
			expect(document.querySelector('#changes').textContent).toContain(
				'移除 A、移除 B'
			);
		} finally {
			document.body.replaceChildren();
		}
	});
});
