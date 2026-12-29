// weak-react\packages\react-reconciler\src\workLoop.ts

import {
	FiberNode,
	FiberRootNode,
	PendingPassiveEffects,
	createWorkInProgress
} from './fiber';
import { beginWork } from './beginWork';
import { completeWork } from './completeWork';
import { HostRoot } from './workTags';
import { MutationMask, NoFlags, PassiveMask } from './fiberFlags';
import {
	commitHookEffectListCreate,
	commitHookEffectListDestory,
	commitHookEffectListUnmount,
	commitMutationEffects
} from './commitWork';
import {
	getHighestPriorityLane,
	Lane,
	markRootFinished,
	mergeLanes,
	NoLane,
	SyncLane
} from './fiberLanes';
import { flushSyncCallback, scheduleSyncCallback } from './syncTaskQueue';
import {
	unstable_scheduleCallback as scheduleCallback,
	unstable_NormalPriority as NormalPriority
} from 'scheduler';
import { HookHasEffect, Passive } from './hookEffectTags';

let workInProgress: FiberNode | null = null;
let workInProgressRenderLane: Lane = NoLane;

export function scheduleUpdateOnFiber(fiber: FiberNode, lane: Lane) {
	const root = markUpdateFromFiberToRoot(fiber);
	// fiber 已卸载时向上找不到根，忽略这次过期调度。
	if (root === null) return;
	markRootUpdated(root, lane);
	// renderRoot(root);
	//实现批量更新
	ensureRootIsScheduled(root);
}

function markRootUpdated(root: FiberRootNode, lane: Lane) {
	root.pendingLanes = mergeLanes(root.pendingLanes, lane);
}

function ensureRootIsScheduled(root: FiberRootNode) {
	const lane = getHighestPriorityLane(root.pendingLanes);
	if (lane === NoLane) {
		root.callbackPriority = NoLane;
		return;
	}
	if (root.callbackPriority === lane) return;

	if (lane !== SyncLane) {
		throw new Error('not done this lane');
	}

	root.callbackPriority = lane;
	scheduleSyncCallback(performSyncWorkOnRoot.bind(null, root));
}

function performSyncWorkOnRoot(root: FiberRootNode) {
	root.callbackPriority = NoLane;
	const lane = getHighestPriorityLane(root.pendingLanes);
	if (lane !== SyncLane) {
		ensureRootIsScheduled(root);
		return;
	}
	// 上一轮 create 返回的清理函数需要在本轮 updateEffect 前保存。
	flushPassiveEffects(root.pendingPassiveEffects);
	renderRoot(root, lane);
	commitRoot(root);
	ensureRootIsScheduled(root);
}

function markUpdateFromFiberToRoot(fiber: FiberNode) {
	let node = fiber;
	while (node.return !== null) node = node.return;
	if (node.tag === HostRoot) {
		return node.stateNode;
	}
	return null;
}

function renderRoot(root: FiberRootNode, lane: Lane) {
	workInProgressRenderLane = lane;
	try {
		prepareFreshStack(root);
		workLoop();
		const finishedWork = root.current.alternate;
		root.finishedWork = finishedWork;
		root.finishedLane = lane;
	} catch (e) {
		console.warn('workLoop错误', e);
		throw e;
	} finally {
		workInProgressRenderLane = NoLane;
	}
}

function commitRoot(root: FiberRootNode) {
	const finishedWork = root.finishedWork;
	if (finishedWork === null) return;

	console.log('commit阶段开始');

	const { flags, subtreeFlags } = finishedWork;

	root.finishedWork = null;
	markRootFinished(root, root.finishedLane);
	root.finishedLane = NoLane;

	if ((flags | subtreeFlags) & PassiveMask) {
		scheduleCallback(NormalPriority, () => {
			flushPassiveEffects(root.pendingPassiveEffects);
			return;
		});
	}

	const commitMask = MutationMask | PassiveMask;
	if (((flags | subtreeFlags) & commitMask) !== NoFlags) {
		commitMutationEffects(finishedWork, root);

		root.current = finishedWork;
	} else {
		root.current = finishedWork;
	}
}

function flushPassiveEffects(pendingPassiveEffects: PendingPassiveEffects) {
	if (
		pendingPassiveEffects.unmount.length === 0 &&
		pendingPassiveEffects.update.length === 0
	) {
		return;
	}
	pendingPassiveEffects.unmount.forEach((effect) => {
		commitHookEffectListUnmount(Passive, effect);
	});
	pendingPassiveEffects.unmount = [];
	pendingPassiveEffects.update.forEach((effect) => {
		commitHookEffectListDestory(Passive | HookHasEffect, effect);
	});
	pendingPassiveEffects.update.forEach((effect) => {
		commitHookEffectListCreate(Passive | HookHasEffect, effect);
	});

	pendingPassiveEffects.update = [];

	flushSyncCallback();
}

function prepareFreshStack(root: FiberRootNode) {
	workInProgress = createWorkInProgress(root.current, {});
}

function workLoop() {
	while (workInProgress !== null) {
		performUnitWork(workInProgress);
	}
}

function performUnitWork(fiber: FiberNode) {
	const next = beginWork(fiber, workInProgressRenderLane);
	fiber.memoizedProps = fiber.pendingProps;
	if (next === null) {
		completeUnitOfWork(fiber);
	} else {
		workInProgress = next;
	}
}

function completeUnitOfWork(fiber: FiberNode) {
	let node: FiberNode | null = fiber;
	do {
		completeWork(node);
		const sibling = node.sibling;
		if (sibling !== null) {
			workInProgress = sibling;
			return;
		}
		node = node.return;
		workInProgress = node;
	} while (node !== null);
}
