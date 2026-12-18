import type { Props } from 'shared/ReactTypes';

export type Container = Element;
export type Instance = Element;
export type TextInstance = Text;

export function createInstance(type: string, props: Props): Instance {
	const element = document.createElement(type);
	for (const key in props) {
		if (key.startsWith('on') && typeof props[key] === 'function') {
			element.addEventListener(key.slice(2).toLowerCase(), props[key]);
		}
	}
	return element;
}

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

export const removeChild = (
	child: Instance | TextInstance,
	container: Container
) => {
	container.removeChild(child);
};
