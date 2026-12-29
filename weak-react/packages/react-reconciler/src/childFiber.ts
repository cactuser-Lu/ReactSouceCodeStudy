// packages/react-reconciler/src/childFiber.ts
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
	// 处理单个 Element 节点的情况
	// 对比 currentFiber 与 ReactElement（通过 key 进行 diff 对比）
	// 生成 workInProgress FiberNode
	function reconcileSingleElement(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null,
		element: ReactElementType
	) {
		const isFragment = element.type === REACT_FRAGMENT_TYPE;
		// 从数组切到单节点时，匹配项可能在旧兄弟链的中间。
		while (currentFiber !== null) {
			if (currentFiber.key !== element.key) {
				deleteChild(returnFiber, currentFiber);
				currentFiber = currentFiber.sibling;
				continue;
			}
			const sameType = isFragment
				? currentFiber.tag === Fragment
				: currentFiber.type === element.type;
			if (sameType) {
				const props = isFragment ? element.props.children : element.props;
				const existing = useFiber(currentFiber, props);
				existing.return = returnFiber;
				deleteRemainingChildren(returnFiber, currentFiber.sibling);
				return existing;
			}
			deleteRemainingChildren(returnFiber, currentFiber);
			break;
		}
		// 根据 DOM 节点创建新的 Fiber 节点
		let fiber;
		if (isFragment) {
			fiber = createFiberFromFragment(element.props.children, element.key);
		} else {
			fiber = createFiberFromElement(element);
		}
		// 父节点
		fiber.return = returnFiber;
		return fiber;
	}

	// 处理文本节点的情况
	// 对比 currentFiber 与 ReactElement（通过 key 进行 diff 对比，此处先省略）
	// 生成 workInProgress FiberNode
	function reconcileSingleTextNode(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null,
		content: string | number
	) {
		if (currentFiber !== null && currentFiber.tag === HostText) {
			const existing = useFiber(currentFiber, { content });
			existing.return = returnFiber;
			deleteRemainingChildren(returnFiber, currentFiber.sibling);
			return existing;
		}
		deleteRemainingChildren(returnFiber, currentFiber);
		const fiber = new FiberNode(HostText, { content }, null);
		// 父节点
		fiber.return = returnFiber;
		return fiber;
	}

	// 为 Fiber 节点添加更新 flags
	function placeSingleChild(fiber: FiberNode) {
		// 首屏渲染且追踪副作用时，才添加更新 flags
		if (shouldTrackSideEffects && fiber.alternate === null) {
			fiber.flags |= Placement;
		}
		return fiber;
	}

	// 复用 Fiber 节点
	function useFiber(fiber: FiberNode, pendingProps: Props): FiberNode {
		const clone = createWorkInProgress(fiber, pendingProps);
		clone.index = 0;
		clone.sibling = null;
		return clone;
	}

	// 从父节点中删除指定的子节点
	function deleteChild(returnFiber: FiberNode, childToDelete: FiberNode): void {
		if (!shouldTrackSideEffects) {
			return;
		}
		const deletions = returnFiber.deletions;
		if (deletions === null) {
			returnFiber.deletions = [childToDelete];
			returnFiber.flags |= ChildDeletion;
		} else {
			deletions.push(childToDelete);
		}
	}

	// 删除当前节点的所有兄弟节点
	function deleteRemainingChildren(
		returnFiber: FiberNode,
		currentFirstChild: FiberNode | null
	): void {
		if (!shouldTrackSideEffects) return;
		let childToDelete = currentFirstChild;
		while (childToDelete !== null) {
			deleteChild(returnFiber, childToDelete);
			childToDelete = childToDelete.sibling;
		}
	}

	// 协调新旧子元素数组差异
	function reconcileChildrenArray(
		returnFiber: FiberNode,
		currentFirstChild: FiberNode | null,
		newChild: any[]
	) {
		// 最后一个可复用 Fiber 在 current 中的 index
		let lastPlacedIndex: number = 0;
		// 创建的第一个新 Fiber
		let firstNewFiber: FiberNode | null = null;
		// 创建的最后一个新 Fiber
		let lastNewFiber: FiberNode | null = null;

		// 1. 将 current 中所有同级 Fiber 节点保存在 Map 中
		const existingChildren: ExistingChildren = new Map();
		let current = currentFirstChild;
		while (current !== null) {
			// 显式 key 为字符串，未指定 key 时用数字位置，避免 0 与 "0" 冲突。
			const keyToUse = current.key ?? current.index;
			existingChildren.set(keyToUse, current);
			current = current.sibling;
		}

		// 2. 遍历 newChild 数组，判断是否可复用
		for (let i = 0; i < newChild.length; i++) {
			const after = newChild[i];
			const newFiber = updateFromMap(returnFiber, existingChildren, i, after);

			if (newFiber === null) {
				continue;
			}

			// 3. 标记插入或移动
			newFiber.index = i;
			newFiber.return = returnFiber;

			if (lastNewFiber === null) {
				lastNewFiber = newFiber;
				firstNewFiber = newFiber;
			} else {
				lastNewFiber.sibling = newFiber;
				lastNewFiber = lastNewFiber.sibling;
			}

			if (!shouldTrackSideEffects) {
				continue;
			}

			const current = newFiber.alternate;
			if (current !== null) {
				const oldIndex = current.index;
				if (oldIndex < lastPlacedIndex) {
					// 标记移动
					newFiber.flags |= Placement;
					continue;
				} else {
					// 不移动
					lastPlacedIndex = oldIndex;
				}
			} else {
				// 首屏渲染阶段，标记插入
				newFiber.flags |= Placement;
			}
		}

		// 4. 将 Map 中剩下的标记为删除
		existingChildren.forEach((fiber) => {
			deleteChild(returnFiber, fiber);
		});

		return firstNewFiber;
	}

	// 根据当前 Fiber 节点和新的子元素创建或复用 Fiber 节点
	function updateFromMap(
		returnFiber: FiberNode,
		existingChildren: ExistingChildren,
		index: number,
		element: any
	): FiberNode | null {
		if (
			element === null ||
			element === undefined ||
			typeof element === 'boolean'
		) {
			return null;
		}
		const keyToUse = element.key ?? index;
		const before = existingChildren.get(keyToUse);

		// HostText
		if (typeof element === 'string' || typeof element === 'number') {
			// 可复用，复用旧的 Fiber 节点
			if (before && before.tag === HostText) {
				existingChildren.delete(keyToUse);
				return useFiber(before, { content: element + '' });
			}
			// 不可复用，创建新的 Fiber 节点
			return new FiberNode(HostText, { content: element + '' }, null);
		}

		// HostComponent
		if (typeof element === 'object' && element !== null) {
			switch (element.$$typeof) {
				case REACT_ELEMENT_TYPE:
					if (element.type === REACT_FRAGMENT_TYPE) {
						return updateFragment(
							returnFiber,
							before,
							element.props.children,
							keyToUse,
							existingChildren
						);
					}
					// 可复用，复用旧的 Fiber 节点
					if (before && before.type === element.type) {
						existingChildren.delete(keyToUse);
						return useFiber(before, element.props);
					}
					// 不可复用，创建新的 Fiber 节点
					return createFiberFromElement(element);

				default:
					break;
			}
		}

		// 数组类型的 ReactElement，如：<ul>{[<li/>, <li/>]}</ul>
		if (Array.isArray(element)) {
			return updateFragment(
				returnFiber,
				before,
				element,
				keyToUse,
				existingChildren
			);
		}
		return null;
	}

	// 复用或新建 Fragment
	function updateFragment(
		returnFiber: FiberNode,
		current: FiberNode | undefined,
		elements: Props,
		key: Key,
		existingChildren: ExistingChildren
	) {
		let fiber;
		if (!current || current.tag !== Fragment) {
			// 数字只用于 Map 查找，不把下标写成显式 key。
			fiber = createFiberFromFragment(
				elements,
				typeof key === 'number' ? null : key
			);
		} else {
			existingChildren.delete(key);
			fiber = useFiber(current, elements);
		}
		fiber.return = returnFiber;
		return fiber;
	}

	// 闭包，根据 shouldTrackSideEffects 返回不同 reconcileChildFibers 的实现
	return function reconcileChildFibers(
		returnFiber: FiberNode,
		currentFiber: FiberNode | null,
		newChild?: any
	) {
		// 判断 Fragment
		const isUnkeyedTopLevelFragment =
			typeof newChild === 'object' &&
			newChild !== null &&
			newChild.type === REACT_FRAGMENT_TYPE &&
			newChild.key === null;
		if (isUnkeyedTopLevelFragment) {
			newChild = newChild.props.children;
		}

		// 判断当前 fiber 的类型
		// 单个 Element 节点
		if (typeof newChild === 'object' && newChild !== null) {
			// 处理多个 ReactElement 节点的情况
			if (Array.isArray(newChild)) {
				return reconcileChildrenArray(returnFiber, currentFiber, newChild);
			}

			switch (newChild.$$typeof) {
				// 表示普通的 React 元素，即通过 JSX 创建的组件或 DOM 元素
				case REACT_ELEMENT_TYPE:
					return placeSingleChild(
						reconcileSingleElement(returnFiber, currentFiber, newChild)
					);
				default:
					if (__DEV__) {
						console.warn('未实现的 reconcile 类型', newChild);
					}
					break;
			}
		}

		// 文本节点
		if (typeof newChild === 'string' || typeof newChild === 'number') {
			return placeSingleChild(
				reconcileSingleTextNode(returnFiber, currentFiber, newChild)
			);
		}

		// default 情况，删除旧的 Fiber 节点
		if (currentFiber !== null) {
			deleteRemainingChildren(returnFiber, currentFiber);
		}

		if (
			__DEV__ &&
			newChild !== null &&
			newChild !== undefined &&
			typeof newChild !== 'boolean'
		) {
			console.warn('未实现的 reconcile 类型', newChild);
		}
		return null;
	};
}

// 组件的更新阶段中，追踪副作用
export const reconcileChildFibers = ChildReconciler(true);

// 首屏渲染阶段中不追踪副作用，只对根节点执行一次 DOM 插入操作
export const mountChildFibers = ChildReconciler(false);
