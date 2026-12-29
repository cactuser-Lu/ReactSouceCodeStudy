/** @jsxRuntime classic */
import * as React from 'react';
import ReactDOM from 'react-dom/client';
import { EffectDemo } from './demo/EffectDemo';
import { LayoutEffectDemo } from './demo/LayoutEffectDemo';
import { StateInputDemo } from './demo/StateInputDemo';
import { TaskListDemo } from './demo/TaskListDemo';
import './style.css';

const container = document.getElementById('root') as HTMLElement;
ReactDOM.createRoot(container).render(
	<main>
		<h1>weak-react 实验页</h1>
		<TaskListDemo />
		<StateInputDemo />
		<EffectDemo />
		<LayoutEffectDemo />
	</main>
);
