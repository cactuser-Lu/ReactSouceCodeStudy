import {
	Dispatch,
	Dispatcher,
	EffectCallback
} from 'react/src/currentDispatcher';
import { FiberNode } from './fiber';
import internals from 'shared/internals';
import {
	UpdateQueue,
	createUpdate,
	createUpdateQueue,
	enqueueUpdate,
	processUpdateQueue
} from './updateQueue';
import { Action } from 'shared/ReactTypes';
import { scheduleUpdateOnFiber } from './workLoop';
import { Lane, NoLane, requestUpdateLanes } from './fiberLanes';
import { EffectTags, HookHasEffect, Layout, Passive } from './hookEffectTags';
import { Flags, LayoutEffect, PassiveEffect } from './fiberFlags';

// 当前正在处理的 FiberNode
let currentlyRenderingFiber: FiberNode | null = null;
// Hooks 链表中当前正在处理的 Hook
let workInProgressHook: Hook | null = null;
let currentHook: Hook | null = null;
// 当前使用的 Hooks 指针，根据初始渲染/更新渲染阶段不同进行赋值
const { currentDispatcher } = internals;
let renderLane: Lane = NoLane;

// 定义 Hook 数据结构
export interface Hook {
	memoizedState: any; // 保存 Hook 的数据
	queue: any;
	next: Hook | null;
}

// 定义 Effect 数据结构
export interface Effect {
	tag: EffectTags;
	create: EffectCallback;
	destroy: (() => void) | void;
	deps: EffectDeps;
	next: Effect | null;
}

type EffectDeps = any[] | null;

// 定义函数组件的 FCUpdateQueue 数据结构
export interface FCUpdateQueue<State> extends UpdateQueue<State> {
	lastEffect: Effect | null;
}

// 执行函数组件中的函数
export function renderWithHooks(workInProgress: FiberNode, lane: Lane) {
	// 赋值
	currentlyRenderingFiber = workInProgress;
	workInProgress.memoizedState = null;
	// 每轮渲染重新收集 effect，上一轮的 effect 仍保存在 current 上。
	workInProgress.updateQueue = null;
	renderLane = lane;

	// 判断 Hooks 被调用的时机
	const current = workInProgress.alternate;
	if (current !== null) {
		// 组件的更新阶段(update)
		currentDispatcher.current = HooksDispatcherOnUpdate;
	} else {
		// 首屏渲染阶段(mount)
		currentDispatcher.current = HooksDispatcherOnMount;
	}

	// 函数保存在 type 字段中
	const Component = workInProgress.type;
	const props = workInProgress.pendingProps;
	try {
		return Component(props);
	} finally {
		// 组件抛错时也要归还上下文，避免下一个组件接到这条 Hook 链上。
		currentDispatcher.current = null;
		currentlyRenderingFiber = null;
		workInProgressHook = null;
		currentHook = null;
		renderLane = NoLane;
	}
}

const HooksDispatcherOnMount: Dispatcher = {
	useState: mountState,
	useEffect: mountEffect,
	useLayoutEffect: mountLayoutEffect
};

const HooksDispatcherOnUpdate: Dispatcher = {
	useState: updateState,
	useEffect: updateEffect,
	useLayoutEffect: updateLayoutEffect
};

// 获取当前正在工作的 Hook
function mountWorkInProgressHook(): Hook {
	const hook: Hook = {
		memoizedState: null,
		queue: null,
		next: null
	};
	if (workInProgressHook === null) {
		// mount 时的第一个hook
		if (currentlyRenderingFiber !== null) {
			workInProgressHook = hook;
			currentlyRenderingFiber.memoizedState = workInProgressHook;
		} else {
			// currentlyRenderingFiber === null 代表 Hook 执行的上下文不是一个函数组件
			throw new Error('Hooks 只能在函数组件中执行');
		}
	} else {
		// mount 时的其他 hook
		// 将当前工作的 Hook 的 next 指向新建的 hook，形成 Hooks 链表
		workInProgressHook.next = hook;
		// 更新当前工作的 Hook
		workInProgressHook = hook;
	}
	return workInProgressHook;
}

// mount 时的 useState
function mountState<State>(
	initialState: (() => State) | State
): [State, Dispatch<State>] {
	// 当前正在工作的 useState
	const hook = mountWorkInProgressHook();

	// 当前 useState 对应的 Hook 数据
	// 两种情况：
	// const [data, setData] = useState(0);
	// or
	// const [data, setData] = useState(0data) => data + 1);
	let memoizedState;
	if (initialState instanceof Function) {
		memoizedState = initialState();
	} else {
		memoizedState = initialState;
	}
	hook.memoizedState = memoizedState;

	// 创建 UpdateQueue 实例（此时 UpdateQueue 数据结构要包含 dispatch 这个字段）
	const queue = createUpdateQueue<State>();
	hook.queue = queue;

	// @ts-ignore
	// 实现 dispatch
	const dispatch = dispatchSetState.bind(null, currentlyRenderingFiber, queue);
	queue.dispatch = dispatch;

	return [memoizedState, dispatch];
}

// 用于触发状态更新的逻辑
function dispatchSetState<State>(
	fiber: FiberNode,
	updateQueue: UpdateQueue<State>,
	action: Action<State>
) {
	const lane = requestUpdateLanes();
	// 创建 Update 实例
	const update = createUpdate(action, lane);
	// 将 Update 添加到 UpdateQueue 中
	enqueueUpdate(updateQueue, update);
	// 调度更新
	scheduleUpdateOnFiber(fiber, lane);
}

// update 时的 useState
function updateState<State>(): [State, Dispatch<State>] {
	if (__DEV__) {
		console.log('updateState 开始');
	}
	// 当前正在工作的 useState
	const hook = updateWorkInProgressHook();

	// 计算新 state 的逻辑
	const queue = hook.queue as UpdateQueue<State>;
	const pending = queue.shared.pending;
	queue.shared.pending = null;

	if (pending !== null) {
		const { memoizedState } = processUpdateQueue(
			hook.memoizedState,
			pending,
			renderLane
		);
		hook.memoizedState = memoizedState;
	}
	return [hook.memoizedState, queue.dispatch as Dispatch<State>];
}

function mountEffect(create: EffectCallback, deps?: any[]) {
	mountEffectImpl(PassiveEffect, Passive, create, deps);
}

function mountLayoutEffect(create: EffectCallback, deps?: any[]) {
	mountEffectImpl(LayoutEffect, Layout, create, deps);
}

function updateEffect(create: EffectCallback, deps?: any[]) {
	updateEffectImpl(PassiveEffect, Passive, create, deps);
}

function updateLayoutEffect(create: EffectCallback, deps?: any[]) {
	updateEffectImpl(LayoutEffect, Layout, create, deps);
}

function mountEffectImpl(
	fiberFlag: Flags,
	hookTag: EffectTags,
	create: EffectCallback,
	deps?: any[]
) {
	const hook = mountWorkInProgressHook();
	(currentlyRenderingFiber as FiberNode).flags |= fiberFlag;
	hook.memoizedState = pushEffect(
		hookTag | HookHasEffect,
		create,
		undefined,
		deps ?? null
	);
}

function updateEffectImpl(
	fiberFlag: Flags,
	hookTag: EffectTags,
	create: EffectCallback,
	deps?: any[]
) {
	const hook = updateWorkInProgressHook();
	const prevEffect = hook.memoizedState as Effect;
	const nextDeps = deps ?? null;
	let tag = hookTag;
	if (!areHookInputsEqual(nextDeps, prevEffect.deps)) {
		(currentlyRenderingFiber as FiberNode).flags |= fiberFlag;
		tag |= HookHasEffect;
	}

	// 即使本轮跳过回调，卸载时仍需要上次的清理函数。
	hook.memoizedState = pushEffect(tag, create, prevEffect.destroy, nextDeps);
}

// 更新当前正在工作的 Hook
function updateWorkInProgressHook(): Hook {
	// render 阶段触发的更新
	// 保存链表中的下一个 Hook
	let nextCurrentHook: Hook | null;
	if (currentHook === null) {
		// 这是函数组件 update 时的第一个 hook
		const current = (currentlyRenderingFiber as FiberNode).alternate;
		if (current === null) {
			nextCurrentHook = null;
		} else {
			nextCurrentHook = current.memoizedState;
		}
	} else {
		// 这是函数组件 update 时后续的 hook
		nextCurrentHook = currentHook.next;
	}

	if (nextCurrentHook === null) {
		throw new Error(
			`组件 ${currentlyRenderingFiber?.type} 本次执行时的 Hooks 比上次执行多`
		);
	}

	currentHook = nextCurrentHook as Hook;
	const newHook: Hook = {
		memoizedState: currentHook.memoizedState,
		queue: currentHook.queue,
		next: null
	};
	if (workInProgressHook === null) {
		// update 时的第一个hook
		if (currentlyRenderingFiber !== null) {
			workInProgressHook = newHook;
			currentlyRenderingFiber.memoizedState = workInProgressHook;
		} else {
			// currentlyRenderingFiber === null 代表 Hook 执行的上下文不是一个函数组件
			throw new Error('Hooks 只能在函数组件中执行');
		}
	} else {
		// update 时的其他 hook
		// 将当前处理的 Hook.next 指向新建的 hook，形成 Hooks 链表
		workInProgressHook.next = newHook;
		// 更新当前处理的 Hook
		workInProgressHook = newHook;
	}
	return workInProgressHook;
}

// 两类 Effect 按 Hook 调用顺序共用一条环形链表。
function pushEffect(
	tag: EffectTags,
	create: EffectCallback,
	destroy: Effect['destroy'],
	deps: EffectDeps
): Effect {
	const effect: Effect = {
		tag,
		create,
		destroy,
		deps,
		next: null
	};
	const fiber = currentlyRenderingFiber as FiberNode;
	const updateQueue = fiber.updateQueue as FCUpdateQueue<any>;
	if (updateQueue === null) {
		const newUpdateQueue = creactFCUpdateQueue();
		effect.next = effect;
		newUpdateQueue.lastEffect = effect;
		fiber.updateQueue = newUpdateQueue;
	} else {
		const lastEffect = updateQueue.lastEffect;
		if (lastEffect === null) {
			effect.next = effect;
			updateQueue.lastEffect = effect;
		} else {
			const firstEffect = lastEffect.next;
			lastEffect.next = effect;
			effect.next = firstEffect;
			updateQueue.lastEffect = effect;
		}
	}
	return effect;
}

// 浅比较依赖
function areHookInputsEqual(
	nextDeps: EffectDeps,
	prevDeps: EffectDeps
): boolean {
	if (nextDeps === null || prevDeps === null) return false;
	if (nextDeps.length !== prevDeps.length) return false;
	for (let i = 0; i < nextDeps.length; i++) {
		if (Object.is(nextDeps[i], prevDeps[i])) {
			continue;
		}
		return false;
	}
	return true;
}

// 创建一个空的 FCUpdateQueue
function creactFCUpdateQueue<State>() {
	const updateQueue = createUpdateQueue<State>() as FCUpdateQueue<State>;
	updateQueue.lastEffect = null;
	return updateQueue;
}
