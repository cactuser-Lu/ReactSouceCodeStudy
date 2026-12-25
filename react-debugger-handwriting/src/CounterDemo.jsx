/** @jsxRuntime classic */
import * as React from 'react';

export function CounterDemo() {
	const [count, setCount] = React.useState(0);
	const [time, setTime] = React.useState(100);

	function increment() {
		setCount((count) => count + 1);
		setCount((count) => count + 1);
		setCount((count) => count + 1);
		// setTime(time + 1);
	}

	function onClickCapture(e) {
		console.log(e, 'capture');
	}

	// setCount(count + 1);
	// setTime(time + 1);
	// setCount(2);
	// setTime(102);
	//{'conut:' + count + '-time:' + time}

	return (
		<div onClick={increment} onClickCapture={onClickCapture}>
			{/* {count ? 'conut:' + count : '-time:' + time} */}
			{/* {count >= 0 && <div>A</div>}
			{count === 0 && <div>B</div>}
			{count === 0 && <div>C</div>} */}
			{count}

			{/* {count === 0 ? (
				<ul>
					<li key="A">A</li>
					<li key="B">B</li>
					<li key="C">C</li>
				</ul>
			) : (
				<ul>
					<li key="B">B!</li>
					<li key="D">D</li>
					<li key="A">A</li>
				</ul>
			)} */}
		</div>
	);
}
