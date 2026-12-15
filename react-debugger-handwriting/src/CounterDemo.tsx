/** @jsxRuntime classic */
import * as React from 'react';

export function CounterDemo() {
	const [count, setCount] = React.useState(0);

	function increment() {
		setCount(count + 1);
	}

	setCount(count + 1);
	setCount(2);

	return (
		<div>
			<p>count: {count}</p>
			<button onClick={increment}>+1</button>
		</div>
	);
}
