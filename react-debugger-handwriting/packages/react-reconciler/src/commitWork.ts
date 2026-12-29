// weak-react\packages\react-reconciler\src\commitWork.ts

import {
	Container,
	Instance,
	appendChildToContainer,
	commitUpdate,
	insertChildToContainer,
	removeChild
} from 'hostConfig';
import { FiberNode, FiberRootNode, PendingPassiveEffects } from './fiber';
import {
	ChildDeletion,
	MutationMask,
	NoFlags,
	PassiveEffect,
	PassiveMask,
	Placement,
	Update
} from './fiberFlags';
import {
	Fragment,
	FunctionComponent,
	HostComponent,
	HostRoot,
	HostText
} from './workTags';
import { EffectTags, HookHasEffect, Layout, Passive } from './hookEffectTags';
import { Effect, FCUpdateQueue } from './fiberHooks';

// 用于追踪当前需要处理的Fiber节点
let nextEffect: FiberNode | null = null;

export const commitMutationEffects = (
	finishedWork: FiberNode,
	root: FiberRootNode
) => {
	nextEffect = finishedWork;

	while (nextEffect !== null) {
		const child: FiberNode | null = nextEffect.child;

		if (
			(nextEffect.subtreeFlags & (MutationMask | PassiveMask)) !== NoFlags &&
			child !== null
		) {
			nextEffect = child;
		} else {
			up: while (nextEffect !== null) {
				commitMutationEffectsOnFiber(nextEffect, root);

				const sibling: FiberNode | null = nextEffect.sibling;
				if (sibling !== null) {
					nextEffect = sibling;
					break up;
				}
				nextEffect = nextEffect.return;
			}
		}
	}
};

function commitMutationEffectsOnFiber(
	finishedWork: FiberNode,
	root: FiberRootNode
) {
	const flags = finishedWork.flags;
	if ((flags & Placement) !== NoFlags) {
		commitPlacement(finishedWork);
		finishedWork.flags &= ~Placement;
	}
	if ((flags & ChildDeletion) !== NoFlags) {
		const deletions = finishedWork.deletions;
		if (deletions !== null) {
			deletions.forEach((childToDelete) => {
				commitDeletion(childToDelete, root);
			});
		}
		finishedWork.flags &= ~ChildDeletion;
	}
	if ((flags & Update) !== NoFlags) {
		commitUpdate(finishedWork);
		finishedWork.flags &= ~Update;
	}
	if ((flags & PassiveEffect) !== NoFlags) {
		commitPassiveEffect(finishedWork, root, 'update');
		finishedWork.flags &= ~PassiveEffect;
	}
}

const commitDeletion = (childToDelete: FiberNode, root: FiberRootNode) => {
	console.log('执行 Deletion 操作', childToDelete);

	const hostParent = getHostParent(childToDelete);
	const rootChildrenToDelete: FiberNode[] = [];

	const umCb = (unmountFiber: FiberNode) => {
		switch (unmountFiber.tag) {
			case HostComponent:
			case HostText:
				// 只删除同一宿主父节点下的顶层 DOM，内部后代会随父节点一起移除。
				if (getHostParent(unmountFiber) === hostParent) {
					rootChildrenToDelete.push(unmountFiber);
				}
				return;
			case Fragment:
				return;
			case FunctionComponent: {
				// Layout effect 的清理必须同步执行；Passive 清理交给微任务批量处理。
				const lastEffect = (unmountFiber.updateQueue as FCUpdateQueue<any>)
					?.lastEffect as Effect | null;
				if (lastEffect !== null && lastEffect !== undefined) {
					commitHookEffectListUnmount(Layout, lastEffect);
				}
				commitPassiveEffect(unmountFiber, root, 'unmount');
				return;
			}
			default:
				console.warn('这个删除还没有实现');
		}
	};

	commitNestUnmounts(childToDelete, umCb);

	if (hostParent !== null) {
		for (const node of rootChildrenToDelete) {
			removeChild(node.stateNode, hostParent);
		}
	}
	// setter 捕获的是挂载时的 Fiber，可能位于 alternate 一侧，两侧都要断链。
	if (childToDelete.alternate !== null) {
		childToDelete.alternate.return = null;
	}
	childToDelete.return = null;
	childToDelete.child = null;
};

const commitNestUnmounts = (
	root: FiberNode,
	onCommitUnmount: (unmountFiber: FiberNode) => void
) => {
	let node = root;
	while (true) {
		onCommitUnmount(node);

		if (node.child !== null) {
			node.child.return = node;
			node = node.child;
			continue;
		}

		if (node === root) return;

		while (node.sibling === null) {
			if (node.return === null || node.return === root) return;
			node = node.return;
		}

		node.sibling.return = node.return;
		node = node.sibling;
	}
};

const commitPassiveEffect = (
	fiber: FiberNode,
	root: FiberRootNode,
	type: keyof PendingPassiveEffects
) => {
	if (
		fiber.tag !== FunctionComponent ||
		(type === 'update' && (fiber.flags & PassiveEffect) === NoFlags)
	) {
		return;
	}

	const updateQueue = fiber.updateQueue as FCUpdateQueue<any>;

	if (updateQueue !== null) {
		if (updateQueue.lastEffect === null) {
			console.warn('commitPassiveEffect: updateQueue.lastEffect is null');
		} else {
			root.pendingPassiveEffects[type].push(updateQueue.lastEffect as Effect);
		}
	}
};

function commitHookEffectList(
	tags: EffectTags,
	lastEffect: Effect,
	callback: (effect: Effect) => void
) {
	let effect = lastEffect.next as Effect;
	do {
		if ((effect.tag & tags) === tags) {
			callback(effect);
		}
		effect = effect.next as Effect;
	} while (effect !== lastEffect.next);
}

export function commitHookEffectListUnmount(
	tags: EffectTags,
	lastEffect: Effect
) {
	commitHookEffectList(tags, lastEffect, (effect) => {
		const destroy = effect.destroy;
		if (typeof destroy === 'function') {
			destroy();
		}
		effect.tag &= ~HookHasEffect;
	});
}

// 组件卸载时，触发所有上次更新的 destroy
export function commitHookEffectListDestory(
	tags: EffectTags,
	lastEffect: Effect
) {
	commitHookEffectList(tags, lastEffect, (effect) => {
		const destroy = effect.destroy;
		if (typeof destroy === 'function') {
			destroy();
		}
	});
}

// 组件卸载时，触发所有这次更新的 create
export function commitHookEffectListCreate(
	tags: EffectTags,
	lastEffect: Effect
) {
	commitHookEffectList(tags, lastEffect, (effect) => {
		const create = effect.create;
		if (typeof create === 'function') {
			effect.destroy = create();
		}
	});
}

// 执行 DOM 插入操作，将 FiberNode 对应的 DOM 插入 parent DOM 中
const commitPlacement = (finishedWork: FiberNode) => {
	console.log('执行 Placement 操作', finishedWork);

	const hostParent = getHostParent(finishedWork);
	const sibling = getHostSibiling(finishedWork);
	if (hostParent !== null) {
		appendPlacementNodeIntoContainer(finishedWork, hostParent, sibling);
	}
};

const getHostSibiling = (finishedWork: FiberNode) => {
	let node = finishedWork;
	findSibling: while (true) {
		while (node.sibling === null) {
			const parent = node.return;
			// 到达宿主边界仍没有兄弟，说明锚点不存在，追加到末尾。
			if (
				parent === null ||
				parent.tag === HostComponent ||
				parent.tag === HostRoot
			) {
				return null;
			}
			node = parent;
		}

		node.sibling.return = node.return;
		node = node.sibling;

		while (node.tag !== HostComponent && node.tag !== HostText) {
			if ((node.flags & Placement) !== NoFlags) {
				continue findSibling;
			}

			if (node.child === null) {
				continue findSibling;
			} else {
				node.child.return = node;
				node = node.child;
			}
		}
		if ((node.flags & Placement) === NoFlags) return node.stateNode;
	}
};

const getHostParent = (filber: FiberNode): Container | null => {
	let parent = filber.return;
	while (parent !== null) {
		const parentTag = parent.tag;

		if (parentTag === HostRoot) {
			return (parent.stateNode as FiberRootNode).container;
		}

		if (parentTag === HostComponent) {
			return parent.stateNode as Container;
		} else {
			parent = parent.return;
		}
	}
	if (__DEV__) {
		console.warn('未找到 host parent', filber);
	}

	return null;
};

const appendPlacementNodeIntoContainer = (
	finishedWork: FiberNode,
	hostParent: Container,
	before?: Instance
) => {
	if (finishedWork.tag === HostComponent || finishedWork.tag === HostText) {
		if (before) {
			insertChildToContainer(finishedWork.stateNode, hostParent, before);
		} else {
			appendChildToContainer(finishedWork.stateNode, hostParent);
		}
	} else {
		const child = finishedWork.child;
		if (child !== null) {
			appendPlacementNodeIntoContainer(child, hostParent, before);
			let sibling = child.sibling;
			while (sibling !== null) {
				appendPlacementNodeIntoContainer(sibling, hostParent, before);
				sibling = sibling.sibling;
			}
		}
	}
};
