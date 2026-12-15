// test-utils：参考 React 官方 react-dom/test-utils
// （https://github.com/facebook/react/blob/main/packages/react-dom/src/test-utils/ReactTestUtils.js）
// 用于在测试中把组件渲染进一个临时的 DOM 节点
import { ReactElementType } from 'shared/ReactTypes';
import { createRoot } from './index';

export function renderIntoDocument(element: ReactElementType) {
	const div = document.createElement('div');
	return createRoot(div).render(element);
}
