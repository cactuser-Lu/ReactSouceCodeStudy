/** @jsxRuntime classic */
import * as React from 'react';
import { createRoot } from 'react-dom/client';

function FragmentDemo() {
	const [visible, setVisible] = React.useState(true);
	return (
		<div>
			<ul>
				<li key="left">左</li>
				{visible && (
					<React.Fragment key="group">
						<li><strong>A</strong></li>
						<li><strong>B</strong></li>
					</React.Fragment>
				)}
				<li key="right">右</li>
			</ul>
			<button onClick={() => setVisible(!visible)}>
				{visible ? '删除 Fragment' : '恢复 Fragment'}
			</button>
		</div>
	);
}

const container = document.getElementById('root');
createRoot(container).render(<FragmentDemo />);

// 只观察 ul 的直接子节点，用真实 DOM 变化验证 Commit 的结果。
const changes = document.getElementById('changes');
// render 是微任务调度，等首屏提交完成、ul 真正出现后再绑定观察器。
queueMicrotask(() => {
	const list = container.querySelector('ul');
	new MutationObserver((records) => {
		const operations = [];
		for (const record of records) {
			record.removedNodes.forEach((node) => operations.push('移除 ' + node.textContent));
			record.addedNodes.forEach((node) => operations.push('插入 ' + node.textContent));
		}
		changes.textContent = operations.join('、') + ' · ul 下有 ' + list.childElementCount + ' 个 li';
	}).observe(list, { childList: true });
});
