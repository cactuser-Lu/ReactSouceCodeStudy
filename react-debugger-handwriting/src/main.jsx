/** @jsxRuntime classic */
import * as React from 'react';
import { createRoot } from 'react-dom/client';

const container = document.getElementById('root');
const root = createRoot(container);

const element = (
	<div>
		<span>
			<p>000300</p>
		</span>
	</div>
);

root.render(element);
