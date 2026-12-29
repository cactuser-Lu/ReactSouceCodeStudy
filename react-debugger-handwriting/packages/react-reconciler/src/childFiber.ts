import { Key, Props, ReactElementType } from 'shared/ReactTypes';
import {
	FiberNode,
	createFiberFromElement,
	createFiberFromFragment,
	createWorkInProgress
} from './fiber';
import { REACT_ELEMENT_TYPE, REACT_FRAGMENT_TYPE } from 'shared/ReactSymbols';
import { Fragment, HostText } from './workTags';
import { ChildDeletion, Placement } from './fiberFlags';

type ExistingChildren = Map<string | number, FiberNode>;

function ChildReconciler(shouldTrackSideEffects: boolean) {
	function placeSingleChild(fiber: FiberNode) {
		if (shouldTrackSideEffects && fiber.alternate === null) {
			fiber.flags |= Placement;
		}
		return fiber;
	}
	// 对比 currentFiber 与 ReactElement（通过 key 进行 diff 对比）
	function reconcileSingElement(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null,
		newChild: ReactElementType
	) {
		// Fragment fiber 的 type 是 workTag，与 element 的 REACT_FRAGMENT_TYPE 不同源，
		// 判断 Fragment 时必须比较 tag，普通元素才比较 type。
		const isFragment = newChild.type === REACT_FRAGMENT_TYPE;
		while (currentFiber !== null) {
			if (currentFiber.key === newChild.key) {
				const sameType = isFragment
					? currentFiber.tag === Fragment
					: currentFiber.type === newChild.type;
				if (sameType) {
					let props = newChild.props;
					if (isFragment) {
						props = newChild.props.children;
					}
					const existing = useFiber(currentFiber, props);
					existing.return = returnFiber;
					deleteRemainingChildren(returnFiber, currentFiber.sibling);
					return existing;
				}
				deleteRemainingChildren(returnFiber, currentFiber);
				break;
			} else {
				deleteChild(returnFiber, currentFiber);
				currentFiber = currentFiber.sibling;
			}
		}
		let fiber;
		if (newChild.type === REACT_FRAGMENT_TYPE) {
			fiber = createFiberFromFragment(newChild.props.children, newChild.key);
		} else {
			fiber = createFiberFromElement(newChild);
		}

		fiber.return = returnFiber;
		return fiber;
	}

	function reconcileSingleTextNode(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null,
		content: ReactElementType
	) {
		while (currentFiber !== null) {
			if (currentFiber.tag === HostText) {
				const existing = useFiber(currentFiber, { content });
				existing.return = returnFiber;
				deleteRemainingChildren(returnFiber, currentFiber.sibling);
				return existing;
			}
			deleteChild(returnFiber, currentFiber);
			currentFiber = currentFiber.sibling;
		}
		const fiber = new FiberNode(HostText, { content }, null);
		fiber.return = returnFiber;
		return fiber;
	}

	function reconcileChildrenArray(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null,
		newChild: any[]
	) {
		// 最后一个可复用 Fiber 在 current 中的 index
		let lastPlacedIndex: number = 0;
		// 创建的第一个新 Fiber
		let firstNewFiber: FiberNode | null = null;
		// 创建的最后一个新 Fiber
		let lastNewFiber: FiberNode | null = null;

		const existingChildren: ExistingChildren = new Map();
		let current = currentFiber;
		while (current !== null) {
			// 显式 key 为字符串，未指定 key 时用数字位置，避免 0 与 "0" 冲突。
			const keyToUse = current.key ?? current.index;
			existingChildren.set(keyToUse, current);
			current = current.sibling;
		}

		for (let i = 0; i < newChild.length; i++) {
			const after = newChild[i];
			const newFiber = updateFromMap(returnFiber, existingChildren, i, after);

			if (newFiber === null) continue;

			newFiber.index = i;
			newFiber.return = returnFiber;

			if (lastNewFiber === null) {
				lastNewFiber = newFiber;
				firstNewFiber = newFiber;
			} else {
				lastNewFiber.sibling = newFiber;
				lastNewFiber = newFiber;
			}

			if (!shouldTrackSideEffects) continue;

			const current = newFiber.alternate;
			if (current !== null) {
				const oldIndex = current.index;
				if (oldIndex < lastPlacedIndex) {
					newFiber.flags |= Placement;
					continue;
				} else {
					lastPlacedIndex = oldIndex;
				}
			} else {
				newFiber.flags |= Placement;
			}
		}

		existingChildren.forEach((fiber) => deleteChild(returnFiber, fiber));

		return firstNewFiber;
	}

	function updateFromMap(
		returnFiber: FiberNode,
		existingChildren: ExistingChildren,
		index: number,
		newChild: any
	) {
		// 数组中的空位和布尔占位不生成节点，也不参与 key 查找。
		if (
			newChild === null ||
			newChild === undefined ||
			typeof newChild === 'boolean'
		) {
			return null;
		}
		const keyToUse = newChild.key ?? index;
		const before = existingChildren.get(keyToUse);

		// 1. 文本节点
		if (typeof newChild === 'string' || typeof newChild === 'number') {
			return updateTextNode(before, newChild, keyToUse, existingChildren);
		}

		// 2. 忽略空节点
		if (typeof newChild !== 'object' || newChild === null) {
			return null;
		}
		// 3. ReactElement
		// 	[
		//     'Hello',             // string
		//     123,                 // number
		//     AppElement,          // ReactElement
		//     FragmentElement,     // ReactElement
		//     [Item1, Item2],      // Array
		//     PortalObject,        // ReactPortal
		//     false,               // boolean
		//     null                 // null
		// ]
		switch (newChild.$$typeof) {
			case REACT_ELEMENT_TYPE:
				return updateElement(
					returnFiber,
					before,
					newChild,
					keyToUse,
					existingChildren
				);
			default:
				break;
		}

		// 数组类型的element，如：<ul>{[<li/>, <li/>]}</ul>
		if (Array.isArray(newChild)) {
			return updateFragment(
				returnFiber,
				before,
				newChild,
				keyToUse,
				existingChildren
			);
		}
		return null;
	}

	function updateTextNode(
		before: FiberNode | undefined,
		content: string | number,
		key: Key,
		existingChildren: ExistingChildren
	) {
		const pendingProps = { content: String(content) };
		if (before && before.tag === HostText) {
			existingChildren.delete(key);
			return useFiber(before, pendingProps);
		}
		return new FiberNode(HostText, pendingProps, null);
	}

	function updateElement(
		returnFiber: FiberNode,
		before: FiberNode | undefined,
		newChild: ReactElementType,
		key: Key,
		existingChildren: ExistingChildren
	) {
		if (newChild.type === REACT_FRAGMENT_TYPE) {
			return updateFragment(
				returnFiber,
				before,
				newChild.props.children,
				key,
				existingChildren
			);
		}
		// 复用要求 type 一致；只看 tag 会把同位置的任意宿主节点错当同一个元素。
		if (before && before.type === newChild.type) {
			existingChildren.delete(key);
			return useFiber(before, newChild.props);
		}
		return createFiberFromElement(newChild);
	}

	function updateFragment(
		returnFiber: FiberNode,
		before: FiberNode | undefined,
		newChild: any,
		key: Key,
		existingChildren: ExistingChildren
	) {
		if (before && before.tag === Fragment) {
			existingChildren.delete(key);
			return useFiber(before, newChild);
		}

		// 数字只用于 Map 查找，不把下标写成显式 key。
		return createFiberFromFragment(
			newChild,
			typeof key === 'number' ? null : key
		);
	}

	function useFiber(fiber: FiberNode, newProps: Props) {
		const clone = createWorkInProgress(fiber, newProps);
		clone.index = 0;
		clone.sibling = null;
		return clone;
	}

	function deleteChild(fiber: FiberNode, childToDelete: FiberNode) {
		if (!shouldTrackSideEffects) return;
		const deletions = fiber.deletions;
		if (deletions === null) {
			fiber.deletions = [childToDelete];
			fiber.flags |= ChildDeletion;
		} else {
			deletions.push(childToDelete);
		}
	}

	function deleteRemainingChildren(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null
	): void {
		if (!shouldTrackSideEffects) return;
		let childToDelete = currentFiber;
		while (childToDelete !== null) {
			deleteChild(returnFiber, childToDelete);
			childToDelete = childToDelete.sibling;
		}
	}

	return function reconcilechildrenFibers(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null,
		newChild: ReactElementType
	) {
		const isUnkeyedTopLevelFragment =
			typeof newChild === 'object' &&
			newChild !== null &&
			newChild.type === REACT_FRAGMENT_TYPE &&
			newChild.key === null;
		if (isUnkeyedTopLevelFragment) {
			newChild = newChild.props.children;
		}

		if (typeof newChild === 'object' && newChild !== null) {
			if (Array.isArray(newChild)) {
				return reconcileChildrenArray(returnFiber, currentFiber, newChild);
			}

			switch (newChild.$$typeof) {
				case REACT_ELEMENT_TYPE:
					return placeSingleChild(
						reconcileSingElement(returnFiber, currentFiber, newChild)
					);
				default:
					if (__DEV__) {
						console.warn('未实现的 reconcile 类型', newChild);
					}
					break;
			}
		}

		// 多个 Element 节点
		if (Array.isArray(newChild)) {
			// TODO: 暂时不处理
			if (__DEV__) {
				console.warn('未实现的 reconcile 类型', newChild);
			}
		}

		// 文本节点
		if (typeof newChild === 'string' || typeof newChild === 'number') {
			return placeSingleChild(
				reconcileSingleTextNode(returnFiber, currentFiber, newChild)
			);
		}

		if (newChild === null || typeof newChild === 'boolean') {
			deleteRemainingChildren(returnFiber, currentFiber);
			return null;
		}

		console.warn('未实现的 reconcile 类型', newChild);
		return null;
	};
}

// 组件的更新阶段中，追踪副作用
export const reconcileChildFibers = ChildReconciler(true);

// 首屏渲染阶段中不追踪副作用，只对根节点执行一次 DOM 插入操作
export const mountChildFibers = ChildReconciler(false);
