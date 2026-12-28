// 对应 doc/weak-react 第 14 章代码治理 03，可用 Jest -t C1 按编号运行。
'use strict';

const {
	createTestRenderer
} = require('../../../scripts/jest/governanceTestUtils');

describe('CommitWork · Fragment 的插入与删除', () => {
	it('C1 组内末尾新增，锚点在组外', () => {
		const { React, h, scene } = createTestRenderer();
		const { box, show } = scene();
		const item = (s) => h('li', { key: s }, s);
		const draw = (names) =>
			show(
				h('ul', null, [
					h(React.Fragment, { key: 'g' }, names.map(item)),
					item('R')
				])
			);
		draw(['A']);
		const r = box.querySelector('ul').lastChild;
		// B 在组内没有右兄弟，但仍应插在同一个 ul 下的 R 前面。
		draw(['A', 'B']);
		expect(box.textContent).toBe('ABR');
		expect(box.querySelector('ul').lastChild).toBe(r);
	});

	it('C2 新组只能追加到自己的 ul', () => {
		const { React, h, scene } = createTestRenderer();
		const { box, show } = scene();
		const draw = (visible) =>
			show(
				h('div', null, [
					h(
						'ul',
						{ key: 'list' },
						visible ? [h(React.Fragment, { key: 'g' }, h('li', null, 'B'))] : []
					),
					h('p', { key: 'tail' }, 'R')
				])
			);
		draw(false);
		// 外面的 p 属于 div，不能作为 ul.insertBefore 的参照节点。
		draw(true);
		expect(box.innerHTML).toBe('<div><ul><li>B</li></ul><p>R</p></div>');
	});

	it('C3 删除整组，保留两边', () => {
		const { React, h, scene } = createTestRenderer();
		const { box, show } = scene();
		const li = (s) => h('li', { key: s }, h('b', null, s));
		const group = h(React.Fragment, { key: 'g' }, li('A'), li('B'));
		const draw = (on) => show(h('ul', null, [li('L'), on && group, li('R')]));
		draw(true);
		const [l, a, b, r] = box.firstChild.children;
		// 只移除组内两个 li。内部的 b 应随 li 离开，左右两行仍留在原处。
		draw(false);
		expect(box.firstChild.children).toHaveLength(2);
		expect(box.firstChild.firstChild).toBe(l);
		expect(box.firstChild.lastChild).toBe(r);
		expect(a.parentNode).toBeNull();
		expect(b.parentNode).toBeNull();
		expect(a.firstChild.textContent).toBe('A');
		draw(true);
		expect(box.textContent).toBe('LABR');
		expect(box.firstChild.lastChild).toBe(r);
	});
});
