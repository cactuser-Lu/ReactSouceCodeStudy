/** @jsxRuntime classic */
import * as React from 'react';

function Label({ text }: { text: string }) {
	const [width, setWidth] = React.useState(0);

	// 故意先声明 useEffect，观察实际执行次序。
	React.useEffect(() => {
		console.log('[15-1] passive create', text);
		return () => console.log('[15-1] passive destroy', text);
	}, [text]);

	React.useLayoutEffect(() => {
		// 实验页只有一个 mark，等实现 ref 后就可以直接持有这个节点。
		const label = document.querySelector('main mark')!;
		const nextWidth = Math.round(label.getBoundingClientRect().width);
		console.log('[15-1] layout create', text, nextWidth);
		setWidth(nextWidth);
		return () => console.log('[15-1] layout destroy', text, label.isConnected);
	}, [text]);

	return (
		<div>
			<mark>{text}</mark>
			<output>{`${width} px`}</output>
		</div>
	);
}

export function LayoutEffectDemo() {
	const [long, setLong] = React.useState(false);
	const [visible, setVisible] = React.useState(true);
	const text = long ? '布局测量完成' : '测量';
	return (
		<section>
			<header>
				<h2>useLayoutEffect 测宽</h2>
				<div>
					<button onClick={() => setLong(!long)}>切换文字</button>
					<button onClick={() => setVisible(!visible)}>
						{visible ? '卸载标签' : '挂载标签'}
					</button>
				</div>
			</header>
			<p>切换文字，观察标签宽度。在控制台筛选 [15-1] 查看执行顺序。</p>
			<div>{visible ? <Label text={text} /> : '标签已卸载'}</div>
		</section>
	);
}
