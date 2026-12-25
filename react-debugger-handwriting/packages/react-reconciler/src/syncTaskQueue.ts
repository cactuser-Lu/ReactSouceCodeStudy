import { scheduleMicroTask } from 'hostConfig';

type SyncTask = () => void;
let syncQueue: SyncTask[] | null = null;
let isFlushingSyncQueue = false;

export function scheduleSyncCallback(callback: SyncTask) {
	if (syncQueue === null) {
		syncQueue = [callback];
		scheduleMicroTask(flushSyncCallback);
	} else {
		syncQueue.push(callback);
	}
}

export function flushSyncCallback() {
	if (syncQueue === null || isFlushingSyncQueue) return;

	const queue = syncQueue;
	isFlushingSyncQueue = true;

	let i = 0;

	try {
		for (; i < queue.length; i++) {
			queue[i]();
		}
		syncQueue = null;
	} catch (err) {
		syncQueue = queue.slice(i + 1);
		if (syncQueue.length) scheduleMicroTask(flushSyncCallback);
		else syncQueue = null;
		throw err;
	} finally {
		isFlushingSyncQueue = false;
	}
}
