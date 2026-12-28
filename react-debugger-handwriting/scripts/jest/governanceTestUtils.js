'use strict';

// 每个测试只调用一次。同一用例中的多个根必须共享 Dispatcher 和同步任务队列。
function createTestRenderer() {
	jest.resetModules();
	const React = require('react');
	const { createRoot } = require('react-dom/client');
	const {
		flushSyncCallback: flush
	} = require('react-reconciler/src/syncTaskQueue');

	function scene() {
		const box = document.createElement('div');
		const root = createRoot(box);

		// show 让 DOM 断言紧跟本次提交，也让抛错留在当前调用栈。
		// 验证微任务时序时直接用 root.render，避免手动刷新改变观察结果。
		function show(element) {
			root.render(element);
			flush();
		}

		return { box, root, show };
	}

	return { React, h: React.createElement, scene, flush };
}

module.exports = { createTestRenderer };
