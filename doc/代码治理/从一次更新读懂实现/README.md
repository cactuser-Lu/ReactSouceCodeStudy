# 第十四章之后，跟着一次更新回头读代码

有个挺有意思的现象。写一个计数器，点一下，数字从 0 变成 1。现在一行组件代码都不动，只在它外面套一层数组。

```tsx
// 分别作为 App 的返回值，重新挂载后各点一次
return <Counter key="A" />;
return [<Counter key="A" />];
```

两次页面上都只有一个按钮。第二次，数字却停在了 0。

如果你刚学完第十四章，可能会去看微任务有没有执行。先别急。假设我们真的执行了一次 render，却在 render 途中把原来的 Counter 换成了一个全新的 Counter，数字会是多少？

这就是这组补充笔记的起点。前十四章里，我们每次往前添一块功能。这一次，试着沿着一条数据走过几个模块，看看上一个函数交出来的东西，下一个函数能不能接住。上面的问题在[第三篇](03-复用.md)揭晓。

## 一、先把这张图留在手边

```mermaid
flowchart LR
  J["JSX 入口<br/>key 在哪"] --> E["Element<br/>下一屏想要什么"]
  E --> D["beginWork<br/>谁能继续用"]
  D --> F["completeWork<br/>汇总 flags"]
  F --> C["commit<br/>插到哪里"]
  C --> B["按钮与最新 props"]
  B -->|"click"| U["Hook 更新队列"]
  U --> S["根调度与微任务"]
  S --> D
```

沿上半圈读，关注节点在两次渲染之间怎样延续。沿下半圈读，关注一次点击产生的工作由谁保存、何时结束。图中的箭头表示因果关系，组件执行时也会重新创建 Element。

| 从这里读 | 回到哪一章 | 读完可以自己判断 |
| --- | --- | --- |
| [01 同一行 JSX，key 去了哪里](01-入口.md) | 1、2、7、9 | 哪个测试入口绕开了故障 |
| [02 不显示了，旧 DOM 谁来删](02-空孩子.md) | 3、5、6、10 | 空输入为什么也可能产生副作用 |
| [03 给计数器套一层数组](03-复用.md) | 8、10、12 | 找到旧节点后，何时才能从 Map 划掉它 |
| [04 组内的最后一个，排在谁前面](04-位置.md) | 5、6、12、13 | 哪些边界能穿过，哪些必须停下 |
| [05 一次点击怎么记了两笔](05-事件.md) | 7、11 | 哪些数据跟容器一样长寿，哪些只活一次回调 |
| [06 一个组件出错，另一个为什么受影响](06-收尾.md) | 4、8、14 | 工作队列和渲染现场各自负责什么 |
| [07 把几处修复放回同一个页面](07-验收.md) | 9、14 | 如何用一个反例决定下一步改哪里 |

## 二、做实验之前，先约定我们在读哪一份代码

- **现象**来自 [react-debugger-handwriting](../../../react-debugger-handwriting/packages)，仓库基线 `45aa3ee` 的手写实现。这里有已经完成的同步调度。仓库另有 `weak-react` 工程，以下命令和行文都以手写版为准。
- **设计意图**回到 [第 1～14 章](../../weak-react)。教程是一段段长出来的，有时上一章成立的假设到了下一章需要再检查。
- **对照**使用仓库里的 [React 18.1.0](../../../react-debugger/src/react/packages/shared/ReactVersion.js)，协调器选 `.new.js` 这一路。带行号的链接方便定位，也可以搜正文中的函数名。只取能解释当下现象的部分。
- **改法**是本轮练习建议。默认单个容器只创建一个根、只处理 SyncLane、组件渲染期间不调 setter。没有把并发、完整事件插件、错误边界或后续章节列为前置条件。

## 三、把一篇文章变成一次可以重复的实验

打开[配套用例](journey.test.js)。每组标题前的数字对应篇号。下面从仓库根目录运行，沿用手写工程已安装的 Jest、Babel 和 jsdom。测试文件复制到工程根目录，避免改 Jest 的模块映射。若有同名文件，先换一个空闲文件名。

```powershell
$notes = Resolve-Path 'doc/代码治理/从一次更新读懂实现'
Set-Location react-debugger-handwriting
Copy-Item "$notes/journey.test.js" ./journey.test.js
$runner = './node_modules/.bin/jest.cmd'
& $runner --config scripts/jest/jest.config.cjs --runInBand --silent --runTestsByPath journey.test.js -t '^03'
```

把 `03` 换成正在看的篇号，去掉 `-t '^03'` 跑整组。`--silent` 只用来收起大量调试输出，跟断点时可以去掉。读完后可移除自己复制的 `journey.test.js`。测试用普通 JS 调用 `createElement`，记作 `h`，把 JSX 编译差异限制在第一篇。

```js
const { box, render } = setup();
render(h('b', null, 'A'));
const first = box.firstChild;
render(h('b', null, 'B'));
expect(box.textContent).toBe('B'); // 看结果
expect(box.firstChild).toBe(first); // 看它是否延续了下来
```

`setup` 只创建一次根。这里的 `render` 调用 `root.render` 后手动执行 `flushSyncCallback()`，这样第二次 render 才真的面对一棵已提交的旧树。否则两次调用可能被合并，连你想观察的更新分支都进不去。第六篇专门留了走自然微任务的用例。

**建议第一遍先别打开[参考改动](参考改动.patch)。** 它是六个文件的统一 diff，方便逐段对照。在手写工程目录里执行 `git apply --check "$notes/参考改动.patch"` 只检查能否应用。想一次看完整效果，可在干净的练习副本中去掉 `--check`。已经手改过时，直接对照差异即可。

本次在隔离副本实测，原实现 3 通过、13 失败，参考改动后 16 通过。失败里包括教学扩展和一个综合例，不能把它当成 13 个独立 Bug。具体结果见[验收记录](07-验收.md)。
