import {
	createContainer,
	updateContainer
} from 'react-reconciler/src/fiberReconciler';
import { Container } from './hostConfig';
import { ReactElementType } from 'shared/ReactTypes';
import { initEvent } from './SyntheticEvent';

// 实现 ReactDOM.createRoot(root).render(<App />);
export function createRoot(container: Container) {
	const root = createContainer(container);
	// 每个根只注册一次委托，回调从当前 DOM 节点的最新 props 读取。
	initEvent(container, 'click');
	return {
		render(element: ReactElementType) {
			return updateContainer(element, root);
		}
	};
}
