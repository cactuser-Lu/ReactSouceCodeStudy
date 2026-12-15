/**
 * ReactElement 测试用例
 * 参考 React 官方 packages/react/src/__tests__/ReactElement-test.js
 * 用例按手写实现的 jsx.ts 能力裁剪
 */
'use strict';

let React;
let REACT_ELEMENT_TYPE;
let ComponentFC;

describe('ReactElement', () => {
	beforeEach(() => {
		jest.resetModules();
		React = require('react');
		REACT_ELEMENT_TYPE = require('shared/ReactSymbols').REACT_ELEMENT_TYPE;
		ComponentFC = () => React.createElement('div');
	});

	it('创建的元素包含完整字段', () => {
		const ComponentFC = () => React.createElement('div');
		const element = React.createElement(ComponentFC);
		expect(element.type).toBe(ComponentFC);
		expect(element.key).toBe(null);
		expect(element.ref).toBe(null);
		expect(element.props).toEqual({});
	});

	it('支持字符串作为 type', () => {
		const element = React.createElement('div');
		expect(element.type).toBe('div');
		expect(element.key).toBe(null);
		expect(element.ref).toBe(null);
		expect(element.props).toEqual({});
	});

	it('$$typeof 标记为 REACT_ELEMENT_TYPE', () => {
		const element = React.createElement('div');
		expect(element.$$typeof).toBe(REACT_ELEMENT_TYPE);
	});

	it('从 config 中提取 key 和 ref', () => {
		const ComponentFC = () => React.createElement('div');
		const element = React.createElement(ComponentFC, {
			key: '12',
			ref: '34',
			foo: '56'
		});
		expect(element.type).toBe(ComponentFC);
		expect(element.key).toBe('12');
		expect(element.ref).toBe('34');
		expect(element.props).toEqual({ foo: '56' });
	});

	it('key 会转换为字符串', () => {
		const element = React.createElement(ComponentFC, { key: 12 });
		expect(element.key).toBe('12');
	});

	it('忽略 undefined 的 key 和 ref', () => {
		const element = React.createElement(ComponentFC, {
			foo: '56',
			key: undefined,
			ref: undefined
		});
		expect(element.key).toBe(null);
		expect(element.ref).toBe(null);
		expect(element.props).toEqual({ foo: '56' });
	});

	it('不复用原始 config 对象', () => {
		const config = { foo: 1 };
		const element = React.createElement(ComponentFC, config);
		expect(element.props.foo).toBe(1);
		config.foo = 2;
		expect(element.props.foo).toBe(1);
	});

	it('config 中的 children 会进入 props', () => {
		const element = React.createElement(ComponentFC, { children: 'text' });
		expect(element.props.children).toBe('text');
	});

	it('rest 参数会合并到 children（单个）', () => {
		const element = React.createElement(ComponentFC, null, 1);
		expect(element.props.children).toBe(1);
	});

	it('rest 参数会合并到 children（数组）', () => {
		const element = React.createElement(ComponentFC, null, 1, 2, 3);
		expect(element.props.children).toEqual([1, 2, 3]);
	});
});
