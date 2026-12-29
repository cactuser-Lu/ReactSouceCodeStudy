/** @jsxRuntime classic */
import * as React from 'react';

export function EffectDemo() {
	const [count, setCount] = React.useState(0);

	React.useEffect(() => {
		console.log('A create', count);

		return () => console.log('A destroy', count);
	}, []);

	React.useEffect(() => {
		console.log('B create', count);

		return () => console.log('B destroy', count);
	}, [count]);

	React.useEffect(() => {
		console.log('C create', count);

		return () => console.log('C destroy', count);
	});

	return <button onClick={() => setCount(count + 1)}>{count}</button>;
}
