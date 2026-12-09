import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [
		react(),
		{
			name: 'use-local-react-source',
			config: {
				order: 'post',
				handler({ optimizeDeps }) {
					// 本地 React 只有练习入口，直接加载源码，方便打断点。
					if (optimizeDeps?.include) {
						optimizeDeps.include = optimizeDeps.include.filter(
							(id) =>
								id !== 'react' && id !== 'react-dom' && !id.startsWith('react/')
						);
					}
				}
			}
		}
	],
	// 练习入口会打印参数，构建时也需要执行这个 JSX 调用。
	esbuild: { jsxSideEffects: true },
	// 添加一些全局环境变量，防止运行时报错：xxx is not defined
	define: {
		__DEV__: true,
		__PROFILE__: true,
		__UMD__: true,
		__EXPERIMENTAL__: true
	},
	// 将相关包的路径重定向
	resolve: {
		alias: {
			react: fileURLToPath(new URL('./packages/react', import.meta.url)),
			'react-dom/client': fileURLToPath(
				new URL('./packages/react-dom/index.ts', import.meta.url)
			),
			'react-reconciler': fileURLToPath(
				new URL('./packages/react-reconciler', import.meta.url)
			),
			hostConfig: fileURLToPath(
				new URL('./packages/react-dom/src/hostConfig.ts', import.meta.url)
			),
			shared: fileURLToPath(new URL('./packages/shared', import.meta.url))
		}
	}
});
