export type WidgetContext = {
  /** Device or console preview: the widget takes pointer input. The editor passes false. */
  interactive: boolean;
};
export type WidgetHandle = { update(props: unknown): void; destroy(): void };
