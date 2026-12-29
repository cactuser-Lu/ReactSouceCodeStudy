// 同步的任务队列
let syncQueue: ((...args: any) => void)[] | null = null;
let isFlushingSyncQueue: boolean = false;

// 调度同步的回调函数
export function scheduleSyncCallback(callback: (...args: any) => void) {
	if (syncQueue === null) {
		syncQueue = [callback];
	} else {
		syncQueue.push(callback);
	}
}

// 遍历执行同步的回调函数
export function flushSyncCallback() {
	if (!isFlushingSyncQueue && syncQueue) {
		const queue = syncQueue;
		isFlushingSyncQueue = true;
		let i = 0;
		try {
			// Layout 中的 setState 会追加任务，每次都读取最新长度。
			for (; i < queue.length; i++) {
				queue[i]();
			}
			syncQueue = null;
		} catch (e) {
			// 每个根回调都预约了微任务，后续刷新继续处理尚未执行的任务。
			const remaining = queue.slice(i + 1);
			syncQueue = remaining.length > 0 ? remaining : null;
			throw e;
		} finally {
			isFlushingSyncQueue = false;
		}
	}
}
