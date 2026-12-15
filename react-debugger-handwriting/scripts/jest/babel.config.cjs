// jest 专用 babel 配置：把 TS 剥离类型、把 JSX 编译为 React.createElement
// 注意：放在 scripts/jest 下并通过 jest transform 的 configFile 指定，
// 避免被 @vitejs/plugin-react 读取后影响 dev/build 流程
module.exports = {
	presets: [
		['@babel/preset-env', { targets: { node: 'current' } }],
		'@babel/preset-typescript'
	],
	plugins: [
		[
			'@babel/plugin-transform-react-jsx',
			{ runtime: 'classic', throwIfNamespace: false }
		]
	]
};
