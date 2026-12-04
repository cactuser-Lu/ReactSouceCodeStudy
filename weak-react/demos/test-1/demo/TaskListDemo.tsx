/** @jsxRuntime classic */
import * as React from 'react';

type Task = {
	id: number;
	title: string;
};

const initialTasks: Task[] = [
	{ id: 1, title: '看看 JSX 怎么生成元素' },
	{ id: 2, title: '跟一次 useState 更新' },
	{ id: 3, title: '观察列表 Diff 如何移动节点' }
];

function TaskRow({
	task,
	onRemove
}: {
	task: Task;
	onRemove: (id: number) => void;
}) {
	const [completed, setCompleted] = React.useState(false);

	return (
		<li>
			<div>
				<small>{`#${task.id}`}</small>
				<strong>{task.title}</strong>
			</div>
			<div>
				<button onClick={() => setCompleted((current) => !current)}>
					{completed ? '已完成 · 撤销' : '标记完成'}
				</button>
				<button onClick={() => onRemove(task.id)}>删除</button>
			</div>
		</li>
	);
}

export function TaskListDemo() {
	const [taskList, setTaskList] = React.useState({
		tasks: initialTasks,
		nextId: 4
	});
	const { tasks } = taskList;

	function addTask() {
		setTaskList(({ tasks, nextId }) => ({
			tasks: [...tasks, { id: nextId, title: `新任务 ${nextId}` }],
			nextId: nextId + 1
		}));
	}

	function removeTask(id: number) {
		setTaskList((current) => ({
			...current,
			tasks: current.tasks.filter((task) => task.id !== id)
		}));
	}

	function reverseTasks() {
		setTaskList((current) => ({
			...current,
			tasks: [...current.tasks].reverse()
		}));
	}

	return (
		<section>
			<header>
				<div>
					<h2>任务清单</h2>
					<small>{`${tasks.length} 项任务`}</small>
				</div>
				<div>
					<button onClick={reverseTasks}>反转顺序</button>
					<button onClick={addTask}>新增任务</button>
				</div>
			</header>
			<p>试着标记一项完成，再反转顺序，看看状态会跟着哪条任务走。</p>
			<ul>
				{tasks.length > 0
					? tasks.map((task) => (
							<TaskRow key={task.id} task={task} onRemove={removeTask} />
						))
					: [<li key="empty">清单空了，可以新增一项任务。</li>]}
			</ul>
		</section>
	);
}
