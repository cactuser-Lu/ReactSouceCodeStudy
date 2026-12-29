// React
import currentDispatcher, {
	Dispatcher,
	resolveDispatcher
} from './src/currentDispatcher';
import {
	createElement as createElementFn,
	isValidElement as isValidElementFn
} from './src/jsx';
// Fragment 用于经典 JSX 运行时（React.createElement(React.Fragment, ...)）
export { Fragment } from './src/jsx';

export const useState: Dispatcher['useState'] = (initialState) => {
	const dispatcher = resolveDispatcher();
	return dispatcher.useState(initialState);
};

export const useEffect: Dispatcher['useEffect'] = (create, deps) => {
	const dispatcher = resolveDispatcher();
	return dispatcher.useEffect(create, deps);
};

export const useLayoutEffect: Dispatcher['useLayoutEffect'] = (
	create,
	deps
) => {
	const dispatcher = resolveDispatcher();
	return dispatcher.useLayoutEffect(create, deps);
};

// 内部数据共享层
export const __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = {
	currentDispatcher
};

export const version = '1.0.0';
export const isValidElement = isValidElementFn;
export const createElement = createElementFn;
