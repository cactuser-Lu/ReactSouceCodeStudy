/** @jsxRuntime classic */
import * as React from 'react';

export function MutiDemo() {
	const [num, setNum] = React.useState(0);

	const list =
		num % 2 === 0 ? ['A', 'B', 'C', 'D', 'E'] : ['C', 'A', 'F', 'D', 'B'];

	return (
		<ul onClick={() => setNum(num + 1)}>
			{list.map((item) => (
				<li key={item}>{item}</li>
			))}
		</ul>
	);
}
