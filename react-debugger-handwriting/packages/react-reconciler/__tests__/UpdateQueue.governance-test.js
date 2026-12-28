// 对应 doc/weak-react 第 14 章代码治理 01，可用 Jest -t T2 按编号运行。
'use strict';

describe('UpdateQueue · 更新队列的逐项消费', () => {
	it('T2 每步消费自己的 action 和上一步的结果', () => {
		const { SyncLane } = require('react-reconciler/src/fiberLanes');
		const {
			createUpdateQueue,
			createUpdate,
			enqueueUpdate,
			processUpdateQueue
		} = require('react-reconciler/src/updateQueue');
		const queue = createUpdateQueue();
		// 使用不同的运算区分遍历顺序和累计状态。正确的中间值依次是 1、10、12。
		for (const fn of [(x) => x + 1, (x) => x * 10, (x) => x + 2]) {
			enqueueUpdate(queue, createUpdate(fn, SyncLane));
		}
		expect(
			processUpdateQueue(0, queue.shared.pending, SyncLane).memoizedState
		).toBe(12);
	});
});
