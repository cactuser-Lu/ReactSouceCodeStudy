jest.mock('scheduler', () => require('scheduler/unstable_mock'));

const React = require('react');
const { createRoot } = require('react-dom/client');
const { unstable_flushAllWithoutAsserting: flushEffects } = require('scheduler');

describe('useEffect cleanup', () => {
	let root;
	let container;
	let log;

	beforeEach(() => {
		container = document.createElement('div');
		root = createRoot(container);
		log = [];
	});

	it('EffectDemo cleans up the latest subscriptions after a click', async () => {
		const { EffectDemo } = require('../../../src/EffectDemo');
		const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
		try {
			root.render(React.createElement(EffectDemo));
			await Promise.resolve();
			flushEffects();
			container.querySelector('button').click();
			await Promise.resolve();
			flushEffects();
			root.render(null);
			await Promise.resolve();
			flushEffects();
			expect(spy.mock.calls.filter(([msg]) => /^[ABC] (create|destroy)$/.test(msg))).toEqual([
				['A create', 0], ['B create', 0], ['C create', 0],
				['B destroy', 0], ['C destroy', 0], ['B create', 1], ['C create', 1],
				['A destroy', 0], ['B destroy', 1], ['C destroy', 1]
			]);
		} finally {
			spy.mockRestore();
		}
	});

	function Demo({ count, fixed }) {
		function track(name) {
			log.push(name + '+' + count);
			return () => log.push(name + '-' + count);
		}
		React.useEffect(() => track('A'), []);
		React.useEffect(() => track('B'), [count]);
		React.useEffect(() => track('C'));
		return React.createElement('button', null, fixed ? 'fixed' : count);
	}

	async function render(count, fixed = false) {
		root.render(React.createElement(Demo, { count, fixed }));
		await Promise.resolve();
	}

	it('cleans up changed effects before recreating them', async () => {
		await render(0);
		flushEffects();
		await render(1);
		flushEffects();
		expect(log).toEqual(['A+0', 'B+0', 'C+0', 'B-0', 'C-0', 'B+1', 'C+1']);
	});

	it('runs each cleanup once on deletion', async () => {
		await render(0);
		flushEffects();
		root.render(null);
		await Promise.resolve();
		flushEffects();
		expect(log).toEqual(['A+0', 'B+0', 'C+0', 'A-0', 'B-0', 'C-0']);
	});

	it('collects effects even without DOM mutations', async () => {
		await render(0, true);
		flushEffects();
		await render(0, true);
		flushEffects();
		expect(log).toEqual(['A+0', 'B+0', 'C+0', 'C-0', 'C+0']);
	});

	it('preserves cleanups when another render precedes the scheduled task', async () => {
		await render(0);
		await render(1);
		flushEffects();
		expect(log).toEqual(['A+0', 'B+0', 'C+0', 'B-0', 'C-0', 'B+1', 'C+1']);
	});
});
