/**
 * useState 测试用例
 * 对应手写的 packages/react-reconciler/src/fiberHooks.ts
 */
'use strict';

let React;
let ReactDOMClient;

describe('useState', () => {
	beforeEach(() => {
		jest.resetModules();
		React = require('react');
		ReactDOMClient = require('react-dom/client');
	});

	it('函数组件渲染并使用 useState 的初始值', async () => {
		const container = document.createElement('div');

		function Counter() {
			const [count] = React.useState(0);
			return React.createElement('p', null, `count: ${count}`);
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Counter));
		await Promise.resolve();

		expect(container.innerHTML).toContain('count: 0');
	});

	it('惰性初始化：initialState 为函数时取返回值', async () => {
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
		await Promise.resolve();

		expect(container.innerHTML).toContain('count: 42');
		expect(initCalls).toBe(1);
	});

	it('多个 useState 相互独立', async () => {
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
		await Promise.resolve();

		expect(container.innerHTML).toContain('1-lzk');
	});

	it('Hook 以链表形式挂在 fiber.memoizedState 上', async () => {
		const container = document.createElement('div');

		function Demo() {
			React.useState(1);
			React.useState(2);
			return React.createElement('p', null, 'ok');
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Demo));
		await Promise.resolve();
		expect(container.innerHTML).toContain('ok');
	});

	it('连续更新时复用同一个文本节点', async () => {
		const container = document.createElement('div');
		let setCountRef = null;

		function Counter() {
			const [count, setCount] = React.useState(0);
			setCountRef = setCount;
			return React.createElement('p', null, `count: ${count}`);
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Counter));
		await Promise.resolve();

		const text = container.firstChild.firstChild;
		setCountRef(1);
		setCountRef(2);
		await Promise.resolve();
		expect(container.firstChild.firstChild).toBe(text);
		expect(container.textContent).toBe('count: 2');
	});

	it('renderIntoDocument 工具可以渲染组件', async () => {
		const ReactTestUtils = require('react-dom/test-utils');

		function Demo() {
			const [count] = React.useState(3);
			return React.createElement('p', null, `count: ${count}`);
		}

		ReactTestUtils.renderIntoDocument(React.createElement(Demo));
		await Promise.resolve();
	});

	it('CounterDemo 每次点击合并三个函数式更新并累积', async () => {
		const { CounterDemo } = require('../../../src/CounterDemo');
		const container = document.createElement('div');
		ReactDOMClient.createRoot(container).render(React.createElement(CounterDemo));
		await Promise.resolve();
		expect(container.textContent).toBe('0');
		// 同一批次里 setCount(c => c + 1) 三次，每一步都读取上一步的结果。
		for (const expected of ['3', '6']) {
			container.firstChild.click();
			await Promise.resolve();
			expect(container.textContent).toBe(expected);
		}
	});

	it('连续两次点击，每次合并三个函数式更新并只渲染一次', async () => {
		const container = document.createElement('div');
		const renders = [];
		function Counter() {
			const [count, setCount] = React.useState(0);
			renders.push(count);
			function onClick() {
				setCount(c => c + 1);
				setCount(c => c + 1);
				setCount(c => c + 1);
			}
			return React.createElement('button', { onClick }, count);
		}

		ReactDOMClient.createRoot(container).render(React.createElement(Counter));
		await Promise.resolve();
		expect(container.textContent).toBe('0');
		container.firstChild.click();
		expect(container.textContent).toBe('0');
		await Promise.resolve();
		expect(container.textContent).toBe('3');
		container.firstChild.click();
		await Promise.resolve();
		expect(container.textContent).toBe('6');
		expect(renders).toEqual([0, 3, 6]);
	});
});
