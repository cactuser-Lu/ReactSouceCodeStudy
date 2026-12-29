# 第十五章补充　实现 useLayoutEffect

[上一章 · 实现 useEffect](./15、实现%20useEffect.md)　｜　[下一章 · 实现 Noop Renderer](./16、实现%20Noop%20Renderer.md)

第 15 章我们在 `hookEffectTags.ts` 中定义了 `Passive` 和 `Layout`，只用到了前者。当时的 `weak-react` 在 `commitRoot` 切换完 `root.current` 后，还留了一处 `TODO: Layout`。这两处代码有什么联系呢？

我们给上一章的实验页增加一个功能。点击「切换文字」，把「测量」换成「布局测量完成」，右边始终显示**当前标签的实际宽度**。

![实验页中的测宽组件，短标签的宽度为 56 px](../../md_images/weak-react/weak15-1-demo.png)

在仓库根目录打开终端，先跑一次参考实现。

```sh
cd weak-react
pnpm demo
```

打开终端给出的地址，滚动到「useLayoutEffect 测宽」，在控制台筛选 `[15-1]`。先切换一次文字，再卸载标签。我的浏览器里宽度从 `56 px` 变成了 `120 px`。字体、缩放和样式都会影响读数，核对时可以在控制台执行 `document.querySelector('main mark').getBoundingClientRect().width`，页面展示的是四舍五入后的值。

> 本章从你完成的 `react-debugger-handwriting` 第 15 章继续。下面的 `packages/` 均相对于你正在写的项目，文件链接指向 `weak-react` 参考实现。手写时保留自己的调度、事件和 Diff 代码。无需先做第 16 章。

## 15-1-1 什么时候能读到正确的宽度？

先看 [LayoutEffectDemo.tsx](../../weak-react/demos/test-1/demo/LayoutEffectDemo.tsx) 中的核心逻辑，暂时去掉日志。

```tsx
function Label({ text }: { text: string }) {
	const [width, setWidth] = React.useState(0);

	React.useLayoutEffect(() => {
		const label = document.querySelector('main mark')!;
		setWidth(Math.round(label.getBoundingClientRect().width));
	}, [text]);

	return (
		<div>
			<mark>{text}</mark>
			<output>{`${width} px`}</output>
		</div>
	);
}
```

我们前面还没有实现 `ref`，所以先用选择器找到实验页上唯一的 `mark`。CSS 给它加了内边距，`getBoundingClientRect()` 读到的宽度也包含这部分。这里测的是标签，写回的是旁边的 `output`，二者分开，方便观察。

试着把测量逻辑放到三个不同的位置。

1. **在函数组件执行时测量。** 首次 Render 时标签还没插入容器。更新时，虽然 `text` 已经是新值，容器里却可能还是上一次提交的文字。
2. **用第 15 章的 `useEffect` 测量。** 它能读到提交后的 DOM，但如果浏览器先绘制，用户可能短暂看到新文字配上旧宽度。
3. **用 `useLayoutEffect` 测量。** 本次 DOM 修改完成后，React 在交还控制权前同步调用回调。测量引起的同步更新也可以在浏览器绘制前完成。

注意，“同步”描述的是进入 Commit 后执行回调的时机。第 14 章用微任务调度的 `root.render(...)` 仍然会先返回。把读取 DOM 的代码紧跟在 `root.render(...)` 后面，不能代替 `useLayoutEffect`。

### DOM 已经更新，为什么屏幕还没变？

修改 DOM 会改变节点及其内容。浏览器还要计算样式和布局，才知道元素有多宽、放在哪里，之后才有绘制的机会。读取 `getBoundingClientRect()` 时，如果布局信息已过期，浏览器可能立刻计算布局。**能读到新宽度，并不意味着用户已经看到了这一帧。**

把短文字记为 A，长文字记为 B。沿着第 6 章的 Commit 流程，看看本次点击产生的第一次提交。

![从 Render 到 Mutation、切换 current 和 Layout，Passive 另行刷新](../../md_images/weak-react/weak15-1-commit.svg)

图中有两点容易误解。

- `layout destroy A` 中的 A 来自上一次回调闭包。更新时，子节点的文字可能已经改成了 B。不能把这个清理函数当作读取旧 DOM 的固定时机。
- 图中没有给 `useEffect` 画一条固定的“绘制后”分界线。第 15 章的 `flushPassiveEffects` 除了由 Scheduler 调度，还会在下一轮同步 Render 前执行。测宽就会触发这条路径，后面我们会用断点跟一次。

布局回调及它触发的同步更新会占用绘制前的时间。测量浮层位置、校正尺寸适合放在这里。上一章的定时器、订阅仍然用 `useEffect` 即可。

## 15-1-2 一条 Effect 链表够不够？

参考示例故意按 `useState → useEffect → useLayoutEffect` 的顺序调用。在 [第 8 章](./8、实现%20useState.md) 的 Hook 单链表里有三个节点。在 [第 15 章](./15、实现%20useEffect.md) 的 Effect 环形链表里有几个？

![三个 Hook 中只有两个 Effect，lastEffect 指向 Layout，next 回到 Passive](../../md_images/weak-react/weak15-1-ring.svg)

答案是两个。`hook.memoizedState` 和环上的节点引用的是同一个 Effect 对象。执行 `create` 后写到 `effect.destroy` 的清理函数，下次 Render 就能从旧 Hook 上取出来。

沿着 `lastEffect.next` 走一圈，先遇到 P，再遇到 L。怎样才能让后登记的 L 先执行？回想一下第 15 章遍历环时的判断。

```ts
if ((effect.tag & tags) === tags) {
	callback(effect);
}
```

我们只需在不同阶段传入不同的 `tags`。以 Layout 阶段为例，请求的标记是 `Layout | HookHasEffect`，也就是 `0b0101`。

| 环上的节点 | `effect.tag` | 与 `0101` 按位与 | 是否执行本次 layout create |
| --- | --- | --- | --- |
| P，本次需要执行 | `0011` | `0001` | 否，只有 `HookHasEffect` 匹配 |
| L，依赖没变 | `0100` | `0100` | 否，缺少 `HookHasEffect` |
| L，首次挂载或依赖变了 | `0101` | `0101` | 是，两个标记都匹配 |

如果把判断改成 `(effect.tag & tags) !== 0`，上面三行都会通过。这个错误只写一个 Hook 时很容易漏掉。

### 给 Fiber 增加标记

`Effect.tag` 能从一个组件的环上选出回调。面对整棵树，我们还需要通过 `Fiber.flags` 和 `subtreeFlags` 找到需要访问的组件。两套标记分别存在不同对象上，不能混用。

[hookEffectTags.ts](../../weak-react/packages/react-reconciler/src/hookEffectTags.ts) 保留第 15 章已有的 `Layout = 0b0100`。修改 [fiberFlags.ts](../../weak-react/packages/react-reconciler/src/fiberFlags.ts)，把原来的 `MutationMask` 那一行替换为下面三行，保留原有的 `PassiveEffect` 和 `PassiveMask`。

```ts
export const LayoutEffect = 0b0100000;
export const LayoutMask = LayoutEffect;
export const MutationMask = Placement | Update | ChildDeletion | LayoutEffect;
```

这里有一个值得停下来想的问题。**既然已经有 Layout 阶段，为什么 MutationMask 还要包含 LayoutEffect？**

假设组件始终 `return null`，只有 `[count]` 在变化。此时没有 DOM 可更新，也没有 `PassiveEffect`。如果 Mutation 跳过这棵子树，新的布局回调会执行，旧的清理函数却没有机会执行。我们需要这个标记带我们找到同一个组件两次。

| 阶段 | 到达组件时的工作 | 是否清掉 `LayoutEffect` |
| --- | --- | --- |
| Mutation | 调用上次留下的 `destroy` | 保留，下一趟还要用 |
| Layout | 调用本次的 `create`，保存新的 `destroy` | 清掉 |

删除组件走的是父节点的 `ChildDeletion`，后面单独处理。第 5 章的 `bubbleProperties` 已经会把所有标记按位或到父节点，`completeWork.ts` 无需修改。

## 15-1-3 在 Render 阶段登记 useLayoutEffect

### 第一步，补齐对外的 API

修改 [packages/react/src/currentDispatcher.ts](../../weak-react/packages/react/src/currentDispatcher.ts)。第 15 章把回调类型写成了 `() => void | void`，这样看不出它可以返回清理函数。这次把两类 Hook 的签名一起写清楚。保留原文件的 `Dispatch`、`currentDispatcher` 和 `resolveDispatcher`。

```ts
export type EffectCallback = () => void | (() => void);
type EffectHook = (create: EffectCallback, deps?: any[]) => void;

export interface Dispatcher {
	useState: <S>(initialState: S | (() => S)) => [S, Dispatch<S>];
	useEffect: EffectHook;
	useLayoutEffect: EffectHook;
}
```

在 [packages/react/index.ts](../../weak-react/packages/react/index.ts) 的 `useEffect` 后增加导出。

```ts
export const useLayoutEffect: Dispatcher['useLayoutEffect'] = (create, deps) => {
	const dispatcher = resolveDispatcher();
	return dispatcher.useLayoutEffect(create, deps);
};
```

这时 TypeScript 会提醒两个 Dispatcher 缺少 `useLayoutEffect`。接下来把它们补上。

### 第二步，让两个 Hook 共用 mount 和 update

接下来的文件都在 `packages/react-reconciler/src/`。打开 [fiberHooks.ts](../../weak-react/packages/react-reconciler/src/fiberHooks.ts)，修改原有的三处导入，其他导入保留。

```ts
import { Dispatch, Dispatcher, EffectCallback } from 'react/src/currentDispatcher';
import { EffectTags, HookHasEffect, Layout, Passive } from './hookEffectTags';
import { Flags, LayoutEffect, PassiveEffect } from './fiberFlags';
```

删除文件内的 `type EffectCallback = () => void`，保留 `EffectDeps` 和 `FCUpdateQueue`。替换 `Effect` 接口，并同步修改 `pushEffect` 的形参类型。原先构建环形链表的函数体原样保留。

```ts
export interface Effect {
	tag: EffectTags;
	create: EffectCallback;
	destroy: (() => void) | void;
	deps: EffectDeps;
	next: Effect | null;
}
```

```ts
function pushEffect(
	tag: EffectTags,
	create: EffectCallback,
	destroy: Effect['destroy'],
	deps: EffectDeps
): Effect {
	// 保留第 15 章的函数体
}
```

接着替换两个 Dispatcher 对象。

```ts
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
```

对比两类 Hook 的挂载和更新逻辑，只有 Fiber 标记和 Effect 标记不同。把这两处提成参数，分别叫 `fiberFlag` 和 `hookTag`。删除原来的 `mountEffect` 和 `updateEffect`，换成下面四个入口函数。手写目录中两个旧函数之间还有 `pushEffect` 和 `createFCUpdateQueue`，记得保留。

```ts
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
```

### 第三步，首次挂载时打上两个标记

下文沿用手写版的变量名 `currentRenderingFiber`。参考版的同一个变量叫 `currentlyRenderingFiber`。

```ts
function mountEffectImpl(
	fiberFlag: Flags,
	hookTag: EffectTags,
	create: EffectCallback,
	deps?: any[]
) {
	const hook = mountWorkInProgressHook();
	(currentRenderingFiber as FiberNode).flags |= fiberFlag;
	hook.memoizedState = pushEffect(
		hookTag | HookHasEffect,
		create,
		undefined,
		deps ?? null
	);
}
```

首次挂载没有旧的清理函数，所以第三个参数传 `undefined`。`deps ?? null` 把省略依赖的情况记为 `null`，空数组 `[]` 会保留。注意 `flags |= fiberFlag`，如果直接赋值，同一组件前面登记的 `PassiveEffect` 就可能被覆盖。

### 第四步，更新时决定是否执行

`updateWorkInProgressHook()` 刚创建新 Hook 时，已经把 `currentHook.memoizedState` 复制给了它。利用这个细节，可以在覆盖新 Hook 之前拿到旧 Effect。

```ts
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
		(currentRenderingFiber as FiberNode).flags |= fiberFlag;
		tag |= HookHasEffect;
	}

	hook.memoizedState = pushEffect(tag, create, prevEffect.destroy, nextDeps);
}
```

依赖比较沿用第 15 章的 `Object.is`。顺手补上长度判断，避免只比较到较短数组的末尾。实际写组件时，依赖项的个数和顺序应保持固定。

```ts
function areHookInputsEqual(nextDeps: EffectDeps, prevDeps: EffectDeps): boolean {
	if (nextDeps === null || prevDeps === null) return false;
	if (nextDeps.length !== prevDeps.length) return false;
	for (let i = 0; i < nextDeps.length; i++) {
		if (!Object.is(nextDeps[i], prevDeps[i])) return false;
	}
	return true;
}
```

| 调用方式 | 首次挂载 | 组件再次渲染 | 组件卸载 |
| --- | --- | --- | --- |
| `useLayoutEffect(fn)` | create | 每次都先清理再创建 | 清理最后一次 |
| `useLayoutEffect(fn, [])` | create | 跳过 | 清理首次创建的那一次 |
| `useLayoutEffect(fn, [text])` | create | `text` 改变时先清理再创建 | 清理最近一次 |

表里的清理都以 `create` 返回了函数为前提。现在回到测宽例子。首次测量得到 `56` 后，`setWidth(56)` 又触发了一轮 Render。`text` 还是 A，这一轮要不要执行 `pushEffect`？

**要。** `renderWithHooks` 每轮都会清空新 Fiber 的 `updateQueue`，然后重新建环。假设依赖相同就直接返回，下次卸载时，从这一轮的环上已经找不到 A 的清理函数了。

```text
挂载 A       tag = Layout | HookHasEffect    create A 返回 destroy A
宽度写回     tag = Layout                    把 destroy A 带到新环
切换到 B     tag = Layout | HookHasEffect    先调用 destroy A，再保存 destroy B
宽度写回     tag = Layout                    把 destroy B 带到新环
卸载         按 Layout 查找                   调用 destroy B
```

写到这里，可以在 `pushEffect` 返回前打断点。首屏会看到 `tag` 先是 3，后是 5。此时我们只完成了登记，布局回调还没有执行。

## 15-1-4 在 Commit 阶段执行 useLayoutEffect

先想一个简单写法。遍历到组件 A，执行 A 的 destroy 和 create，接着再去处理组件 B。这样有什么问题？

假设 A 和 B 是兄弟组件，都会操作同一个浮层。A 刚给浮层设好位置，B 的旧清理函数又把样式清空了。即使两个组件各自都满足“先清理后创建”，放到整棵树上仍然有问题。还有一种情况，A 测量时，排在它后面的 B 还没把新文字插入 DOM。

```text
            Parent
            /    \
           A      B

逐个处理     destroy A → create A → destroy B → create B
                            ↑          ↑
                           新位置可能被旧清理覆盖

分两趟走     destroy A → destroy B  │  create A → create B
                 Mutation          │        Layout
                              切换 current
```

因此，**一次提交中所有需要执行的旧布局清理，都要先于任何新的布局创建**。下面按这个顺序接入。

### 第一步，抽出两趟都要用的遍历

打开 [commitWork.ts](../../weak-react/packages/react-reconciler/src/commitWork.ts)。在 `./fiberFlags` 的原有导入中增加 `Flags、LayoutEffect、LayoutMask`，在 `./hookEffectTags` 中增加 `Layout`。原来表示清理的函数名 `commitHookEffectListDestory` 拼错了，统一改为 `commitHookEffectListDestroy`，同时更新 `workLoop.ts` 的导入和调用。

现在删除文件顶部的全局变量 `let nextEffect ...` 和原来的 `commitMutationEffects`，保留 `commitMutationEffectsOnFiber`。把第 6 章的遍历拆成两个参数可变的部分。

- 向下走，`mask` 决定还需不需要进子树。
- 向上归，`visit` 决定在当前 Fiber 上做什么。

```ts
function traverseEffects(
	finishedWork: FiberNode,
	mask: Flags,
	visit: (fiber: FiberNode) => void
) {
	let nextEffect: FiberNode | null = finishedWork;
	while (nextEffect !== null) {
		const child: FiberNode | null = nextEffect.child;
		if ((nextEffect.subtreeFlags & mask) !== NoFlags && child !== null) {
			nextEffect = child;
			continue;
		}

		while (nextEffect !== null) {
			visit(nextEffect);
			if (nextEffect.sibling !== null) {
				nextEffect = nextEffect.sibling;
				break;
			}
			nextEffect = nextEffect.return;
		}
	}
}

export function commitMutationEffects(
	finishedWork: FiberNode,
	root: FiberRootNode
) {
	traverseEffects(finishedWork, MutationMask | PassiveMask, (fiber) => {
		commitMutationEffectsOnFiber(fiber, root);
	});
}
```

跟着上图走一次，假设 A、B 和 Parent 都有布局任务。先下到 A，处理完 A 再去兄弟 B，最后回到 Parent。两趟都按 `A → B → Parent` 访问。`subtreeFlags` 只告诉我们后代有没有工作，当前节点还要检查自己的 `flags`。

### 第二步，Mutation 清理旧布局

仍在 `commitWork.ts`，先增加一个辅助函数，从函数组件的更新队列取出环尾。组件可能只使用了 `useState`，因此要考虑队列为空的情况。

```ts
function getLastEffect(fiber: FiberNode) {
	const queue = fiber.updateQueue as FCUpdateQueue<any> | null;
	return queue?.lastEffect ?? null;
}
```

在 `commitMutationEffectsOnFiber` 的 `Update` 分支之后、`PassiveEffect` 分支之前，插入一个独立的 `if`。

```ts
if ((flags & LayoutEffect) !== NoFlags) {
	const lastEffect = getLastEffect(finishedWork);
	if (lastEffect !== null) {
		commitHookEffectListDestroy(Layout | HookHasEffect, lastEffect);
	}
	// 留着 LayoutEffect，下一趟还要靠它找到这个组件。
}
```

首次挂载时同样会经过这里，`destroy` 为 `undefined`，第 15 章的 `typeof destroy === 'function'` 会跳过它。更新时新环已经带着旧的 `destroy`，不需要再去 `alternate` 上找。`PassiveEffect` 分支仍然只收集回调，保留原代码。

### 第三步，删除子树时清理所有布局

删除的组件不在新树上，等到第二趟遍历时已经找不到它了。第 15 章在 `commitDeletion` 中遍历待删除子树，之后才调用 `removeChild`。就在遍历旧子树时同步清理。

把手写版 `commitDeletion` 内 `switch` 中原来共用的 `case Fragment:` 和 `case FunctionComponent:` 两个分支替换为下面的代码。Fragment 本身没有 Hook，遍历仍会继续访问它的孩子。参考版只需看 `FunctionComponent` 分支。

```ts
case Fragment:
	return;
case FunctionComponent: {
	const lastEffect = getLastEffect(unmountFiber);
	if (lastEffect !== null) {
		commitHookEffectListUnmount(Layout, lastEffect);
	}
	commitPassiveEffect(unmountFiber, root, 'unmount');
	return;
}
```

这里传入的是 `Layout`。如果仍然要求 `HookHasEffect`，刚刚因为宽度写回而跳过的那一个 Effect 就不会清理了。`commitPassiveEffect` 继续收集同一条环，之后的 `flushPassiveEffects` 只匹配 `Passive`，不会重复清理 Layout。

还有一个顺序差异。更新时遍历新树，在向上归的时候处理节点，先子后父。整棵子树被删除时，`commitNestUnmounts` 一进入节点就调用卸载回调，所以先父后子。可以用下面这张表检查断点。

| 对上图的操作 | 布局回调顺序，假设三个组件均参与 |
| --- | --- |
| 挂载 | create A → create B → create Parent |
| 更新 | destroy A → destroy B → destroy Parent → create A → create B → create Parent |
| 删除整个 Parent | destroy Parent → destroy A → destroy B |

### 第四步，Layout 执行新的回调

在 `commitWork.ts` 中新增并导出 `commitLayoutEffects`。第 15 章已经实现了 `effect.destroy = create()`，这里直接复用。

```ts
export function commitLayoutEffects(finishedWork: FiberNode) {
	traverseEffects(finishedWork, LayoutMask, (fiber) => {
		if ((fiber.flags & LayoutEffect) === NoFlags) return;
		const lastEffect = getLastEffect(fiber);
		if (lastEffect !== null) {
			commitHookEffectListCreate(Layout | HookHasEffect, lastEffect);
		}
		fiber.flags &= ~LayoutEffect;
	});
}
```

至此不需要再添加 `pendingLayoutEffects` 数组。布局回调在本次提交中就会执行，下一趟直接沿新树找到它即可。

### 第五步，把两趟遍历接回 commitRoot

打开 [workLoop.ts](../../weak-react/packages/react-reconciler/src/workLoop.ts)，从 `./fiberFlags` 增加导入 `LayoutMask`，从 `./commitWork` 增加导入 `commitLayoutEffects`。保留 `markRootFinished` 和上面调度 Passive 的逻辑。将 `commitRoot` 内从 `const commitMask` 开始的旧 `if ... else ...` 换成下面的代码。

```ts
const commitMask = MutationMask | PassiveMask;
if (((flags | subtreeFlags) & commitMask) !== NoFlags) {
	commitMutationEffects(finishedWork, root);
}

root.current = finishedWork;

if (((flags | subtreeFlags) & LayoutMask) !== NoFlags) {
	commitLayoutEffects(finishedWork);
}
```

无论这轮有没有副作用，都要切换 `root.current`。到 Layout 时，宿主节点已经修改完，新 Fiber 树也成为了 current。此时用 `setWidth` 触发下一轮工作，就能从刚提交的状态继续计算。

留意这里的两次判断。第一次用的 `MutationMask` 已包含 `LayoutEffect`，第二次只关心 `LayoutMask`。不要把 `commitLayoutEffects` 写进 `scheduleCallback` 或 `flushPassiveEffects` 中，否则就丢失了这次同步测量的时机。

## 15-1-5 在布局回调里 setState，会发生什么？

再看最开始的例子。假设点击前显示「测量 56 px」，切换文字后测得 `120`。如果只看屏幕，你可能以为 React 只提交了一次。给 `commitRoot` 打断点会发现，这次点击经过了两次提交。

```text
点击「切换文字」
  └─ flushSyncCallback
      ├─ 第一次 Render      text = B，width = 56
      │   ├─ Mutation       写入 B，清理 A 的布局，收集 Passive
      │   ├─ 切换 current
      │   └─ Layout         读得 120，setWidth(120) 追加同步任务
      │
      └─ 处理追加的任务
          ├─ 刷新上一轮 Passive   destroy A → create B
          ├─ 第二次 Render       text = B，width = 120
          ├─ Mutation            写入 120 px
          └─ 切换 current        [text] 没变，跳过布局回调
  ↓
浏览器有机会绘制「布局测量完成 120 px」
```

这里把两件事分开看。

1. `setWidth` 调用时，外层 `flushSyncCallback` 还在运行。我们把新任务追加到同步队列，等这轮 Layout 全部结束，再由外层循环继续执行。不要在 Layout 内直接递归调用 `renderRoot`。
2. 新任务开始时，手写版的 `performSyncWorkOnRoot` 会先调用 `flushPassiveEffects`，参考版把这一步放在 `renderRoot` 开头。所以这次 `useEffect` 也可能在绘制前执行。之后 Scheduler 原先安排的任务再来刷新，队列已空，不会重复调用。

**为什么第二次 Render 不会继续测量？** 两轮的 `text` 都是 B。依赖数组只有 `[text]`，`width` 变化没有给这个 Effect 加上 `HookHasEffect`。不要在本项目里去掉依赖数组再无条件调用 `setWidth`，简化版没有实现相同状态的提前退出和嵌套更新次数限制，可能陷入循环。

### 和第 14 章核对同步队列

手写版如果已经按 [第 14 章](./14、实现同步调度流程.md) 实现了动态长度的 `for` 循环，**这一小节只读，不需要改手写代码**。

参考版的旧 [syncTaskQueue.ts](../../weak-react/packages/react-reconciler/src/syncTaskQueue.ts) 有两个容易互相掩盖的问题。首次入队先设置 `[callback]`，随后又 `push(callback)`，同一个任务被加入两次。刷新时 `forEach` 又只遍历开始时的长度。测量时多出来的第二个根回调可能碰巧消费一次更新，让我们误以为追加任务能正常执行。

参考版做了两处修改。首次入队和后续追加互斥，刷新时每轮重新读取长度。保留原来的防重入判断和 `finally` 收尾。

```ts
// scheduleSyncCallback 内
if (syncQueue === null) {
	syncQueue = [callback];
} else {
	syncQueue.push(callback);
}

// flushSyncCallback 的 try 内
for (let i = 0; i < syncQueue.length; i++) {
	syncQueue[i]();
}
```

为了排除“碰巧多一个回调”的情况，最后一条测试让 Layout 连续触发 `0 → 1 → 2`，并在下一个微任务检查 DOM 已经是 `2`。

## 15-1-6 在手写目录中验证

### 先观察回调，再观察宽度

打开手写目录的 `src/main.jsx`，保留顶部的 JSX 注释、React、createRoot 导入和 `root` 的创建。可以先把末尾的 `root.render(<EffectDemo />)` 临时换成下面的例子。我们只切换文字，不写回宽度，这样可以分开观察同步提交和 Scheduler 任务。

```jsx
function Probe() {
	const [text, setText] = React.useState('A');

	React.useEffect(() => {
		console.log('passive create', text);
		return () => console.log('passive destroy', text);
	}, [text]);

	React.useLayoutEffect(() => {
		const button = container.querySelector('button');
		console.log('layout create', text, button.textContent);
		return () => console.log('layout destroy', text, button.isConnected);
	}, [text]);

	return <button onClick={() => setText(text === 'A' ? 'B' : 'A')}>{text}</button>;
}

root.render(<Probe />);
```

在 `react-debugger-handwriting` 运行 `pnpm dev`，等待挂载日志打印完再点击一次。忽略框架本身的调试日志，应当看到下面的顺序。

```text
layout create A A
passive create A

layout destroy A true
layout create B B
passive destroy A
passive create B
```

第一行的两个 A 分别来自闭包和真实 DOM。更新时旧清理函数仍然打印 A，新回调读到的两个值都应为 B。

接下来可以把 [LayoutEffectDemo.tsx](../../weak-react/demos/test-1/demo/LayoutEffectDemo.tsx) 复制到手写版 `src/`，在 `main.jsx` 顶部导入 `import { LayoutEffectDemo } from './LayoutEffectDemo'`，将最后的渲染改为 `root.render(<main><LayoutEffectDemo /></main>)`。保留 `main`，例子用 `main mark` 选中标签。没有复制样式时数值会不同。

注意示例里的 `<div>{visible ? <Label text={text} /> : '标签已卸载'}</div>`。外层 div 让 Label 走单节点复用路径。如果手写版的多节点 Diff 还只复用宿主元素，把 Label 直接放进兄弟数组会让它反复挂载，每次挂载又会触发测量更新。

点击「切换文字」后再点「卸载标签」。控制台应先出现 `layout destroy 布局测量完成 true`，然后是 `passive destroy 布局测量完成`。这里的 `true` 表示清理时标签仍连在文档中。再点「挂载标签」，两个 create 应重新执行。

### 用同一组测试自查

[useLayoutEffect-test.js](../../weak-react/packages/react-reconciler/src/__tests__/useLayoutEffect-test.js) 只使用 React、ReactDOM 和模拟的 Scheduler。`await Promise.resolve()` 让已经排队的同步微任务先执行，`flushPassive()` 再推进 Scheduler。这个测试能验证先后次序，真实像素宽度要在浏览器中验证。

参考版 Jest 读取 `dist`，改完源码先重新构建。在仓库根目录新开终端执行。

```sh
cd weak-react
pnpm build-dev
pnpm test --runInBand --silent
```

手写版 Jest 直接指向自己的 `packages`。在仓库根目录新开 PowerShell，只复制测试文件即可。尚未实现时第一条用例会报 `React.useLayoutEffect is not a function`，完成后四条都应通过。

```powershell
Set-Location react-debugger-handwriting
Copy-Item ../weak-react/packages/react-reconciler/src/__tests__/useLayoutEffect-test.js packages/react-dom/__tests__/
pnpm typecheck
pnpm test --runInBand --silent useLayoutEffect-test
```

| 如果观察到 | 优先检查 |
| --- | --- |
| 能读到新文字，但 layout 和 passive 一起延后 | `commitLayoutEffects` 是否直接跟在切换 current 之后 |
| 返回 `null` 的组件更新时，只有 create 没有 destroy | `MutationMask` 和向下遍历的掩码是否包含 `LayoutEffect` |
| 其他 Hook 变化时，`[]` 的布局回调也执行 | 环上匹配是否要求 `(effect.tag & tags) === tags` |
| 切换时正常，卸载时漏掉清理 | 依赖相同是否仍保留 `prevEffect.destroy`，卸载是否只按 `Layout` 匹配 |
| 子组件刚创建，兄弟组件才开始清理 | 是否在第一次遍历就执行了 create |
| 读到新宽度，页面仍是旧值 | 同步队列是否能消费执行中追加的任务 |

## 15-1-7 回到 React 源码

仓库中 [ReactVersion.js](../../react-debugger/src/react/packages/shared/ReactVersion.js) 的值是 `18.1.0`。[enableNewReconciler](../../react-debugger/src/react/packages/shared/ReactFeatureFlags.js#L84) 为 `false`，因此从 [ReactFiberReconciler.js](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberReconciler.js#L93) 跟到 `.old.js` 分支。建议沿着一次点击按顺序读下面几处。

| 断点 | 观察什么 |
| --- | --- |
| [ReactHooks.js · useLayoutEffect](../../react-debugger/src/react/packages/react/src/ReactHooks.js#L117) | 公共 API 怎样转发到当前 Dispatcher |
| [ReactFiberHooks.old.js · mountLayoutEffect](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberHooks.old.js#L1753) | 比较相邻的 `updateLayoutEffect`，再进入 [mountEffectImpl 和 updateEffectImpl](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberHooks.old.js#L1668)，找出两层标记 |
| [ReactFiberWorkLoop.old.js · commitRootImpl](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberWorkLoop.old.js#L2152) | 从 `commitMutationEffects` 单步到切换 `root.current`，再进入 `commitLayoutEffects` |
| [ReactFiberCommitWork.old.js · 旧布局清理](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L2116) | 源码注释解释了为何要避免兄弟组件互相干扰。对照[新布局创建](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L736)和[删除分支](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L1818)的标记判断 |

源码中函数组件的布局工作复用了 `UpdateEffect` 等 Fiber 标记。我们把 `Update` 留给宿主更新，给函数组件单独分配 `LayoutEffect`，这样不会误进 `commitUpdate`。本章只跟普通函数组件的同步路径，省略了 StrictMode 开发期额外执行、隐藏子树和多优先级调度等分支。

最后，合上代码试着回答一个问题。**如果组件挂载后只因为测量结果更新过一次，随后就被删除，它最后一轮的 Effect 连 `HookHasEffect` 都没有，为什么还能清理？** 把“新环保存了什么”和“删除时按哪几位查找”连起来，这一章的主线就走通了。
