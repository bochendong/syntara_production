import { createContext, useContext } from 'react';
import type { LocalCourseSummary } from '../domain/models';

export type AppNavigationPage =
  | 'chat'
  | 'problem-banks'
  | 'calendar'
  | 'store'
  | 'teach'
  | 'classroom'
  | 'admin'
  | 'game'
  | 'settings';

/** 全局页面入口。宽屏放在左侧细导航栏，手机和窄窗口放进抽屉。 */
export type AppNavigation = {
  active: AppNavigationPage;
  avatarUrl?: string;
  onOpenProblemBanks: () => void;
  onOpenCalendar: () => void;
  onOpenStore: () => void;
  /** 「游戏」页：沙盒期末战。手机上没有（undefined），iPad、电脑和网页版有。 */
  onOpenGame?: () => void;
  /** 提示过「去玩一把」但还没去：游戏入口上留一个小点。 */
  gameHint?: boolean;
  onOpenSettings: () => void;
  /** 老师打开班级，学生进入课堂。手机上没有（undefined）。 */
  onOpenClassroom?: () => void;
  /** 老师的「教学」页。不能开班的账号和手机上没有（undefined）。 */
  onOpenTeach?: () => void;
  /** 助教的教学入口只管理当前受指派的课程。 */
  assistantCourseId?: string;
  /** 测试服管理员控制台。只有管理员账号有。 */
  onOpenAdmin?: () => void;
  /** 侧栏课程条目菜单里的编辑、删除。 */
  onManageCourse?: (course: LocalCourseSummary, action: 'edit' | 'delete' | 'publish') => void;
};

export const AppNavigationContext = createContext<AppNavigation | null>(null);

export function useAppNavigation() {
  return useContext(AppNavigationContext);
}
