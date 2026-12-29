/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @emails react-core
 * @jest-environment node
 */

/* eslint-disable no-func-assign */

'use strict';

let React;
let ReactNoop;
let Scheduler;
let act;
let useEffect;

describe('ReactHooksWithNoopRenderer', () => {
	beforeEach(() => {
		jest.resetModules();
		jest.useFakeTimers();

		React = require('react');
		act = require('jest-react').act;
		Scheduler = require('scheduler');
		ReactNoop = require('react-noop-renderer');

		useEffect = React.useEffect;
	});

	test('omitted deps rerun on every commit and preserve cleanup order', async () => {
		const root = ReactNoop.createRoot();
		const events = [];

		function App({ step, count }) {
			function record(label) {
				events.push('create ' + label);
				return () => events.push('destroy ' + label);
			}
			useEffect(() => record('step ' + step));
			useEffect(() => record('once'), []);
			useEffect(() => record('count ' + count), [count]);
			return 'App';
		}

		async function render(element) {
			await act(async () => {
				root.render(element);
			});
			return events.splice(0);
		}

		expect(await render(<App step={1} count={0} />)).toEqual([
			'create step 1',
			'create once',
			'create count 0'
		]);
		expect(await render(<App step={2} count={0} />)).toEqual([
			'destroy step 1',
			'create step 2'
		]);
		expect(await render(<App step={3} count={1} />)).toEqual([
			'destroy step 2',
			'destroy count 0',
			'create step 3',
			'create count 1'
		]);
		expect(await render(null)).toEqual([
			'destroy step 3',
			'destroy once',
			'destroy count 1'
		]);
	});

	test('passive unmounts on deletion are fired in parent -> child order', async () => {
		const root = ReactNoop.createRoot();

		function Parent() {
			useEffect(() => {
				return () => Scheduler.unstable_yieldValue('Unmount parent');
			});
			return <Child />;
		}

		function Child() {
			useEffect(() => {
				return () => Scheduler.unstable_yieldValue('Unmount child');
			});
			return 'Child';
		}

		await act(async () => {
			root.render(<Parent />);
		});

		expect(root).toMatchRenderedOutput('Child');
		await act(async () => {
			root.render(null);
		});
		expect(Scheduler).toHaveYielded(['Unmount parent', 'Unmount child']);
	});
});
