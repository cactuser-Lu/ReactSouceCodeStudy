/** @jsxRuntime classic */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { CounterDemo } from './CounterDemo';
import { MutiDemo } from './MutiDemo';

const container = document.getElementById('root');
const root = createRoot(container);

root.render(
	<div key="A">
		<div>1</div>
		<div>2</div>
	</div>
);
