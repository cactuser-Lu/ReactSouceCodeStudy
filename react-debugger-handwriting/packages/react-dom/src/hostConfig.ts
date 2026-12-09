import type { Props } from 'shared/ReactTypes';

export type Container = Element;
export type Instance = Element;
export type TextInstance = Text;

export function createInstance(type: string, props: Props): Instance | null {
	// TODO: 创建宿主元素。
	return null;
}

export function appendInitialChild(
	parent: Container,
	child: Instance | TextInstance
): void {
	// TODO: 挂载初次渲染的子节点。
}

export function createTextInstance(content: string): TextInstance | null {
	// TODO: 创建文本节点。
	return null;
}
