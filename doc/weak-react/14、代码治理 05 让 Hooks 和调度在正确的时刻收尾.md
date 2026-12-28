# 代码治理 05｜让 Hooks 和调度在正确的时刻收尾

[第 8 章](8、实现%20useState.md)用几个模块变量，让没有显式参数的 `useState` 知道当前服务哪个组件。[第 14 章](14、实现同步调度流程.md)又加了一条当前 lane。便利的代价是每次离开组件时都要归还这些变量。先把“当前”分成三种长度不同的时间。

| 时间范围 | 对应数据 | 由谁结束 |
| --- | --- | --- |
| 一次组件函数执行 | 当前 Fiber、两个 Hook 游标、Dispatcher、render lane | `renderWithHooks` 正常返回或抛错 |
| 从挂载到卸载 | Hook 队列、稳定的 dispatch、它捕获的 Fiber | Commit 断开被删子树通向根的路径 |
| 从有待处理工作到刷新完成 | 根上的 `callbackPriority`、全局同步任务队列 | 根回调与 `flushSyncCallback` 分别处理 |

以下实验使用[公共开头](14、代码治理%2000%20导读与实验台.md)。先跳过异常，看看一个完全成功的更新会留下什么。

## 1. 渲染结束后，谁还在处理 useState 调用

```js
test('H2 更新结束后从统一入口拒绝组件外调用', () => {
  const { show } = scene()
  function Demo() {
    const [n] = React.useState(1)
    return h('p', null, n)
  }
  show(h(Demo))
  show(h(Demo))
  expect(() => React.useState(0)).toThrow('Hook 只能在函数组件执行')
})
```

组件外调用 Hook 本来就不允许。H2 希望违反约定时，由 [resolveDispatcher](../../react-debugger-handwriting/packages/react/src/currentDispatcher.ts) 给出明确提示。改前实际抛出读取 `null.alternate` 的 TypeError。只写 `toThrow()` 会把这两种结果都算通过。

调试时在第二次 `show` 返回后看两处。`currentRenderingFiber` 已清空，`currentDispatcher.current` 仍指向 `HooksDispatcherOnUpdate`。于是非法调用穿过了公共入口，一直走到 `updateWorkInProgressHook`。这里的 `as FiberNode` 不能把运行时的 null 变成 Fiber。

## 2. A 的错误为什么出现在 B 的第二次渲染

```js
test('H1 A 抛错，B 的第一个 Hook 仍属于 B', () => {
  const a = scene(), b = scene()
  function Bad() {
    React.useState(9)
    throw new Error('A failed')
  }
  let inc
  function Good() {
    const [n, set] = React.useState(0)
    inc = () => set(x => x + 1)
    return h('p', null, n)
  }
  a.root.render(h(Bad))
  b.root.render(h(Good))
  expect(flush).toThrow('A failed')
  flush()
  expect(b.box.textContent).toBe('0')
  inc()
  flush()
  expect(b.box.textContent).toBe('1')
})
```

B 的两次执行都只有一个 Hook。改前第一次能显示 0，第二次却抛出“Hooks 比上次执行多”。先别去 Good 里找条件调用，把断点放在 [mountWorkInProgressHook](../../react-debugger-handwriting/packages/react-reconciler/src/fiberHooks.ts) 的 `workInProgressHook === null`。

```text
A 调用 useState(9)       A.memoizedState ─► Hook A
                                           ▲
                        workInProgressHook ┘
A 抛错                  函数末尾的清理没有执行

B 调用 useState(0)       A.memoizedState ─► Hook A ─► Hook B
                        B.memoizedState ─► null         ▲
                        workInProgressHook ─────────────┘

B 更新                  读取 B.alternate.memoizedState，发现没有第一个 Hook
```

挂载逻辑靠“游标为空”识别该组件的第一个 Hook。第一次 B 仍能拿到局部变量里的 0，链表却接到了 A 后面。这就是为什么只检查 B 首屏会漏掉问题。

### 只在拥有上下文的地方收尾

用下面的版本替换 [fiberHooks.ts](../../react-debugger-handwriting/packages/react-reconciler/src/fiberHooks.ts) 的 `renderWithHooks`。保留文件原有的变量名和两张 Dispatcher 表。与第 14 章 14-4 对照，尤其留意保存旧值的时机。

```ts
export function renderWithHooks(workInProgress: FiberNode, renderLane: Lane) {
  const previous = currentDispatcher.current
  currentRenderingFiber = workInProgress
  currentRenderLane = renderLane
  workInProgress.memoizedState = null
  currentDispatcher.current = workInProgress.alternate === null
    ? HooksDispatcherOnMount
    : HooksDispatcherOnUpdate

  try {
    const Component = workInProgress.type
    return Component(workInProgress.pendingProps)
  } finally {
    currentDispatcher.current = previous
    currentRenderingFiber = null
    workInProgressHook = null
    currentHook = null
    currentRenderLane = NoLane
  }
}
```

`finally` 在函数返回结果前也会执行，因此 H1 和 H2 可以一起修复。不要在这里清空已经建立的 `workInProgress.memoizedState`，那是下一轮还要用的链表。当前课程假设组件执行期间不会嵌套进入另一轮 Render。

同样检查 [workLoop.ts](../../react-debugger-handwriting/packages/react-reconciler/src/workLoop.ts) 的 `renderRoot`。它已有 `finally` 重置 `workInProgressRenderLane`，可在里面一起执行 `workInProgress = null` 释放失败时停留的游标。成功时循环本来就会走到 null。保留错误向外抛出，不能把未完成的树交给 Commit。

[上游正常出口](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberHooks.old.js#L479)切到 `ContextOnlyDispatcher`，[异常路径](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberWorkLoop.old.js#L1499)调用 [resetHooksAfterThrow](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberHooks.old.js#L591)。[weak-react 的 renderWithHooks](../../weak-react/packages/react-reconciler/src/fiberHooks.ts#L51) 也有普通返回路径上的清理，不能覆盖中途抛错。这里借用上游“所有出口都要收尾”的约束，用一个 `finally` 就能表达。

> H1 保证别的根还能更新。失败根消费过的 `shared.pending` 已经可能被清空，当前实现没有事务回滚或自动重试。不要把 H1 通过理解成完成了错误恢复。

## 3. 为什么卸载测试要跑零次和一次更新

设想一个异步回调保留了旧组件的 setter。它完成时页面已换成另一个组件。我们不需要真的请求网络，只要先保存 setter，再替换组件，最后调用它。

```js
test.each([0, 1])('H3 更新 %i 次后卸载，旧 setter 应失效', times => {
  const { show, box } = scene()
  let set, renders = 0
  function Old() {
    const [n, update] = React.useState(0)
    set = update
    return h('i', null, n)
  }
  function Next() {
    renders++
    return h('b', null, 'B')
  }
  show(h(Old))
  if (times) { set(1); flush() }
  show(h(Next))
  expect(() => { set(2); flush() }).not.toThrow()
  expect(box.textContent).toBe('B')
  expect(renders).toBe(1)
})
```

看 [mountState](../../react-debugger-handwriting/packages/react-reconciler/src/fiberHooks.ts)。dispatch 闭包捕获挂载时的 fiber，之后一直复用同一函数。[createWorkInProgress](../../react-debugger-handwriting/packages/react-reconciler/src/fiber.ts) 让两棵树交替成为 current。以下用 A 表示挂载时捕获的那个对象，用 B 表示它的 alternate。

```text
路径一   挂载 A → 删除 A     setter 指向 A   A.return 被切断
                                  └─ 找不到 HostRoot，改前继续读取 null.pendingLanes

路径二   挂载 A → 更新为 B → 删除 B
                   A ⇄ B
                   │   ╳ return
                   └─────► 旧 HostRoot ─► 同一 FiberRootNode
             setter 仍指向 A，改前新页面 Next 又执行了一次
```

两条路径下 DOM 最终都可能只显示 B。第二条只有 `renders` 能告诉我们发生了多余的更新。这里需要两个模块合作。

**第一步，在 Commit 断开两侧。** 在 [commitDeletion](../../react-debugger-handwriting/packages/react-reconciler/src/commitWork.ts) 完成遍历和 DOM 删除之后，扩充原来末尾的断链逻辑。提前断开会影响 `getHostParent`。

```ts
const alternate = childToDelete.alternate
if (alternate !== null) alternate.return = null
childToDelete.return = null
childToDelete.child = null // 保留第 13 章现有清理
```

**第二步，允许查根失败。** 在 [workLoop.ts](../../react-debugger-handwriting/packages/react-reconciler/src/workLoop.ts) 给 `markUpdateFromFiberToRoot` 标注返回类型 `FiberRootNode | null`，保留原查找过程。`stateNode` 是 `any`，明确函数出口才能让调用端看到 null 的可能性。按第 14 章 14-3 补上判断。

```ts
export function scheduleUpdateOnFiber(fiber: FiberNode, lane: Lane) {
  const root = markUpdateFromFiberToRoot(fiber)
  if (root === null) return
  markRootUpdated(root, lane)
  ensureRootIsScheduled(root)
}
```

只加空判断，路径二依然能找到根。只断两侧，两条路径都可能报错。上游 [detachFiberMutation](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L1313) 同时断开两侧的 return，[向上查根](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberConcurrentUpdates.old.js#L142)允许返回 null，[调用端](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberHooks.old.js#L2309)确认有根再调度。上游为后续副作用保留了部分指针，别把这里清理 child 的时机直接搬到后续章节。

这两步的保证是旧 setter 不抛错、不再驱动活跃根。手写版仍先 `enqueueUpdate` 再尝试调度。外部一直持有旧 setter 并反复调用时，旧队列仍可累积记录。若将来需要约束这件事，再考虑把有效性检查移到入队前，并避免同一路径重复爬树。

## 4. 留住手写版已经做好的隔离

```js
test('H4 两个根共享刷新，互不吞掉更新', async () => {
  const a = scene(), b = scene()
  const calls = []
  function Label({ name }) {
    calls.push(name)
    return h('p', null, name)
  }
  a.root.render(h(Label, { name: 'A1' }))
  b.root.render(h(Label, { name: 'B' }))
  a.root.render(h(Label, { name: 'A2' }))
  expect(calls).toEqual([])
  await Promise.resolve()
  expect(calls).toEqual(['A2', 'B'])
  expect([a.box.textContent, b.box.textContent]).toEqual(['A2', 'B'])
})
```

H4 原本就通过。分别在 `scheduleSyncCallback`、`scheduleMicroTask` 和 `performSyncWorkOnRoot` 入口记次数。

| 时刻 | A 根待处理元素 | B 根待处理元素 | 全局回调队列 |
| --- | --- | --- | --- |
| A1 入队 | A1 | 空 | `[A]`，首次预约微任务 |
| B 入队 | A1 | B | `[A, B]` |
| A2 入队 | A1、A2 | B | `[A, B]`，复用 A 的回调 |
| 刷新后 | 已提交 A2 | 已提交 B | 空 |

这里的 `calls` 只能证明组件执行顺序。要证明有两个根回调、一次微任务，仍需上面的断点。H1 中第一次 `flush` 失败后，第二次主动刷新能处理 B，依赖 [syncTaskQueue.ts](../../react-debugger-handwriting/packages/react-reconciler/src/syncTaskQueue.ts) 保留 `queue.slice(i + 1)`，并在 `finally` 解除防重入。H1 主动排空余项，没有单独证明自动重新预约的时机。

上游 [flushSyncCallbacks](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberSyncTaskQueue.old.js#L51) 也保留未执行的后缀。[weak-react 的队列](../../weak-react/packages/react-reconciler/src/syncTaskQueue.ts) 首次建立 `[callback]` 后还会无条件 push 同一个回调，不能用它覆盖手写版的 `else`。

**最后自测**　全局队列可以共享，为什么“这个根已经预约”不能也用一个全局布尔量？当 A 已预约、B 第一次入队时，这个布尔量无法表达两个根的不同状态。用 `root.callbackPriority` 记录每个根的决定，用全局队列共享唤醒机会，两种状态各有用途。

---

[治理导读](14、代码治理%2000%20导读与实验台.md)　[上一篇](14、代码治理%2004%20一次点击为什么触发两次.md)　[下一篇 · 用真实任务页验收与复盘](14、代码治理%2006%20用真实任务页验收与复盘.md)

