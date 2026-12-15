/**
 * UpdateQueue 环形链表测试用例
 * 对应手写的 packages/react-reconciler/src/updateQueue.ts
 */
'use strict';

const {
	createUpdate,
	createUpdateQueue,
	enqueueUpdate,
	processUpdateQueue
} = require('react-reconciler/src/updateQueue');

describe('enqueueUpdate 环形链表', () => {
	it('第一次入队：pending 指向自身，形成单节点环', () => {
		const queue = createUpdateQueue();
		const update = createUpdate(1);
		enqueueUpdate(queue, update);
		expect(queue.shared.pending).toBe(update);
		expect(update.next).toBe(update);
	});

	it('多次入队：pending 指向最后一个节点，pending.next 指向第一个', () => {
		const queue = createUpdateQueue();
		const a = createUpdate(1);
		const b = createUpdate(2);
		enqueueUpdate(queue, a);
		enqueueUpdate(queue, b);
		expect(queue.shared.pending).toBe(b);
		expect(b.next).toBe(a);
		expect(a.next).toBe(b);
	});

	it('三个 Update 依然保持环形结构', () => {
		const queue = createUpdateQueue();
		const a = createUpdate(1);
		const b = createUpdate(2);
		const c = createUpdate(3);
		enqueueUpdate(queue, a);
		enqueueUpdate(queue, b);
		enqueueUpdate(queue, c);
		// c 是最后一个，c.next 回到第一个 a
		expect(c.next).toBe(a);
		expect(a.next).toBe(b);
		expect(b.next).toBe(c);
	});
});

describe('processUpdateQueue', () => {
	it('pending 为 null 时返回 baseState', () => {
		const { memoizedState } = processUpdateQueue(7, null);
		expect(memoizedState).toBe(7);
	});

	it('action 为状态值时直接替换 baseState', () => {
		const queue = createUpdateQueue();
		enqueueUpdate(queue, createUpdate(5));
		const { memoizedState } = processUpdateQueue(0, queue.shared.pending);
		expect(memoizedState).toBe(5);
	});

	it('action 为函数时基于 baseState 计算', () => {
		const queue = createUpdateQueue();
		enqueueUpdate(queue, createUpdate((base) => base + 1));
		const { memoizedState } = processUpdateQueue(1, queue.shared.pending);
		expect(memoizedState).toBe(2);
	});
});

describe('练习：环形链表的完整消费', () => {
	// 当前手写实现的 processUpdateQueue 只消费 pending 节点自身，
	// 没有遍历环形链表。实现遍历后，取消下面用例的 it.skip 再运行。
	it.skip('多个 Update 应按入队顺序依次消费', () => {
		const queue = createUpdateQueue();
		enqueueUpdate(queue, createUpdate(1));
		enqueueUpdate(queue, createUpdate((base) => base + 1));
		const { memoizedState } = processUpdateQueue(0, queue.shared.pending);
		expect(memoizedState).toBe(2);
	});
});
