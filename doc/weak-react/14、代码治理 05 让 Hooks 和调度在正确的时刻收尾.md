# 代码治理 05　组件执行完了，哪些数据要清理？

点击「标记完成」时，`TaskRow` 已经执行完很久了，为什么还可以调用 `setCompleted`？如果把这一行删掉，之前保存的 `setCompleted` 还能用吗？

回答这两个问题，先分清两个时机。

```text
执行 TaskRow()            点击「标记完成」           删除这一行
├─────────────┤                 ↓                       ↓
  Hook 游标只在本次执行中使用
├──────────────────────────────────────────────────────┤
  setter 在组件挂载期间可以反复调用
```

所以要分两步处理。函数执行完，清理这一次渲染用的临时变量。组件卸载时，再断开旧 Fiber 通向根节点的路径。

## 05-1　函数返回以后，谁还在处理 useState？

回到 [第 8 章](./8、实现%20useState.md) 的 [fiberHooks.ts](../../react-debugger-handwriting/packages/react-reconciler/src/fiberHooks.ts)。每次进入 `renderWithHooks`，我们都会给下面几个变量赋值。

| 变量 | 在本次执行中的作用 |
| --- | --- |
| `currentRenderingFiber` | 当前正在执行哪个组件 |
| `workInProgressHook` | 新链表已经建到了哪里 |
| `currentHook` | 旧链表读到了哪里 |
| `currentDispatcher.current` | 走挂载还是更新的 Hook 实现 |
| `currentRenderLane` | 本轮消费哪种优先级的更新 |

原代码在 `Component(nextProps)` 后面重置了四个变量，漏掉了 Dispatcher。这样组件执行完后，在外面误调用 `useState` 仍可能进入 `updateState`，直到读取 `null.alternate` 才报错。

还有一个问题，如果组件中途抛错，写在函数末尾的清理代码会被直接跳过。

```text
组件 A 执行 useState(9)    A.memoizedState → Hook A
                                               ↑
                                      workInProgressHook
组件 A 抛错                游标停在 Hook A

组件 B 执行 useState(0)    A.memoizedState → Hook A → Hook B
                           B.memoizedState → null
```

`mountWorkInProgressHook` 靠游标是否为空判断是不是第一个 Hook。B 首次执行时仍能拿到局部变量 0，但下次更新时，从 B 自己的链表上找不到第一个 Hook 了。

### 修改 renderWithHooks

第一处，进入函数时先保存原来的 Dispatcher。文件里已经有 `currentDispatcher`，不用重新导入。

```diff
 export function renderWithHooks(workInProgress: FiberNode, renderLane: Lane) {
+  const previousDispatcher = currentDispatcher.current;
   currentRenderingFiber = workInProgress;
```

中间选择 `HooksDispatcherOnMount` 或 `HooksDispatcherOnUpdate` 的代码原样保留。已经写到第 15 章时，开头的 `workInProgress.updateQueue = null` 也要保留，它负责给本轮 Effect 重新建环。

第二处，找到 `const nextProps`，把它下面直到 `return child` 的代码替换掉。

```diff
   const Component = workInProgress.type;
   const nextProps = workInProgress.pendingProps;
-  const child = Component(nextProps);
-
-  currentRenderingFiber = null;
-  workInProgressHook = null;
-  currentHook = null;
-  currentRenderLane = NoLane;
-
-  return child;
+  try {
+    return Component(nextProps);
+  } finally {
+    currentDispatcher.current = previousDispatcher;
+    currentRenderingFiber = null;
+    workInProgressHook = null;
+    currentHook = null;
+    currentRenderLane = NoLane;
+  }
```

`try` 中直接 `return` 也会先执行 `finally`。组件抛错时同样会经过这里，然后错误继续向外传递。要清空的是游标，刚建好的 `workInProgress.memoizedState` 要留给下次更新。

### 再看 renderRoot

在 [workLoop.ts](../../react-debugger-handwriting/packages/react-reconciler/src/workLoop.ts) 中，`renderRoot` 已经有一个 `finally`。顺手清空遍历 Fiber 树的游标，原来的 `throw e` 保留。

```diff
   } finally {
+    workInProgress = null;
     workInProgressRenderLane = NoLane;
   }
```

这样一次失败的 Render 不会把未完成的树交给 `commitRoot`。手写版 [syncTaskQueue.ts](../../react-debugger-handwriting/packages/react-reconciler/src/syncTaskQueue.ts) 已经用 `queue.slice(i + 1)` 留下了尚未执行的任务，另一个根仍能继续工作。这里没有实现失败组件的自动重试。

## 05-2　组件删除后，为什么旧 setter 还能找到根？

假设任务行里发起了一次请求。请求返回前，我们先删除了这行。即使组件已经从页面消失，请求的回调仍有可能保存着挂载时的 setter。

看 `mountState` 中的这两行，它们把挂载时的 Fiber 保存到了闭包里。

```ts
const dispatch: Dispatch<State> = (action) =>
	dispatchSetState(fiber, queue, action);
```

为了看清双缓存的影响，分别想一下直接删除和更新一次再删除。

```text
挂载后直接删除
setter → A ──×                  A.return 已断开，查不到根

更新一次再删除
setter → A ─────────► 旧 HostRoot ──► 同一个 FiberRootNode
         ↕ alternate
         B ──×                  本次删除的是 B
```

第一种情况找不到根，继续读 `root.pendingLanes` 就会报错。第二种情况更隐蔽，A 还能找到根，调用旧 setter 会让已经换好的页面多渲染一遍。

### 第一步，删除时断开两侧的 return

在 [commitWork.ts](../../react-debugger-handwriting/packages/react-reconciler/src/commitWork.ts) 中找到 `commitDeletion` 的末尾。要等卸载回调和 DOM 删除完成后再断开，因为前面还要沿着 `return` 查找宿主父节点。

```diff
+  const alternate = childToDelete.alternate;
+  if (alternate !== null) {
+    alternate.return = null;
+  }
   childToDelete.return = null;
   childToDelete.child = null;
```

这样不管 setter 捕获的是哪一侧，沿着被删子树向上走都无法再到达 HostRoot。

### 第二步，找不到根就停止调度

回到 `workLoop.ts`，为 `markUpdateFromFiberToRoot` 标明可能返回空值。`FiberRootNode` 已经导入，下面向上查找的循环也已经写好了。

```diff
-function markUpdateFromFiberToRoot(fiber: FiberNode) {
+function markUpdateFromFiberToRoot(fiber: FiberNode): FiberRootNode | null {
```

在调用它的 `scheduleUpdateOnFiber` 中补上判断。

```diff
   const root = markUpdateFromFiberToRoot(fiber);
+  if (root === null) return;
   markRootUpdated(root, lane);
```

只断开两侧，调度时仍可能访问空对象。只判断 `null`，旧的 alternate 又可能找到根。这两处要配合起来。

### 用任务行观察一次

在浏览器开发者工具里，给 [TaskListDemo.tsx](../../react-debugger-handwriting/src/TaskListDemo.tsx) 的 `TaskRow` 打断点。停在第一行任务的 `useState` 执行之后，在控制台输入 `window.oldSet = setCompleted`，然后放行并取消断点。

1. 先点击该行「标记完成」，让两棵 Fiber 树切换一次。
2. 再删除这行。等页面稳定后，在 `scheduleUpdateOnFiber` 新增的判断处打断点。
3. 在控制台执行 `window.oldSet(false)`。此时 `root` 应该是 `null`，不会再调度。观察完执行 `delete window.oldSet`。

这里阻止的是旧 setter 驱动当前页面更新。手写版仍然先入队再查根，异步请求和定时器本身也不会自动取消。第 15 章的 `useEffect` 清理函数正好可以处理这些工作。

对照阅读　[参考版 fiberHooks.ts](../../weak-react/packages/react-reconciler/src/fiberHooks.ts) · [React 的 detachFiberMutation](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L1313)

---

[导读](./14、代码治理%2000%20导读与实验台.md)　[上一篇 · 根节点的点击事件](./14、代码治理%2004%20一次点击为什么触发两次.md)　[下一篇 · 回到任务清单](./14、代码治理%2006%20用真实任务页验收与复盘.md)

