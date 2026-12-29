// 手写版的 Jest 没有全局替换 Scheduler，也可以单独运行这组用例。
jest.mock('scheduler', () => jest.requireActual('scheduler/unstable_mock'));

const React = require('react');
const { createRoot } = require('react-dom/client');
const {
	unstable_flushAllWithoutAsserting: flushPassive
} = require('scheduler');

describe('useLayoutEffect', () => {
	let container;
	let root;
	let log;

	beforeEach(() => {
		container = document.createElement('div');
		root = createRoot(container);
		log = [];
	});

	it('reads committed DOM before passive effects and cleans up before removal', async () => {
		function Label({ text }) {
			React.useEffect(() => {
				log.push('passive + ' + text);
				return () => log.push('passive - ' + text);
			}, [text]);
			React.useLayoutEffect(() => {
				const node = container.firstChild;
				log.push('layout + ' + node.textContent);
				return () =>
					log.push('layout - ' + text + ' ' + container.contains(node));
			}, [text]);
			return <mark>{text}</mark>;
		}

		root.render(<Label text="A" />);
		expect(log).toEqual([]);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['layout + A']);
		flushPassive();
		expect(log.splice(0)).toEqual(['passive + A']);

		root.render(<Label text="B" />);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['layout - A true', 'layout + B']);
		flushPassive();
		expect(log.splice(0)).toEqual(['passive - A', 'passive + B']);

		root.render(<Label text="B" />);
		await Promise.resolve();
		flushPassive();
		expect(log).toEqual([]);
		root.render(null);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['layout - B true']);
		expect(container.firstChild).toBeNull();
		flushPassive();
		expect(log).toEqual(['passive - B']);
	});

	it('handles a layout-only update, skipping stable hooks on the same ring', async () => {
		function Probe({ step }) {
			function record(name) {
				log.push('+' + name);
				return () => log.push('-' + name);
			}
			React.useLayoutEffect(() => record('once'), []);
			React.useLayoutEffect(() => record('step' + step), [step]);
			React.useLayoutEffect(() => record('each' + step));
			return null;
		}
		root.render(<Probe step={0} />);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['+once', '+step0', '+each0']);
		root.render(<Probe step={1} />);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['-step0', '-each0', '+step1', '+each1']);
		root.render(<Probe step={1} />);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['-each1', '+each1']);
		root.render(null);
		await Promise.resolve();
		flushPassive();
		expect(log).toEqual(['-once', '-step1', '-each1']);
	});

	it('finishes all cleanups before any new layout and visits children first', async () => {
		function useTrace(name) {
			React.useLayoutEffect(() => {
				log.push('+' + name);
				return () => log.push('-' + name);
			});
		}
		function Child({ name }) {
			useTrace(name);
			return null;
		}
		function Parent() {
			useTrace('P');
			// 让两个 Child 都走单节点复用路径，避免把重新挂载误当成更新。
			return (
				<div>
					<div>
						<Child name="A" />
					</div>
					<div>
						<Child name="B" />
					</div>
				</div>
			);
		}
		root.render(<Parent />);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['+A', '+B', '+P']);
		root.render(<Parent />);
		await Promise.resolve();
		expect(log.splice(0)).toEqual(['-A', '-B', '-P', '+A', '+B', '+P']);
		root.render(null);
		await Promise.resolve();
		flushPassive();
		expect(log).toEqual(['-P', '-A', '-B']);
	});

	it('drains updates appended during layout before yielding to the next microtask', async () => {
		function Measure() {
			const [step, setStep] = React.useState(0);
			React.useEffect(() => {
				log.push('passive ' + step);
			}, [step]);
			React.useLayoutEffect(() => {
				log.push('layout ' + container.textContent);
				if (step < 2) setStep(step + 1);
			}, [step]);
			return String(step);
		}
		root.render(<Measure />);
		await Promise.resolve();
		expect(container.textContent).toBe('2');
		expect(log).toEqual([
			'layout 0',
			'passive 0',
			'layout 1',
			'passive 1',
			'layout 2'
		]);
		flushPassive();
		expect(log.slice(5)).toEqual(['passive 2']);
	});
});
