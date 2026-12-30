import { useEffect, useRef } from 'react';
import { deskBus } from './bus';
import { mountBackdrop, backdropVariants } from './backdrop';
import { mountCompanion, companionCharacters, defaultCompanionLines } from './companion';
import { mountIcons, iconVariants } from './icons';
import { mountMonitor, monitorVariants } from './monitor';
import { mountModeSwitch, mountOverlay } from './hud';
import { injectWidgetCSS } from './styles';
import type { WidgetHandle } from './types';

export type DesktopWidgetType =
  'desktop_icons' | 'system_monitor' | 'backdrop' | 'companion' | 'hud_overlay' | 'mode_switch';
export const desktopWidgetTypes: DesktopWidgetType[] = [
  'desktop_icons',
  'system_monitor',
  'backdrop',
  'companion',
  'hud_overlay',
  'mode_switch',
];
export const isDesktopWidget = (t: string): t is DesktopWidgetType =>
  (desktopWidgetTypes as string[]).includes(t);
export const desktopWidgetLabels: Record<DesktopWidgetType, string> = {
  desktop_icons: '桌面图标',
  system_monitor: '系统仪表',
  backdrop: '动态背景',
  companion: '陪伴角色',
  hud_overlay: '头盔视野框',
  mode_switch: '模式切换',
};
export const widgetVariants = {
  desktop_icons: iconVariants,
  system_monitor: monitorVariants,
  backdrop: backdropVariants,
  companion: companionCharacters,
  hud_overlay: [['visor', '头盔视野']] as const,
  mode_switch: [['pill', '工作 / 娱乐']] as const,
};
export { defaultCompanionLines };

const mounts = {
  desktop_icons: mountIcons,
  system_monitor: mountMonitor,
  backdrop: mountBackdrop,
  companion: mountCompanion,
  hud_overlay: mountOverlay,
  mode_switch: mountModeSwitch,
} as const;

/**
 * One desktop widget inside a canvas element. `live` is the device page
 * (helper data, input); otherwise the widget shows sample data. `interactive`
 * is false in the editor so the element can be selected and moved.
 */
export function DesktopWidget({
  type,
  data,
  live,
  interactive,
}: {
  type: DesktopWidgetType;
  data: unknown;
  live: boolean;
  interactive: boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  const handle = useRef<WidgetHandle | null>(null);
  const props = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const key = JSON.stringify(props);
  useEffect(() => {
    injectWidgetCSS();
    const root = node.current;
    if (!root) return;
    const mount = mounts[type] as (
      r: HTMLElement,
      p: unknown,
      b: ReturnType<typeof deskBus>,
      c: { interactive: boolean },
    ) => WidgetHandle;
    handle.current = mount(root, props, deskBus(!live), { interactive });
    return () => {
      handle.current?.destroy();
      handle.current = null;
      root.replaceChildren();
    };
    // Remount when the kind, data source or input mode changes; props update in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, live, interactive]);
  useEffect(() => {
    handle.current?.update(props);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div
      ref={node}
      className="cdw-root"
      data-kind={type}
      data-noinput={interactive ? undefined : '1'}
    />
  );
}
