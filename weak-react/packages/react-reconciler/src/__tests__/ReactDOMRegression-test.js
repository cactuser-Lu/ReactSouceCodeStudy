// 从第 14 章的实验中挑选 DOM 行为，直接验证 weak-react 的构建产物。
describe('ReactDOM 更新与卸载', () => {
	let React, createRoot, box, root;

	// 通过微任务触发真实调度入口，也能断言渲染错误向外抛出。
	function show(element) {
		root.render(element);
		jest.runAllTicks();
	}

	beforeEach(() => {
		jest.resetModules();
		jest.useFakeTimers({ legacyFakeTimers: false });
		React = require('react');
		({ createRoot } = require('react-dom/client'));
		box = document.createElement('div');
		root = createRoot(box);
	});

	afterEach(() => jest.useRealTimers());

	it('D1 跳过空位和布尔值，保留 0', () => {
		show(<div>{[null, undefined, false, 0, 'A']}</div>);
		expect(box.textContent).toBe('0A');
	});

	it('D6 数字位置和同名显式 key 可以共存', () => {
		const b = <b key="0">B</b>;
		show(<div>{['A', b]}</div>);
		const node = box.querySelector('b');
		show(<div>{[b]}</div>);
		expect(box.textContent).toBe('B');
		expect(box.firstChild.firstChild).toBe(node);
	});

	it('D3 同 key 换标签时替换节点', () => {
		show(<div>{[<i key="x">X</i>]}</div>);
		show(<div>{[<b key="x">X</b>]}</div>);
		expect(box.innerHTML).toBe('<div><b>X</b></div>');
	});

	it('D4 / R1 重排后保留任务行状态，从数组切到单节点仍复用匹配行', () => {
		function Row({ name }) {
			const [done, setDone] = React.useState(false);
			return (
				<button onClick={() => setDone(true)}>{done ? '完成' : name}</button>
			);
		}
		const a = <Row key="a" name="A" />;
		const b = <Row key="b" name="B" />;
		show([a, b]);
		const row = box.firstChild;
		row.click();
		jest.runAllTicks();
		show([b, a]);
		expect(box.lastChild).toBe(row);
		expect(row.textContent).toBe('完成');
		show(a);
		expect(box.childNodes).toHaveLength(1);
		expect(box.firstChild).toBe(row);
	});

	it('数组切换到单个文本时，删除其他所有旧节点', () => {
		show([<i key="A">A</i>, <i key="B">B</i>]);
		show('C');
		expect(box.innerHTML).toBe('C');
	});

	it('D5 带 key 的 Fragment 更新内容时沿用原 DOM', () => {
		const draw = (s) =>
			show(
				<React.Fragment key="g">
					<b>{s}</b>
				</React.Fragment>
			);
		draw('A');
		const first = box.firstChild;
		draw('B');
		expect(box.textContent).toBe('B');
		expect(box.firstChild).toBe(first);
	});

	it('C1 组内新增要插在组外的右邻之前', () => {
		function List({ names }) {
			return (
				<div>
					<ul>
						<React.Fragment key="g">
							{names.map((name) => (
								<li key={name}>{name}</li>
							))}
						</React.Fragment>
						<li key="r">R</li>
					</ul>
					<p>尾</p>
				</div>
			);
		}
		show(<List names={['A']} />);
		const a = box.querySelector('li');
		show(<List names={['A', 'B']} />);
		expect(box.querySelector('ul').textContent).toBe('ABR');
		expect(box.querySelector('li')).toBe(a);
	});

	it('C2 新组只能追加到自己的 ul', () => {
		const group = (
			<React.Fragment key="g">
				<li>B</li>
			</React.Fragment>
		);
		const draw = (items) =>
			show(
				<div>
					<ul>{items}</ul>
					<p>R</p>
				</div>
			);
		draw([]);
		draw([group]);
		expect(box.innerHTML).toBe('<div><ul><li>B</li></ul><p>R</p></div>');
	});

	it('卸载一组函数组件时，移除每个顶层 DOM 并保留内部结构', () => {
		function Row({ name }) {
			return (
				<li>
					<b>{name}</b>
				</li>
			);
		}
		function Group() {
			return [<Row key="a" name="A" />, <Row key="b" name="B" />];
		}
		show(
			<ul>
				<Group />
			</ul>
		);
		const list = box.firstChild;
		const first = list.firstChild;
		show(<ul>{null}</ul>);
		expect(list.childNodes).toHaveLength(0);
		expect(first.textContent).toBe('A');
	});

	it('E1 同一个根重复 render，使用一次最新回调，支持停止冒泡', () => {
		const calls = [];
		const draw = (n) =>
			show(
				<div onClick={() => calls.push('outer')}>
					<button
						onClick={(event) => {
							calls.push(n);
							event.stopPropagation();
						}}
					>
						点
					</button>
				</div>
			);
		draw(1);
		draw(2);
		box.querySelector('button').click();
		expect(calls).toEqual([2]);
	});

	it('H1 渲染失败不提交半棵树，也不影响另一个根的 Hook 链表', () => {
		const other = document.createElement('div');
		const nextRoot = createRoot(other);
		let increment;
		function Bad() {
			React.useState(9);
			throw new Error('A failed');
		}
		function Good() {
			const [value, set] = React.useState(0);
			increment = () => set((n) => n + 1);
			return String(value);
		}
		show(<p>原内容</p>);
		root.render(<Bad />);
		nextRoot.render(<Good />);
		expect(() => jest.runAllTicks()).toThrow('A failed');
		jest.runAllTicks();
		expect(box.textContent).toBe('原内容');
		expect(other.textContent).toBe('0');
		increment();
		jest.runAllTicks();
		expect(other.textContent).toBe('1');
	});

	it('H2 更新后在组件外调用 Hook，给出明确提示', () => {
		function Demo() {
			React.useState(0);
			return null;
		}
		show(<Demo />);
		show(<Demo />);
		expect(() => React.useLayoutEffect(() => {})).toThrow(
			'Hooks 只能在函数组件中执行'
		);
	});

	it.each([0, 1])('H3 更新 %i 次后卸载，旧 setter 不再调度', (times) => {
		let set;
		function Old() {
			const [value, update] = React.useState(0);
			set = update;
			return String(value);
		}
		const Next = jest.fn(() => 'next');
		show(<Old />);
		if (times) {
			set(1);
			jest.runAllTicks();
		}
		show(<Next />);
		set(2);
		jest.runAllTicks();
		expect(Next).toHaveBeenCalledTimes(1);
		expect(box.textContent).toBe('next');
	});

	it('同一批次的每个更新都使用前一步的结果', () => {
		let set;
		function Counter() {
			const [value, update] = React.useState(0);
			set = update;
			return String(value);
		}
		show(<Counter />);
		set((n) => n + 1);
		set((n) => n * 10);
		set((n) => n + 2);
		jest.runAllTicks();
		expect(box.textContent).toBe('12');
	});
});
