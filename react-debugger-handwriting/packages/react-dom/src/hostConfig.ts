import type { Props } from 'shared/ReactTypes';
import { DOMElement, updateFiberProps } from './SyntheticEvent';
import { HostComponent, HostText } from 'react-reconciler/src/workTags';
import { FiberNode } from 'react-reconciler/src/fiber';

export type Container = Element;
export type Instance = Element;
export type TextInstance = Text;

export function createInstance(type: string, props: Props): Instance {
	const element = document.createElement(type) as unknown as DOMElement;
	// for (const key in props) {
	// 	if (key.startsWith('on') && typeof props[key] === 'function') {
	// 		element.addEventListener(key.slice(2).toLowerCase(), props[key]);
	// 	}
	// }
	updateFiberProps(element, props);
	return element;
}

export const commitUpdate = (fiber: FiberNode) => {
	switch (fiber.tag) {
		case HostComponent:
			// 处理 props
			return updateFiberProps(fiber.stateNode, fiber.memoizedProps);
		case HostText:
			const text = fiber.memoizedProps.content;
			return commitTextUpdate(fiber.stateNode, text);
		default:
			if (__DEV__) {
				console.warn('未实现的 commitUpdate 类型', fiber);
			}
	}
};

export const commitTextUpdate = (
	textInstance: TextInstance,
	content: string
) => {
	textInstance.textContent = content;
};

export function appendInitialChild(
	parent: Container,
	child: Instance | TextInstance
) {
	parent.appendChild(child);
}

export function createTextInstance(content: string): TextInstance | null {
	const element = document.createTextNode(content);
	return element;
}

export function appendChildToContainer(
	child: any,
	parent: Instance | Container
) {
	// if (child.parent !== -1 && child.parent !== parent.rootID) {
	// 	throw new Error('不能重复挂载child');
	// }

	// child.parent = parent.rootID;
	// parent.children.push(child);
	parent.appendChild(child);
}

export const insertChildToContainer = (
	child: Instance,
	container: Container,
	before: Instance
) => {
	container.insertBefore(child, before);
};

export const removeChild = (
	child: Instance | TextInstance,
	container: Container
) => {
	container.removeChild(child);
};

export function scheduleMicroTask(callback: () => void) {
	if (typeof queueMicrotask === 'function') {
		queueMicrotask(callback);
	} else if (typeof Promise === 'function') {
		void Promise.resolve().then(callback);
	} else {
		setTimeout(callback, 0);
	}
}
