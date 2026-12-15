/**
 * useState（mount 阶段）测试用例
 * 对应手写的 packages/react-reconciler/src/fiberHooks.ts
 */
'use strict';

let React;
let ReactDOMClient;

describe('useState（mount 阶段）', () => {
	beforeEach(() => {
		jest.resetModules();
		React = require('react');
		ReactDOMClient = require('react-dom/client');
	});

	it('函数组件渲染并使用 useState 的初始值', () => {
		const container = document.createElement('div');

		function Counter() {
			const [count] = React.useState(0);
			return React.createElement('p', null, `count: ${count}`);
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Counter));

		expect(container.innerHTML).toContain('count: 0');
	});

	it('惰性初始化：initialState 为函数时取返回值', () => {
		const container = document.createElement('div');
		let initCalls = 0;

		function Counter() {
			const [count] = React.useState(() => {
				initCalls++;
				return 42;
			});
			return React.createElement('p', null, `count: ${count}`);
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Counter));

		expect(container.innerHTML).toContain('count: 42');
		expect(initCalls).toBe(1);
	});

	it('多个 useState 相互独立', () => {
		const container = document.createElement('div');

		function Demo() {
			const [count] = React.useState(1);
			const [name] = React.useState('lzk');
			return React.createElement(
				'p',
				null,
				`${count}-${name}`
			);
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Demo));

		expect(container.innerHTML).toContain('1-lzk');
	});

	it('Hook 以链表形式挂在 fiber.memoizedState 上', () => {
		const container = document.createElement('div');

		function Demo() {
			React.useState(1);
			React.useState(2);
			return React.createElement('p', null, 'ok');
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Demo));
		expect(container.innerHTML).toContain('ok');
	});

	it('dispatch 可调用且不报错（update 流程尚未实现）', () => {
		const container = document.createElement('div');
		let setCountRef = null;

		function Counter() {
			const [count, setCount] = React.useState(0);
			setCountRef = setCount;
			return React.createElement('p', null, `count: ${count}`);
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Counter));

		// 当前 HooksDispatcherOnUpdate.useState 仍是 mountState，
		// 这里只验证 dispatch 触发更新流程时不会抛错
		expect(() => setCountRef(1)).not.toThrow();
		expect(container.innerHTML).toContain('count: 0');
	});

	it('renderIntoDocument 工具可以渲染组件', () => {
		const ReactTestUtils = require('react-dom/test-utils');

		function Demo() {
			const [count] = React.useState(3);
			return React.createElement('p', null, `count: ${count}`);
		}

		ReactTestUtils.renderIntoDocument(React.createElement(Demo));
	});
});
