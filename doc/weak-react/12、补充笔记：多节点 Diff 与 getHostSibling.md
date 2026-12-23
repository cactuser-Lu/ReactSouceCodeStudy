# 第 12 章复习｜从多节点 Diff 到 getHostSibling

配合 [第 12 章正文](12、实现%20Diff%20算法.md) 和 [MutiDemo.jsx](../../react-debugger-handwriting/src/MutiDemo.jsx) 阅读。下面的推演以第 12 章的 Map 版算法和普通 DOM 容器为准。最后的 `before` 回填是讨论中的实验方案。

> 复习时先问自己三个问题。谁需要动？插到谁前面？为什么浏览器已经有 `nextSibling`，React 还要遍历 Fiber？

## 1. 从一次 removeChild 报错说起

原来的计数器显示 `-time:100`，一次点击依次执行 `setCount` 和 `setTime`。当时手写版同步提交两次。第一次更新文本消失，第二次抛出 `NotFoundError`。

`useFiber` 复用旧文本 Fiber 时，双缓冲两侧共享同一个文本 DOM。旧代码调用 `deleteRemainingChildren(returnFiber, currentFiber)`，又把刚复用的节点加入删除列表。第一次提交就移除了这个 DOM，第二次提交才在 `removeChild` 暴露错误。

```ts
// 已复用当前节点，只删除它后面的兄弟
deleteRemainingChildren(returnFiber, currentFiber.sibling);
```

**同一轮更新中，已经复用的旧节点不能再作为未匹配节点删除。** 数组 Diff 里同样遵守这条规则。确认复用后才从 Map 移除旧 Fiber。仅 key 相同而 type 不同，旧节点要留在 Map 中等待删除，新节点要创建并插入。

## 2. 跟着 MutiDemo 走一次

先遮住表格，自己写出新顺序对应的旧索引。字母代表稳定的 key，每一项都是 `li`。

```text
旧 Fiber 链表    A → B → C → D → E
旧 index        0   1   2   3   4

新元素数组      [C,  A,  F,  D,  B]
对应旧 index     2   0   —   3   1
```

### Render 决定谁需要动

在 [childFiber.ts](../../react-debugger-handwriting/packages/react-reconciler/src/childFiber.ts) 的 `reconcileChildrenArray` 里观察四件事。

1. 沿旧 `sibling` 链建 Map。优先用 key，缺少 key 时按位置匹配。用数组下标充当 key，头插后可能把旧组件状态交给另一个数据项。
2. 按新顺序调用 `updateFromMap`。对于普通元素，先按 key 找候选，再按 type 确认复用。复用走 `useFiber`，新增时 `alternate === null`。
3. 写入新 `index` 和 `return`，用 `firstNewFiber`、`lastNewFiber` 重接兄弟链。即使 `shouldTrackSideEffects` 为 false，也要建链，只跳过位置标记。
4. 遍历结束，把 Map 中剩余项放入父 Fiber 的 `deletions`，给父节点标记 `ChildDeletion`。新链表已经找不到被删除的节点了。

更新时，`lastPlacedIndex` 记录已处理的可复用节点中最大的旧索引，初值为 0。读旧位置要看 `newFiber.alternate.index`。若旧索引更小，说明当前节点原本排在某个已保留节点前面，现在要排到它后面。新增节点和需要移动的节点都标记 `Placement`，两者都不降低这个最大值。

| 新节点 | 旧 index | lastPlacedIndex | 位置操作 | Map 剩余 |
|---|---:|---|---|---|
| C | 2 | 0 → 2 | 保留 | A B D E |
| A | 0 | 2 → 2 | 移动 | B D E |
| F | — | 2 → 2 | 新增 | B D E |
| D | 3 | 2 → 3 | 保留 | B E |
| B | 1 | 3 → 3 | 移动 | E |

**为什么 C 从第三位变成第一位，却没被移动？** A、B 都移到了 C 后面。位置变化不等于必须操作这个 DOM。这个贪心策略也不保证移动次数最少，例如 `ABCDE → EABCD` 会保留 E，移动 A、B、C、D，手工只需把 E 放到 A 前面。

### Commit 决定插到哪里

```text
commitMutationEffectsOnFiber
  └─ commitPlacement
       ├─ getHostParent      找宿主父容器
       ├─ getHostSibling     找插入参考 DOM 或 null
       └─ appendPlacementNodeIntoContainer
            ├─ HostComponent / HostText  操作自身 DOM
            └─ 函数组件等                 向下找顶层宿主节点，递归传递 before
```

按本章手写版先处理子节点、后处理父节点删除列表的顺序，正确推演如下。这里列的是**预期结果**，可用来核对手写实现。

| 操作 | 如何确定 before | 当前 DOM |
|---|---|---|
| 初始 | — | A B C D E |
| 移动 A | 跳过待插入的 F，找到 D | B C A D E |
| 插入 F | 找到 D | B C A F D E |
| 移动 B | 后面没有稳定节点，追加 | C A F D E B |
| 父节点删除 E | 读取 deletions | C A F D B |

有参考节点就调用 `parent.insertBefore(child, before)`，否则调用 `parent.appendChild(child)`。两个 API 都能插入新 DOM，也都能移动已有 DOM。先把 A 放在 D 前，再把 F 放在 D 前，得到的恰好是 A、F、D。

## 3. 从自己默写的循环推导 getHostSibling

最初的思路是从 `finishedWork.sibling` 出发，跳过所有带 Placement 的兄弟。对于同一宿主父节点下的平级原生元素，这个思路成立，最后要返回 `node.stateNode`。

通用目标是**按新 Fiber 顺序，在同一个宿主父容器内，找当前子树之后第一个可以作为插入参考的宿主 DOM**。这里的“稳定”只指位置可用，允许同时有 `Update`。

```text
Fiber 树
div
 └─ A → B(P) → Empty → C
    └─ p(P)            └─ D
                          └─ span

目标 DOM 顺序
div 的子节点依次为 p、B 输出的节点、span
```

图中 A、B、Empty、C、D 是函数组件，Empty 返回 null。给 p 寻找 before 的路径为 `p ↑ A → B → Empty → C ↓ D ↓ span`。

| 动作 | 原因 |
|---|---|
| 向上 | p 没有 sibling，A 不产生 DOM 层级，可以找 A 的兄弟。检查的是 **parent.tag**。遇到 HostComponent 或 HostRoot 就停止，否则可能跨到另一个 DOM 容器。 |
| 向右 | 找到有 sibling 的 Fiber 后进入它的下一个兄弟。起点要保留 finishedWork，否则一开始拿到 null 就无法回溯。 |
| 跳过 | B 整棵子树待插入，即使内部某个 DOM 没有 Placement，也不能拿来定位。Empty 没有输出。两种情况都用 `continue findSibling` 回到外层继续找。 |
| 向下 | C、D 自身没有 DOM，沿 child 找到 span。遇到宿主节点就停在这一层，不再钻进 span 的子节点。 |
| 验证 | 宿主节点自身也可能有 Placement，此时继续外层搜索。找到稳定节点才返回 stateNode，搜索范围耗尽才返回 null。 |

`findSibling:` 是 JavaScript 循环标签。内层如果只写 `continue`，会留在向下遍历的循环里，node 没变化时可能无限循环。源码沿途重设 `return`，保证回溯时能沿当前路径返回。

**两个方向容易混淆。** 找 before 时，向候选兄弟的子树里找第一个稳定宿主节点。执行插入时，向待放置组件自己的子树里找所有顶层宿主节点，并按顺序插到同一个 before 之前。

## 4. 三次追问，分别缺了什么信息？

### 为什么不给函数组件的 stateNode 直接赋内部 DOM？

Fiber 有 `stateNode` 字段，普通函数组件通常为 null。它可能返回零个、一个或多个顶层 DOM。类组件的 stateNode 还可能是类实例，所以要靠 tag 区分宿主节点。

缓存首个 DOM 能省掉一部分向下搜索，但仍有三个限制。

- A 返回 p 时，让 A 也指向 p，并不会让 p 知道 A 的下一个兄弟。找父容器时也不能把 p 当成自己的父 DOM。
- A 返回多个节点时，移动 A 要移动所有顶层输出。存首个 DOM 不够，存数组又要在子组件独立更新时维护祖先缓存。
- 即使有 DOM 实例，它也可能尚未挂载，或有待执行的位置操作。

### DOM 自己有没有 sibling？

有。DOM 提供 `parentNode`、`firstChild`、`lastChild`、`previousSibling`、`nextSibling`。其中兄弟节点包含文本和注释，`nextElementSibling` 才只看元素。Fiber 使用 `return`、`child`、`sibling`，没有直接的前驱指针。

函数组件会让两棵树的层级不同。DOM 的一步 `p.nextSibling`，可能对应 Fiber 的 `p.return.sibling.child.child`。这解释了为什么要上下遍历。

### 能否 DOM → nextSibling → Fiber，再检查 Placement？

React DOM 确实支持反查 Fiber。但**稳定只说明节点自身可以留在原位，不能说明它在目标顺序中排在当前节点后面**。

```text
当前 DOM      A B C D
目标 Fiber    A C B D    B 带 Placement
```

从 B 的 DOM 向后找到 C。C 稳定，但把 B 插到 C 前面会原地不动。真正的 before 是 D。若 B 是新建且还未挂载的节点，连 nextSibling 都没有。

再加一条 index 比较也有局限。不同函数组件各自返回的第一个 DOM，其 Host Fiber 的 index 可能全是 0。双缓冲两侧还共享 DOM，反查得到的 Fiber 未必是本次 finishedWork 一侧。

**记住三件事**：两棵树层级不同，当前顺序和目标顺序不同，Commit 中还有尚未放置的节点。前者解释上下遍历，后两者解释为什么沿新 Fiber 向右找并跳过 Placement。

## 5. 自己提出的优化：正向扫描，批量回填 before

连续插入时有一段重复工作。旧列表 `AZ` 变为 `ABCDEFZ`，B 到 F 都有 Placement。逐个找 Z 要检查 5 + 4 + 3 + 2 + 1 个候选。平级连续 n 次插入时为 n(n+1)/2，即 O(n²)。这是特定场景下的**查找开销**，不能据此推断整个 Diff 的复杂度。

**设想**：既然 reconcileChildrenArray 已经从左到右扫描，能否让等待中的节点共享下一个稳定兄弟？这样无需反向遍历单向链表。

以下伪代码限定在一个复用的宿主父节点下，数组覆盖它的全部子节点，且每项都是直接的宿主节点。每轮先重置 before，避免复用旧缓存。

```ts
const pending: FiberNode[] = [];
for (const fiber of newFibers) {
    fiber.before = null;
    if (fiber.flags & Placement) {
        pending.push(fiber);
        continue;
    }
    for (const waiting of pending) {
        waiting.before = fiber;
    }
    pending.length = 0;
}
// 末尾剩余项维持 null，按新顺序追加
```

套回 MutiDemo，C 保留，A、F 入队，遇到 D 就给两者回填 D 并清空，B 留到末尾追加。每项至多入队和回填一次，嵌套循环总计 O(n)。数组临时空间 O(n)。也可只存连续段首节点，沿已接好的 sibling 回填，临时空间降至 O(1)，每个 Fiber 的 before 字段仍占空间。

### 推广到组件时，哪一步失效？

| 反例 | 只看当前数组会误判什么 |
|---|---|
| A(P) → B → C，B 返回 null | B 自身稳定但没有 DOM，应继续找 C。 |
| B 从 span 改为 p，组件 B 本身复用 | B 无 Placement，新 p 却有。父级 beginWork 做 Diff 时，B 可能还没执行。 |
| div 下是 List 和 footer，List 末尾新增 C | List 数组结束仍要把 C 插到 footer 前面。局部数组结束不能直接推断 before 为 null。 |
| 单节点替换产生 Placement | 没有走 reconcileChildrenArray，仍需通用查找。 |

### 值得做的实验

- **保守缓存**。用 Fiber 引用表示已确定目标，null 表示确认到达宿主末尾，undefined 表示未知。遇到无法判断的组件就停止这一组的回填，未知项交给 getHostSibling。双缓冲复用前重置字段。
- **推迟到 completeWork**。以宿主父节点为边界，等子树完成再收集顶层宿主顺序。要考虑祖先 Placement、重复扫描以及渲染被放弃时的额外工作。
- **比较替代方案**。反向插入可维护右侧参考，但单向链表要额外组织逆序。维护宿主兄弟链或 DOM 注释锚点能加快定位，也需要维护额外关系或真实节点。

实验时分别统计候选访问次数、缓存写入次数和实际 DOM 操作。用连续插入、深层组件、纯文本更新三种负载比较，先验证顺序和 DOM 对象身份，再判断收益。这些是设计推演，不能据此认定 React 团队采用或否决过某个具体方案。

## 6. 断点复习与源码索引

对照 [手写 commitWork.ts](../../react-debugger-handwriting/packages/react-reconciler/src/commitWork.ts) 中的 `getHostSibiling` 和 [参考实现](../../weak-react/packages/react-reconciler/src/commitWork.ts#L136)，可用三个小题检查当前练习代码。

1. **A 后面是 F(P)、D 时，能否找到 D？** 遇到带 Placement 的 Host 节点要继续搜索。这里直接 return null 会把 A 追加到末尾。
2. **List 内最后一个 p 能否找到外面的 footer？** 向上回溯时检查 parent.tag。检查 node.tag 会在 p 自身过早停止。
3. **函数组件插到已有节点之前时，输出会不会跑到末尾？** 递归处理 child 和 sibling 时都要传递 before。对照 [参考版递归](../../weak-react/packages/react-reconciler/src/commitWork.ts#L174)。

本地 React 18.1.0 源码可按以下顺序阅读。

- [getHostSibling 与 commitPlacement](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.new.js#L1452) 也采用向上、向右、向下的搜索，额外处理 Portal、水合等情况，函数开头有连续插入的优化 TODO。
- [precacheFiberNode 与 getInstanceFromNode](../../react-debugger/src/react/packages/react-dom/src/client/ReactDOMComponentTree.js#L55) 展示 DOM 到 Fiber 的反向关联。
- [createWorkInProgress](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiber.new.js#L265) 展示双缓冲两侧如何共享 stateNode。

**合上源码自测**：把 `ABCDE → CAFDB` 反过来再做一遍。先标记 Placement，再找 before，最后逐步写出 DOM 顺序。

<details>
<summary>展开核对反向更新</summary>

旧顺序 CAFDB，目标 ABCDE，对应旧索引为 1、4、0、3、无。保留 A、B，移动 C、D，新增 E，删除 F。C、D、E 后面均无稳定兄弟，按顺序追加。

```text
CAFDB → AFDBC → AFBCD → AFBCDE → ABCDE
```

</details>
