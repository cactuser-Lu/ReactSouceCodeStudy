/** @jsxRuntime classic */
import * as React from 'react';

export function StateInputDemo() {
	const [count, setCount] = React.useState(0);

	return (
		<section>
			<header>
				<h2>useState 输入框</h2>
			</header>
			<div>
				<label>
					<span>当前数字</span>
					<input value={count} readOnly />
				</label>
				<button onClick={() => setCount((current) => current + 1)}>+1</button>
			</div>
		</section>
	);
}
