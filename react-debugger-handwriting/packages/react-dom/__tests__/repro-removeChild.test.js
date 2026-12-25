/**
 * 临时复现脚本：CounterDemo 点击更新场景（复现后删除）
 */
'use strict';

let React;
let ReactDOMClient;

describe('repro: CounterDemo 点击更新', () => {
	beforeEach(() => {
		jest.resetModules();
		React = require('react');
		ReactDOMClient = require('react-dom/client');
	});

	it('count 条件切换文本 + 连续两次 setState', async () => {
		const container = document.createElement('div');
		let setCountRef = null;
		let setTimeRef = null;

		function CounterDemo() {
			const [count, setCount] = React.useState(0);
			const [time, setTime] = React.useState(100);
			setCountRef = setCount;
			setTimeRef = setTime;

			return React.createElement(
				'div',
				{ onClick: () => {}, onClickCapture: () => {} },
				count ? 'conut:' + count : '-time:' + time
			);
		}

		ReactDOMClient.createRoot(container).render(
			React.createElement(CounterDemo)
		);
		await Promise.resolve();

		console.log('mount 后 innerHTML:', container.innerHTML);
		expect(container.textContent).toBe('-time:100');

		setCountRef(1);
		console.log('setCount 后 innerHTML:', container.innerHTML);
		setTimeRef(101);
		await Promise.resolve();
		console.log('setTime 后 innerHTML:', container.innerHTML);

		expect(container.textContent).toBe('conut:1');
	});

	it('通过 jsdom click 走真实事件链路', async () => {
		const container = document.createElement('div');
		document.body.appendChild(container);

		function CounterDemo({}) {
			const [count, setCount] = React.useState(0);
			const [time, setTime] = React.useState(100);

			function increment() {
				setCount(count + 1);
				setTime(time + 1);
			}

			return React.createElement(
				'div',
				{ id: 'box', onClick: increment, onClickCapture: () => {} },
				count ? 'conut:' + count : '-time:' + time
			);
		}

		ReactDOMClient.createRoot(container).render(
			React.createElement(CounterDemo)
		);
		await Promise.resolve();
		expect(container.textContent).toBe('-time:100');

		const box = container.firstElementChild;
		const clickEvent = new Event('click', { bubbles: true });
		box.dispatchEvent(clickEvent);
		await Promise.resolve();

		console.log('click 后 innerHTML:', container.innerHTML);
		expect(container.textContent).toBe('conut:1');
	});
});
