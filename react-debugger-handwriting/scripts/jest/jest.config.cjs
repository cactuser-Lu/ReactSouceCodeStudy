// Jest 配置：镜像 vite.config.js 的 resolve.alias，
// 让测试直接跑 packages 下的本地 React 源码
const path = require('path');

module.exports = {
	rootDir: path.resolve(__dirname, '../..'),
	// 模拟浏览器环境，renderIntoDocument 等测试工具依赖 DOM
	testEnvironment: 'jsdom',
	transform: {
		'^.+\\.[jt]sx?$': [
			'babel-jest',
			{ configFile: path.resolve(__dirname, 'babel.config.cjs') }
		]
	},
	// 与 vite alias 保持一致：react / react-dom / shared / hostConfig 都指向本地源码
	moduleNameMapper: {
		'^react-dom/test-utils$': '<rootDir>/packages/react-dom/test-utils.ts',
		'^react-dom/client$': '<rootDir>/packages/react-dom/index.ts',
		'^react-dom$': '<rootDir>/packages/react-dom/index.ts',
		'^react/(.*)$': '<rootDir>/packages/react/$1',
		'^react$': '<rootDir>/packages/react/index.ts',
		'^react-reconciler/(.*)$': '<rootDir>/packages/react-reconciler/$1',
		'^shared/(.*)$': '<rootDir>/packages/shared/$1',
		'^hostConfig$': '<rootDir>/packages/react-dom/src/hostConfig.ts'
	},
	moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json']
};
