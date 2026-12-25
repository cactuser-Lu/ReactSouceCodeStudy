import { Dispatch, Dispatcher } from 'react/src/currentDispatcher';
import { FiberNode } from './fiber';
import internals from 'shared/internals';
import {
	createUpdate,
	createUpdateQueue,
	enqueueUpdate,
	processUpdateQueue,
	UpdateQueue
} from './updateQueue';
import { Action } from 'shared/ReactTypes';
import { scheduleUpdateOnFiber } from './workLoop';
import { Lane, NoLane, requestUpdateLanes } from './fiberLanes';

let currentRenderingFiber: FiberNode | null = null;

let workInProgressHook: Hook | null = null;
let currentHook: Hook | null = null;
const { currentDispatcher } = internals;
let currentRenderLane: Lane = NoLane;

export interface Hook {
	memoizedState: any;
	queue: any;
	next: any;
}

export function renderWithHooks(workInProgress: FiberNode, renderLane: Lane) {
	currentRenderingFiber = workInProgress;
	currentRenderLane = renderLane;
	workInProgress.memoizedState = null;

	const current = workInProgress.alternate;

	if (current !== null) {
		currentDispatcher.current = HooksDispatcherOnUpdate;
	} else {
		currentDispatcher.current = HooksDispatcherOnMount;
	}

	const Component = workInProgress.type;
	const nextProps = workInProgress.pendingProps;
	const child = Component(nextProps);

	currentRenderingFiber = null;
	workInProgressHook = null;
	currentHook = null;
	currentRenderLane = NoLane;

	return child;
}

const HooksDispatcherOnUpdate: Dispatcher = {
	useState: updateState
};

const HooksDispatcherOnMount: Dispatcher = {
	useState: mountState
};

function mountWorkInProgressHook(): Hook {
	const hook: Hook = {
		memoizedState: null,
		queue: null,
		next: null
	};
	if (workInProgressHook === null) {
		if (currentRenderingFiber !== null) {
			workInProgressHook = hook;
			currentRenderingFiber.memoizedState = workInProgressHook;
		} else {
			// currentlyRenderingFiber === null 代表 Hook 执行的上下文不是一个函数组件
			throw new Error('Hooks 只能在函数组件中执行');
		}
	} else {
		workInProgressHook.next = hook;
		workInProgressHook = hook;
	}

	return workInProgressHook;
}

function mountState<State>(
	initialState: State | (() => State)
): [State, Dispatch<State>] {
	const hook = mountWorkInProgressHook();

	let memoizedState;

	if (initialState instanceof Function) {
		memoizedState = initialState();
	} else {
		memoizedState = initialState;
	}

	hook.memoizedState = memoizedState;

	const queue = createUpdateQueue<State>();
	hook.queue = queue;

	const fiber = currentRenderingFiber;
	if (fiber === null) throw new Error('Hooks 只能在函数组件中执行');

	const dispatch: Dispatch<State> = action => dispatchSetState(fiber, queue, action);
	queue.dispatch = dispatch;

	return [memoizedState, dispatch];
}

function updateState<State>(): [State, Dispatch<State>] {
	console.log('updateState 开始');

	const hook = updateWorkInProgressHook();

	const queue = hook.queue as UpdateQueue<State>;
	const pending = queue.shared.pending;
	queue.shared.pending = null;

	if (pending !== null) {
		const { memoizedState } = processUpdateQueue(
			hook.memoizedState,
			pending,
			currentRenderLane
		);
		hook.memoizedState = memoizedState;
	}

	if (queue.dispatch === null) throw new Error('挂载时未保存 dispatch');
	return [hook.memoizedState, queue.dispatch];
}

function updateWorkInProgressHook(): Hook {
	let nextCurrentHook: Hook | null;

	if (currentHook === null) {
		const current = (currentRenderingFiber as FiberNode).alternate;
		if (current === null) {
			nextCurrentHook = null;
		} else {
			nextCurrentHook = current.memoizedState;
		}
	} else {
		nextCurrentHook = currentHook.next;
	}

	if (nextCurrentHook === null) {
		throw new Error(
			`组件 ${currentRenderingFiber?.type} 本次执行时的 Hooks 比上次执行多`
		);
	}

	currentHook = nextCurrentHook as Hook;
	const newHook: Hook = {
		memoizedState: currentHook.memoizedState,
		queue: currentHook.queue,
		next: null
	};

	if (workInProgressHook === null) {
		if (currentRenderingFiber !== null) {
			workInProgressHook = newHook;
			currentRenderingFiber.memoizedState = workInProgressHook;
		} else {
			// currentlyRenderingFiber == null 代表 Hook 执行的上下文不是一个函数组件
			throw new Error('Hooks 只能在函数组件中执行');
		}
	} else {
		workInProgressHook.next = newHook;
		workInProgressHook = newHook;
	}

	return workInProgressHook;
}

function dispatchSetState<State>(
	fiber: FiberNode,
	updateQueue: UpdateQueue<State>,
	action: Action<State>
) {
	const lane = requestUpdateLanes();
	const update = createUpdate(action, lane);
	enqueueUpdate(updateQueue, update);
	scheduleUpdateOnFiber(fiber, lane);
}
