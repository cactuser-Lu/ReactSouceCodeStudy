/** @jsxRuntime classic */
import * as React from 'react';

export function EffectDemo() {
	const [running, setRunning] = React.useState(false);
	const [seconds, setSeconds] = React.useState(0);

	React.useEffect(() => {
		if (!running) return;

		const intervalId = window.setInterval(() => {
			setSeconds((current) => current + 1);
		}, 1000);
		return () => window.clearInterval(intervalId);
	}, [running]);

	return (
		<section>
			<header>
				<h2>useEffect 计时器</h2>
			</header>
			<div>
				<output>{`${seconds} 秒`}</output>
				<button onClick={() => setRunning((current) => !current)}>
					{running ? '暂停计时' : '开始计时'}
				</button>
			</div>
			<p>开始时创建定时器，暂停时由 effect 的清理函数停止它。</p>
		</section>
	);
}
