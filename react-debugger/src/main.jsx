import { createRoot } from 'react-dom/client';
import DiffDemo from './demo/DiffDemo';

// 断点 1：createRoot —— 调用栈从这里进入 ReactDOMRoot / react-reconciler
const root = createRoot(document.getElementById('root'));
// 断点 2：render —— 递归进入 beginWork / completeWork / commitWork
root.render(<DiffDemo />);
