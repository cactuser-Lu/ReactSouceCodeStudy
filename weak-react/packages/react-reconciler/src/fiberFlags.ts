export type Flags = number;

export const NoFlags = 0b0000000; // 0，表示没有任何副作用
export const PerformedWork = 0b0000001; // 1，表示执行过更新
export const Placement = 0b0000010; // 2，表示节点被插入
export const Update = 0b0000100; // 4，表示节点被更新
export const ChildDeletion = 0b0001000; // 8，表示子节点被删除

// Mutation 清理旧布局，Layout 再建立新布局。
export const LayoutEffect = 0b0100000;
export const LayoutMask = LayoutEffect;
export const MutationMask = Placement | Update | ChildDeletion | LayoutEffect;

// Fiber 节点本次更新存在副作用
export const PassiveEffect = 0b0010000;
// 挂载、未传依赖或依赖变化时处理副作用，删除组件时执行清理
export const PassiveMask = PassiveEffect | ChildDeletion;
