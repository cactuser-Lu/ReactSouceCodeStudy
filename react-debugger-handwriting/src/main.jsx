/** @jsxRuntime classic */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { CounterDemo } from './CounterDemo';
import { MutiDemo } from './MutiDemo';

const container = document.getElementById('root');
const root = createRoot(container);

root.render(<CounterDemo />);
