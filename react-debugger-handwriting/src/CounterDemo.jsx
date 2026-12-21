/** @jsxRuntime classic */
import * as React from 'react';

export function CounterDemo() {
	const [count, setCount] = React.useState(0);
	const [time, setTime] = React.useState(100);

	function increment() {
		setCount((count) => count + 1);
		setTime((time) => time + 1);
	}

	function onClickCapture(e) {
		console.log(e, 'capture');
	}

	// setCount(count + 1);
	// setTime(time + 1);
	// setCount(2);
	// setTime(102);

	return (
		<div onClick={increment} onClickCapture={onClickCapture}>
			{'conut:' + count + '-time:' + time}
		</div>
	);
}
