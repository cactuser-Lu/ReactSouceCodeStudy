## 15-1 定义数据结构

我们定义一个 `Effect` 接口，用该接口描述 `useEffect` 函数的数据结构，其中：

- `tag`：表示副作用类型的标记，React 中好几种不同的副作用，如 `Passive`、`Layout` 等；
- `create`：表示提交后执行的副作用回调，可以返回清理函数；
- `destroy`：表示上次回调返回的清理函数，在副作用重新执行前或组件卸载时调用；
- `deps`：保存依赖数组，未传时记为 `null`；
- `next`：是一个指向下一个副作用的指针，这样可以将多个副作用链接在一起，方便查找遍历。

```ts
// weak-react\packages\react-reconciler\src\fiberHooks.ts

// 定义 Effect 数据结构
export interface Effect {
	tag: EffectTags;
	create: EffectCallback | void;
	destroy: EffectCallback | void;
	deps: EffectDeps;
	next: Effect | null;
}

type EffectCallback = () => void;
type EffectDeps = any[] | null;
```

在 [第 8 节](./8、实现%20useState.md) 中我们学到，在 FiberNode 节点的 `memoizedState` 字段中保存着待执行的 Hooks 链表；链表中的每个 Hook 通过 `next` 指针连接在一起，而每个 Hook 也有一个 `memoizedState` 字段，指向了对应的 Hook 数据。

而我们刚才定义的 `Effect` 数据就是一种保存在 `hook.memoizedState` 中的 Hook 数据。

我们注意到 `Effect` 数据结构中也有一个 `next` 指针，它指向下一个副作用的 `hook.memoizedState`，这样就将所有的副作用连接起来，形成了一个副作用链表。

后续在执行副作用回调函数时，就不用遍历 Hooks 链表，在里面找 effect 类型的 Hook，而只需直接遍历副作用链表即可。

接着，在新建的 `hookEffectTags.ts` 文件中定义副作用类型(`Effect.tag`)，其中：

- `Passive`：代表 `useEffect` 的副作用类型；
- `Layout`：代表另一种 Hook `useLayoutEffect` 的副作用类型；
- `HookHasEffect`：表示本次更新中需要触发 effect 的回调函数；

```ts
// weak-react\packages\react-reconciler\src\hookEffectTags.ts

// 保存在 Effect.tag 中的 tags
export type EffectTags = number;

// Fiber 节点本次更新存在副作用
export const HookHasEffect = 0b0001;

export const Passive = 0b0010; // useEffect
export const Layout = 0b0100; // useLayoutEffect
```

然后在 `fiberFlags.ts` 文件中新增更新标记 flags，其中：

- `PassiveEffect`：代表 Fiber 节点本次更新存在副作用；
- `PassiveMask`：挂载、未传依赖或依赖变化时处理副作用，删除组件时执行清理；

```ts
// weak-react\packages\react-reconciler\src\fiberFlags.ts

// Fiber 节点本次更新存在副作用
export const PassiveEffect = 0b0010000;
// 挂载、未传依赖或依赖变化时处理副作用，删除组件时执行清理
export const PassiveMask = PassiveEffect | ChildDeletion;
```

- 对于 FiberNode 的 Hooks 链表中的 effect 来说：
  - 用 `Passive` 和 `useEffect` 代表不同类型的 effect；
  - 用 `HookHasEffect` 代表本次更新中需要触发 Effect 的回调函数；
- 对于一个 FiberNode 来说：
  - 若 Hooks 链表中的 effect 有 `Passive | HookHasEffect` 两个标识，`FiberNode.flags` 才会新增 `PassiveEffect` 字段，代表本次更新中存在副作用；
  - 否则，若 Hooks 链表中的 effect 只有 `Passive` 而没有 `HookHasEffect` 标识，则本次更新不执行回调函数，没有副作用。

## 15-2 实现 useEffect

### 15-2-1 前置工作

和实现 `useState` 一样，我们也需要根据不同的上下文环境，实现不同的 `useEffect`：

- 在组件挂载 mount 阶段的 Hooks 集合 `HooksDispatcherOnMount` 中实现 `mountEffect`;
- 在组件更新 update 阶段的 Hooks 集合 `HooksDispatcherOnUpdate` 中实现 `updateEffect`。

```ts
// weak-react\packages\react-reconciler\src\fiberHooks.ts

const HooksDispatcherOnMount: Dispatcher = {
	useState: mountState,
	useEffect: mountEffect
};

const HooksDispatcherOnUpdate: Dispatcher = {
	useState: updateState,
	useEffect: updateEffect
};
```

这里也需要在 `Dispatcher` 中增加 `useEffect` 字段：

```ts
// weak-react\packages\react\src\currentDispatcher.ts

export interface Dispatcher {
	useState: <S>(initialState: (() => S) | S) => [S, Dispatch<S>];
	useEffect: (callback: () => void | void, deps: any[] | void) => void;
}
```

并在 `react` 包中导出 `useEffect` 方法：

```ts
// weak-react\packages\react\index.ts

export const useEffect: Dispatcher['useEffect'] = (creact, deps) => {
	const dispatcher = resolveDispatcher();
	return dispatcher.useEffect(creact, deps);
};
```

### 15-2-2 实现 mountEffect

`mountEffect` 函数接受两个参数：

- `create`：表示在组件挂载阶段或更新阶段后执行的副作用函数，它是一个无参数无返回值的函数。
- `deps`：表示副作用函数所依赖的值的集合，当这些值发生变化时，副作用函数将重新执行，是一个数组。

`useEffect` 的回调函数会在首次挂载提交后执行，因此在 `mountEffect` 函数中，我们需要给当前 `FiberNode` 增加一个 `PassiveEffect` 更新标记。

接着我们要创建一个新的 Effect 对象，并将其添加到当前正在处理的 Hook 上，Effect 对象的 tag 为 `Passive | HookHasEffect`，代表本次更新中需要触发 `useEffect` 的回调函数。

```ts
// weak-react\packages\react-reconciler\src\fiberHooks.ts

// mount 时的 useEffect
function mountEffect(create: EffectCallback | void, deps: EffectDeps | void) {
	// 当前正在工作的 useEffect
	const hook = mountWorkInProgressHook();
	const nextDeps = deps === undefined ? null : deps;

	(currentlyRenderingFiber as FiberNode).flags |= PassiveEffect;
	hook.memoizedState = pushEffect(Passive | HookHasEffect, create, undefined, nextDeps);
}
```

`pushEffect` 函数的作用是将 `useEffect` 副作用按照执行顺序构建成一个副作用链表，并将链表保存在节点的 `updateQueue` 属性上。

- 首先，创建一个新的 `Effect` 对象，其属性包括了副作用的类型（`tag`）、副作用函数（`create` 和 `destroy`）、依赖项（`deps`）以及下一个副作用节点的引用（`next`）；
- 然后，获取当前正在渲染的 `Fiber` 节点，并从中获取更新队列（`updateQueue`）；
- 为 `updateQueue` 增加了一个 `lastEffect` 字段，用于储存构建的副作用链表；
- 如果当前 Fiber 节点没有更新队列，说明这是首次渲染该组件，因此需要创建一个新的更新队列，并将新的副作用设置为链表的唯一节点；
- 如果当前 Fiber 节点已经有更新队列，则将新的副作用节点添加到链表的尾部，并将其 next 指向链表的头部，形成一条环状链表，方便更新和查找。
- 最后返回创建的副作用节点。

```ts
// weak-react\packages\react-reconciler\src\fiberHooks.ts

// 定义函数组件的 FCUpdateQueue 数据结构
export interface FCUpdateQueue<State> extends UpdateQueue<State> {
	lastEffect: Effect | null;
}

// 将 useEffect 副作用按照执行顺序构建成一个副作用链表。
function pushEffect(
	tag: EffectTags,
	create: EffectCallback | void,
	destroy: EffectCallback | void,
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

// 创建一个空的 FCUpdateQueue
function creactFCUpdateQueue<State>() {
	const updateQueue = createUpdateQueue<State>() as FCUpdateQueue<State>;
	updateQueue.lastEffect = null;
	return updateQueue;
}

FunctionComponent Fiber
│
├── memoizedState                       【管理组件的所有 Hook】
│    │
│    ▼
│   Hook1 (useState)
│    ├── memoizedState: 0
│    ├── queue ───────► Update 环形链表
│    └── next
│         ▼
│   Hook2 (useState)
│    ├── memoizedState: 'lzk'
│    ├── queue ───────► Update 环形链表
│    └── next
│         ▼
│   Hook3 (useEffect)
│    ├── memoizedState ──────────► Effect1
│    ├── queue: null                │  ▲
│    └── next                       │  │
│         ▼                         │  │
│   Hook4 (useEffect)               │  │
│    ├── memoizedState ──────────► Effect2
│    ├── queue: null                ▲
│    └── next: null                 │
│                                   │
├── updateQueue                     │    【管理组件级的更新相关数据】
│    ├── lastEffect ────────────────┘
│    └── stores（React 源码中）
│
├── flags: PassiveEffect                 【当前 Fiber 有副作用】
│
└── subtreeFlags                         【子树有哪些副作用】
```

### 15-2-3 实现 updateEffect

每次执行 `useEffect` 都要调用 `pushEffect`，把本轮的 Effect 加入当前函数组件的副作用环形链表，并用 `hook.memoizedState` 保存同一个对象。是否添加 `HookHasEffect` 标记，决定本次提交后是否需要重新执行回调。

| 调用方式 | 首次挂载后 | 组件更新提交后 |
| --- | --- | --- |
| `useEffect(fn)` | 执行 | 每次执行 |
| `useEffect(fn, [])` | 执行 | 跳过 |
| `useEffect(fn, [count])` | 执行 | 仅在 `count` 变化时执行 |

未传依赖数组时，`nextDeps` 为 `null`，`areHookInputsEqual` 直接返回 `false`。传入空数组时，前后两次的 `[]` 没有需要比较的元素，比较结果为 `true`。所以只有依赖相等时才提前返回，其他情况都要给 Fiber 加上 `PassiveEffect`，给 Effect 加上 `HookHasEffect`。

两个分支都会把 `prevEffect.destroy` 存到新的 Effect 中。需要重新执行时，React 会在提交后的副作用处理阶段先调用已有的清理函数，再执行新的 `create`。跳过执行时也要保留清理函数，供后续更新或卸载时使用。

```ts
// weak-react\packages\react-reconciler\src\fiberHooks.ts

// update 时的 useEffect
function updateEffect(create: EffectCallback | void, deps: EffectDeps | void) {
	// 当前正在工作的 useEffect
	const hook = updateWorkInProgressHook();
	const nextDeps = deps === undefined ? null : (deps as EffectDeps);
	let destroy: EffectCallback | void = undefined;

	if (currentHook !== null) {
		const prevEffect = currentHook.memoizedState as Effect;
		destroy = prevEffect.destroy;
		// 依赖相等时仍要收集 Effect，保留上次的清理函数。
		if (areHookInputsEqual(nextDeps, prevEffect.deps)) {
			hook.memoizedState = pushEffect(Passive, create, destroy, nextDeps);
			return;
		}
	}

	// 未传依赖数组或依赖发生变化，本次提交后需要执行副作用。
	(currentlyRenderingFiber as FiberNode).flags |= PassiveEffect;
	hook.memoizedState = pushEffect(
		Passive | HookHasEffect,
		create,
		destroy,
		nextDeps
	);
}

// 浅比较依赖
function areHookInputsEqual(nextDeps: EffectDeps, prevDeps: EffectDeps): boolean {
	if (nextDeps === null || prevDeps === null) return false;
	for (let i = 0; i < nextDeps.length && i < prevDeps.length; i++) {
		if (Object.is(nextDeps[i], prevDeps[i])) {
			continue;
		}
		return false;
	}
	return true;
}
```

## 15-3 实现工作流程

接着我们实现 `useEffect` 的工作流程，将 `useEffect` 加入已有的更新流程中。<br/> ![](/md_images/weak-react/weak15.1.png)

### 15-3-1 调度副作用

调度副作用需要使用调度器 [Scheduler](https://github.com/facebook/react/tree/main/packages/scheduler)，调度器也是 React 项目下的模块，我们先不实现它，直接安装官方实现版本来使用：

```bash
cd weak-react
pnpm i -w scheduler
pnpm i -D -w @types/scheduler
```

我们在 `commitRoot` 函数中，使用 `Scheduler` 来调度副作用，使得回调函数在 `setTimeout` 中以 `NormalPriority` 优先级被调度执行。

- 使用 `rootDoesHasPassiveEffects` 标志位来表示是否正在调度副作用，避免重复调度；
- 通过检查 `finishedWork` 中的标志位（`flags` 和 `subtreeFlags`），判断 Fiber 树中是否存在副作用；
- 如果存在副作用，那么将 `rootDoesHasPassiveEffects` 设置为 `true`，表示根节点存在副作用；
- 接着调用 `scheduleCallback` 函数来调度执行副作用。副作用的执行被安排在下一个事件循环中，以确保在当前任务执行完成后执行副作用。副作用的调度优先级是 `NormalPriority`，表示一般的正常优先级；
- 在回调函数中，执行 `flushPassiveEffects` 函数来执行副作用。这个函数会执行根节点中挂起的副作用；
- 最后重置 `rootDoesHasPassiveEffects` 为 `false`，并再次确保根节点被调度。

```ts
// weak-react\packages\react-reconciler\src\workLoop.ts

import {
	unstable_scheduleCallback as scheduleCallback,
	unstable_NormalPriority as NormalPriority
} from 'scheduler';

let rootDoesHasPassiveEffects: boolean = false;

// 提交阶段的入口函数
function commitRoot(root: FiberRootNode) {
	// ...

	const { flags, subtreeFlags } = finishedWork;

	// 判断 Fiber 树是否存在副作用
	if ((flags & PassiveMask) !== NoFlags || (subtreeFlags & PassiveMask) !== NoFlags) {
		if (!rootDoesHasPassiveEffects) {
			rootDoesHasPassiveEffects = true;
			// 调度副作用
			// 回调函数在 setTimeout 中以 NormalPriority 优先级被调度执行
			scheduleCallback(NormalPriority, () => {
				// 执行副作用
				flushPassiveEffects(root.pendingPassiveEffects);
				return;
			});
		}
	}

	// 即使 DOM 没有变化，也要遍历 Fiber 树收集待执行的副作用。
	const commitMask = MutationMask | PassiveMask;
	if (((flags | subtreeFlags) & commitMask) !== NoFlags) {
		// TODO: BeforeMutation

		// Mutation
		commitMutationEffects(finishedWork, root);
		// Fiber 树切换，workInProgress 变成 current
		root.current = finishedWork;

		// TODO: Layout
	} else {
		root.current = finishedWork;
	}

	rootDoesHasPassiveEffects = false;
	ensureRootIsScheduled(root);
}
```

### 15-3-2 收集回调

我们需要收集两类回调：

- `unmount` 时执行的 `destroy` 函数；
- `update` 时执行的 `create` 函数；

这个收集到的回调保存在 `root` 节点上，为 `FiberRootNode` 增加一个 `pendingPassiveEffects` 字段用来存放，该字段里有一个 `unmount` 数组，保存着收集到的 `destroy` 函数；和一个 `update` 数组，保存着收集到的 `create` 函数：

```ts
// weak-react\packages\react-reconciler\src\fiber.ts

import { Effect } from './fiberHooks';

export class FiberRootNode {
	// ...
	pendingPassiveEffects: PendingPassiveEffects;
	constructor(container: Container, hostRootFiber: FiberNode) {
		// ...
		// 用于记录副作用
		this.pendingPassiveEffects = {
			unmount: [],
			update: []
		};
	}
}

// 副作用
export interface PendingPassiveEffects {
	unmount: Effect[];
	update: Effect[];
}
```

收集 `useEffect` 回调函数的时机在 Commit 阶段的两个关键时刻：

1.  在 `commitMutationEffectsOnFiber` 函数中，处理 Fiber 节点的更新 flags 时：

    - 当一个 Fiber 节点被更新时，可能会触发新的副作用或清理旧的副作用，因此需要在节点更新时收集；
    - 首先会检查该节点的更新标志位（flags），如果节点的标志位中包含了 `PassiveEffect`，则意味着该节点上存在需要处理的副作用；
    - 此时收集的回调函数将保存在 `pendingPassiveEffects.update` 中；

2.  在 `commitDeletion` 函数中，删除 Fiber 节点及其关联子树时：

    - 当一个 Fiber 节点被删除时，需要清理该节点及其子树的相关资源，包括执行副作用的清理操作，特别是在函数组件中的 `useEffect` 副作用；
    - 为了保证组件被正确地卸载并清理相关资源，需要在节点被删除时收集；
    - 此时收集的回调函数将保存在 `pendingPassiveEffects.unmount` 中；

```ts
// weak-react\packages\react-reconciler\src\commitWork.ts

// 遍历 Fiber 树，处理 flags
const commitMutationEffectsOnFiber = (finishedWork: FiberNode, root: FiberRootNode) => {
	//...
	if ((flags & PassiveEffect) !== NoFlags) {
		// 收集回调
		commitPassiveEffect(finishedWork, root, 'update');
		finishedWork.flags &= ~PassiveEffect;
	}
};

// 删除节点及其子树
const commitDeletion = (childToDelete: FiberNode, root: FiberRootNode) => {
	// ...

	// 递归遍历子树
	commitNestedUnmounts(childToDelete, unmountFiber => {
		switch (unmountFiber.tag) {
			// ...
			case FunctionComponent:
				commitPassiveEffect(unmountFiber, root, 'unmount');
				return;
			// ...
		}
	});

	// ...
};
```

收集回调的工作由 `commitPassiveEffect` 函数负责，它将当前 Fiber 节点对应类型的副作用回调函数收集到根节点的 `pendingPassiveEffects`，以便稍后在适当的时机执行这些副作用。

下面是 `commitPassiveEffect` 函数的实现原理：

- 首先，函数会判断当前 Fiber 节点的类型是否是函数组件（`FunctionComponent`）。如果不是函数组件，则直接返回，因为只有函数组件才会有 `useEffect` 副作用；
- 如果是函数组件，函数会进一步检查当前节点的标志位，只有当节点的标志位中包含 `PassiveEffect` 标志位时，才会处理副作用；
- 获取当前 Fiber 节点的副作用链表 `updateQueue.lastEffect`，并将其推入根节点 `pendingPassiveEffects` 相应类型的数组中。

```ts
// weak-react\packages\react-reconciler\src\commitWork.ts

// 收集回调
const commitPassiveEffect = (
	fiber: FiberNode,
	root: FiberRootNode,
	type: keyof PendingPassiveEffects
) => {
	if (
		fiber.tag !== FunctionComponent ||
		(type === 'update' && (fiber.flags & PassiveEffect) === NoFlags)
	) {
		return;
	}
	const updateQueue = fiber.updateQueue as FCUpdateQueue<any>;
	if (updateQueue !== null) {
		if (updateQueue.lastEffect === null && __DEV__) {
			console.error('commitPassiveEffect: updateQueue.lastEffect is null');
		} else {
			root.pendingPassiveEffects[type].push(updateQueue.lastEffect as Effect);
		}
	}
};
```

### 15-3-3 执行副作用

最后，我们来实现被 `scheduleCallback` 调度执行的 `flushPassiveEffects` 函数，它负责按照特定顺序，依次执行之前收集到的所有副作用回调函数，依次为：

`flushPassiveEffects` 函数的主要作用是执行收集到的所有副作用回调函数，并按照特定顺序依次执行这些回调函数。具体来说，它会执行以下几个步骤：

1. **触发所有 unmount 中的 destroy 回调：** 首先，遍历 `pendingPassiveEffects.unmount` 数组中的每个 `destroy` 回调函数，逐个执行并清理与之相关的资源，这些回调函数通常是在组件卸载时触发的清理函数。

2. **触发所有上次更新的 destroy 回调：** 然后，遍历 `pendingPassiveEffects.update` 数组中的每个 `destroy` 回调函数，执行上次更新时产生的清理函数。

3. **触发所有这次更新的 create 回调：** 接着，再次遍历 `pendingPassiveEffects.update` 数组中的每个 `create` 回调函数，执行这次更新时产生的副作用函数。

4. **执行 useEffect 过程中可能触发新的更新：** 最后，由于在执行副作用函数的过程中可能触发新的更新，因此需要再次调用 `flushSyncCallback` 函数处理这些更新的更新流程，确保所有更新得到正确的执行和调度。

```ts
// weak-react\packages\react-reconciler\src\workLoop.ts

// 提交副作用
function flushPassiveEffects(pendingPassiveEffects: PendingPassiveEffects) {
	// 先触发所有 unmount destroy
	pendingPassiveEffects.unmount.forEach(effect => {
		commitHookEffectListUnmount(Passive, effect);
	});
	pendingPassiveEffects.unmount = [];

	// 再触发所有上次更新的 destroy
	pendingPassiveEffects.update.forEach(effect => {
		commitHookEffectListDestory(Passive | HookHasEffect, effect);
	});

	// 再触发所有这次更新的 create
	pendingPassiveEffects.update.forEach(effect => {
		commitHookEffectListCreate(Passive | HookHasEffect, effect);
	});
	pendingPassiveEffects.update = [];

	// 执行 useEffect 过程中可能触发新的更新
	// 再次调用 flushSyncCallback 处理这些更新的更新流程
	flushSyncCallback();
}
```

其中，`commitHookEffectListUnmount`、`commitHookEffectListDestory`、`commitHookEffectListCreate` 的作用都是依次遍历环状副作用链表，并执行其回调函数。

```ts
// weak-react\packages\react-reconciler\src\commitWork.ts

// 用于追踪当前需要处理的Fiber节点
const commitHookEffectList = (
	tags: EffectTags,
	lastEffect: Effect,
	callback: (effect: Effect) => void
) => {
	let effect = lastEffect.next as Effect;

	do {
		if ((effect.tag & tags) === tags) {
			callback(effect);
		}
		effect = effect.next as Effect;
	} while (effect !== lastEffect.next);
};

// 组件卸载时，触发所有 unmount destroy
export function commitHookEffectListUnmount(tags: EffectTags, lastEffect: Effect) {
	commitHookEffectList(tags, lastEffect, effect => {
		const destroy = effect.destroy;
		if (typeof destroy === 'function') {
			destroy();
		}
		effect.tag &= ~HookHasEffect;
	});
}

// 组件卸载时，触发所有上次更新的 destroy
export function commitHookEffectListDestory(tags: EffectTags, lastEffect: Effect) {
	commitHookEffectList(tags, lastEffect, effect => {
		const destroy = effect.destroy;
		if (typeof destroy === 'function') {
			destroy();
		}
	});
}

// 组件卸载时，触发所有这次更新的 create
export function commitHookEffectListCreate(tags: EffectTags, lastEffect: Effect) {
	commitHookEffectList(tags, lastEffect, effect => {
		const create = effect.create;
		if (typeof create === 'function') {
			effect.destroy = create();
		}
	});
}

┌─────────────────────────────┐
│                             │
│       取出一个 Task          │◀──────────┐
│             │               │           │
│             ▼               │           │
│       执行同步代码           │           │
│             │               │           │
│             ▼               │           │
│       清空微任务队列         │           │
│             │               │           │
│             ▼               │           │
│       判断是否需要渲染       │           │
│             │               │           │
│             ▼               │           │
│       浏览器执行渲染         │           │
│       （有渲染机会时）       │           │
│             │               │           │
│             └───────────────┼───────────┘
└─────────────────────────────┘


┌──────────────────────────────────────────────────┐
│                 浏览器事件循环                     │
│                                                  │
│    ┌────────────────────────────────────────┐    │
│    │             React 更新流程              │    │
│    │                                        │    │
│    │   产生 Update                          │    │
│    │       ↓                                │    │
│    │   Update 入队                          │    │
│    │       ↓                                │    │
│    │   调度 Root 更新任务                    │    │
│    │       ↓                                │    │
│    │   render 消费 Update                   │    │
│    │       ↓                                │    │
│    │   commit 更新 DOM                      │    │
│    │       ↓                                │    │
│    │   检查剩余更新 ──→ 必要时继续调度        │    │
│    │                                        │    │
│    └───────────────┬────────────────────────┘    │
│                    │                  ▲          │
│               产生副作用               │          │
│                    │               setState      │
│                    ▼                  │          │
│    ┌──────────────────────────────────┴─────┐    │
│    │             副作用执行流程              │    │
│    │                                        │    │
│    │   commit 收集 Effect                   │    │
│    │       ↓                                │    │
│    │   Scheduler 调度的任务获得执行机会       │    │
│    │       ↓                                │    │
│    │   flushPassiveEffects                  │    │
│    │       ↓                                │    │
│    │   destroy → create                     │    │
│    │       ↓                                │    │
│    │   检查新产生的同步更新                   │    │
│    │                                        │    │
│    └────────────────────────────────────────┘    │
│                                                  │
└──────────────────────────────────────────────────┘
```
```ts
// 产生更新
function setState(action) {
  更新队列.push(action);

  确保更新任务已经调度();
}

// 调度更新
function 确保更新任务已经调度() {
  if (没有待处理更新) return;
  if (已经调度相同优先级任务) return;

  安排微任务消费更新();
}

// 消费更新
function 执行更新任务() {
  消费上一轮尚未执行的副作用();

  render(); // 消费 Update，计算 UI，生成 Effect

  commit(); // 安排副作用任务，修改 DOM，收集 Effect

  确保更新任务已经调度();
}

// 消费副作用
function 执行副作用任务() {
  清理卸载的副作用();

  清理上一次需要重新执行的副作用();

  创建本次副作用();

  消费副作用中新产生的同步更新();
}
```

---

至此，我们就实现了 `useEffect`，并将这个 `Hook` 加入了更新流程中。

相关代码可在 `git tag weak-react-v1.15` 查看，地址：https://github.com/XC0703/ReactSouceCodeStudy/tree/weak-react-v1.15
