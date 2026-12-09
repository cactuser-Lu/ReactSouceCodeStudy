/** @jsxRuntime classic */
import * as React from 'react';
import { createRoot } from 'react-dom/client';

const container = document.getElementById('root');
const root = createRoot(container);

const element = (
	<div>
		<span>1</span>
		<span>2</span>
	</div>
);

root.render(element);
