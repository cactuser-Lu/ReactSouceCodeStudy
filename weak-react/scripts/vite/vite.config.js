import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import replace from '@rollup/plugin-replace';
import { resolvePkgPath } from '../rollup/utils';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig({
	// replace 插件用于定义全局变量 __DEV__ 并将其设置为 true，同时 preventAssignment 选项防止了对这个变量的重新赋值。
	plugins: [
		react(),
		replace({ __DEV__: true, preventAssignment: true }),
		{
			name: 'use-local-react-source',
			config: {
				order: 'post',
				handler({ optimizeDeps }) {
					// 用工作区的 mini React 源码，React 插件默认加入的 npm 包入口不适用于这里。
					if (optimizeDeps?.include) {
						optimizeDeps.include = optimizeDeps.include.filter(
							(id) => id !== 'react' && id !== 'react-dom' && !id.startsWith('react/')
						);
					}
				}
			}
		}
	],
	resolve: {
		// 包路径重定向
		alias: [
			{
				find: 'react',
				replacement: resolvePkgPath('react')
			},
			{
				find: 'react-dom/client',
				replacement: resolvePkgPath('react-dom')
			},
			{
				find: 'react-reconciler',
				replacement: resolvePkgPath('react-reconciler')
			},
			{
				find: 'shared',
				replacement: resolvePkgPath('shared')
			},
			{
				find: 'hostConfig',
				replacement: path.resolve(
					resolvePkgPath('react-dom'),
					'./src/hostConfig.ts'
				)
			}
		]
	}
});
