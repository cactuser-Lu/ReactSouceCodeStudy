# 代码治理 03｜跨过 Fragment 寻找插入位置

配合[第 5 章 Render](5、实现%20Render%20阶段.md)、[第 6 章 Commit](6、实现%20Commit%20阶段.md)、[第 12 章补充笔记](12、补充笔记：多节点%20Diff%20与%20getHostSibling.md)和[第 13 章分组删除](13、实现%20Fragment.md)阅读。实验使用[公共开头](14、代码治理%2000%20导读与实验台.md)和 [commitWork.ts](../../react-debugger-handwriting/packages/react-reconciler/src/commitWork.ts)。文件中函数拼作 `getHostSibiling`，按这个拼写搜索。

前一篇讲“这还是不是原来的行”。现在假设身份和 `Placement` 都已正确。把 B 插进 A 和 R 之间，只需要回答两个问题。

- **parent** 是谁？从 B 的 `return` 向上找到最近的 HostComponent 或 HostRoot，得到宿主父容器。
- **before** 是谁？按新树顺序找到后面第一个可作为参照的稳定宿主节点。没有这样的节点，才追加到末尾。

`parent.insertBefore(B, R)` 有一个前提，R 必须是 parent 的直接子节点。Fragment 和函数组件都没有自己的 DOM，Fiber 上的兄弟不一定就是 DOM 上的兄弟。下面两棵树只相差一层，却要求向上搜索作出相反的选择。

## 1. 走少了一步，得到 ARB

```js
test('C1 组内末尾新增，锚点在组外', () => {
  const { box, show } = scene()
  const item = s => h('li', { key: s }, s)
  const draw = names => show(h('ul', null, [
    h(React.Fragment, { key: 'g' }, names.map(item)), item('R')
  ]))
  draw(['A'])
  const r = box.querySelector('ul').lastChild
  draw(['A', 'B'])
  expect(box.textContent).toBe('ABR')
  expect(box.querySelector('ul').lastChild).toBe(r)
})
```

```text
更新完成的 Fiber                    当前已有 DOM        目标 DOM
ul                                  ul                  ul
├─ Fragment g                       ├─ A                ├─ A
│  ├─ li A                          └─ R                ├─ B
│  └─ li B   ← Placement                                └─ R
└─ li R      ← 稳定
```

先自己用手挡住最后一列，模拟 `getHostSibiling(B)`。B 没有直接兄弟。它的父亲 g 没有 DOM，仍然可以继续找 g 的兄弟。此时找到的 R 正好和 B 同属 ul。

| 游标 | 正在考虑跨过的父节点 | 当前代码 | 目标动作 |
| --- | --- | --- | --- |
| B | Fragment g | 看到 B 是 HostComponent 就返回 null | 上升到 g |
| g | 已有兄弟 R | 上一步已退出 | 右移到 R，确认它无 Placement，返回其 DOM |

改前为 `ARB`，因为 `appendChild` 本身完全合法。只有断言顺序才看得出来。把 B 换成文本，当前代码中的 `HostText` 判断同样会过早停止。

## 2. 多走了一步，得到 NotFoundError

```js
test('C2 新组只能追加到自己的 ul', () => {
  const { box, show } = scene()
  const draw = visible => show(h('div', null, [
    h('ul', { key: 'list' }, visible
      ? [h(React.Fragment, { key: 'g' }, h('li', null, 'B'))]
      : []),
    h('p', { key: 'tail' }, 'R')
  ]))
  draw(false)
  draw(true)
  expect(box.innerHTML).toBe('<div><ul><li>B</li></ul><p>R</p></div>')
})
```

```text
更新完成的 Fiber                       提交前 DOM
div                                    div
├─ ul                                  ├─ ul（空）
│  └─ Fragment g ← Placement            └─ p R
│     └─ li B
└─ p R
```

这次标记落在新建的分组 g 上。g 下面首次挂载的 B 由分组整体插入。g 没有兄弟，父节点已经是 ul。原逻辑看到 g 不是宿主节点，继续向上，找到了 ul 的兄弟 p。把这次调用翻译成 DOM 操作，错误就清楚了。

```text
ul.insertBefore(liB, pR)
                     └─ pR.parentNode === div，浏览器无法在 ul 下找到它
```

这里的正确答案是 `before = null`。一旦越过 ul，所有找到的候选都已经离开本次插入的容器。即使新位置恰好在末尾，也不该用捕获异常后追加的方式修复，C1 根本不会抛异常。

## 3. 同一行为什么能同时修复两处

把问题从“我是什么节点”换成“跨过父节点后，我还在同一个宿主容器里吗”。只改 `getHostSibiling` 外层寻找兄弟的循环，保留后面向下找稳定节点的代码。

```ts
while (node.sibling === null) {
  const parent = node.return
  if (parent === null || parent.tag === HostComponent || parent.tag === HostRoot) {
    return null
  }
  node = parent
}
```

上游 [isHostParent 与 getHostSibling](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L1444)、[第 12 章 12-4](12、实现%20Diff%20算法.md)和 [weak-react](../../weak-react/packages/react-reconciler/src/commitWork.ts#L136) 都检查父级。上游还支持 Portal，当前没有对应的工作种类。HostText 可以当参照节点，却不能成为普通 DOM 子树的父容器。

```mermaid
flowchart TD
  Q{"当前节点有右兄弟吗"} -->|无| P{"上方是宿主父级或树顶吗"}
  P -->|是| N["返回 null，追加"]
  P -->|否| U["上升一层"] --> Q
  Q -->|有| S["移到右兄弟"]
  S --> F{"带 Placement 吗"}
  F -->|是| Q
  F -->|否| H{"宿主元素或文本吗"}
  H -->|是| R["返回 stateNode"]
  H -->|否| C{"有孩子吗"}
  C -->|无| Q
  C -->|有| D["进入第一个孩子"] --> F
```

为什么跳过带 `Placement` 的整组？一个待移动分组内的 li 即便没有自己的标记，也可能还停留在旧位置。作为锚点，它不能代表最终顺序。向下搜索时遇见真正的宿主元素就停住，不能再钻进它的内部。

**复查另一个方向。** `appendPlacementNodeIntoContainer` 接到分组时，把同一个 `before` 继续传给各个顶层宿主孩子。先在 R 前插 A，再在 R 前插 B，得到 `ABR`。手写版已经传递这个参数，保留即可。对照上游 [insertOrAppendPlacementNode](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L1570)。

## 4. 删除也依赖同一个宿主边界

```js
test('C3 删除整组，保留两边', () => {
  const { box, show } = scene()
  const li = s => h('li', { key: s }, h('b', null, s))
  const group = h(React.Fragment, { key: 'g' }, li('A'), li('B'))
  const draw = on => show(h('ul', null, [li('L'), on && group, li('R')]))
  draw(true)
  const [l, a, b, r] = box.firstChild.children
  draw(false)
  expect(Array.from(box.firstChild.children)).toEqual([l, r])
  expect(a.parentNode).toBeNull()
  expect(b.parentNode).toBeNull()
  expect(a.firstChild.textContent).toBe('A')
  draw(true)
  expect(box.textContent).toBe('LABR')
  expect(box.firstChild.lastChild).toBe(r)
})
```

C3 在改前就能通过。观察被移出的 A，其 `parentNode` 为空，内部的 b 还在。DOM 子树整体离开了 ul。删除阶段遍历 Fiber 可以经过每个后代，实际针对 ul 的 `removeChild` 只应执行两次。

| 被遍历的 Fiber | 最近宿主父级 | 本次对 ul 的操作 |
| --- | --- | --- |
| Fragment g | ul | 没有自身 DOM，继续向下 |
| li A、li B | ul | 分别移除 |
| 两个 b | 各自的 li | 随 li 离开 |
| L、R | ul | 位于待删子树之外，不进入遍历 |

[第 13 章 13-3](13、实现%20Fragment.md)同时介绍了 sibling 筛选和手写版按宿主父级筛选。保留手写版 `getHostParent(unmountFiber) === hostParent`。它能解释中间隔着透明分组时为什么仍可删除顶层 DOM。上游 [commitDeletionEffects](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L1608) 还负责更多卸载职责，这里只对比实际移除哪一层。

## 5. 带着一个等式去打断点

在 `commitPlacement` 算完 `sibling` 后检查 `sibling === null || sibling.parentNode === hostParent`。C2 改前能击穿它。C1 即使改前也成立，所以还要断言最终顺序。**一个局部检查保障操作合法，端到端断言保障结果正确。**

再跑 [MutiDemo](../../react-debugger-handwriting/src/MutiDemo.jsx) 的 `ABCDE → CAFDB`，尝试不看源码写下 A、F、B 的 `before`。答案依次是 D、D、null。若想讨论一次扫描提前记录锚点，回看第 12 章补充笔记。当前先保留现有遍历，让两道反例长期守住边界。

---

[治理导读](14、代码治理%2000%20导读与实验台.md)　[上一篇](14、代码治理%2002%20从任务行丢状态理解节点身份.md)　[下一篇 · 一次点击为什么触发两次](14、代码治理%2004%20一次点击为什么触发两次.md)

