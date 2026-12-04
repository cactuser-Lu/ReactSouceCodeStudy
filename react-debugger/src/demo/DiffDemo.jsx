import { useState } from 'react';

const inputStyle = { padding: '4px 8px', marginLeft: 8, borderRadius: 4, border: '1px solid #ccc' };
const boxStyle = { padding: '12px 16px', borderRadius: 8, border: '1px solid #d9d9d9', background: '#fafafa' };

function Panel({ title, tip, children }) {
	return (
		<section style={{ marginBottom: 28, border: '1px solid #e5e5e5', borderRadius: 12, padding: 16, background: '#fff' }}>
			<h3 style={{ marginTop: 0 }}>{title}</h3>
			<p style={{ color: '#6b7280', fontSize: 13, margin: '4px 0 12px' }}>{tip}</p>
			{children}
		</section>
	);
}

/* ============ 1. 同类型元素：只做 props diff，DOM 被复用 ============ */
function PropsDemo() {
	const [dark, setDark] = useState(false);
	return (
		<div>
			<button onClick={() => setDark(!dark)}>切换主题（只改 props）</button>
			<div
				style={{
					...boxStyle,
					marginTop: 10,
					background: dark ? '#1f2937' : '#fafafa',
					color: dark ? '#f9fafb' : '#111827',
				}}
			>
				我是同一个 div，每次点击只更新 props
				<input style={inputStyle} defaultValue="先打几个字，再切主题 —— 字还在，说明 DOM 没被重建" />
			</div>
			<p style={{ color: '#6b7280', fontSize: 13 }}>
				 elementType 相同 → 复用 Fiber 节点和 DOM，只把变化的 props（background/color）更新到 DOM 上。
			</p>
		</div>
	);
}

/* ============ 2. 类型变化：销毁重建，state 归零 ============ */
function Counter({ start }) {
	const [n, setN] = useState(start);
	return <button onClick={() => setN(n + 1)}>点了 {n} 次</button>;
}

function TypeDemo() {
	const [useDiv, setUseDiv] = useState(true);
	return (
		<div>
			<button onClick={() => setUseDiv(!useDiv)}>切换外层标签类型：div ↔ section</button>
			<div style={{ marginTop: 10 }}>
				{useDiv ? (
					<div style={boxStyle}><Counter start={0} /></div>
				) : (
					<section style={boxStyle}><Counter start={0} /></section>
				)}
			</div>
			<p style={{ color: '#6b7280', fontSize: 13 }}>
				切换后计数归零 —— type 变了，React 判定为"不同元素"：旧 Fiber 卸载、DOM 销毁、全新重建，组件 state 随之丢失。
			</p>
		</div>
	);
}

/* ============ 3. 列表 diff：key = id vs key = index ============ */
let uid = 4;
const initItems = [
	{ id: 1, label: 'A' },
	{ id: 2, label: 'B' },
	{ id: 3, label: 'C' },
];
const colors = ['#0ea5e9', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#14b8a6', '#f472b6'];

function Row({ item }) {
	const color = colors[item.id % colors.length];
	return (
		<div style={{ ...boxStyle, borderLeft: `6px solid ${color}`, marginBottom: 6, display: 'flex', alignItems: 'center' }}>
			<strong>{item.label}</strong>
			<span style={{ color: '#9ca3af', fontSize: 12, marginLeft: 6 }}>id: {item.id}</span>
			<input style={inputStyle} defaultValue={`我是 ${item.label}`} placeholder="打几个字" />
		</div>
	);
}

function ListDemo() {
	const [items, setItems] = useState(initItems);
	const insertHead = () => {
		const id = uid++;
		setItems([{ id, label: '新' + id }, ...items]);
	};
	const shuffle = () => setItems([...items].sort(() => Math.random() - 0.5));
	return (
		<div>
			<div style={{ marginBottom: 10 }}>
				<button onClick={insertHead}>头部插入一条</button>
				<button onClick={shuffle} style={{ marginLeft: 8 }}>打乱顺序</button>
			</div>
			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
				<div>
					<h4 style={{ margin: '0 0 8px' }}>key = id（正确姿势）</h4>
					{items.map((it) => <Row key={it.id} item={it} />)}
				</div>
				<div>
					<h4 style={{ margin: '0 0 8px' }}>key = index（经典反例）</h4>
					{items.map((it, i) => <Row key={i} item={it} />)}
				</div>
			</div>
			<p style={{ color: '#6b7280', fontSize: 13 }}>
				先在两边输入框都打上字，再"打乱顺序"：左边的字跟着色块走（key 稳定，Fiber/DOM 被复用并移动）；
				右边的字留在原来的位置上（index key 让 React 误以为"位置没变、内容变了"，错位复用）。
			</p>
		</div>
	);
}

/* ============ 4. 跨层级移动：同标签也不同层级不复用 ============ */
function Subtree() {
	const [n, setN] = useState(0);
	return (
		<div style={{ ...boxStyle, marginTop: 8 }}>
			我是可移动子树，点了 {n} 次
			<input style={inputStyle} defaultValue="子树里的字" />
		</div>
	);
}

function LevelDemo() {
	const [moved, setMoved] = useState(false);
	return (
		<div>
			<button onClick={() => setMoved(!moved)}>把子树从 A 搬到 B（跨层级）</button>
			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 10 }}>
				<div style={boxStyle}>父节点 A{!moved && <Subtree />}</div>
				<div style={boxStyle}>父节点 B{moved && <Subtree />}</div>
			</div>
			<p style={{ color: '#6b7280', fontSize: 13 }}>
				搬完计数归零、输入被清空 —— Diff 只比较同一层级，跨层级移动等于"旧的删掉、新的建出来"。
			</p>
		</div>
	);
}

export default function DiffDemo() {
	return (
		<div style={{ maxWidth: 880, margin: '24px auto', fontFamily: 'system-ui, -apple-system, sans-serif', padding: '0 16px' }}>
			<h2>虚拟 DOM 与 Diff 实验页</h2>
			<p style={{ color: '#6b7280' }}>
				配合 Chrome DevTools 使用：<b>Elements</b> 面板观察 DOM 节点是否重建；
				<b>Sources</b> 面板在 <code>react-reconciler/src/ReactChildFiber.new.js</code> 的
				<code> reconcileChildFibers</code>（以及 <code>placeChild</code> 的 <code>lastPlacedIndex</code>）打断点，
				观察列表 diff 的单次遍历过程。
			</p>
			<Panel
				title="1. 同类型元素 → props diff"
				tip="对应 ReactFiberBeginWork 的 updateHostComponent：复用 fiber，只 diff props"
			>
				<PropsDemo />
			</Panel>
			<Panel
				title="2. 类型变化 → 销毁重建"
				tip="对应 reconcileChildFibers 走 deleteRemainingChildren + 新建分支"
			>
				<TypeDemo />
			</Panel>
			<Panel
				title="3. 列表 diff → key 的作用"
				tip="对应 ReactChildFiber.new.js 的 reconcileChildrenArray：lastPlacedIndex 判断节点是否需要移动"
			>
				<ListDemo />
			</Panel>
			<Panel
				title="4. 跨层级移动 → 不复用"
				tip="Diff 的三个前提策略之一：只比较同层级的元素"
			>
				<LevelDemo />
			</Panel>
		</div>
	);
}
