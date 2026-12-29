# 代码治理 03　Fragment 里的 B 应该插在哪儿？

第 12 章我们给新增的节点打上了 `Placement` 标记。到了 Commit 阶段，插入 B 之前还差一步。**B 的右边有没有一个已经在 DOM 里的节点，可以作为 `insertBefore` 的参照？**

## 03-1　先看看错误的位置

在 [src/main.jsx](../../react-debugger-handwriting/src/main.jsx) 中临时用下面的代码替换最后一行 `root.render(<TaskListDemo />)`。前面的 `React` 和 `root` 保留。

```jsx
function List() {
	const [more, setMore] = React.useState(false);
	return (
		<ul onClick={() => setMore(!more)}>
			<React.Fragment key="group">
				<li key="A">A</li>
				{more && <li key="B">B</li>}
			</React.Fragment>
			<li key="R">R</li>
		</ul>
	);
}

root.render(<List />);
```

初次挂载时是 A、R。点击 A 后，B 应该紧挨着 A，实际却可能排到了 R 后面。

把更新后的 Fiber 树和希望得到的 DOM 树放在一起看。

```text
Fiber 树                         DOM 树

ul                               ul
├─ Fragment                      ├─ li A
│  ├─ li A                       ├─ li B  ← 要插在 R 前
│  └─ li B  (Placement)          └─ li R
└─ li R
```

B 没有右兄弟，但它的父 Fiber 是 Fragment。Fragment 不创建 DOM，往上走一层，Fragment 的右兄弟 R 恰好就是我们要找的节点。

## 03-2　什么时候应该停止往上找？

在 [packages/react-reconciler/src/commitWork.ts](../../react-debugger-handwriting/packages/react-reconciler/src/commitWork.ts) 的 `commitPlacement` 中，我们先调用 `getHostParent` 找到 `ul`，再调用 `getHostSibiling` 找到插入位置。手写文件里函数名就是这个拼写，参考版叫 `getHostSibling`。

原代码判断的是 `node.tag`。当前节点 B 是 `HostComponent`，于是函数直接返回 `null`。后面的 `appendChild` 只能把 B 追加到末尾。

再看另一种情况。假设这个分组是刚插入 `ul` 的，`ul` 外面还有一段文字。

```text
div
├─ ul
│  └─ Fragment  (Placement)
│     └─ li B
└─ p
```

从 Fragment 往上看，父节点已经是 `ul`。如果继续往上找，就会把外面的 `p` 交给 `ul.insertBefore`，浏览器会抛出 `NotFoundError`。`p` 是 `div` 的孩子，不能当作 `ul` 的插入位置。

两个例子用同一条规则就能解决。**向上走之前，检查父节点是否已经是宿主元素或根节点。**

## 03-3　修改 getHostSibiling

找到函数内的 `while (node.sibling === null)`，只改下面两行。文件顶部已经导入了 `HostRoot`。

```diff
       const parent = node.return;
       if (
         parent === null ||
-        node.tag === HostComponent ||
-        node.tag === HostText
+        parent.tag === HostComponent ||
+        parent.tag === HostRoot
       ) {
         return null;
       }
       node = parent;
```

`HostText` 能作为插入时的参照节点，但它不能成为子树的父容器。因此，下面向右、向下查找的逻辑仍要保留 `HostText` 判断。

| 从哪里开始找 | 看到的父节点 | 下一步 |
| --- | --- | --- |
| 分组末尾的 B | Fragment | 向上走，再找分组的右兄弟 R |
| `ul` 末尾的新分组 | HostComponent | 返回 `null`，追加到 `ul` 内 |
| 根容器最后一个孩子 | HostRoot | 返回 `null`，追加到根容器内 |

如果右兄弟也带着 `Placement`，它还没就位，继续找下一个稳定节点。第 12 章写好的 `continue findSibling` 就负责这件事。

刷新页面，再点击 A。现在顺序应该是 `AR → ABR → AR`。想看得更清楚，可以在 `commitPlacement` 算出 `sibling` 后打断点，第一次插入 B 时，`sibling.textContent` 应为 `'R'`。

## 03-4　删除 Fragment 时，为什么只移除两个 li？

切回第 01 篇的 `/fragment.html`。点击「删除 Fragment」，观察器记录了两次移除。每个 `li` 里面还有一个 `strong`，怎么没被单独移除？

```text
ul
├─ li 左
├─ li A ── strong A      ← 从 ul 移除 li，strong 一起离开
├─ li B ── strong B      ← 从 ul 移除 li，strong 一起离开
└─ li 右
```

找到同一文件中的 `commitDeletion`。下面的判断手写版已经有了，保留即可。

```ts
if (getHostParent(unmountFiber) === hostParent) {
	rootChildrenToDelete.push(unmountFiber);
}
```

遍历 Fiber 时需要访问每个后代，才能处理函数组件的清理。操作 DOM 时，只移除直接挂在当前宿主父节点下的那一层。插入和删除都要先弄清楚同一个问题，**这几个 DOM 到底挂在哪个父节点下面？**

## 03-5　隔着两个函数组件，为什么会漏删 B？

上一节里的两个 `li` 正好也是 Fiber 兄弟。我们给每个 `li` 套一层 `Row`，再把整组隐藏起来。页面看上去没变，Fiber 树却变了。

```jsx
function Row({ name }) {
  return <li><b>{name}</b></li>;
}

function Group() {
  return [<Row key="A" name="A" />, <Row key="B" name="B" />];
}

function List() {
  const [visible, setVisible] = React.useState(true);
  return (
    <div>
      <button onClick={() => setVisible(!visible)}>切换分组</button>
      <ul>{visible ? <Group /> : null}</ul>
    </div>
  );
}

root.render(<List />);
```

用上面这段替换 03-1 的临时示例，刷新后点「切换分组」。只看 `ul` 这一支。

```text
Fiber 树                               DOM 树
ul                                     ul
└─ Group                               ├─ li A ── b ── A
   ├─ Row A                            └─ li B ── b ── B
   │  └─ li A
   └─ Row B
      └─ li B
```

回到[第 13 章的 recordChildrenToDelete](./13、实现%20Fragment.md#L554)。它先记下第一个宿主节点 `li A`，后续再从 `li A.sibling` 开始找。这里互为兄弟的是两个 `Row`，`li A.sibling` 却是 `null`。所以即使遍历到了 `li B`，它也进不了删除列表。

把断点放在 `removeChild` 就能看到区别。旧写法只删 A，`ul` 里还留着 B。我们真正要找的是**待删子树中，直接挂在这个 ul 下的所有 DOM 节点**。

### 修改 weak-react 的 commitDeletion

下面对照 [weak-react 的 commitWork.ts](../../weak-react/packages/react-reconciler/src/commitWork.ts#L222)。[手写版](../../react-debugger-handwriting/packages/react-reconciler/src/commitWork.ts#L91) 已经按宿主父节点收集，直接核对即可。

第一步，从 `./workTags` 增加导入 `Fragment`。在遍历前先找到被删分组的宿主父节点。本例从 Group 向上找到的就是 `ul`。

```diff
+const hostParent = getHostParent(childToDelete);
 const rootChildrenToDelete: FiberNode[] = [];
```

第二步，在 `commitNestedUnmounts` 的回调里，把两个重复调用 `recordChildrenToDelete` 的分支合并。后面的 `FunctionComponent` 分支保留。

```diff
 case HostComponent:
-  recordChildrenToDelete(rootChildrenToDelete, unmountFiber);
-  // TODO 解绑ref
-  return;
 case HostText:
-  recordChildrenToDelete(rootChildrenToDelete, unmountFiber);
+  if (getHostParent(unmountFiber) === hostParent) {
+    rootChildrenToDelete.push(unmountFiber);
+  }
+  return;
+case Fragment:
   return;
 case FunctionComponent: {
```

这里的 `return` 只结束当前节点的回调。`commitNestedUnmounts` 仍会往下遍历，所以分组里的函数组件仍然能执行清理。

| 当前节点 | 最近的宿主父节点 | 放入删除列表吗？ |
| --- | --- | --- |
| `li A`、`li B` | `ul` | 放入，分别从 `ul` 删除 |
| 两个 `b` | 各自的 `li` | 跟随 `li` 一起离开 |
| 文本 A、B | 各自的 `b` | 跟随 `b` 一起离开 |

第三步，遍历结束后复用开头找到的 `hostParent`。删掉文件中已经没有调用方的 `recordChildrenToDelete` 函数。

```diff
-if (rootChildrenToDelete.length !== 0) {
-  // 找到待删除子树的根节点的 parent DOM
-  const hostParent = getHostParent(childToDelete) as Container;
+if (hostParent !== null) {
   rootChildrenToDelete.forEach((node) => {
     removeChild(node.stateNode, hostParent);
   });
 }
```

现在隐藏 Group，`commitDeletion` 进入一次，`removeChild` 依次移除两个 `li`。被移出的 `li A` 仍然包含它原来的 `b`。

### 卸载的最后一步

DOM 移除后还要处理 Fiber。旧 setter 捕获的可能是另一侧的 Fiber，所以要在 `childToDelete.return = null` 前一并断开 `alternate.return`。这部分修改和查根时的空值判断放在[第 05 篇 05-2](./14、代码治理%2005%20让%20Hooks%20和调度在正确的时刻收尾.md#L96)一起讲。

把整个过程连起来看，`FunctionComponent` 分支同步清理 Layout、收集 Passive，遍历结束后移除 DOM，最后断开 Fiber。`useEffect` 的清理在之后刷新 Passive 时执行。两个 Hook 的区别见 [15-1 的删除分支](./15-1、实现%20useLayoutEffect.md)。

看完删掉临时的 `Row`、`Group` 和 `List`，恢复 `root.render(<TaskListDemo />)`。

延伸阅读　[第 12 章补充笔记](./12、补充笔记：多节点%20Diff%20与%20getHostSibling.md) · [参考版 commitWork.ts](../../weak-react/packages/react-reconciler/src/commitWork.ts) · [React 的 getHostSibling](../../react-debugger/src/react/packages/react-reconciler/src/ReactFiberCommitWork.old.js#L1444)

---

[导读](./14、代码治理%2000%20导读与实验台.md)　[上一篇 · 任务行的复用](./14、代码治理%2002%20从任务行丢状态理解节点身份.md)　[下一篇 · 根节点的点击事件](./14、代码治理%2004%20一次点击为什么触发两次.md)

